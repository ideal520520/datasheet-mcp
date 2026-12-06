/** 本地缓存：以归一化 MPN 为键，同一型号只下载/解析一次。 */
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const CACHE_ROOT = fileURLToPath(new URL("../cache/", import.meta.url));
export const PDF_DIR = path.join(CACHE_ROOT, "pdfs");
export const META_DIR = path.join(CACHE_ROOT, "meta");
export const RENDER_DIR = path.join(CACHE_ROOT, "render");

/** 归一化型号：大写、去分隔符，用于跨写法命中同一料 */
export function normKey(s) {
  return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function pdfPath(key) {
  return path.join(PDF_DIR, key + ".pdf");
}

export function metaPath(key) {
  return path.join(META_DIR, key + ".json");
}

export async function readMeta(key) {
  try {
    return JSON.parse(await fs.readFile(metaPath(key), "utf8"));
  } catch {
    return null;
  }
}

export async function writeMeta(key, meta) {
  await fs.mkdir(META_DIR, { recursive: true });
  await fs.writeFile(metaPath(key), JSON.stringify(meta, null, 2), "utf8");
}

export function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

export async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}
