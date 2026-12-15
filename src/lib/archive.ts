import { Unzip, UnzipInflate, UnzipPassThrough } from "fflate";

/**
 * Streaming zip extraction for untrusted archives (worker-side).
 * Entries are decompressed incrementally via fflate's Unzip + decoders
 * (verified: deflate/stored, per-entry final callback). Only text formats
 * the parsers need are decoded; everything else is skipped by name.
 * Guards: zip-slip paths, entry-count and per-entry size caps.
 * Note: the part archive itself is buffered (File.arrayBuffer) — parts are
 * ≤2 GB by Google's split defaults; per-entry data streams, but a single
 * giant JSON entry is still accumulated before JSON.parse (future work).
 */

export class ArchiveCancelledError extends Error {
  constructor() {
    super("Archive extraction cancelled");
    this.name = "ArchiveCancelledError";
  }
}

export interface ExtractedEntry {
  path: string;
  text: string;
}

export interface ExtractResult {
  entries: ExtractedEntry[];
  skipped: { path: string; reason: string }[];
}

export interface UnzipOptions {
  shouldCancel?: () => boolean;
  onEntry?: (path: string) => void;
}

const TEXT_ENTRY_RE = /\.(json|html?|txt|csv|tsv|js)$/i;
const MAX_ENTRIES = 100_000;
const MAX_ENTRY_BYTES = 64 * 1024 * 1024; // decoded, per entry
const SLICE_BYTES = 1024 * 1024;

export function isSafeEntryPath(path: string): boolean {
  if (path.startsWith("/") || path.startsWith("\\")) return false;
  if (/^[a-zA-Z]:/.test(path)) return false; // windows drive absolute
  return !path.split(/[\\/]/).includes("..");
}

export async function unzipTextEntries(
  data: Uint8Array,
  opts: UnzipOptions = {},
): Promise<ExtractResult> {
  const entries: ExtractedEntry[] = [];
  const skipped: ExtractResult["skipped"] = [];
  const pending: Promise<void>[] = [];

  const unzip = new Unzip(() => {});
  unzip.register(UnzipPassThrough); // stored (0)
  unzip.register(UnzipInflate); // deflate (8)

  unzip.onfile = (file) => {
    const path = file.name;
    if (path.endsWith("/")) return; // directory entry
    opts.onEntry?.(path);

    const safe = isSafeEntryPath(path);
    const isText = TEXT_ENTRY_RE.test(path);
    let keep = safe && isText;
    if (!safe) skipped.push({ path, reason: "unsafe path (zip-slip guard)" });
    else if (!isText) skipped.push({ path, reason: "non-text entry — not needed by parsers" });
    if (entries.length + skipped.length >= MAX_ENTRIES) {
      keep = false;
      skipped.push({ path, reason: "entry-count cap reached" });
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    let tooLarge = false;

    pending.push(
      new Promise<void>((resolve) => {
        file.ondata = (err, chunk, final) => {
          if (err) {
            skipped.push({ path, reason: `decompression error: ${err.message}` });
            resolve();
            return;
          }
          if (keep && !tooLarge) {
            totalBytes += chunk.length;
            if (totalBytes > MAX_ENTRY_BYTES) {
              tooLarge = true;
              keep = false;
              skipped.push({ path, reason: "entry exceeds 64 MB decoded cap" });
            } else {
              chunks.push(chunk);
            }
          }
          if (final) {
            if (keep) {
              const merged = new Uint8Array(totalBytes);
              let offset = 0;
              for (const c of chunks) {
                merged.set(c, offset);
                offset += c.length;
              }
              entries.push({ path, text: new TextDecoder().decode(merged) });
            }
            resolve();
          }
        };
        file.start();
      }),
    );
  };

  for (let offset = 0; offset < data.length; offset += SLICE_BYTES) {
    if (opts.shouldCancel?.()) throw new ArchiveCancelledError();
    const end = Math.min(offset + SLICE_BYTES, data.length);
    unzip.push(data.subarray(offset, end), false);
  }
  if (opts.shouldCancel?.()) throw new ArchiveCancelledError();
  unzip.push(new Uint8Array(0), true);
  await Promise.all(pending);

  return { entries, skipped };
}

/** Reads a non-zip text file directly (already-unzipped export folders). */
export async function readTextFile(file: File): Promise<ExtractedEntry | null> {
  if (!TEXT_ENTRY_RE.test(file.name)) return null;
  if (file.size > MAX_ENTRY_BYTES) return null;
  return { path: file.name, text: await file.text() };
}

export function isZipFile(file: File): boolean {
  return file.name.toLowerCase().endsWith(".zip");
}
