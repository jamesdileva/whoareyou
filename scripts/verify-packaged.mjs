/**
 * Verifies the PACKAGED app actually renders (regression guard for the
 * Sprint 10 blank-page bug). Usage:
 *   1. Launch the exe with remote debugging:
 *      & "release\win-unpacked\Data Mirror.exe" --remote-debugging-port=9333
 *   2. node scripts/verify-packaged.mjs [port] [screenshotPath]
 * Connects over CDP, reads the rendered DOM text, and saves a screenshot.
 * Exits non-zero if the page looks blank (no app text in #root).
 */
import { writeFileSync } from "node:fs";

const port = process.argv[2] ?? "9333";
const outPath = process.argv[3] ?? "docs/images/app-exe.png";

async function waitForTarget() {
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (page) return page;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`No CDP page target on port ${port} (is the exe running with --remote-debugging-port?)`);
}

const page = await waitForTarget();
console.log("target:", page.url);
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener("open", resolve, { once: true });
  ws.addEventListener("error", reject, { once: true });
});

let msgId = 0;
const pending = new Map();
ws.addEventListener("message", (event) => {
  const msg = JSON.parse(String(event.data));
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
});

function send(method, params = {}) {
  const id = ++msgId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve) => pending.set(id, resolve));
}

await send("Page.enable");
await new Promise((r) => setTimeout(r, 2500)); // let React render
const evaluated = await send("Runtime.evaluate", {
  expression: `document.querySelector('#root')?.innerText?.slice(0, 400) ?? '(no #root text)'`,
  returnByValue: true,
});
const text = evaluated.result?.result?.value ?? "(evaluate failed)";
console.log("--- rendered #root text (first 400 chars) ---");
console.log(text);
console.log("--------------------------------------------");

const shot = await send("Page.captureScreenshot", { format: "png" });
if (shot.result?.data) {
  writeFileSync(outPath, Buffer.from(shot.result.data, "base64"));
  console.log("screenshot written:", outPath);
}
ws.close();

if (!text.includes("Data Mirror") || !text.includes("Get your data")) {
  console.error("FAIL: packaged app appears blank (expected app text in #root)");
  process.exit(1);
}
console.log("PASS: packaged app renders");
