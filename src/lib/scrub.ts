/**
 * PII scrubbing — Sprint 0 stub, hardened in Sprint 4 (the privacy gate).
 *
 * This minimal version exists so the redaction test has something real to
 * assert against from day one. Sprint 4 replaces/extents these patterns
 * (names, addresses, account IDs) and adds the Payload Preview.
 *
 * Rule: when unsure whether something is PII, treat it as PII.
 */

const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const PHONE_LIKE_RE = /(?:\+?\d[\d\s().-]{7,}\d)/g;

export function scrubPii(text: string): string {
  return text
    .replace(EMAIL_RE, "[EMAIL]")
    .replace(PHONE_LIKE_RE, "[PHONE]");
}
