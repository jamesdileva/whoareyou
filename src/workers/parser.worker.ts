/**
 * Parser worker scaffold (Sprint 0).
 *
 * All archive decompression/parsing will happen in this worker (a trust
 * boundary: untrusted file content never runs on the UI thread).
 * Real adapters arrive in Sprints 2-3; for now it only answers `ping`
 * so the shell can prove the worker loads.
 */

type WorkerRequest =
  | { type: "ping" }
  | { type: "parse"; note: string };

type WorkerResponse =
  | { type: "pong" }
  | { type: "error"; message: string };

const ctx = self as unknown as {
  addEventListener: (type: "message", listener: (e: MessageEvent<WorkerRequest>) => void) => void;
  postMessage: (message: WorkerResponse) => void;
};

ctx.addEventListener("message", (event) => {
  const data = event.data;
  if (data?.type === "ping") {
    ctx.postMessage({ type: "pong" });
  } else if (data?.type === "parse") {
    ctx.postMessage({
      type: "error",
      message: "Parser not implemented yet — arrives in Sprint 2 (Google) and Sprint 3 (Meta).",
    });
  }
});
