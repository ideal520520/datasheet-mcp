/** 核心流程：定位 C 编号 -> 取 PDF -> 缓存 -> 抽章节。供 MCP 工具与测试共用。 */
import fs from "node:fs/promises";
import { searchJlc, detailPdfs, lcscDatasheetLinks, fetchFirstAvailable, webSearchLinks, lcscDatasheetPagePdf } from "./sources.mjs";
import { normKey, pdfPath, readMeta, writeMeta, sha256, exists, RENDER_DIR } from "./cache.mjs";
import { runEngine } from "./bridge.mjs";
import { classify } from "./policy.mjs";

/** 各品类"必须关注"的参数关键词 */
export const KEY_PARAMS = {
  ic_power: [/input voltage/i, /output (voltage|current)/i, /efficiency/i, /quiescent/i, /switching frequency/i, /uvlo/i, /current limit/i, /thermal/i, /junction temperature/i, /dropout/i,
             /输入电压/, /输出电压/, /输出电流/, /效率/, /静态电流/, /开关频率/, /欠压锁定/, /电流限制/, /结温/, /压降/],
  ic_analog: [/input offset/i, /bandwidth/i, /noise/i, /supply voltage/i, /quiescent/i, /slew rate/i, /common-mode/i,
              /失调/, /带宽/, /噪声/, /电源电压/, /静态电流/, /压摆率/, /共模/],
  ic_mcu: [/operating voltage/i, /frequency/i, /flash/i, /current consumption/i, /temperature/i,
           /工作电压/, /频率/, /闪存/, /功耗/, /温度/],
  discrete: [/vds|drain-source/i, /\bid\b|drain current/i, /rds\(on\)|on-resistance/i, /vgs\(th\)|threshold/i, /gate charge/i, /thermal/i,
             /漏源/, /漏极电流/, /导通电阻/, /阈值/, /栅极电荷/],
  protection: [/reverse standoff|vrwm/i, /breakdown|vbr/i, /clamping|vcl/i, /capacitance|cj/i, /leakage/i,
               /反向关断/, /击穿/, /钳位/, /结电容/, /漏电流/],
  connector: [/current rating|rated current/i, /voltage rating/i, /contact resistance/i, /mating/i, /temperature/i,
              /额定电流/, /额定电压/, /接触电阻/, /插拔/, /温度/],
  crystal: [/frequency/i, /load capacitance/i, /tolerance|stability/i, /esr|resistance/i, /temperature/i,
            /频率/, /负载电容/, /频差|精度/, /电阻/, /温度/],
  default: [/absolute maximum/i, /operating/i, /temperature/i, /绝对最大/, /工作/, /温度/],
};

export function isLcsc(s) {
  return /^C\d{3,}$/i.test(String(s).trim());
}

/** 确保 PDF 已缓存；ident 可为 C 编号或型号。返回 {pdf, meta, reused} */
export async function ensurePdf(ident, opts = {}) {
  const key = normKey(ident);
  const pdf = pdfPath(key);
  const cached = await readMeta(key);
  if (!opts.force && cached && (await exists(pdf))) {
    return { pdf, meta: cached, reused: true };
  }

  // 手动指定 PDF 地址：立创没挂手册时（国产芯片常见），由使用者提供厂商 PDF 链接
  if (opts.url) {
    const got = await fetchFirstAvailable([{ url: opts.url, tier: 0 }], pdf);
    const buf = await fs.readFile(pdf);
    const probe = await runEngine("probe", pdf, {});
    const meta = {
      ident, key, lcsc: isLcsc(ident) ? String(ident).toUpperCase() : null,
      mpn: ident, brand: null, package: null, describe: null, category: "unknown",
      source_url: got.url, source_tier: 0, mpn_verified: null,
      bytes: got.bytes, sha256: sha256(buf), pages: probe.pages,
      is_scanned: probe.is_scanned, pdf_title: probe.metadata?.title ?? null,
      fetched_at: new Date().toISOString(), pdf_path: pdf, manual: true,
    };
    await writeMeta(key, meta);
    return { pdf, meta, reused: false };
  }

  let lcsc = isLcsc(ident) ? String(ident).toUpperCase() : null;
  let info = null;
  // 网表里常写 "MPN_C123456"（立创编号后缀），搜索时先剥掉
  const cleanMpn = String(ident).replace(/_C\d+$/i, "");
  if (!lcsc) {
    let found = await searchJlc(ident, 5);
    let exact = found.items.find((i) => normKey(i.mpn) === key);
    if (!exact && cleanMpn !== ident) {
      found = await searchJlc(cleanMpn, 5);
      exact = found.items.find((i) => normKey(i.mpn) === normKey(cleanMpn)) || found.items[0];
    }
    info = exact || found.items[0];
    if (!info) throw new Error("未在元件库中找到型号：" + ident);
    lcsc = info.lcsc;
  }

  const [fromJlc, fromLcsc] = await Promise.all([detailPdfs(lcsc), lcscDatasheetLinks(lcsc)]);
  let links = [...fromJlc, ...fromLcsc].sort((a, b) => a.tier - b.tier);

  // 型号一致性校验：手册正文必须出现该 MPN（宽松匹配，防止下到同系列其他型号）
  const wantMpn = String(info?.mpn || ident).toUpperCase();
  // 逐级放松：完整型号 -> 前 10/8/7/6 位。厂商手册常只覆盖系列（如 AC7006F 手册含 AC7006F8）
  const verify = async (p) => {
    const tries = [...new Set([wantMpn.length, 10, 8, 7, 6])].filter((n) => n >= 6 && n <= wantMpn.length);
    for (const n of tries) {
      const q = await runEngine("quote", p, { text: wantMpn.slice(0, n) });
      if (q.found) return true;
    }
    return false;
  };

  // 取信原则：来源决定可信度，型号匹配只作提示。
  // 器件页面/立创手册页挂出来的 PDF 就是该器件的手册——多型号、多封装常共用一份，
  // 不能因为正文里没出现完整型号就判它不是（例：AC7006F 系列手册覆盖 AC7006F8）。
  let got = null;
  let sourceTrust = null;

  // 器件页面来源：不按型号否决，但必须"能被解析"（坏 PDF 直接换源）
  const sanity = async (p) => {
    try {
      const pr = await runEngine("probe", p, {});
      return pr.ok !== false;
    } catch {
      return false;
    }
  };

  const trusted = links.filter((l) => l.tier <= 4);
  if (trusted.length) {
    try {
      got = await fetchFirstAvailable(trusted, pdf, sanity);
      sourceTrust = got.tier <= 4 ? "device_page" : "web_search";
    } catch { /* 下载失败才继续找 */ }
  }

  // 兜底：Bing 搜到的立创手册页（tier 4，仍属器件页面）+ 厂商 PDF（tier 5，需校验）
  if (!got) {
    const web = await webSearchLinks(wantMpn);
    const extra = [];
    for (const pg of web.lcscPages) extra.push(...(await lcscDatasheetPagePdf(pg)));
    extra.push(...web.pdfs.map((url) => ({ url, tier: 5 })));
    extra.sort((a, b) => a.tier - b.tier);
    if (extra.length) {
      try {
        got = await fetchFirstAvailable(extra, pdf, verify); // 搜索来源：必须自证型号
        sourceTrust = got.tier <= 4 ? "device_page" : "web_search";
      } catch { /* 保持原结果 */ }
    }
  }
  if (!got) throw new Error("未找到可下载的 datasheet：" + (info?.mpn || ident) + "（详情页、立创手册页、网络搜索均失败）");
  const buf = await fs.readFile(pdf);

  // 型号匹配只做记录，不用于否决来源
  let mpnMatch = null;
  try {
    mpnMatch = await verify(pdf);
  } catch { /* 校验失败不影响结果 */ }
  const probe = await runEngine("probe", pdf, {});

  const meta = {
    ident, key, lcsc,
    mpn: info?.mpn ?? null,
    brand: info?.brand ?? null,
    package: info?.package ?? null,
    describe: info?.describe ?? null,
    category: classify({ mpn: info?.mpn, describe: info?.describe, library: info?.library }).category,
    source_url: got.url,
    source_tier: got.tier,
    source_trust: sourceTrust,
    mpn_verified: got.verified ?? mpnMatch,
    mpn_match: mpnMatch,
    mpn_basis: "来源优先：器件页面的手册直接采用；mpn_match 仅为提示，不代表手册归属错误",
    bytes: got.bytes,
    sha256: sha256(buf),
    pages: probe.pages,
    is_scanned: probe.is_scanned,
    pdf_title: probe.metadata?.title ?? null,
    fetched_at: new Date().toISOString(),
    pdf_path: pdf,
  };
  await writeMeta(key, meta);
  return { pdf, meta, reused: false };
}

/** 从参数表中挑出重点参数 */
export function pickKeyParams(blocks, category) {
  const pats = KEY_PARAMS[category] || KEY_PARAMS.default;
  const out = [];
  for (const b of blocks) {
    for (const r of b.rows) {
      const text = (r.raw || []).join(" ");
      if (!text.trim()) continue;
      if (pats.some((p) => p.test(text))) {
        out.push({
          name: text.slice(0, 90),
          min: r.min, typ: r.typ, max: r.max, value: r.value,
          unit: r.unit, cond: r.cond, page: b.page, section: b.section,
        });
      }
    }
  }
  if (!out.length) {
    // 品类关键词一个都没命中时，退回"前 20 行"避免工具返回空
    for (const b of blocks) {
      for (const r of b.rows) {
        const text = (r.raw || []).join(" ");
        if (!text.trim()) continue;
        out.push({ name: text.slice(0, 90), min: r.min, typ: r.typ, max: r.max, value: r.value, unit: r.unit, cond: r.cond, page: r.page, section: b.section });
        if (out.length >= 20) break;
      }
      if (out.length >= 20) break;
    }
  }
  return out.slice(0, 40);
}

export { classify, RENDER_DIR, runEngine };
