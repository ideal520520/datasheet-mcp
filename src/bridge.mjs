/** 调用 Python 解析引擎（PyMuPDF），带结果缓存，避免重复解析同一份 PDF。 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ENGINE = fileURLToPath(new URL("./pdf/py/pdf_engine.py", import.meta.url));
const CACHE_DIR = fileURLToPath(new URL("../cache/engine/", import.meta.url));
const PYTHON = process.env.DS_PYTHON || "python";

/** 缓存键 = 文件路径 + 大小 + 修改时间 + 命令 + 参数；PDF 一变缓存自动失效 */
function cacheKey(cmd, pdfPath, args) {
  try {
    const st = fs.statSync(pdfPath);
    return crypto.createHash("sha1")
      .update([pdfPath, st.size, st.mtimeMs, cmd, JSON.stringify(args)].join("|"))
      .digest("hex");
  } catch {
    return null;
  }
}

export function runEngine(cmd, pdfPath, args = {}) {
  const key = cacheKey(cmd, pdfPath, args);
  if (key) {
    const file = path.join(CACHE_DIR, key + ".json");
    try {
      return Promise.resolve(JSON.parse(fs.readFileSync(file, "utf8")));
    } catch { /* 未缓存，继续解析 */ }
  }
  return new Promise((resolve, reject) => {
    const child = spawn(PYTHON, [ENGINE, cmd, pdfPath, JSON.stringify(args)], {
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
      windowsHide: true,
    });
    const out = [];
    const err = [];
    child.stdout.on("data", (d) => out.push(d));
    child.stderr.on("data", (d) => err.push(d));
    child.on("error", reject);
    child.on("close", (code) => {
      const text = Buffer.concat(out).toString("utf8").trim();
      if (!text) {
        return reject(new Error("engine empty output (code " + code + "): " + Buffer.concat(err).toString("utf8").slice(0, 300)));
      }
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        // PyMuPDF 的告警有时混进 stdout，截取最外层 JSON 再试一次
        const i = text.indexOf("{");
        const j = text.lastIndexOf("}");
        if (i >= 0 && j > i) {
          try { parsed = JSON.parse(text.slice(i, j + 1)); } catch { /* 仍失败 */ }
        }
      }
      if (!parsed) return reject(new Error("engine bad JSON: " + text.slice(0, 200)));
      if (key) {
        try {
          fs.mkdirSync(CACHE_DIR, { recursive: true });
          fs.writeFileSync(path.join(CACHE_DIR, key + ".json"), JSON.stringify(parsed), "utf8");
        } catch { /* 缓存写失败不影响结果 */ }
      }
      resolve(parsed);
    });
  });
}
