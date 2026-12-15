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
