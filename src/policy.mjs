/**
 * 查不查 datasheet 的判定规则。
 * 原则：只有"参数会影响原理图正确性"的器件才必须取证；通用阻容默认免查，除非提出 ESR/漏电等要求。
 */
import { normKey } from "./cache.mjs";

/**
 * 品类识别：用立创描述里的"参数名"判断，而不是泛化的品类词。
 * 顺序很关键：先具体（LED/晶振/磁珠/连接器），再泛化（芯片/电源）。
 * 否则"负载电容"会把晶振判成电容，"直流电阻"会把磁珠判成电阻。
 */
export function classify(item = {}) {
  const d = String(item.describe || "").toLowerCase();
  const mpn = String(item.mpn || "").toUpperCase();

  if (/插针结构|间距[:：]|connector|header|socket|type-c|usb/.test(d)) return { category: "connector", simple: false };
  if (/电路结构|按钮形状|拨动|轻触|switch/.test(d)) return { category: "switch", simple: false };
  if (/晶振类型|频率稳定度|晶振|oscillator|resonator/.test(d)) return { category: "crystal", simple: false };
  if (/标称阻抗|直流电阻\(rdc\)|ferrite|bead|磁珠/.test(d)) return { category: "fb", simple: true };
  if (/测试点|test point/.test(d)) return { category: "testpoint", simple: true };
  if (/电感值|饱和电流|inductor/.test(d)) return { category: "l", simple: false };
  // 电阻必须在电容之前：电阻描述里也带"温度系数"，顺序错了会被判成电容
  if (/电阻类型|阻值[:：]/.test(d)) return { category: "r", simple: true };
  if (/容值|材质\(温度系数\)|x5r|x7r|c0g/.test(d)) return { category: "c", simple: true };
  if (/发光颜色|发光强度/.test(d)) return { category: "led", simple: false };
  if (/反向截止电压|钳位电压|esd/.test(d)) return { category: "protection", simple: false };
  if (/二极管配置|正向压降\(vf\)|反向耐压/.test(d)) return { category: "diode", simple: false };
  if (/漏源电压|导通电阻|沟道|mosfet|igbt/.test(d)) return { category: "discrete", simple: false };
  if (/麦克风|mems|灵敏度|信噪比/.test(d)) return { category: "sensor_mic", simple: false };
  if (/中心频点|驻波比|天线/.test(d)) return { category: "antenna", simple: false };
  if (/cpu|主频|dsp|flash|mcu|microcontroller|蓝牙|codec/.test(d)) return { category: "ic_mcu", simple: false };
  if (/功放|放大器|运放|amplifier|op-?amp|输出功率/.test(d)) return { category: "ic_analog", simple: false };
  if (/ldo|regulator|输出电流|纹波抑制|psrr|dc-dc|charger|pmic/.test(d)) return { category: "ic_power", simple: false };

  // 英文描述兜底（JLC 国际站、手写 BOM）
  if (/\b(resistor|res)\b/i.test(d)) return { category: "r", simple: true };
  if (/\b(capacitor|cap)\b/i.test(d)) return { category: "c", simple: true };
  if (/\b(inductor)\b/i.test(d)) return { category: "l", simple: false };
  if (/\b(ferrite|bead)\b/i.test(d)) return { category: "fb", simple: true };
  if (/\b(connector|header|socket)\b/i.test(d)) return { category: "connector", simple: false };
  if (/\b(mcu|microcontroller|soc|dsp)\b/i.test(d)) return { category: "ic_mcu", simple: false };
  if (/\b(ldo|regulator|converter|buck|boost|pmic)\b/i.test(d)) return { category: "ic_power", simple: false };
  if (/\b(op-?amp|amplifier|comparator)\b/i.test(d)) return { category: "ic_analog", simple: false };
  if (/\b(esd|tvs|diode)\b/i.test(d)) return { category: "protection", simple: false };
  if (/\b(mosfet|transistor|bjt)\b/i.test(d)) return { category: "discrete", simple: false };
  if (/\b(crystal|oscillator)\b/i.test(d)) return { category: "crystal", simple: false };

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
    return { fetch: false, reason: "通用阻容感/测试点，基础参数用库内数据即可；如需 ESR/漏电等再显式传 needs" };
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
