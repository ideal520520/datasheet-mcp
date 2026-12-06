/** 用原始 JSON-RPC 走一遍 MCP 握手 + 工具调用，验证 stdio 服务可用。 */
import { spawn } from "node:child_process";

const child = spawn(process.execPath, ["src/server.mjs"], { cwd: process.cwd(), stdio: ["pipe", "pipe", "pipe"] });
let buf = "";
const pending = new Map();
let stderr = "";
child.stderr.on("data", (d) => (stderr += d.toString()));

child.stdout.on("data", (d) => {
  buf += d.toString("utf8");
  let idx;
  while ((idx = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (!line) continue;
    try {
      const msg = JSON.parse(line);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      }
    } catch { /* 非 JSON 行忽略 */ }
  }
});

function send(id, method, params) {
  return new Promise((resolve) => {
    pending.set(id, resolve);
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });
}

const init = await send(1, "initialize", {
  protocolVersion: "2024-11-05",
  capabilities: {},
  clientInfo: { name: "smoke", version: "1.0" },
});
console.log("[init]", init.result?.serverInfo?.name, init.result?.serverInfo?.version);
child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

const list = await send(2, "tools/list", {});
console.log("[tools]", (list.result?.tools || []).map((t) => t.name).join(", "));

const call = await send(3, "tools/call", { name: "ds_plan", arguments: { items: [{ mpn: "STM32F103C8T6", qty: 1 }, { mpn: "100nF", qty: 10, describe: "Capacitor" }] } });
const text = call.result?.content?.[0]?.text || "";
console.log("[ds_plan]", text.slice(0, 260).replace(/\n/g, " "));

child.kill();
setTimeout(() => process.exit(0), 300);
