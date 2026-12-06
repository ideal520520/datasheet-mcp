#!/usr/bin/env node
/**
 * datasheet-mcp：给 AI 提供"查得到、读得准、可核验"的器件手册能力。
 *
 * 设计要点：
 * 1. 检索走 JLCPCB 元件库，取文走详情页解析出的 PDF 直链（厂商 > LCSC > 立创）；
 * 2. 同一型号只下载一次，缓存带 SHA256 与来源 URL；
 * 3. 阅读只取章节级内容，并返回页码供引用；
 * 4. ds_quote 反查引文是否真在 PDF 里，用来证明"确实读过"。
 * 5. 所有工具错误都以 isError 返回，不让异常穿透到协议层。
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { searchJlc, easyedaPartInfo } from "./sources.mjs";
import { ensurePdf, pickKeyParams, runEngine, RENDER_DIR } from "./core.mjs";
import { planBom } from "./policy.mjs";
import { normKey } from "./cache.mjs";

/**
 * BOM 补全：缺 describe 的项去库里查一次（先 JLC 定位 C 编号，再读 EasyEDA 库的结构化描述）。
 * 最多补 8 项、3 并发，避免拖慢；任何失败都保持原样。
 */
async function enrichBom(items, maxItems = 8) {
  const need = items.filter((i) => !i.describe).slice(0, maxItems);
  if (!need.length) return items;
  const found = new Map();
  const queue = [...need];
  const worker = async () => {
    while (queue.length) {
      const it = queue.shift();
      try {
        const res = await searchJlc(it.mpn, 3);
        const best = res.items.find((x) => normKey(x.mpn) === normKey(it.mpn)) || res.items[0];
        if (!best) continue;
        const info = await easyedaPartInfo(best.lcsc);
        found.set(it.mpn, {
          describe: info?.description || best.describe || "",
          lcsc: best.lcsc,
          package: best.package,
        });
      } catch { /* 忽略单个失败 */ }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return items.map((it) => (found.has(it.mpn) ? { ...it, ...found.get(it.mpn) } : it));
}

const VERSION = "0.3.5";
const server = new McpServer({ name: "datasheet-mcp", version: VERSION });

const txt = (obj) => ({ content: [{ type: "text", text: JSON.stringify(obj, null, 2) }] });

/** 统一错误包装：工具异常转为结构化 MCP 错误，避免客户端直接断连 */
const safe = (fn) => async (args) => {
  try {
    return await fn(args);
  } catch (e) {
    return {
      isError: true,
      content: [{ type: "text", text: "ERROR: " + (e?.message || String(e)) }],
    };
  }
};

server.tool(
  "ds_search",
  "按型号/关键词检索元件库，返回立创 C 编号、封装、库存、单价。用于选型初筛。",
  { query: z.string(), limit: z.number().int().min(1).max(30).optional() },
  safe(async ({ query, limit }) => txt(await searchJlc(query, limit ?? 10))),
);

server.tool(
  "ds_part_info",
  "从 EasyEDA 专业版器件库读取结构化信息（参数描述/厂商/封装/符号）。需要 EDA 与 daemon 运行；失败返回 available=false。",
  { ident: z.string() },
  safe(async ({ ident }) => {
    const info = await easyedaPartInfo(ident);
    if (!info) return txt({ available: false, reason: "EasyEDA 未连接或该器件不在库中", ident });
    return txt({ available: true, ...info });
  }),
);

server.tool(
  "ds_fetch",
  "下载指定器件的数据手册并记录来源、SHA256、页码；同一型号只下一次。ident 可为 C 编号或型号；立创没挂手册时可用 url 直接指定厂商 PDF。",
  { ident: z.string(), force: z.boolean().optional(), url: z.string().optional() },
  safe(async ({ ident, force, url }) => {
    const { meta, reused } = await ensurePdf(ident, { force: !!force, url });
    return txt({ reused, ...meta });
  }),
);

server.tool(
  "ds_outline",
  "返回手册章节树与页码。先看目录再决定读哪节，避免整本塞进上下文。",
  { ident: z.string() },
  safe(async ({ ident }) => {
    const { pdf, meta } = await ensurePdf(ident);
    const r = await runEngine("outline", pdf, {});
    return txt({ lcsc: meta.lcsc, ...r });
  }),
);

server.tool(
  "ds_pinout",
  "抽取引脚定义表（脚号/名称/类型/描述/页码），跨页表自动合并，多封装器件可用 package 指定列。",
  { ident: z.string(), package: z.string().optional(), limit: z.number().int().min(1).max(600).optional() },
  safe(async ({ ident, package: pkg, limit }) => {
    const { pdf, meta } = await ensurePdf(ident);
    const r = await runEngine("pinout", pdf, {
      out_dir: RENDER_DIR,
      package: pkg || meta.package || "",
      limit: limit ?? 200,
    });
    return txt({ lcsc: meta.lcsc, ...r });
  }),
);

server.tool(
  "ds_keyparams",
  "抽取重点参数（按品类自动筛选：输入范围/输出能力/压差/耐压/结电容/热阻等），带 min/typ/max、条件与页码。",
  { ident: z.string(), category: z.string().optional() },
  safe(async ({ ident, category }) => {
    const { pdf, meta } = await ensurePdf(ident);
    const r = await runEngine("params", pdf, {});
    if (!r.ok) return txt(r);
    const cat = category || meta.category || "unknown";
    return txt({
      lcsc: meta.lcsc,
      category: cat,
      key_params: pickKeyParams(r.parameter_sections, cat),
      sections: r.parameter_sections.map((b) => ({ section: b.section, pages: b.pages, rows: b.rows.length })),
      total_rows: r.total_rows,
    });
  }),
);

server.tool(
  "ds_section",
  "读取任意章节全文（按 key 或标题片段，如 key=layout / title=Package）。用于引脚、参数、典型应用之外的补充内容。",
  { ident: z.string(), key: z.string().optional(), title: z.string().optional(), max_chars: z.number().int().optional() },
  safe(async ({ ident, key, title, max_chars }) => {
    const { pdf, meta } = await ensurePdf(ident);
    const r = await runEngine("section", pdf, { key, title, max_chars: max_chars ?? 6000 });
    return txt({ lcsc: meta.lcsc, ...r });
  }),
);

server.tool(
  "ds_app",
  "取 Typical Application 章节文本与页面渲染图（图片路径可直接给多模态模型看）。仅作参考，元件值必须重算。",
  { ident: z.string() },
  safe(async ({ ident }) => {
    const { pdf, meta } = await ensurePdf(ident);
    const r = await runEngine("app", pdf, { out_dir: RENDER_DIR });
    return txt({ lcsc: meta.lcsc, ...r });
  }),
);

server.tool(
  "ds_ocr",
  "对扫描件页面做 OCR（依赖 tesseract；安装脚本 scripts/setup-ocr.ps1）。table=true 时按词坐标近似重建表格；已有文字层的页默认直接用文字层。",
  { ident: z.string(), page: z.number().int().optional(), pages: z.number().int().optional(), force: z.boolean().optional(), table: z.boolean().optional(), max_chars: z.number().int().optional() },
  safe(async ({ ident, page, pages, force, table, max_chars }) => {
    const { pdf, meta } = await ensurePdf(ident);
    const r = await runEngine("ocr", pdf, { page, pages, force: !!force, table: !!table, max_chars: max_chars ?? 4000 });
    return txt({ lcsc: meta.lcsc, ...r });
  }),
);

server.tool(
  "ds_quote",
  "校验一段原文是否真的出现在手册指定页。返回 found/page/context，用于证明参数有出处。",
  { ident: z.string(), text: z.string(), page: z.number().int().optional() },
  safe(async ({ ident, text, page }) => {
    const { pdf, meta } = await ensurePdf(ident);
    const r = await runEngine("quote", pdf, { text, page });
    return txt({ lcsc: meta.lcsc, ...r });
  }),
);

server.tool(
  "ds_plan",
  "规划 BOM 的手册核查覆盖：同型号多颗只查一次；缺描述的项会自动去库中补全品类；通用阻容感默认免查；其余必须取证。",
  {
    items: z.array(z.object({
      mpn: z.string(),
      qty: z.number().optional(),
      ref: z.string().optional(),
      describe: z.string().optional(),
      needs: z.array(z.string()).optional(),
    })),
  },
  safe(async ({ items }) => {
    const enriched = await enrichBom(items);
    const plan = planBom(enriched);
    plan.enriched = enriched.filter((i) => i.lcsc).length;
    return txt(plan);
  }),
);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error("[datasheet-mcp] v" + VERSION + " ready");
