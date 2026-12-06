/** 调用 Python 解析引擎（PyMuPDF），返回结构化 JSON。 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ENGINE = fileURLToPath(new URL("./pdf/py/pdf_engine.py", import.meta.url));
const PYTHON = process.env.DS_PYTHON || "python";

export function runEngine(cmd, pdfPath, args = {}) {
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
      try {
        resolve(JSON.parse(text));
      } catch (e) {
        reject(new Error("engine bad JSON: " + text.slice(0, 300)));
      }
    });
  });
}
