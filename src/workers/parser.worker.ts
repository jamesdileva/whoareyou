import {
  ArchiveCancelledError,
  isZipFile,
  readTextFile,
  unzipTextEntries,
} from "../lib/archive";
import { parseGoogleTakeout } from "../lib/adapters/google";
import { parseMeta } from "../lib/adapters/meta";
import {
  parseAmazon,
  parseApple,
  parseNetflix,
  parseSpotify,
  parseTikTok,
  parseX,
} from "../lib/adapters/extra";
import type { GenericParseResult } from "../lib/adapters/shared";
import { mergeSignalStreams, type CombinedParseResult, type NamedStream } from "../lib/normalize";

/**
 * Parser worker (Sprint 3): all archive handling happens here — untrusted
 * file content never touches the UI thread, and nothing leaves the device.
 *
 * Protocol:
 *  → {type:"ping"}
 *  → {type:"parse", id, files: File[], sourceMode: "auto"|"google_takeout"|"meta"}
 *  → {type:"cancel", id}
 *  ← {type:"pong"} | {type:"progress", id, message}
 *    | {type:"result", id, result: CombinedParseResult}
 *    | {type:"cancelled", id} | {type:"error", id?, message}
 */

export type SourceMode =
  | "auto"
  | "google_takeout"
  | "meta"
  | "tiktok"
  | "x"
  | "spotify"
  | "netflix"
  | "amazon"
  | "apple";

const EXTRA_PARSERS: { id: string; markers: string[]; parse: (e: Record<string, string>) => GenericParseResult }[] = [
  { id: "tiktok", markers: ["user_data", "tiktok"], parse: parseTikTok },
  { id: "x", markers: ["tweet.js", "like.js", "ytd.", "twitter"], parse: parseX },
  { id: "spotify", markers: ["spotify", "streaming"], parse: parseSpotify },
  { id: "netflix", markers: ["netflix", "viewingactivity"], parse: parseNetflix },
  { id: "amazon", markers: ["amazon", "order"], parse: parseAmazon },
  { id: "apple", markers: ["apple"], parse: parseApple },
];

type WorkerRequest =
  | { type: "ping" }
  | { type: "parse"; id: number; files: File[]; sourceMode: SourceMode }
  | { type: "cancel"; id: number };

type WorkerResponse =
  | { type: "pong" }
  | { type: "progress"; id: number; message: string }
  | { type: "result"; id: number; result: CombinedParseResult }
  | { type: "cancelled"; id: number }
  | { type: "error"; id?: number; message: string };

const ctx = self as unknown as {
  addEventListener: (
    type: "message",
    listener: (e: MessageEvent<WorkerRequest>) => void,
  ) => void;
  postMessage: (message: WorkerResponse) => void;
};

const GOOGLE_MARKERS = [
  "myactivity",
  "takeout-",
  "searchhistory",
  "watchhistory",
  "watch-history",
  "location history",
  "chrome.json",
];
const META_MARKERS = [
  "ads_and_businesses",
  "ad_interests",
  "your_topics",
  "about_you",
  "videos_watched",
  "likes_and_reactions",
];

let activeId: number | null = null;
let cancelled = false;

ctx.addEventListener("message", (event) => {
  const data = event.data;
  if (!data) return;
  if (data.type === "ping") {
    ctx.postMessage({ type: "pong" });
  } else if (data.type === "cancel") {
    if (data.id === activeId) cancelled = true;
  } else if (data.type === "parse") {
    void runParse(data.id, data.files, data.sourceMode);
  }
});

async function runParse(id: number, files: File[], sourceMode: SourceMode): Promise<void> {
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
          onEntry: () => {
            entryCount++;
            if (entryCount % 500 === 0) progress(`…${entryCount} entries`);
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
          "No readable text entries found. Drop the .zip part(s) from Google Takeout or Meta's Download Your Information (Sprint 1 wizard has the steps), or the unzipped folder's files.",
      });
      return;
    }

    const joined = Object.keys(entries).join("\n").toLowerCase();
    const looksGoogle = GOOGLE_MARKERS.some((m) => joined.includes(m));
    const looksMeta = META_MARKERS.some((m) => joined.includes(m));
    const runGoogle = sourceMode === "google_takeout" || (sourceMode === "auto" && looksGoogle);
    const runMeta = sourceMode === "meta" || (sourceMode === "auto" && looksMeta);
    const extra: Partial<Record<string, GenericParseResult>> = {};
    for (const def of EXTRA_PARSERS) {
      if (sourceMode === def.id || (sourceMode === "auto" && def.markers.some((m) => joined.includes(m)))) {
        extra[def.id] = def.parse(entries);
      }
    }

    if (!runGoogle && !runMeta && Object.keys(extra).length === 0) {
      ctx.postMessage({
        type: "error",
        id,
        message:
          "Couldn't tell which export this is. Pick the source explicitly above and try again.",
      });
      return;
    }

    progress("Parsing activity files…");
    const google = runGoogle ? parseGoogleTakeout(entries) : null;
    const meta = runMeta ? parseMeta(entries) : null;

    const streams: NamedStream[] = [];
    if (google) streams.push({ source: "google_takeout", signals: google.signals });
    if (meta) streams.push({ source: "meta", signals: meta.signals });
    for (const [id, parsed] of Object.entries(extra)) {
      if (parsed) streams.push({ source: id, signals: parsed.signals });
    }
    const merged = mergeSignalStreams(streams);

    ctx.postMessage({ type: "result", id, result: { google, meta, extra, merged } });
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
