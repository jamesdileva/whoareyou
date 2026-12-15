/** Tolerant JSON extraction from LLM output (fences/prose around the JSON). */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    // fall through to extraction
  }
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fence?.[1] ?? trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) {
    throw new Error("No JSON object found in model output");
  }
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as unknown;
  } catch (err) {
    throw new Error(`Model output was not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
}
