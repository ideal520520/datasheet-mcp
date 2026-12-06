/** 冒烟测试：检索 -> 下载 -> 引脚/参数/应用/引文校验 全链路。 */
import { searchJlc } from "../src/sources.mjs";
import { ensurePdf, pickKeyParams, runEngine, classify } from "../src/core.mjs";
import { planBom } from "../src/policy.mjs";

const MPN = process.argv[2] || "TPS5430";
const t0 = Date.now();

const found = await searchJlc(MPN, 3);
console.log("[search]", found.total, "hits");
for (const it of found.items) console.log("  ", it.lcsc, it.mpn, it.brand, it.package, it.stock, it.price);

const { pdf, meta, reused } = await ensurePdf(MPN);
console.log("[fetch]", meta.lcsc, meta.pages + "p", meta.is_scanned ? "SCANNED" : "text", "cached=" + reused, meta.source_url.slice(0, 70));

const pin = await runEngine("pinout", pdf, {});
console.log("[pinout]", pin.ok ? (pin.pins || []).map((p) => (p.pin || "-") + ":" + p.name).join(" ") : "FAIL " + pin.error);

const par = await runEngine("params", pdf, {});
const key = par.ok ? pickKeyParams(par.parameter_sections, meta.category) : [];
console.log("[params]", par.ok ? par.parameter_sections.length + " sections, " + key.length + " key params" : "FAIL");
for (const k of key.slice(0, 6)) console.log("   ", k.name.slice(0, 60), "|", k.min, k.typ, k.max, k.unit, "| p" + k.page);

const app = await runEngine("app", pdf, {});
console.log("[app]", app.ok ? app.section + " p" + app.pages.join("-") : "FAIL", app.images?.length || 0, "imgs");

const q = await runEngine("quote", pdf, { text: "绝对最大额定值" });
console.log("[quote]", JSON.stringify(q).slice(0, 160));

const plan = planBom([
  { mpn: MPN, qty: 2, ref: "U1,U2" },
  { mpn: "100nF", qty: 10, describe: "Capacitor" },
  { mpn: "10k", qty: 4, describe: "Resistor" },
]);
console.log("[plan]", plan.to_fetch, "fetch /", plan.to_skip, "skip");
for (const it of plan.items) console.log("   ", it.mpn, it.action, "-", it.reason.slice(0, 60));

console.log("[done]", ((Date.now() - t0) / 1000).toFixed(1) + "s");
