import type { Signal } from "./signals";
import { scrubWithReport, type RedactionCounts } from "./scrub";

/**
 * The privacy gate (Sprint 4, 🔒): signals → sanitized, chunked,
 * previewable payload. NOTHING may be sent to any LLM except through
 * assertGatePassed() with the exact payload id the user confirmed in
 * the Payload Preview. Sprint 5's sender must call it — there is
 * deliberately no send path in this module.
 */

export interface PayloadBlock {
  id: string;
  domain: string;
  itemCount: number;
  text: string;
  tokens: number;
  truncated: boolean;
}

export interface SanitizedPayload {
  /** Stable fingerprint of the exact block texts (what the user confirms). */
  id: string;
  blocks: PayloadBlock[];
  totalTokens: number;
  itemCount: number;
  truncatedItems: number;
  redactions: RedactionCounts;
  sourceSignalCount: number;
}

export interface BuildPayloadOptions {
  /** Target max tokens per block (roadmap: 8k–32k domain blocks). */
  maxTokensPerBlock?: number;
  maxItemsPerBlock?: number;
  /** Hard cap of included items per domain; excess is reported truncated. */
  maxItemsPerDomain?: number;
}

const DEFAULT_MAX_TOKENS_PER_BLOCK = 16_000;
const DEFAULT_MAX_ITEMS_PER_BLOCK = 400;
const DEFAULT_MAX_ITEMS_PER_DOMAIN = 2_000;

/** Rough estimator: ~4 chars/token for English-ish text. Estimate, not exact. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function estimateCostUsd(tokens: number, pricePerMillion: number): number {
  return (tokens / 1_000_000) * pricePerMillion;
}

function fingerprint(texts: string[]): string {
  let hash = 5381;
  for (const text of texts) {
    for (let i = 0; i < text.length; i++) {
      hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
    }
    hash = ((hash << 5) + hash) | 0; // block separator
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function signalLine(signal: Signal, cleanText: string): string {
  const hour = String(signal.hour_bucket).padStart(2, "0");
  // Collapse whitespace/newlines: untrusted export text must not be able
  // to inject fake payload lines (record injection) into LLM blocks.
  const body = (cleanText || signal.place).replace(/\s+/g, " ").trim();
  return `- [${signal.ts_bucket} ${hour}h] (${signal.kind}) ${body}`;
}

export function buildPayload(signals: Signal[], opts: BuildPayloadOptions = {}): SanitizedPayload {
  const maxTokensPerBlock = opts.maxTokensPerBlock ?? DEFAULT_MAX_TOKENS_PER_BLOCK;
  const maxItemsPerBlock = opts.maxItemsPerBlock ?? DEFAULT_MAX_ITEMS_PER_BLOCK;
  const maxItemsPerDomain = opts.maxItemsPerDomain ?? DEFAULT_MAX_ITEMS_PER_DOMAIN;

  const redactions: RedactionCounts = {};
  const bump = (counts: RedactionCounts) => {
    for (const [k, v] of Object.entries(counts)) {
      const key = k as keyof RedactionCounts;
      redactions[key] = (redactions[key] ?? 0) + (v ?? 0);
    }
  };

  // Group sanitized signals by domain (deterministic order).
  const byDomain = new Map<string, Signal[]>();
  for (const signal of signals) {
    const scrubbed = scrubWithReport(signal.text);
    bump(scrubbed.counts);
    const scrubbedText = scrubbed.text;
    if (!scrubbedText && signal.kind !== "location_ping") continue;
    const clean: Signal = { ...signal, text: scrubbedText };
    const list = byDomain.get(signal.domain) ?? [];
    list.push(clean);
    byDomain.set(signal.domain, list);
  }

  const blocks: PayloadBlock[] = [];
  let truncatedItems = 0;
  let itemCount = 0;

  for (const domain of [...byDomain.keys()].sort()) {
    const domainSignals = byDomain.get(domain) ?? [];
    const included = domainSignals.slice(0, maxItemsPerDomain);
    const domainTruncated = domainSignals.length > maxItemsPerDomain;
    truncatedItems += domainSignals.length - included.length;

    let lines: string[] = [];
    let blockIndex = 0;
    const flush = () => {
      if (lines.length === 0) return;
      const text = lines.join("\n");
      blocks.push({
        id: `${domain}#${blockIndex}`,
        domain,
        itemCount: lines.length,
        text,
        tokens: estimateTokens(text),
        truncated: domainTruncated,
      });
      itemCount += lines.length;
      lines = [];
      blockIndex++;
    };

    for (const signal of included) {
      const line = signalLine(signal, signal.text);
      const wouldExceed =
        lines.length >= maxItemsPerBlock ||
        estimateTokens([...lines, line].join("\n")) > maxTokensPerBlock;
      if (wouldExceed && lines.length > 0) flush();
      lines.push(line);
    }
    flush();
  }

  const totalTokens = blocks.reduce((sum, b) => sum + b.tokens, 0);
  return {
    id: fingerprint(blocks.map((b) => b.text)),
    blocks,
    totalTokens,
    itemCount,
    truncatedItems,
    redactions,
    sourceSignalCount: signals.length,
  };
}

/**
 * THE gate. A sender may only proceed when the confirmation id matches
 * the exact payload fingerprint the user previewed. Throws otherwise.
 */
export function assertGatePassed(payload: SanitizedPayload, confirmationId: string | null): void {
  if (!confirmationId || confirmationId !== payload.id) {
    throw new Error(
      "Payload preview not confirmed for this exact payload. Showing the preview and confirming is required before anything is sent.",
    );
  }
  if (payload.blocks.length === 0) {
    throw new Error("Payload is empty — nothing to send.");
  }
}
