# AGENTS.md — working in this repo

Instructions for AI agents and human contributors. Read in this order:
README → privacy-security.md → architecture.md → sprint-roadmap.md →
data-acquisition.md. `roughdraft.md` is the original idea draft (history);
the docs above supersede it where they differ.

## 🔒 Privacy rules are absolute (details: privacy-security.md)

- **Synthetic test data only.** Never commit, paste, or fixture real user
  exports — no real names, queries, locations, or message text. Invent
  fictional personas. Real exports are gitignored; keep it that way.
- Never add analytics, tracking, ads, accounts, or a server component.
- Raw exports/raw text never leave the device. Cloud inference (when built)
  receives *previewed, sanitized summaries only*, via zero-retention
  endpoints, with bring-your-own-key held in memory only.
- Never ask for provider credentials; never automate clicks/logins on
  provider sites. Acquisition help = deep links + checklists + validation
  (data-acquisition.md).
- Precision is a liability: coarsen timestamps/places, redact identifiers
  before summaries. When unsure whether something is PII, treat it as PII.

## How to work

- Follow sprint-roadmap.md order unless the user redirects; mark sprint
  checkboxes as you complete them and note the demo/acceptance evidence.
- Append a dated entry to worklog.md for every meaningful change or
  decision (including stack confirmations in Sprint 0). Log decisions in
  the Decision Log table there rather than rewriting history.
- Keep docs in sync: behavior changes → update architecture.md and/or
  sprint-roadmap.md in the same change. Provider links/waits live in one
  config (data-acquisition.md §3/§6).
- Small, boring, well-tested adapters: one parser per source behind the
  architecture.md §4 contract. Missing/malformed files degrade to coverage
  warnings — never crashes, never silent data invention.
- Claims discipline: inferred profile attributes must carry confidence +
  evidence and distinguish inferred vs. stated. No naked demographic
  assertions in UI or copy.

## Conventions (until Sprint 0 replaces them)

- TypeScript ESM; worker code separated from UI code; no secret/config
  values in fixtures or committed files (`.env*` ignored).
- Tests use generated synthetic fixtures; redaction tests must prove seeded
  PII never reaches outbound payloads.
- Prefer existing docs over re-deriving: architecture.md §2 has the stack
  decision trail; worklog.md has what was decided when.

## Verification before declaring done

Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`
(Sprint 0 created these); for docs-only changes, check intra-doc links
resolve and no doc contradicts privacy-security.md. State plainly what you
verified — and what you didn't.
