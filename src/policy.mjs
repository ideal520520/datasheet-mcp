/**
 * 查不查 datasheet 的判定规则。
 * 原则：只有"参数会影响原理图正确性"的器件才必须取证；通用阻容默认免查，除非提出 ESR/漏电等要求。
 */
import { normKey } from "./cache.mjs";

/** 品类识别：优先用 JLC 的 describe/library 字段，其次用型号特征 */
export function classify(item = {}) {
  const d = String(item.describe || "").toLowerCase();
  const lib = String(item.library || "").toLowerCase();
  const mpn = String(item.mpn || "").toUpperCase();

  if (/amplifier|op-?amp|comparator|运放/.test(d)) return { category: "ic_analog", simple: false };
  if (/ldo|regulator|converter|buck|boost|dc-dc|charger|pmic|输出电流|输出电压|纹波抑制|压降/.test(d)) return { category: "ic_power", simple: false };
  if (/mosfet|transistor|bjt|igbt|沟道|漏源|导通电阻/.test(d)) return { category: "discrete", simple: false };
  if (/cpu内核|主频|单片机|微控制器|flash容量/.test(d)) return { category: "ic_mcu", simple: false };
  if (/tvs|esd|zener|diode/.test(d)) return { category: "protection", simple: false };
  if (/connector|header|socket|usb|terminal/.test(d)) return { category: "connector", simple: false };
  if (/crystal|oscillator|resonator/.test(d)) return { category: "crystal", simple: false };
  if (/mcu|microcontroller|soc|module/.test(d)) return { category: "ic_mcu", simple: false };

  if (/^resistor|^res|电阻/.test(d) || /^RES_/.test(mpn)) return { category: "r", simple: true };
  if (/^capacitor|^cap|电容/.test(d) || /^CAP_/.test(mpn)) return { category: "c", simple: true };
  if (/^inductor|^ind|电感/.test(d) || /^IND_/.test(mpn)) return { category: "l", simple: true };
  if (/ferrite|bead|磁珠/.test(d)) return { category: "fb", simple: true };
  // 无描述时按型号前缀粗判（仅用于决定"要不要查"，不参与选型结论）
  if (!d) {
    const PREFIX = [
      [/^(TPS|MP\d|SY\d|XL\d|RT\d|MT\d|SGM\d)/, "ic_power"],
      [/^(TLV|OPA|LMV|MCP6|INA|AD[0-9])/, "ic_analog"],
      [/^(STM32|ESP|GD32|AT32|CH32|RP2040|NRF)/, "ic_mcu"],
      [/^(AO|SI[0-9]|IRF|FD[0-9]|DMG|NCE|BSS|2N)/, "discrete"],
    ];
    for (const [re, cat] of PREFIX) if (re.test(mpn)) return { category: cat, simple: false, inferred: true };
  }
  return { category: "unknown", simple: false };
}

/** 高档需求：即使通用阻容也要查手册 */
const NEED_KEYWORDS = ["esr", "leakage", "漏电", "esl", "q值", "q value", "ripple", "纹波", "tc", "温漂"];

export function shouldFetch(item = {}) {
  const { category, simple } = classify(item);
  const needs = (item.needs || []).map((s) => String(s).toLowerCase());
  const hitNeed = needs.find((n) => NEED_KEYWORDS.some((k) => n.includes(k)));
  if (hitNeed) {
    return { fetch: true, reason: "需求指定了需要核查的参数：" + hitNeed };
  }
  if (simple) {
    return { fetch: false, reason: "通用阻容感，基础参数（容值/阻值/耐压/精度/封装）用库内数据即可；如需 ESR/漏电等再显式传 needs" };
  }
  return { fetch: true, reason: "该器件参数直接影响原理图正确性或选型可行性，必须取证" };
}

/**
 * BOM 覆盖计划：同型号多颗只查一次；简单器件免查；其余必须取证。
 * @param {Array<{mpn:string, qty?:number, needs?:string[], describe?:string}>} bom
 */
export function planBom(bom = []) {
  const groups = new Map();
  for (const item of bom) {
    const key = normKey(item.mpn);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, { key, mpn: item.mpn, qty: 0, refs: [], item });
    const g = groups.get(key);
    g.qty += item.qty ?? 1;
    if (item.ref) g.refs.push(item.ref);
  }
  const result = [];
  for (const g of groups.values()) {
    const decision = shouldFetch(g.item);
    result.push({
      mpn: g.mpn,
      key: g.key,
      qty: g.qty,
      refs: g.refs,
      category: classify(g.item).category,
      action: decision.fetch ? "fetch" : "skip",
      reason: decision.reason,
      dedup: g.qty > 1 ? "同型号 " + g.qty + " 颗只查一次" : "",
    });
  }
  return {
    total_items: bom.length,
    unique_mpn: result.length,
    to_fetch: result.filter((r) => r.action === "fetch").length,
    to_skip: result.filter((r) => r.action === "skip").length,
    items: result,
  };
}
