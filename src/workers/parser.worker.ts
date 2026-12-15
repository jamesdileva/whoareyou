import {
  ArchiveCancelledError,
  isZipFile,
  readTextFile,
  unzipTextEntries,
} from "../lib/archive";
import { parseGoogleTakeout, type GoogleParseResult } from "../lib/adapters/google";

/**
 * Parser worker (Sprint 2): all archive handling happens here — untrusted
 * file content never touches the UI thread, and nothing leaves the device.
 *
 * Protocol:
 *  → {type:"ping"}
 *  → {type:"parse-google", id, files: File[]}   (zip parts and/or loose files)
 *  → {type:"cancel", id}
 *  ← {type:"pong"} | {type:"progress", id, message}
 *    | {type:"result", id, result} | {type:"cancelled", id}
 *    | {type:"error", id?, message}
 */

type WorkerRequest =
  | { type: "ping" }
  | { type: "parse-google"; id: number; files: File[] }
  | { type: "cancel"; id: number };

type WorkerResponse =
  | { type: "pong" }
  | { type: "progress"; id: number; message: string }
  | { type: "result"; id: number; result: GoogleParseResult }
  | { type: "cancelled"; id: number }
  | { type: "error"; id?: number; message: string };

const ctx = self as unknown as {
  addEventListener: (
    type: "message",
    listener: (e: MessageEvent<WorkerRequest>) => void,
  ) => void;
  postMessage: (message: WorkerResponse) => void;
};

let activeId: number | null = null;
let cancelled = false;

ctx.addEventListener("message", (event) => {
  const data = event.data;
  if (!data) return;
  if (data.type === "ping") {
    ctx.postMessage({ type: "pong" });
  } else if (data.type === "cancel") {
    if (data.id === activeId) cancelled = true;
  } else if (data.type === "parse-google") {
    void runParse(data.id, data.files);
  }
});

async function runParse(id: number, files: File[]): Promise<void> {
  activeId = id;
  cancelled = false;
  const progress = (message: string) =>
    ctx.postMessage({ type: "progress", id, message });
  try {
    const entries: Record<string, string> = {};
    let entryCount = 0;
    for (let i = 0; i < files.length; i++) {
      if (cancelled) throw new ArchiveCancelledError();
      const file = files[i];
      progress(`Part ${i + 1}/${files.length}: ${file.name}`);
      if (isZipFile(file)) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const { entries: extracted } = await unzipTextEntries(bytes, {
          shouldCancel: () => cancelled,
          onEntry: (path) => {
            entryCount++;
            if (entryCount % 500 === 0) progress(`…${entryCount} entries`);
            void path;
          },
        });
        for (const e of extracted) entries[e.path] = e.text;
      } else {
        const single = await readTextFile(file);
        if (single) entries[single.path] = single.text;
        else progress(`Skipped ${file.name} (not a text export file)`);
      }
    }
    if (cancelled) throw new ArchiveCancelledError();
    if (Object.keys(entries).length === 0) {
      ctx.postMessage({
        type: "error",
        id,
        message:
          "No readable text entries found. Drop the .zip part(s) from Google Takeout (Sprint 1 wizard has the steps), or the unzipped Takeout folder's files.",
      });
      return;
    }
    progress("Parsing activity files…");
    const result = parseGoogleTakeout(entries);
    ctx.postMessage({ type: "result", id, result });
  } catch (err) {
    if (err instanceof ArchiveCancelledError) {
      ctx.postMessage({ type: "cancelled", id });
    } else {
      ctx.postMessage({
        type: "error",
        id,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  } finally {
    if (activeId === id) activeId = null;
  }
}
