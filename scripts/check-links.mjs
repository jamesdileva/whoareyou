/**
 * Provider link-rot check (`npm run check:links`).
 *
 * Reads official URLs from src/config/sources.ts (the single source of
 * truth) and tries a GET on each. Informational: several providers serve
 * 403s to bots, so a non-200 is a "verify manually" flag, not a hard fail.
 * Exit code is non-zero only on network errors (DNS/timeout), which are
 * the most likely sign of a moved/dead URL.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const configFiles = ["src/config/sources.ts", "src/config/disputes.ts", "src/config/optouts.ts", "src/config/deletionGuides.ts"];
const urls = [
  ...new Set(
    configFiles.flatMap((f) => {
      try {
        const text = readFileSync(join(root, f), "utf8");
        return [...text.matchAll(/https:\/\/[^\s"'`]+/g)].map((m) => m[0]);
      } catch {
        return [];
      }
    }),
  ),
];

let failures = 0;
for (const url of urls) {
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
      headers: { "user-agent": "data-mirror link check (github.com/jamesdileva/whoareyou)" },
    });
    const note = res.status >= 200 && res.status < 400 ? "ok" : "VERIFY MANUALLY (providers often 403 bots)";
    console.log(`${res.status} ${note}  ${url} -> ${res.url}`);
  } catch (err) {
    failures++;
    console.log(`FAIL (network)  ${url}  — ${err instanceof Error ? err.message : String(err)}`);
  }
}

console.log(`\nChecked ${urls.length} URL(s), ${failures} network failure(s).`);
process.exit(failures > 0 ? 1 : 0);
