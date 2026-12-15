/**
 * Local Ollama detection (Sprint 4). Read-only probe of the user's own
 * localhost Ollama server — the app never installs or bundles a model.
 * CSP already permits http://localhost:11434 (vite.config.ts).
 */

export interface OllamaStatus {
  available: boolean;
  models: string[];
  baseUrl: string;
  error?: string;
}

export const DEFAULT_OLLAMA_BASE = "http://localhost:11434";

export async function detectOllama(
  baseUrl: string = DEFAULT_OLLAMA_BASE,
  timeoutMs = 2000,
  fetchFn: typeof fetch = fetch,
): Promise<OllamaStatus> {
  try {
    const res = await fetchFn(`${baseUrl}/api/tags`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      return { available: false, models: [], baseUrl, error: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as { models?: { name?: unknown }[] };
    const models = (data.models ?? [])
      .map((m) => m.name)
      .filter((n): n is string => typeof n === "string");
    return { available: true, models, baseUrl };
  } catch (err) {
    return {
      available: false,
      models: [],
      baseUrl,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
