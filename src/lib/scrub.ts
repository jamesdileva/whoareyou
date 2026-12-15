/**
 * PII scrubbing — the Sprint 4 privacy gate core (privacy-security.md §3).
 *
 * Hardened from the Sprint 0 stub. Every pattern is tested against seeded
 * fictional PII that must never survive into an outbound payload
 * (scrub.test.ts). Conservative by design: when unsure whether something
 * is PII, treat it as PII.
 *
 * Known limits (documented, not hidden): free-form person names without
 * context, non-US addresses/phones, and PII encoded inside long words can
 * slip through. Sprint 7 evaluation will measure and tighten further.
 */

export type RedactionType =
  | "email"
  | "url-query"
  | "ssn"
  | "card"
  | "address"
  | "ip"
  | "date"
  | "name"
  | "phone"
  | "token";

export type RedactionCounts = Partial<Record<RedactionType, number>>;

export interface ScrubResult {
  text: string;
  counts: RedactionCounts;
}

const EMAIL_RE = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const URL_RE = /https?:\/\/[^\s<>"')]+/g;
const SSN_RE = /\b\d{3}-\d{2}-\d{4}\b/g;
const CARD_RE = /\b(?:\d[ -]?){13,18}\d\b/g;
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
export const ADDRESS_RE =
  /\b\d{1,6}\s+[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+){0,3}\s+(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Place|Pl|Way|Terrace|Ter|Highway|Hwy|Parkway|Pkwy|Circle|Cir|Trail|Trl)\b\.?/g;
const ISO_DATE_RE = /\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?\b/g;
const TITLED_NAME_RE = /\b(Mr\.|Mrs\.|Ms\.|Dr\.)\s+[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?/g;
const MY_NAME_RE = /\b(my name is)\s+[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?/gi;
const PHONE_RE = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const LONG_TOKEN_RE = /\b[A-Za-z0-9_-]{24,}\b/g;

export function scrubWithReport(text: string): ScrubResult {
  const counts: RedactionCounts = {};
  const bump = (type: RedactionType) => {
    counts[type] = (counts[type] ?? 0) + 1;
  };

  const out = text
    .replace(EMAIL_RE, () => {
      bump("email");
      return "[EMAIL]";
    })
    .replace(URL_RE, (url) => {
      const hashless = url.split("#")[0];
      const q = hashless.indexOf("?");
      if (q === -1) return url;
      bump("url-query");
      return `${hashless.slice(0, q)}?[REDACTED]`;
    })
    .replace(SSN_RE, () => {
      bump("ssn");
      return "[SSN]";
    })
    .replace(CARD_RE, (candidate) => {
      const digits = candidate.replace(/\D/g, "");
      if (digits.length < 15 || digits.length > 16) return candidate;
      bump("card");
      return "[CARD]";
    })
    .replace(IPV4_RE, () => {
      bump("ip");
      return "[IP]";
    })
    .replace(ADDRESS_RE, () => {
      bump("address");
      return "[ADDRESS]";
    })
    .replace(ISO_DATE_RE, (candidate) => {
      bump("date");
      return candidate.slice(0, 7); // YYYY-MM only
    })
    .replace(TITLED_NAME_RE, (_match, title: string) => {
      bump("name");
      return `${title} [PERSON]`;
    })
    .replace(MY_NAME_RE, (_match, prefix: string) => {
      bump("name");
      return `${prefix} [PERSON]`;
    })
    .replace(PHONE_RE, (candidate) => {
      // Date fragments that survived (YYYY-MM) are not phones.
      if (/^\d{4}-\d{2}$/.test(candidate.trim())) return candidate;
      bump("phone");
      return "[PHONE]";
    })
    .replace(LONG_TOKEN_RE, (candidate) => {
      // Ordinary long words are fine; token-shaped strings are not.
      if (/^[a-z]+$/.test(candidate)) return candidate;
      bump("token");
      return "[TOKEN]";
    });

  return { text: out, counts };
}

/** Back-compatible simple API (Sprint 0 stub contract). */
export function scrubPii(text: string): string {
  return scrubWithReport(text).text;
}
