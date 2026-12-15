import { ADDRESS_RE } from "../scrub";
import type { FindingKind } from "../../config/disputes";

/**
 * Heuristic broker-record parser + cross-check (Phase 2 Sprint 8).
 * Deterministic regex only — no LLM, nothing leaves the device.
 * Findings are framed as "check this", never as legal/employment advice.
 * Broker PDFs vary wildly; extraction is best-effort and coverage-labeled.
 */

export interface EmploymentSnippet {
  text: string;
  dates: string[]; // normalized YYYY-MM
  titleCandidate: string | null;
}

export interface BrokerRecord {
  inquiriesLast12Months: number | null;
  inquiryEvidence: string | null;
  flags: { keyword: string; label: string; evidence: string }[];
  employment: EmploymentSnippet[];
  dateMentions: string[];
  possibleNames: string[];
  addressSignals: number;
}

export interface Finding {
  kind: FindingKind;
  severity: "info" | "warn";
  detail: string;
  evidence: string[];
}

const FLAG_RULES: { keyword: string; label: string }[] = [
  { keyword: "eviction", label: "Eviction record mentioned" },
  { keyword: "bankruptcy", label: "Bankruptcy mentioned" },
  { keyword: "foreclosure", label: "Foreclosure mentioned" },
  { keyword: "lien", label: "Lien mentioned" },
  { keyword: "judgment", label: "Civil judgment mentioned" },
  { keyword: "collection account", label: "Collection account mentioned" },
  { keyword: "charged off", label: "Charge-off mentioned" },
  { keyword: "past due", label: "Past-due account mentioned" },
  { keyword: "repossession", label: "Repossession mentioned" },
  { keyword: "criminal", label: "Criminal-history section mentioned (verify relevance/accuracy)" },
];

const MONTHS: Record<string, string> = {
  january: "01", february: "02", march: "03", april: "04", may: "05", june: "06",
  july: "07", august: "08", september: "09", october: "10", november: "11", december: "12",
  jan: "01", feb: "02", mar: "03", apr: "04", jun: "06", jul: "07", aug: "08",
  sep: "09", sept: "09", oct: "10", nov: "11", dec: "12",
};

export function normalizeDatesIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})(?:-\d{2})?\b/g)) {
    out.add(`${m[1]}-${m[2]}`);
  }
  for (const m of text.matchAll(/\b(\d{1,2})\/(\d{4})\b/g)) {
    out.add(`${m[2]}-${m[1].padStart(2, "0")}`);
  }
  for (const m of text.matchAll(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan\.?|Feb\.?|Mar\.?|Apr\.?|Jun\.?|Jul\.?|Aug\.?|Sep\.?|Sept\.?|Oct\.?|Nov\.?|Dec\.?)\s+(\d{4})\b/gi)) {
    const key = m[1].toLowerCase().replace(".", "");
    const month = MONTHS[key] ?? MONTHS[key.slice(0, 3)];
    if (month) out.add(`${m[2]}-${month}`);
  }
  return [...out].sort();
}

const EMPLOYMENT_RE = /\b(employer|employment|job title|position|occupation|worked|employee|title)\b/i;

function titleFromLine(line: string): string | null {
  const colon = /(?:title|position|occupation)\s*:\s*(.+)$/i.exec(line);
  if (colon) return colon[1].trim().slice(0, 80);
  return null;
}

export function parseBrokerText(text: string): BrokerRecord {
  const lines = text.split(/\r?\n| {2,}/).map((l) => l.trim()).filter(Boolean);

  let inquiriesLast12Months: number | null = null;
  let inquiryEvidence: string | null = null;
  const inquiryMatch = /(\d{1,2})\s+inquiries\b/i.exec(text);
  if (inquiryMatch) {
    inquiriesLast12Months = Number(inquiryMatch[1]);
    const line = lines.find((l) => /inquiries/i.test(l));
    inquiryEvidence = line ? line.slice(0, 200) : null;
  }

  // Negation guard: "No eviction records found" must not flag.
  const isNegated = (line: string, keyword: string): boolean => {
    const idx = line.toLowerCase().indexOf(keyword);
    if (idx === -1) return false;
    const before = line.slice(0, idx).toLowerCase();
    return /\b(no|none|not|never|zero|without)\b[^.]{0,40}$/.test(before);
  };
  const flags = FLAG_RULES.flatMap((r) => {
    const matching = lines.filter((l) => l.toLowerCase().includes(r.keyword));
    const positive = matching.find((l) => !isNegated(l, r.keyword));
    return positive ? [{ ...r, evidence: positive.slice(0, 200) }] : [];
  });

  const employment: EmploymentSnippet[] = [];
  lines.forEach((line, idx) => {
    if (!EMPLOYMENT_RE.test(line)) return;
    const windowText = [line, lines[idx + 1] ?? ""].join(" ");
    employment.push({
      text: line.slice(0, 200),
      dates: normalizeDatesIn(windowText),
      titleCandidate: titleFromLine(line) ?? titleFromLine(lines[idx + 1] ?? ""),
    });
  });

  const possibleNames: string[] = [];
  for (const line of lines) {
    const m = /^(?:name|consumer|subject|applicant)\s*:\s*(.+)$/i.exec(line);
    if (m) possibleNames.push(m[1].trim().slice(0, 80));
  }

  return {
    inquiriesLast12Months,
    inquiryEvidence,
    flags,
    employment: employment.slice(0, 25),
    dateMentions: normalizeDatesIn(text).slice(0, 50),
    possibleNames: [...new Set(possibleNames)].slice(0, 5),
    addressSignals: (text.match(ADDRESS_RE) ?? []).length,
  };
}

const STOPWORDS = new Set([
  "the", "a", "an", "and", "of", "at", "in", "on", "for", "to", "inc", "llc", "corp", "company",
]);

function tokenize(text: string): Set<string> {
  return new Set(
    text.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOPWORDS.has(w)),
  );
}

function parseResumeSignals(resumeText: string): { dates: string[]; titleTokens: Set<string> } {
  const dates = normalizeDatesIn(resumeText);
  const titleTokens = new Set<string>();
  const lines = resumeText.split(/\r?\n/);
  const isSignalLine = (line: string) =>
    EMPLOYMENT_RE.test(line) ||
    /\b(19|20)\d{2}\b.*[-–—].*\b(19|20)\d{2}\b/.test(line) ||
    normalizeDatesIn(line).length > 0;
  lines.forEach((line, i) => {
    // Title lines usually sit directly above their date line — include neighbors.
    if (isSignalLine(line) || (i > 0 && isSignalLine(lines[i - 1])) || (i + 1 < lines.length && isSignalLine(lines[i + 1]))) {
      for (const t of tokenize(line)) titleTokens.add(t);
    }
  });
  return { dates, titleTokens };
}

export interface CrossCheckInput {
  resumeText?: string;
  profileOccupation?: string | null;
}

export function crossCheck(broker: BrokerRecord, input: CrossCheckInput = {}): Finding[] {
  const findings: Finding[] = [];

  for (const flag of broker.flags) {
    findings.push({
      kind: "flag",
      severity: "warn",
      detail: `${flag.label}. Verify it is accurate, current, and actually yours — mixed files and outdated records are common.`,
      evidence: flag.evidence ? [flag.evidence] : [],
    });
  }

  if (broker.inquiriesLast12Months !== null) {
    findings.push({
      kind: "inquiry",
      severity: broker.inquiriesLast12Months >= 3 ? "warn" : "info",
      detail:
        broker.inquiriesLast12Months >= 3
          ? `${broker.inquiriesLast12Months} inquiries in the last 12 months — confirm you recognize each verifier; unrecognized ones may belong to a mixed file.`
          : `${broker.inquiriesLast12Months} inquiry(ies) in the last 12 months recorded.`,
      evidence: broker.inquiryEvidence ? [broker.inquiryEvidence] : [],
    });
  }

  if (broker.possibleNames.length >= 2) {
    findings.push({
      kind: "mixed-file",
      severity: "warn",
      detail: `This file lists ${broker.possibleNames.length} different names (${broker.possibleNames.join(" / ")}). If any is not you, treat this as a possible mixed file and dispute via the avenues below.`,
      evidence: broker.possibleNames,
    });
  }

  const brokerDates = new Set(broker.employment.flatMap((e) => e.dates));
  if (input.resumeText) {
    const resume = parseResumeSignals(input.resumeText);
    if (brokerDates.size > 0 && resume.dates.length > 0) {
      const overlap = resume.dates.some((d) => brokerDates.has(d));
      if (!overlap) {
        findings.push({
          kind: "date",
          severity: "warn",
          detail: `No employment dates overlap: your résumé mentions ${resume.dates.slice(0, 4).join(", ")}, the record shows ${[...brokerDates].slice(0, 4).join(", ")}. Even a one-month gap (e.g. start Mar vs Apr) can stall automated background checks — align applications with the record or dispute it.`,
          evidence: broker.employment.map((e) => e.text).slice(0, 2),
        });
      }
    }
    const brokerTokens = new Set<string>();
    for (const e of broker.employment) for (const t of tokenize(e.text)) brokerTokens.add(t);
    if (brokerTokens.size > 0 && resume.titleTokens.size > 0) {
      const overlap = [...resume.titleTokens].some((t) => brokerTokens.has(t));
      if (!overlap) {
        findings.push({
          kind: "title",
          severity: "warn",
          detail:
            "Job-title/employer wording on your résumé shares no terms with this record. Verifiers often match on titles/dates — consider mirroring the recorded title (or disputing it if wrong).",
          evidence: broker.employment.map((e) => e.text).slice(0, 2),
        });
      }
    }
  }

  if (input.profileOccupation && broker.employment.length > 0) {
    const profileTokens = tokenize(input.profileOccupation);
    const brokerTokens = new Set<string>();
    for (const e of broker.employment) for (const t of tokenize(e.text)) brokerTokens.add(t);
    const overlap = [...profileTokens].some((t) => brokerTokens.has(t));
    if (!overlap && profileTokens.size > 0) {
      findings.push({
        kind: "behavior-paper",
        severity: "info",
        detail: `Paper-vs-activity gap: institutional records describe you differently than your inferred activity suggests ("${input.profileOccupation}"). On applications, bridge legacy titles with portfolio/project evidence rather than only job titles.`,
        evidence: broker.employment.map((e) => e.text).slice(0, 2),
      });
    }
  }

  return findings;
}
