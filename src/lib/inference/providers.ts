import { DEFAULT_OLLAMA_BASE } from "../ollama";

/**
 * LLM provider abstraction (Sprint 5).
 * - OllamaProvider: local model via Ollama's OpenAI-compatible-free chat API.
 * - CloudProvider: any OpenAI-compatible chat-completions endpoint with a
 *   user-supplied key (documented intent: zero-retention endpoints only —
 *   verify the endpoint's terms; the app cannot enforce another party's).
 * No vendor is hardcoded as "the" cloud; base URL + model + key are user config.
 */

export interface LlmRequest {
  system: string;
  user: string;
}

export interface LlmProvider {
  id: string;
  label: string;
  modelId: string;
  complete(req: LlmRequest): Promise<string>;
}

export class ProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderError";
  }
}

interface ProviderOpts {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

async function postJson(
  fetchFn: typeof fetch,
  url: string,
  body: unknown,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetchFn(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw new ProviderError(
      `Request to ${url} failed (${err instanceof Error ? err.message : String(err)})`,
    );
  }
  if (!res.ok) {
    const snippet = (await res.text().catch(() => "")).slice(0, 300);
    throw new ProviderError(`Provider returned HTTP ${res.status}: ${snippet}`);
  }
  return (await res.json()) as Record<string, unknown>;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

export class OllamaProvider implements LlmProvider {
  readonly id = "ollama";
  readonly label = "Local (Ollama)";
  readonly baseUrl: string;
  readonly modelId: string;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;

  constructor(opts: { model?: string; baseUrl?: string } & ProviderOpts = {}) {
    this.baseUrl = (opts.baseUrl ?? DEFAULT_OLLAMA_BASE).replace(/\/$/, "");
    this.modelId = opts.model?.trim() || "llama3.1";
    this.fetchFn = opts.fetchFn ?? fetch;
    this.timeoutMs = opts.timeoutMs ?? 180_000;
  }

  async complete(req: LlmRequest): Promise<string> {
    const data = await postJson(
      this.fetchFn,
      `${this.baseUrl}/api/chat`,
      {
        model: this.modelId,
        stream: false,
        format: "json",
        options: { temperature: 0.2 },
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.user },
        ],
      },
      {},
      this.timeoutMs,
    );
    const message = isRecord(data.message) ? data.message : null;
    const content = message && typeof message.content === "string" ? message.content : "";
    if (!content) throw new ProviderError("Ollama response had no message content");
    return content;
  }
}

export class CloudProvider implements LlmProvider {
  readonly id = "cloud";
  readonly label = "Cloud (BYOK, OpenAI-compatible)";
  readonly baseUrl: string;
  readonly modelId: string;
  private readonly apiKey: string;
  private readonly fetchFn: typeof fetch;
  private readonly timeoutMs: number;

  constructor(opts: { baseUrl: string; apiKey: string; model: string } & ProviderOpts) {
    const base = opts.baseUrl.trim().replace(/\/$/, "");
    if (!/^https:\/\//.test(base) && !/^http:\/\/localhost(:\d+)?/.test(base)) {
      throw new ProviderError(
        "Cloud base URL must be https:// (or http://localhost for a local gateway). Refusing plain-http remote endpoints.",
      );
    }
    if (!opts.apiKey.trim()) throw new ProviderError("Cloud provider needs an API key.");
    if (!opts.model.trim()) throw new ProviderError("Cloud provider needs a model name.");
    this.baseUrl = base;
    this.apiKey = opts.apiKey;
    this.modelId = opts.model;
    this.fetchFn = opts.fetchFn ?? fetch;
    this.timeoutMs = opts.timeoutMs ?? 120_000;
  }

  async complete(req: LlmRequest): Promise<string> {
    const data = await postJson(
      this.fetchFn,
      `${this.baseUrl}/chat/completions`,
      {
        model: this.modelId,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.user },
        ],
      },
      { authorization: `Bearer ${this.apiKey}` },
      this.timeoutMs,
    );
    const choices = Array.isArray(data.choices) ? data.choices : [];
    const first = choices.length > 0 && isRecord(choices[0]) ? choices[0] : null;
    const message = first && isRecord(first.message) ? first.message : null;
    const content = message && typeof message.content === "string" ? message.content : "";
    if (!content) throw new ProviderError("Cloud response had no message content");
    return content;
  }
}
