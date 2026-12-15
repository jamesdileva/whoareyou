import { describe, expect, it, vi } from "vitest";
import { CloudProvider, OllamaProvider, ProviderError } from "./providers";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("OllamaProvider", () => {
  it("posts to /api/chat with json format and returns content", async () => {
    let seenUrl = "";
    let seenBody: Record<string, unknown> = {};
    const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
      seenUrl = String(url);
      seenBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return jsonResponse({ message: { role: "assistant", content: '{"ok":true}' } });
    }) as unknown as typeof fetch;

    const provider = new OllamaProvider({ model: "qwen2.5", fetchFn });
    const out = await provider.complete({ system: "sys", user: "usr" });
    expect(out).toBe('{"ok":true}');
    expect(seenUrl).toBe("http://localhost:11434/api/chat");
    expect(seenBody.model).toBe("qwen2.5");
    expect(seenBody.format).toBe("json");
    expect(seenBody.stream).toBe(false);
  });

  it("throws ProviderError on HTTP failure", async () => {
    const fetchFn = vi.fn(async () => new Response("boom", { status: 500 })) as unknown as typeof fetch;
    const provider = new OllamaProvider({ fetchFn });
    await expect(provider.complete({ system: "s", user: "u" })).rejects.toBeInstanceOf(ProviderError);
  });
});

describe("CloudProvider", () => {
  it("posts OpenAI-compatible chat completions with bearer auth", async () => {
    let seenUrl = "";
    let seenAuth = "";
    const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
      seenUrl = String(url);
      seenAuth = String((init?.headers as Record<string, string>)?.authorization ?? "");
      return jsonResponse({ choices: [{ message: { content: '{"done":1}' } }] });
    }) as unknown as typeof fetch;

    const provider = new CloudProvider({
      baseUrl: "https://api.example.com/v1/",
      apiKey: "sk-test",
      model: "example-model",
      fetchFn,
    });
    const out = await provider.complete({ system: "s", user: "u" });
    expect(out).toBe('{"done":1}');
    expect(seenUrl).toBe("https://api.example.com/v1/chat/completions");
    expect(seenAuth).toBe("Bearer sk-test");
  });

  it("refuses plain-http remote endpoints and missing config", () => {
    expect(() => new CloudProvider({ baseUrl: "http://api.example.com/v1", apiKey: "k", model: "m" }))
      .toThrow(/https/);
    expect(() => new CloudProvider({ baseUrl: "https://api.example.com/v1", apiKey: "", model: "m" }))
      .toThrow(/API key/);
    expect(() => new CloudProvider({ baseUrl: "https://api.example.com/v1", apiKey: "k", model: "" }))
      .toThrow(/model/);
  });
});
