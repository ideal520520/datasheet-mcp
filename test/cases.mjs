/**
 * 三个可运行测试案例：电源芯片 / LDO / MOS + 阻容免查。
 * 输出：cache/reports/<case>.md
 */
import fs from "node:fs/promises";
import { ensurePdf, pickKeyParams, runEngine } from "../src/core.mjs";
import { planBom } from "../src/policy.mjs";

const CASES = [
  { id: "case1_ic_power", mpn: "TPS5430", note: "3A 降压转换器：引脚/绝对最大值/典型应用" },
  { id: "case2_ldo", mpn: "TLV70233", note: "LDO：压差、静态电流、封装引脚" },
  { id: "case3_mos", mpn: "AO3400", note: "N-MOS：Vds/Id/Rds(on)/Vgs(th)" },
  { id: "case4_mcu_crosspage", mpn: "STM32F103C8T6", package: "LQFP48", note: "116 页手册：引脚表跨页合并 + 多封装列选择" },
];

await fs.mkdir("cache/reports", { recursive: true });
const summary = [];

for (const c of CASES) {
  const t0 = Date.now();
  const lines = ["# " + c.id + " · " + c.mpn, "", "> " + c.note, ""];
  try {
    const { pdf, meta, reused } = await ensurePdf(c.mpn);
    lines.push("## 取文", "",
      "| 项 | 值 |", "|---|---|",
      "| 立创编号 | " + meta.lcsc + " |",
      "| 品牌 | " + (meta.brand || "-") + " |",
      "| 封装 | " + (meta.package || "-") + " |",
      "| 页数 | " + meta.pages + " |",
      "| 文字层 | " + (meta.is_scanned ? "扫描件" : "可解析") + " |",
      "| 来源 | " + meta.source_url + " |",
      "| SHA256 | " + meta.sha256.slice(0, 16) + "… |",
      "| 复用缓存 | " + (reused ? "是" : "否") + " |", "");

    const pin = await runEngine("pinout", pdf, { out_dir: "cache/render", package: c.package || "" });
    lines.push("## 引脚定义", "");
    if (pin.ok && pin.fallback) {
      lines.push("无独立引脚表，已渲染 p" + pin.page + "：" + (pin.rendered || "-"), "", "---", (pin.text || "").slice(0, 400), "---");
    } else if (pin.ok && pin.pins?.length) {
      lines.push("| 引脚号 | 名称 | 类型 | 说明 | 页码 |", "|---|---|---|---|---|");
      for (const p of pin.pins) lines.push(`| ${p.pin || "-"} | ${p.name} | ${p.type || ""} | ${(p.desc || "").slice(0, 60)} | ${p.page} |`);
    } else {
      lines.push("解析失败：" + (pin.error || "no pins") + "；渲染图：" + (pin.rendered || "-"));
    }
    lines.push("");

    const par = await runEngine("params", pdf, {});
    const key = par.ok ? pickKeyParams(par.parameter_sections, meta.category) : [];
    lines.push("## 重点参数", "");
    if (key.length) {
      lines.push("| 参数 | min | typ | max | 单位 | 条件 | 页码 |", "|---|---|---|---|---|---|---|");
      for (const k of key.slice(0, 15)) lines.push(`| ${k.name.slice(0, 55)} | ${k.min} | ${k.typ} | ${k.max} | ${k.unit} | ${(k.cond || "").slice(0, 30)} | ${k.page} |`);
    } else lines.push("（未匹配到重点参数）");
    lines.push("");

    const app = await runEngine("app", pdf, { out_dir: "cache/render" });
    lines.push("## 典型应用", "");
    lines.push(app.ok
      ? (app.fallback
        ? "无典型应用章节，已返回特性页 p" + app.page + "，渲染图 " + (app.images?.length || 0) + " 张"
        : "章节：" + app.section + "（第 " + app.pages.join("-") + " 页），渲染图：" + (app.images?.length || 0) + " 张")
      : "未找到：" + app.error);
    if (app.ok) lines.push("", "```", (app.text || "").slice(0, 600), "```");
    lines.push("", "---", "", "耗时 " + ((Date.now() - t0) / 1000).toFixed(1) + "s");
    summary.push({ id: c.id, mpn: c.mpn, ok: true, pins: pin.pins?.length || 0, key: key.length, ms: Date.now() - t0 });
  } catch (e) {
    lines.push("## 失败", "", e.message);
    summary.push({ id: c.id, mpn: c.mpn, ok: false, error: e.message });
  }
  await fs.writeFile("cache/reports/" + c.id + ".md", lines.join("\n"), "utf8");
  console.log("[case]", c.id, c.mpn, summary.at(-1).ok ? "OK" : "FAIL");
}

const plan = planBom([
  { mpn: "TPS5430", qty: 1, ref: "U1" },
  { mpn: "AO3400", qty: 4, ref: "Q1-Q4" },
  { mpn: "100nF", qty: 20, describe: "Capacitor" },
  { mpn: "10k", qty: 8, describe: "Resistor" },
  { mpn: "10uF", qty: 6, describe: "Capacitor", needs: ["ESR"] },
]);
await fs.writeFile("cache/reports/case4_bom_plan.md",
  "# case4 · BOM 核查计划\n\n\`\`\`json\n" + JSON.stringify(plan, null, 2) + "\n\`\`\`\n", "utf8");
console.log("[plan]", plan.to_fetch, "fetch /", plan.to_skip, "skip");
console.log(JSON.stringify(summary, null, 1));
