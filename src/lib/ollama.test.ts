import { describe, expect, it, vi } from "vitest";
import { detectOllama } from "./ollama";

describe("detectOllama", () => {
  it("reports available + model names on a healthy /api/tags", async () => {
    const fetchFn = vi.fn(async () =>
      new Response(JSON.stringify({ models: [{ name: "llama3.1" }, { name: "gemma2" }, {}] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    ) as unknown as typeof fetch;
    const status = await detectOllama("http://localhost:11434", 1000, fetchFn);
    expect(status.available).toBe(true);
    expect(status.models).toEqual(["llama3.1", "gemma2"]);
  });

  it("reports unavailable (without throwing) when Ollama is not running", async () => {
    const fetchFn = vi.fn(async () => {
      throw new Error("fetch failed");
    }) as unknown as typeof fetch;
    const status = await detectOllama("http://localhost:11434", 1000, fetchFn);
    expect(status.available).toBe(false);
    expect(status.models).toEqual([]);
    expect(status.error).toMatch(/fetch failed/);
  });

  it("reports HTTP errors as unavailable", async () => {
    const fetchFn = vi.fn(async () => new Response("nope", { status: 500 })) as unknown as typeof fetch;
    const status = await detectOllama("http://localhost:11434", 1000, fetchFn);
    expect(status.available).toBe(false);
    expect(status.error).toMatch(/500/);
  });
});
