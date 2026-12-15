import type { GoogleParseResult } from "./adapters/google";

/** Main-thread client for the parser worker. */

export function createParserWorker(): Worker {
  return new Worker(new URL("../workers/parser.worker.ts", import.meta.url), {
    type: "module",
  });
}

/** Sprint 0 smoke test: resolves "pong" if the worker loads and replies. */
export function pingParserWorker(worker: Worker, timeoutMs = 5000): Promise<string> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Parser worker timed out")), timeoutMs);
    const onMessage = (event: MessageEvent<{ type?: string; message?: string }>) => {
      clearTimeout(timer);
      worker.removeEventListener("message", onMessage);
      if (event.data?.type === "pong") resolve("pong");
      else reject(new Error(event.data?.message ?? "Unexpected worker reply"));
    };
    worker.addEventListener("message", onMessage);
    worker.postMessage({ type: "ping" });
  });
}

export class ParseCancelledError extends Error {
  constructor() {
    super("Parsing cancelled");
    this.name = "ParseCancelledError";
  }
}

export interface ParseHandle {
  promise: Promise<GoogleParseResult>;
  cancel: () => void;
}

let nextId = 1;

/**
 * Parses a Google Takeout (zip parts and/or loose files) in a fresh worker.
 * Progress is reported via callback; cancel() asks the worker to stop and
 * terminates it as a backstop.
 */
export function parseGoogleInWorker(
  files: File[],
  onProgress?: (message: string) => void,
): ParseHandle {
  const worker = createParserWorker();
  const id = nextId++;
  let settled = false;
  let cancelTimer: number | undefined;
  let rejectPromise: ((err: Error) => void) | null = null;

  const promise = new Promise<GoogleParseResult>((resolve, reject) => {
    rejectPromise = reject;
    const finish = (settle: () => void) => {
      if (settled) return;
      settled = true;
      if (cancelTimer !== undefined) window.clearTimeout(cancelTimer);
      worker.removeEventListener("message", onMessage);
      worker.terminate();
      settle();
    };
    const onMessage = (event: MessageEvent<Record<string, unknown>>) => {
      const data = event.data;
      if (!data || data.id !== id) return;
      if (data.type === "progress") {
        onProgress?.(String(data.message ?? ""));
      } else if (data.type === "result") {
        finish(() => resolve(data.result as GoogleParseResult));
      } else if (data.type === "cancelled") {
        finish(() => reject(new ParseCancelledError()));
      } else if (data.type === "error") {
        finish(() => reject(new Error(String(data.message ?? "Parser error"))));
      }
    };
    worker.addEventListener("message", onMessage);
    worker.addEventListener("error", (e) =>
      finish(() => reject(new Error(e.message || "Parser worker error"))),
    );
    worker.postMessage({ type: "parse-google", id, files });
  });

  return {
    promise,
    cancel: () => {
      worker.postMessage({ type: "cancel", id });
      // Backstop: if the worker is stuck mid-entry, termination guarantees stop.
      cancelTimer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          worker.terminate();
          rejectPromise?.(new ParseCancelledError());
        }
      }, 1500);
    },
  };
}
