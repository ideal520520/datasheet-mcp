/**
 * 器件检索与 datasheet 取文层。
 * 数据源优先级：厂商官网原链 > LCSC 托管 > 立创 atta > JLCPCB OSS。
 */
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const JLC_SEARCH = "https://jlcpcb.com/api/overseas-pcb-order/v1/shoppingCart/smtGood/selectSmtComponentList";
const JLC_DETAIL = "https://jlcpcb.com/partdetail/";

/** 厂商官网域名：命中即视为一手来源，优先级最高 */
const VENDOR_HOSTS = [
  "ti.com", "analog.com", "st.com", "microchip.com", "nexperia.com", "nxp.com",
  "infineon.com", "renesas.com", "onsemi.com", "diodes.com", "vishay.com",
  "murata.com", "tdk.com", "yageo.com", "samsung.com", "micron.com", "espressif.com",
];

export function isVendorUrl(u) {
  return VENDOR_HOSTS.some((h) => u.includes(h));
}

/** 按关键词检索 JLC 元器件库，返回标准化候选 */
export async function searchJlc(keyword, limit = 10) {
  const res = await fetch(JLC_SEARCH, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": UA, Referer: "https://jlcpcb.com/" },
    body: JSON.stringify({ keyword, currentPage: 1, pageSize: limit }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error("JLC search HTTP " + res.status);
  const json = await res.json();
  const page = json?.data?.componentPageInfo || {};
  const list = page.list || [];
  return {
    total: page.total ?? list.length,
    items: list.map((it) => ({
      lcsc: it.componentCode,
      mpn: it.componentModelEn,
      brand: it.componentBrandEn,
      package: it.componentSpecificationEn,
      stock: it.stockCount,
      price: it.componentPrices?.[0]?.productPrice ?? null,
      library: it.componentLibraryType,
      describe: it.describe,
    })),
  };
}

/** 抓取 JLCPCB 元件详情页，解析其中的 PDF 直链并按可信度排序 */
export async function detailPdfs(lcsc) {
  const res = await fetch(JLC_DETAIL + encodeURIComponent(lcsc), {
    headers: { "User-Agent": UA, Referer: "https://jlcpcb.com/" },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error("JLC detail HTTP " + res.status);
  const html = await res.text();
  const raw = [...html.matchAll(/https?:\/\/[^"'\s<>\\]+\.pdf/g)].map((m) => m[0]);
  const uniq = [...new Set(raw)].filter((u) => !/iso|cert|rohs|reach|halogen/i.test(u));
  const score = (u) => {
    if (isVendorUrl(u)) return 0;
    if (u.includes("datasheet.lcsc.com")) return 1;
    if (u.includes("atta.szlcsc.com")) return 2;
    if (u.includes("aliyuncs.com")) return 3;
    return 4;
  };
  return uniq.sort((a, b) => score(a) - score(b)).map((u) => ({ url: u, tier: score(u) }));
}

/** 下载 PDF 并校验魔数，返回字节数 */
export async function downloadPdf(url, dest, retries = 2) {
  await fs.mkdir(path.dirname(dest), { recursive: true });
  let lastErr = null;
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error("download HTTP " + res.status);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.subarray(0, 4).toString("latin1") !== "%PDF") {
        throw new Error("not a PDF (content-type=" + res.headers.get("content-type") + ")");
      }
      // 完整性检查：截断的 PDF 会让 MuPDF 报 "cannot find object in xref"，直接换源
      if (buf.length < 5000) throw new Error("suspiciously small PDF (" + buf.length + " bytes)");
      const tail = buf.subarray(Math.max(0, buf.length - 2048)).toString("latin1");
      if (!tail.includes("%%EOF")) throw new Error("truncated PDF (missing %%EOF)");
      await fs.writeFile(dest, buf);
      return buf.length;
    } catch (e) {
      lastErr = e;
      if (i < retries) await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw lastErr;
}

/**
 * 从 EasyEDA 专业版库里查器件信息（结构化参数描述、厂商、封装）。
 * 需要 EasyEDA 与 easyeda-agent daemon 在运行；失败时返回 null，不阻塞主流程。
 */
export async function easyedaPartInfo(lcsc) {
  if (!/^C\d{3,}$/i.test(String(lcsc))) return null;
  try {
    const { stdout } = await execFileAsync(
      process.env.EDA_CLI || "easyeda",
      ["lib", "by-lcsc", "--lcsc", String(lcsc)],
      { timeout: 12000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
    );
    const start = stdout.indexOf("{");
    const end = stdout.lastIndexOf("}");
    if (start < 0 || end < 0) return null;
    const json = JSON.parse(stdout.slice(start, end + 1));
    const c = json?.result?.components?.[0];
    if (!c) return null;
    return {
      lcsc: c.lcsc,
      mpn: c.manufacturerId || c.name,
      manufacturer: c.manufacturer,
      description: c.description,
      footprint: c.footprintName,
      symbol: c.symbolName,
      library: c.libraryUuid,
    };
  } catch {
    return null;
  }
}

/** LCSC 国际站商品页里托管的原始 PDF（国内可直连，作为厂商之外的兜底） */
export async function lcscDatasheetLinks(code) {
  try {
    const res = await fetch("https://www.lcsc.com/product-detail/" + encodeURIComponent(code) + ".html", {
      headers: { "User-Agent": UA },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const raw = [...html.matchAll(/https?:\/\/datasheet\.lcsc\.com\/datasheet\/pdf\/[^"'\s<>\\]+?\.pdf/g)].map((m) => m[0]);
    return [...new Set(raw)].slice(0, 3).map((url) => ({ url, tier: 1 }));
  } catch {
    return [];
  }
}

/**
 * 网络兜底：用 Bing 搜 "型号 datasheet"，同时抓厂商 PDF 直链和立创手册页。
 * 立创详情页常常不挂手册，但商城的 /datasheet/ 页会挂 atta PDF，搜索引擎能把这层找出来。
 */
export async function webSearchLinks(mpn) {
  try {
    const res = await fetch("https://www.bing.com/search?q=" + encodeURIComponent(mpn + " datasheet"), {
      headers: { "User-Agent": UA, "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8" },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return { pdfs: [], lcscPages: [] };
    const html = await res.text();
    const uniq = (arr) => [...new Set(arr || [])];
    const pdfs = uniq(html.match(/https?:\/\/[^"'\s<>]+?\.pdf/g)).filter((u) => !/iso|cert|rohs|reach/i.test(u));
    const lcscPages = uniq(html.match(/https?:\/\/item\.szlcsc\.com\/datasheet\/[^"'\s<>]+/g));
    return { pdfs: pdfs.slice(0, 5), lcscPages: lcscPages.slice(0, 3) };
  } catch {
    return { pdfs: [], lcscPages: [] };
  }
}

/** 抓立创商城的 datasheet 预览页，里面内嵌 atta.szlcsc.com 的原厂 PDF */
export async function lcscDatasheetPagePdf(pageUrl) {
  try {
    const res = await fetch(pageUrl, {
      headers: { "User-Agent": UA, Referer: "https://item.szlcsc.com/" },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const raw = [...new Set(html.match(/https?:\/\/atta\.szlcsc\.com\/[^"'\s<>]+?\.pdf/g) || [])];
    // tier 4：来自该器件自己的立创手册页，归属明确，属于"器件页面来源"
    return raw.slice(0, 2).map((url) => ({ url, tier: 4 }));
  } catch {
    return [];
  }
}

/**
 * 依次尝试候选链接：下载成功且通过 verify（型号一致性校验）的才算命中。
 * verify 失败时继续试下一个源，避免"下到别的型号的手册"。
 */
export async function fetchFirstAvailable(links, dest, verify) {
  const errors = [];
  let firstGood = null;
  for (const l of links) {
    try {
      const bytes = await downloadPdf(l.url, dest);
      if (!verify) return { url: l.url, tier: l.tier, bytes };
      const ok = await verify(dest);
      if (ok) return { url: l.url, tier: l.tier, bytes, verified: true };
      if (!firstGood) firstGood = { url: l.url, tier: l.tier, bytes, verified: false };
      errors.push(l.url + " -> 型号不匹配");
    } catch (e) {
      errors.push(l.url + " -> " + e.message);
    }
  }
  if (firstGood) return firstGood; // 全都不匹配时仍返回第一个可用的，并标记 verified=false
  throw new Error("all sources failed:\n" + errors.join("\n"));
}
