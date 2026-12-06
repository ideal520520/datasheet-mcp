#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""datasheet-mcp PDF 解析引擎（PyMuPDF）。

用法:
    python pdf_engine.py <command> <pdf> '<json-args>'

命令:
    probe   元信息：页数 / 文字层 / 是否扫描件
    outline 章节树（PDF 内置目录，含页码与标题纵坐标）
    pinout  引脚表（跨页自动合并）
    params  参数表（跨页自动合并，行级页码）
    section 任意章节全文（按 key 或标题片段）
    app     Typical Application 章节
    quote   校验引文是否真实存在于指定页

输出: 单个 JSON 对象到 stdout（UTF-8）。
"""

import sys
import os
import re
import json
import fitz

SECTION_PATTERNS = [
    ("absmax",      r"absolute\s+maximum\s+ratings?|绝对最大额定值"),
    ("esd",         r"esd\s+ratings?|esd\s*等级"),
    ("recommended", r"recommended\s+operating\s+conditions?|建议运行条件|推荐工作条件"),
    ("electrical",  r"(dc\s+)?electrical\s+(characteristics|specifications)|电气特性"),
    ("thermal",     r"thermal\s+(information|characteristics|resistance)|热性能信息|热阻"),
    ("spec",        r"specifications?|electrical\s+specifications?|技术规格|规格书"),
    ("pinout",      r"pin\s+(configurations?|functions?|descriptions?|assignments?|outline)|terminal\s+(configurations?|functions?)|引脚配置|引脚功能|引脚说明|管脚"),
    ("app",         r"typical\s+applications?|application\s+and\s+implementation|applications?\s+information|典型应用|应用和实现|应用信息|参考电路"),
    ("layout",      r"layout|布局"),
    ("package",     r"package\s+(outline|information|mechanical)|封装信息|封装外形|机械图"),
    ("typical",     r"typical\s+operating|典型特性|典型性能"),
    ("features",    r"features|general\s+description|overview|^\d*\s*特性$|^\d*\s*说明$"),
]

NUM_RE = re.compile(r"^[+\-/]?\d+(\.\d+)?\s*(%|[a-zA-ZµΩ]*)$")
HEADER_KWS = ("min", "max", "typ", "nom", "unit", "parameter", "symbol", "description",
              "最小值", "最大值", "典型值", "单位", "参数", "符号", "说明")
CONTINUED_RE = re.compile(r"\(?\s*(continued|cont\.?|续|接上页)\s*\)?", re.I)


def norm(s):
    """统一易错字符：负号/微/正负/欧姆/全角，避免参数比较出错。"""
    if s is None:
        return ""
    s = str(s)
    s = s.replace("\u2212", "-").replace("\u2013", "-").replace("\u2014", "-").replace("\uff0d", "-")
    s = s.replace("\u00b5", "u").replace("\u03bc", "u")
    s = s.replace("\u00b1", "+/-")
    s = s.replace("\u03a9", "ohm").replace("\u2126", "ohm")
    s = s.replace("\u00a0", " ")
    s = re.sub(r"[ \t]+", " ", s)
    return s.strip()


def clean_cell(v):
    if v is None:
        return ""
    return re.sub(r"\s+", " ", str(v)).strip()


def open_pdf(path):
    return fitz.open(path)


def tesseract_dir():
    """定位 tesseract 安装目录（PATH 里没有时，winget 默认装在 Program Files）。"""
    import shutil
    exe = shutil.which("tesseract")
    if exe:
        return os.path.dirname(exe)
    for cand in (r"C:\Program Files\Tesseract-OCR", r"C:\Program Files (x86)\Tesseract-OCR",
                 os.environ.get("TESSERACT_DIR", "")):
        if cand and os.path.isfile(os.path.join(cand, "tesseract.exe")):
            return cand
    return None


def ocr_available():
    return tesseract_dir() is not None


def ensure_tessdata():
    """把项目内的语言包复制到纯英文目录，避免 tesseract 读中文路径失败。"""
    import shutil
    local = os.environ.get("LOCALAPPDATA")
    if not local:
        return None
    target = os.path.join(local, "datasheet-mcp", "tessdata")
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
    src = os.path.join(root, "cache", "tessdata")
    try:
        os.makedirs(target, exist_ok=True)
        if os.path.isdir(src):
            for fn in ("eng.traineddata", "chi_sim.traineddata", "osd.traineddata"):
                s, d = os.path.join(src, fn), os.path.join(target, fn)
                if os.path.isfile(s) and not os.path.isfile(d):
                    shutil.copy2(s, d)
    except Exception:
        pass
    return target if os.path.isdir(target) else None


def tessdata_dir():
    ensure_tessdata()
    """找语言包目录。tesseract 在 Windows 下打不开非 ASCII 路径，所以只接受纯英文路径。"""
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
    cands = [
        os.environ.get("TESSDATA_PREFIX"),
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "datasheet-mcp", "tessdata") if os.environ.get("LOCALAPPDATA") else None,
        os.path.join(root, "cache", "tessdata"),
    ]
    d = tesseract_dir()
    if d:
        cands.append(os.path.join(d, "tessdata"))
    for c in cands:
        if not c or not os.path.isdir(c):
            continue
        try:
            c.encode("ascii")  # 非 ASCII 路径 tesseract 会报 "Error opening data file"
        except UnicodeEncodeError:
            continue
        if os.path.isfile(os.path.join(c, "chi_sim.traineddata")) or os.path.isfile(os.path.join(c, "eng.traineddata")):
            return c
    return None


def prepare_ocr_env():
    d = tesseract_dir()
    if d and d not in os.environ.get("PATH", ""):
        os.environ["PATH"] = d + os.pathsep + os.environ.get("PATH", "")
    td = tessdata_dir()
    if td:
        os.environ["TESSDATA_PREFIX"] = td


def ocr_textpage(page):
    prepare_ocr_env()
    return page.get_textpage_ocr(dpi=220, full=True, language="chi_sim+eng", tessdata=tessdata_dir())


def page_text_ocr(page):
    """对扫描件做 OCR；不可用时返回空串。表格结构会丢失，只能取文字。"""
    try:
        tp = ocr_textpage(page)
        return page.get_text("text", textpage=tp) or ""
    except Exception:
        return ""


def ocr_words(page):
    """OCR 词 + 坐标，用于重建表格行列。"""
    try:
        tp = ocr_textpage(page)
        return page.get_text("words", textpage=tp) or []
    except Exception:
        return []


def rows_from_words(words, page_width):
    """把 OCR 词按纵坐标聚成行、按横向间距切成单元格，近似还原表格。"""
    if not words:
        return []
    heights = [w[3] - w[1] for w in words if w[3] > w[1]]
    h = sorted(heights)[len(heights) // 2] if heights else 10
    rows = []
    for w in sorted(words, key=lambda x: (x[1], x[0])):
        yc = (w[1] + w[3]) / 2
        for r in rows:
            if abs(r["yc"] - yc) <= h * 0.6:
                r["items"].append(w)
                r["yc"] = (r["yc"] * r["n"] + yc) / (r["n"] + 1)
                r["n"] += 1
                break
        else:
            rows.append({"yc": yc, "items": [w], "n": 1})
    rows.sort(key=lambda r: r["yc"])

    # 先试全局列对齐（真正的表格：多个行共享同一组列起点）
    tol = max(8.0, page_width * 0.01)
    xs = sorted(w[0] for w in words)
    groups = []
    for x in xs:
        if groups and x - groups[-1][-1] <= tol:
            groups[-1].append(x)
        else:
            groups.append([x])
    centers = [sum(g) / len(g) for g in groups]

    out = []
    if 2 <= len(centers) <= 14:
        for r in rows:
            cells = [""] * len(centers)
            for w in sorted(r["items"], key=lambda x: x[0]):
                idx = min(range(len(centers)), key=lambda i: abs(centers[i] - w[0]))
                cells[idx] = (cells[idx] + " " + w[4]).strip()
            if any(c.strip() for c in cells):
                out.append([c.strip() for c in cells])
        return out

    # 列太多（图文混排页）时退化为按行内间距切分
    gap = max(6.0, page_width * 0.012)
    for r in rows:
        items = sorted(r["items"], key=lambda x: x[0])
        cells, cur = [], [items[0]]
        for prev, w in zip(items, items[1:]):
            if w[0] - prev[2] > gap:
                cells.append(" ".join(x[4] for x in cur))
                cur = [w]
            else:
                cur.append(w)
        cells.append(" ".join(x[4] for x in cur))
        if any(c.strip() for c in cells):
            out.append(cells)
    return out


def page_text_smart(doc, i):
    """有文字层用文字层，没有就尝试 OCR，都失败返回空。"""
    t = page_text(doc, i)
    if len(t.strip()) >= 40:
        return t
    if ocr_available():
        return page_text_ocr(doc.load_page(i))
    return t


def page_text(doc, i):
    try:
        return doc.load_page(i).get_text("text")
    except Exception:
        return ""


def extract_tables(page):
    """返回 [{rows, y0}]；rows 为清洗后的二维文本数组。"""
    out = []
    try:
        tabs = page.find_tables()
    except Exception:
        return out
    for t in getattr(tabs, "tables", []):
        try:
            rows = t.extract()
        except Exception:
            continue
        try:
            box = getattr(t, "bbox", None)
            y0 = float(box[1]) if box is not None and not hasattr(box, "y0") else float(box.y0) if box is not None else 0.0
        except Exception:
            y0 = 0.0
        cleaned = [[clean_cell(c) for c in r] for r in rows]
        cleaned = [r for r in cleaned if any(r)]
        if len(cleaned) >= 2:
            out.append({"rows": cleaned, "y0": y0})
    return out


def header_key(rows):
    """表头指纹：去掉 (continued)/续表 等标记后比较，用于识别跨页续表。"""
    if not rows:
        return ""
    h = [CONTINUED_RE.sub("", norm(c)).lower().strip() for c in rows[0]]
    return "|".join(h)


def header_compatible(a, b):
    """表头兼容：允许续页表头增删少量列（措辞轻微变化），交集占比 >= 60% 即认为是同一张表。"""
    ha = [x for x in header_key(a).split("|") if x]
    hb = [x for x in header_key(b).split("|") if x]
    if not ha or not hb:
        return False
    inter = len(set(ha) & set(hb))
    return inter >= max(1, int(0.6 * max(len(set(ha)), len(set(hb)))))


def looks_like_header(row):
    if not row:
        return False
    joined = " ".join(row).lower()
    if any(k in joined for k in HEADER_KWS):
        return True
    return all(len(c) < 25 for c in row if c) and any(
        k in joined for k in ("name", "no.", "type", "description", "pin", "名称", "编号", "类型", "引脚"))


def toc_sections(doc):
    """PDF 内置目录 -> 章节列表，附 page(0-based)、level、end_page 与标题纵坐标 y0。"""
    try:
        toc = doc.get_toc() or []
    except Exception:
        return []
    items = []
    for lvl, title, page in toc:
        if not title:
            continue
        it = {"level": lvl, "title": norm(title), "page": max(0, page - 1), "key": None, "y0": None}
        low = it["title"].lower()
        for key, pat in SECTION_PATTERNS:
            if re.search(pat, low):
                it["key"] = key
                break
        items.append(it)
    for i, it in enumerate(items):
        end = doc.page_count - 1
        for j in range(i + 1, len(items)):
            if items[j]["level"] <= it["level"]:
                end = max(it["page"], items[j]["page"] - 1)
                break
        it["end_page"] = end
        try:
            page = doc.load_page(it["page"])
            for probe in (it["title"][:60], it["title"][:30]):
                rects = page.search_for(probe)
                if rects:
                    it["y0"] = float(rects[0].y0)
                    break
        except Exception:
            pass
    return items


def parse_dot_leader_toc(doc, max_pages=5):
    """老式手册（Maxim/ADI/部分国产）没有 PDF 目录，但正文前几页有"标题....页码"的点线目录。"""
    for pno in range(min(doc.page_count, max_pages)):
        entries = []
        for ln in page_text(doc, pno).splitlines():
            m = re.match(r"^(.+?)[\s.·]{4,}\s*(\d{1,3})\s*$", ln.strip())
            if not m:
                continue
            title = norm(m.group(1)).strip(" .")
            page = int(m.group(2))
            if len(title) >= 4 and 1 <= page <= doc.page_count:
                entries.append((title, page - 1))
        if len(entries) >= 3:
            out, seen_title = [], set()
            for title, pg in entries:
                if title in seen_title:
                    continue  # 目录里同名条目只留一条
                seen_title.add(title)
                # 目录页码是"印刷页码"，与 PDF 索引可能差 1~2 页：在附近找标题实际所在页
                real = pg
                for delta in (0, 1, -1, 2, -2, 3, -3):
                    cand = pg + delta
                    if not (0 <= cand < doc.page_count):
                        continue
                    flat = re.sub(r"\s+", " ", page_text(doc, cand))
                    if norm(title)[:20] in norm(flat):
                        real = cand
                        break
                pg = real
                key = None
                low = title.lower()
                for k, pat in SECTION_PATTERNS:
                    if re.search(pat, low):
                        key = k
                        break
                out.append({"key": key, "title": title, "page": pg, "level": 1, "y0": None, "end_page": pg})
            for idx, s in enumerate(out):
                nxt = next((x["page"] for x in out[idx + 1:] if x["page"] > s["page"]), None)
                s["end_page"] = (nxt - 1) if nxt else min(doc.page_count - 1, s["page"] + 2)
            return out
    return []


def sections_from_text(doc, max_pages=10):
    """无内置目录时（扫描件/小手册），按页首行正则猜章节，构造伪目录。"""
    out = []
    for i in range(min(doc.page_count, max_pages)):
        txt = page_text_smart(doc, i)
        if not txt.strip():
            continue
        lines = [ln.strip() for ln in txt.split("\n") if ln.strip()]
        for ln in lines[:40]:
            if len(ln) > 90 or ln.count(".") >= 6:
                continue
            low = norm(ln).lower()
            for key, pat in SECTION_PATTERNS:
                if re.search(pat, low):
                    if not (out and out[-1]["page"] == i and out[-1]["key"] == key):
                        out.append({"key": key, "title": norm(ln), "page": i, "level": 1, "y0": None, "end_page": i})
                    break
    for idx, s in enumerate(out):
        nxt = next((x["page"] for x in out[idx + 1:] if x["page"] > s["page"]), None)
        s["end_page"] = (nxt - 1) if nxt else min(doc.page_count - 1, s["page"] + 2)
    return out


def all_sections(doc):
    """统一的章节来源：PDF 内置目录 -> 点线目录 -> 页首行推断。"""
    return toc_sections(doc) or parse_dot_leader_toc(doc) or sections_from_text(doc)


def section_tables(doc, sec, items):
    """抽取某章节范围内（可能跨多页）的全部表格，按页序返回。"""
    out = []
    for pno in range(sec["page"], min(sec["end_page"], doc.page_count - 1) + 1):
        page = doc.load_page(pno)
        sec_y = sec.get("y0")
        if pno == sec["page"] and sec_y is not None:
            y0 = sec_y
            later = [s.get("y0") for s in items
                     if s.get("page") == pno and s.get("y0") is not None and s["y0"] > y0]
            y1 = min(later) if later else page.rect.height
        else:
            y0, y1 = 0.0, page.rect.height
        for tb in extract_tables(page):  # 章节范围内的表格
            if y0 - 2 <= tb["y0"] < y1 + 2:
                out.append({"rows": tb["rows"], "page": pno, "y0": tb["y0"]})
    return out


def merge_tables(tables):
    """合并跨页/同页被切开的同一张表；每行记录来源页码。"""
    merged = []
    for tb in tables:
        if merged:
            last = merged[-1]
            # 同页的多个表通常是"绝对最大值/ESD/推荐条件"等独立表，不合并；
            # 只合并跨页续表（页邻接），避免把不同章节的数据混成一张表。
            same_page_next = False
            next_page = tb["page"] == last["page"] + 1
            if same_page_next or next_page:
                if header_compatible(last["rows"], tb["rows"]):
                    last["rows"].extend(tb["rows"][1:])
                    last["pages"].append(tb["page"])
                    continue
                if len(last["rows"][0]) == len(tb["rows"][0]) and not looks_like_header(tb["rows"][0]):
                    last["rows"].extend(tb["rows"])
                    last["pages"].append(tb["page"])
                    continue
        merged.append({"rows": list(tb["rows"]), "page": tb["page"], "y0": tb["y0"], "pages": [tb["page"]]})
    return merged


def render(doc, page_no, out_dir, dpi=180):
    try:
        os.makedirs(out_dir, exist_ok=True)
        pix = doc.load_page(page_no).get_pixmap(dpi=dpi)
        fn = os.path.join(out_dir, "p%d.png" % (page_no + 1))
        pix.save(fn)
        return fn
    except Exception:
        return None


def cmd_probe(doc, args):
    chars = [len(page_text(doc, i)) for i in range(doc.page_count)]
    avg = sum(chars) / max(1, len(chars))
    meta = doc.metadata or {}
    return {
        "ok": True,
        "pages": doc.page_count,
        "chars_avg_per_page": round(avg, 1),
        "is_scanned": avg < 200,
        "ocr_available": ocr_available(),
        "metadata": {k: meta.get(k) for k in ("title", "author", "producer", "creationDate", "modDate")},
    }


def cmd_outline(doc, args):
    items = toc_sections(doc)
    if items:
        return {"ok": True, "source": "pdf_toc", "sections": items}
    items = parse_dot_leader_toc(doc)
    if items:
        return {"ok": True, "source": "dot_leader_toc", "sections": items}
    items = sections_from_text(doc, int(args.get("max_pages") or 10))
    return {"ok": True, "source": "text_scan" if items else "none", "sections": items,
            "hint": "该 PDF 无内置目录，已按页首行推断；扫描件会触发 OCR，可用 max_pages 限制页数"}


def merge_header(h0, h1):
    width = max(len(h0), len(h1) if h1 else 0)
    return [((h0[j] if j < len(h0) else "") + " " + (h1[j] if h1 and j < len(h1) else "")).strip()
            for j in range(width)]


PKG_RE = re.compile(r"(LQFP|TQFP|QFN|BGA|SOT|SOIC|TSSOP|MSOP|DIP|SSOP|DFN|WLCSP|LFBGA|UFBGA|VFQFPN|UFQFPN|HSOIC)", re.I)


def is_package_row(row):
    """多封装器件的第二行表头：列出 LFBGA100 / LQFP48 / LQFP64 等封装名。"""
    if not row:
        return False
    return sum(1 for c in row if PKG_RE.search(c or "")) >= 2


def lcs_len(a, b):
    """最长公共子串长度，用于封装名模糊匹配（LQFP-48(7x7) vs LQFP48/UFQFPN48）。"""
    if not a or not b:
        return 0
    prev = [0] * (len(b) + 1)
    best = 0
    for i in range(1, len(a) + 1):
        cur = [0] * (len(b) + 1)
        for j in range(1, len(b) + 1):
            if a[i - 1] == b[j - 1]:
                cur[j] = prev[j - 1] + 1
                if cur[j] > best:
                    best = cur[j]
        prev = cur
    return best


def pick_pin_column(rows, package):
    """在多封装引脚表里选出与 package 对应的列；返回 (列索引, 封装名列表)。"""
    names = [norm(c) for c in rows[1]] if len(rows) > 1 else []
    if not package:
        return 0, names
    want = re.sub(r"[^A-Za-z0-9]", "", package).upper()
    best, best_score = None, 0
    for j, nm in enumerate(names):
        for part in re.split(r"[^A-Za-z0-9]+", nm):
            part = part.upper()
            if len(part) < 3:
                continue
            score = lcs_len(part, want)
            if score >= 4 and score > best_score:
                best, best_score = j, score
    return (best if best is not None else 0), names


def looks_like_header_row(row):
    if not row:
        return False
    kws = ("name", "no.", "number", "type", "description", "function", "i/o", "pin",
           "名称", "编号", "引脚", "类型", "说明", "描述", "功能")
    return all(len(c) < 25 for c in row if c) and any(k in " ".join(row).lower() for k in kws)


def cmd_pinout(doc, args):
    limit = int(args.get("limit") or 200)
    items = all_sections(doc)
    pin = next((s for s in items if s["key"] == "pinout"), None)
    if not pin:
        best = None
        for i in range(min(doc.page_count, 6)):
            if re.search(r"pin\s*(configuration|assignment|outline)|引脚|gate|drain|source|SOT-23|SOD-", page_text(doc, i), re.I):
                best = i
                break
        best = 0 if best is None else best
        pg = doc.load_page(best)
        txt = page_text_smart(doc, best)
        return {
            "ok": True, "fallback": True, "page": best + 1,
            "rendered": render(doc, best, args.get("out_dir", "."), dpi=220),
            "text": txt[:2000],
            "ocr_table": rows_from_words(ocr_words(pg), pg.rect.width)[:60] if ocr_available() else [],
            "hint": "该手册无独立引脚表，已渲染含引脚信息的页面，并给出 OCR 近似表格；请以图为准",
        }

    package = (args.get("package") or "").strip()
    pins, tables_dump, packages = [], [], []
    for tb in merge_tables(section_tables(doc, pin, items)):  # 引脚表跨页合并
        rows = tb["rows"]
        if len(rows) < 2:
            continue
        pkg_row = rows[1] if len(rows) > 2 and is_package_row(rows[1]) else None
        h1 = rows[1] if len(rows) > 2 and looks_like_header_row(rows[1]) else []
        header = [norm(c) for c in merge_header(rows[0], pkg_row or h1)]
        low = [h.lower() for h in header]
        if not any(("description" in h or "function" in h or "说明" in h or "描述" in h or "功能" in h) for h in low):
            continue
        data_start = 2 if (h1 or pkg_row) else 1
        idx = {"pin": None, "name": None, "type": None, "desc": None}
        active_pkg = None
        if pkg_row:
            col, packages = pick_pin_column(rows, package)
            idx["pin"] = col
            active_pkg = packages[col] if col < len(packages) else None
        for j, h in enumerate(low):
            if idx["name"] is None and ("name" in h or "名称" in h):
                idx["name"] = j
            if idx["pin"] is None and (re.match(r"^(no\.?|number|num|#|pin\s*(no\.?|number)|pin)$", h.strip())
                                       or h.strip() in ("编号", "引脚号", "管脚号")):
                idx["pin"] = j
            if idx["type"] is None and ("type" in h or "i/o" in h or "类型" in h):
                idx["type"] = j
            if idx["desc"] is None and ("description" in h or "function" in h or "说明" in h or "描述" in h or "功能" in h):
                idx["desc"] = j
        if idx["pin"] is None:
            idx["pin"] = 1 if len(header) > 1 else 0
        tables_dump.append({"page": tb["page"] + 1, "pages": [p + 1 for p in tb["pages"]],
                            "header": header, "rows": len(rows) - data_start,
                            "active_package": active_pkg})
        for row in rows[data_start:]:
            pv = norm(row[idx["pin"]]) if idx["pin"] is not None and idx["pin"] < len(row) else ""
            nm = norm(row[idx["name"]]) if idx["name"] is not None and idx["name"] < len(row) else ""
            pv_key = re.sub(r"[、，]", ",", pv.replace(" ", ""))
            if pv in ("-", "\u2014", "\u2013"):
                continue  # 该封装不含此引脚
            if not nm:
                continue  # 表头残留行（如封装名行）
            if re.match(r"^[A-Za-z0-9]+(,[A-Za-z0-9]+)*$", pv_key):
                pin_no = pv_key
            elif pv == "" and not pkg_row:
                pin_no = ""  # 无编号引脚（散热焊盘等）
            else:
                continue  # 多封装表里本封装为空的格子，跳过
            item = {"pin": pin_no, "name": nm, "page": tb["page"] + 1}
            if idx["type"] is not None and idx["type"] < len(row):
                item["type"] = norm(row[idx["type"]])
            if idx["desc"] is not None and idx["desc"] < len(row):
                item["desc"] = norm(row[idx["desc"]])[:220]
            pins.append(item)

    # 跨页合并可能在页边界产生重复行，按 (脚号, 名称) 去重
    dedup, seen = [], set()
    for p in pins:
        k = (p["pin"], p["name"])
        if k in seen:
            continue
        seen.add(k)
        dedup.append(p)
    pins = dedup
    pkgs = [p for p in packages if p and PKG_RE.search(p)]

    total = len(pins)
    out = {"ok": True, "section": pin["title"], "pages": [pin["page"] + 1, pin["end_page"] + 1],
           "packages": pkgs, "total_pins": total, "tables": tables_dump, "pins": pins[:limit]}
    if pkgs:
        out["package_used"] = package or (pkgs[0] if pkgs else None)
        if not package:
            out["hint"] = "该器件有多个封装，默认取第一列；建议传 package 指定（如 LQFP48）"
    if total > limit:
        out["truncated"] = True
        out["hint"] = "共 %d 个引脚，仅返回前 %d；增大 limit 或用 ds_section 取原始章节" % (total, limit)
    if not pins:
        out["fallback"] = True
        out["page"] = pin["page"] + 1
        out["rendered"] = render(doc, pin["page"], args.get("out_dir", "."), dpi=200)
        out["text"] = page_text(doc, pin["page"])[:2000]
    return out


def split_slots(row, ci):
    """按表中实际存在的数值列（MIN/TYP/MAX 的子集）顺序回填被合并的数值。"""
    order = [k for k in ("min", "typ", "max") if ci.get(k) is not None]
    vals = [(row[ci[k]] if ci[k] < len(row) else "") for k in order]
    first = next((i for i, v in enumerate(vals) if v), None)
    if first is None:
        return [""] * len(order)
    v = vals[first]
    if len(order) - first >= 2 and " " in v:
        toks = [norm(t) for t in v.split()]
        if all(NUM_RE.match(t) for t in toks) and len(toks) <= len(order) - first:
            for k, t in zip(order[first:], toks):
                vals[order.index(k)] = t
    return vals


def cmd_params(doc, args):
    max_rows = int(args.get("max_rows") or 120)
    items = all_sections(doc)
    wanted = [s for s in items if s["key"] in ("absmax", "esd", "recommended", "electrical", "thermal", "spec")]

    if not wanted:
        # 无目录或章节识别失败：按文本找电气特性页
        for i in range(doc.page_count):
            if re.search(r"electrical\s+(characteristics|specifications)|电气特性|最大额定| Absolute Maximum", page_text(doc, i), re.I):
                wanted = [{"title": "Electrical Characteristics", "page": i, "end_page": i, "y0": None, "key": "electrical"}]
                break
    if not wanted:
        # 最后一档：直接抽前 2 页的表格（一页式规格书常见）
        wanted = [{"title": "page %d tables" % (i + 1), "page": i, "end_page": i, "y0": None, "key": "spec"}
                  for i in range(min(doc.page_count, 2))]
    if not wanted:
        return {"ok": False, "error": "no parameter section found"}

    blocks, seen_rows = [], set()
    for sec in wanted:
        for tb in merge_tables(section_tables(doc, sec, items)):
            rows = tb["rows"]
            # 表头不一定在第 0 行（国产规格书常在第 2~3 行），在前 4 行里找
            hdr = -1
            for i, r in enumerate(rows[:4]):
                low = [norm(c).lower() for c in r]
                if any(re.search(r"^(min|max|typ|nom|最小值|最大值|典型值|单位|units?|value)$", h) for h in low):
                    hdr = i
                    break
            if hdr < 0:
                continue
            header = [norm(c) for c in rows[hdr]]
            low = [h.lower() for h in header]
            rows = [rows[hdr]] + rows[hdr + 1:]
            ci = {"min": None, "typ": None, "max": None, "value": None, "unit": None, "cond": None}
            for j, h in enumerate(low):
                if h in ("min", "最小值"):
                    ci["min"] = j
                elif h in ("typ", "nom", "典型值", "标称值"):
                    ci["typ"] = j
                elif h in ("max", "最大值"):
                    ci["max"] = j
                elif h in ("value", "values", "值"):
                    ci["value"] = j
                elif "unit" in h or "单位" in h:
                    ci["unit"] = j
                elif "condition" in h or "test" in h or "条件" in h:
                    ci["cond"] = j
            parsed = []
            for idx_row, r in enumerate(rows[1:]):
                row_key = "|".join(norm(c) for c in r) + "@" + str(tb["page"])
                if row_key in seen_rows:
                    continue  # 多个章节指向同一张表时去重
                seen_rows.add(row_key)
                vals = split_slots(r, ci)
                order = [k for k in ("min", "typ", "max") if ci.get(k) is not None]
                sv = dict(zip(order, vals))
                parsed.append({
                    "raw": [norm(c) for c in r],
                    "min": norm(sv.get("min", "")),
                    "typ": norm(sv.get("typ", "")),
                    "max": norm(sv.get("max", "")),
                    "value": norm(r[ci["value"]]) if ci["value"] is not None and ci["value"] < len(r) else "",
                    "unit": norm(r[ci["unit"]]) if ci["unit"] is not None and ci["unit"] < len(r) else "",
                    "cond": norm(r[ci["cond"]]) if ci["cond"] is not None and ci["cond"] < len(r) else "",
                    "page": tb["page"] + 1,
                })
            blocks.append({"section": sec["title"], "page": tb["page"] + 1,
                           "pages": [p + 1 for p in tb["pages"]],
                           "header": header, "rows": parsed})
    total = sum(len(b["rows"]) for b in blocks)
    out = {"ok": True, "parameter_sections": blocks, "total_rows": total}
    if total > max_rows:
        out["truncated"] = True
        out["hint"] = "共 %d 行，已返回全部章节概览；如需逐行请按 section 取值" % total
    return out


def cmd_section(doc, args):
    key = args.get("key")
    title_like = (args.get("title") or "").lower()
    max_chars = int(args.get("max_chars") or 6000)
    items = all_sections(doc)
    sec = None
    if key:
        sec = next((s for s in items if s["key"] == key), None)
    if sec is None and title_like:
        sec = next((s for s in items if title_like in s["title"].lower()), None)
    if sec is None:
        return {"ok": False, "error": "section not found", "available": [
            {"key": s["key"], "title": s["title"], "page": s["page"] + 1} for s in items if s["key"]]}
    text = ""
    for pno in range(sec["page"], sec["end_page"] + 1):
        text += page_text_smart(doc, pno) + "\n"
        if len(text) >= max_chars:
            break
    return {"ok": True, "section": sec["title"], "pages": [sec["page"] + 1, sec["end_page"] + 1],
            "text": text[:max_chars], "truncated": len(text) > max_chars}


def cmd_app(doc, args):
    items = all_sections(doc)
    apps = [s for s in items if s["key"] == "app"]
    app = next((s for s in apps if re.search(r"typical|典型", s["title"], re.I)), None) or (apps[0] if apps else None)
    if not app:
        best = 0
        for i in range(min(doc.page_count, 6)):
            if re.search(r"typical characteristics|feature|特性", page_text(doc, i), re.I):
                best = i
                break
        return {"ok": True, "fallback": True, "page": best + 1,
                "text": page_text(doc, best)[:3000],
                "images": [x for x in [render(doc, best, args.get("out_dir", "."), dpi=200)] if x],
                "note": "该器件无典型应用章节，已返回特性页"}
    last = min(app["end_page"], app["page"] + 3)
    text = "".join(page_text(doc, pno) + "\n" for pno in range(app["page"], last + 1))
    imgs = [render(doc, pno, args.get("out_dir", "."), dpi=200) for pno in range(app["page"], last + 1)]
    return {"ok": True, "section": app["title"], "pages": [app["page"] + 1, last + 1],
            "text": text[:6000], "images": [i for i in imgs if i],
            "note": "典型应用电路仅作参考，元件值需按本设计重算"}


def cmd_ocr(doc, args):
    """对指定页做 OCR；已有文字层的页默认直接用文字层（force=True 可强制 OCR）。"""
    max_chars = int(args.get("max_chars") or 4000)
    force = bool(args.get("force"))
    want_table = bool(args.get("table"))
    if not ocr_available():
        return {"ok": False, "error": "OCR 不可用：未检测到 tesseract",
                "install": "powershell -ExecutionPolicy Bypass -File scripts/setup-ocr.ps1"}
    if args.get("page"):
        pages = [int(args["page"]) - 1]
    else:
        pages = list(range(min(doc.page_count, int(args.get("pages") or 3))))
    out, total = [], 0
    for p in pages:
        if p < 0 or p >= doc.page_count:
            continue
        raw = page_text(doc, p)
        if len(raw.strip()) >= 40 and not force:
            out.append({"page": p + 1, "source": "text_layer", "chars": len(raw), "text": raw[:max_chars]})
            total += len(raw)
            continue
        pg = doc.load_page(p)
        t = page_text_ocr(pg)
        entry = {"page": p + 1, "source": "ocr", "chars": len(t), "text": t[:max_chars]}
        if want_table:
            entry["table"] = rows_from_words(ocr_words(pg), pg.rect.width)[:80]
        out.append(entry)
        total += len(t)
    return {"ok": True, "ocr_available": ocr_available(), "tessdata": tessdata_dir(),
            "pages": out, "total_chars": total}


def cmd_quote(doc, args):
    needle = norm(args.get("text", ""))
    if not needle:
        return {"ok": False, "error": "empty text"}
    pages = [args["page"] - 1] if args.get("page") else range(doc.page_count)
    for i in pages:
        if i < 0 or i >= doc.page_count:
            continue
        hay = norm(page_text(doc, i))
        pos = hay.find(needle)
        if pos >= 0:
            return {"ok": True, "found": True, "page": i + 1,
                    "context": hay[max(0, pos - 80): pos + len(needle) + 80]}
    return {"ok": True, "found": False}


COMMANDS = {"probe": cmd_probe, "outline": cmd_outline, "pinout": cmd_pinout,
            "params": cmd_params, "section": cmd_section, "app": cmd_app,
            "ocr": cmd_ocr, "quote": cmd_quote}


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    if len(sys.argv) < 3:
        print(json.dumps({"ok": False, "error": "usage: pdf_engine.py <command> <pdf> [json-args]"}))
        return
    cmd, pdf = sys.argv[1], sys.argv[2]
    args = {}
    if len(sys.argv) > 3:
        try:
            args = json.loads(sys.argv[3])
        except Exception:
            args = {}
    if cmd not in COMMANDS:
        print(json.dumps({"ok": False, "error": "unknown command: %s" % cmd}))
        return
    try:
        doc = open_pdf(pdf)
        res = COMMANDS[cmd](doc, args)
    except Exception as e:
        res = {"ok": False, "error": "%s: %s" % (type(e).__name__, e)}
    sys.stdout.write(json.dumps(res, ensure_ascii=False))
    sys.stdout.flush()


if __name__ == "__main__":
    main()
