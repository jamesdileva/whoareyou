# Sprint Roadmap — Data Mirror

Solo/small-team plan. Sprints are **milestones with demoable outcomes**, not
calendar promises — durations are t-shirt sizes (S/M/L) for a focused
builder. Reorder freely, but don't skip the privacy gates (marked 🔒).

**Global definition of done** (every sprint): works with synthetic fixtures,
no real user data anywhere in the repo, docs/worklog updated, privacy rules
([privacy-security.md](privacy-security.md)) still true.

---

## Sprint 0 — Foundations (S)
*Goal: a repo and app shell that can't accidentally leak data.*

- [x] Confirm stack (see architecture.md §2/§10): TS + React + Vite or record alternative in worklog — **confirmed 2026-12-14 (D7)**
- [x] `.gitignore` already present (real exports blocked) — verify + add fixture-safety note
- [x] App shell: routing (Wizard / Analyze / Report / Demo), strict CSP, **zero analytics**
- [x] Worker scaffold for parsing; IndexedDB wrapper with "delete everything"
- [x] CI: lint + tests + fixture redaction test stub 🔒 (`npm run typecheck/lint/test/build`; no hosted CI wired yet)

**Accept:** ✅ met 2026-12-14 — app runs locally (`npm run dev`); preview smoke test confirmed strict prod CSP header and zero external refs in the built page. Worker ping smoke test lives on the Analyze tab.

## Sprint 1 — Data acquisition + Demo Mode (M) ⭐ the differentiator
*Goal: solve "getting the data" and time-to-first-value.*

- [x] **Acquisition Wizard** per [data-acquisition.md](data-acquisition.md) §4: Google + Meta cards (deep links, tick-box checklists, wait ranges, request states persisted locally) — TikTok/X shown as phase-2 cards
- [x] **Export validator**: JSON-vs-HTML detection, split-part completeness, expected-file inventory, empty-history explainer (inside-zip inventory completes with Sprint 2/3 parsers)
- [x] **Demo Mode**: synthetic persona datasets (2–3 archetypes, generated not hand-copied) flowing through the *real* pipeline with a clear "DEMO DATA" banner 🔒 — signals → stats today; LLM narrative in Sprint 5
- [x] "While you wait" help panel + FAQ (no passwords, ever)
- [x] Link-rot check task for provider URLs (config in one file) — `npm run check:links`; all 4 URLs returned 200 on 2026-12-14 (Meta deep link 404'd for bots → root URL + verbal navigation)

**Accept:** ✅ met 2026-12-14 — demo stats render instantly with zero uploads; wizard state persists via localStorage (codec-tested); HTML-Meta validator guidance unit-tested. 22 tests pass.

## Sprint 2 — Google Takeout parser (M)
*Goal: first real end-to-end (parse → normalized signals → coverage report).*

- [x] Adapter per architecture.md §4: `MyActivity`, search/watch history, Chrome, location (coarse ~1° grid)
- [x] Streaming unzip in worker; progress + cancel; 2 GB split parts supported (each part streamed entry-by-entry via fflate `Unzip` + `UnzipInflate`/`UnzipPassThrough`; zip-slip/allowlist/caps guards)
- [x] Synthetic golden fixtures + drift-tolerance tests (corrupt JSON, missing files, wrapped-object shapes, zip roundtrip)
- [x] Coverage report UI ("we found X signals, 2019–2026; history before 2022 missing")

**Accept:** ✅ met 2026-12-14 — generated synthetic Takeout zip parses extractor→adapter in tests (12 new tests, 34 total); malformed/missing files degrade to coverage notes. Known limit: the part archive is buffered via `File.arrayBuffer()` and a single huge JSON entry is accumulated before `JSON.parse` — incremental JSON streaming is future work (Sprint 7 perf pass).

## Sprint 3 — Meta parser + normalization hardening (M)
*Goal: second source + the canonical signal stream is stable.*

- [x] Meta adapter: ads/interests, about-you (coverage-only, never emitted), interactions, searches, videos
- [x] Normalize both sources to the §5 signal schema; dedupe/filter rules; domain categorization (shared helpers extracted to `adapters/shared.ts`; Google adapter refactored onto them, tests unchanged)
- [x] Cross-source identity merge ("same person?" sanity heuristics, user-correctable — suggestion with reasons + override toggle in Analyze UI)

**Accept:** ✅ met 2026-12-14 — combined Google+Meta fixture merges into one sorted, cross-source-deduped stream (normalize tests); advertiser-stated interests surface as their own UI panel and as a distinct non-signal list.

## Sprint 4 — Sanitization & token budget 🔒 (M)
*Goal: the privacy gate. Nothing leaves the device before this exists.*

- [x] PII scrubber (names/emails/phones/addresses/IDs) with fixture tests proving nothing seeded leaks 🔒 — hardened: email, URL query, SSN, card, street address, IP, ISO-date coarsening, contextual names, phone, long tokens; per-type redaction counts
- [x] **Payload Preview** screen: exact outbound summaries, diff-able, required confirm for cloud mode 🔒 — exact block text + payload fingerprint; confirmation voids on any new payload
- [x] Token/cost estimator + domain chunking (8k–32k blocks, caps) — default 16k tokens/block, 400 items/block, 2k/domain with reported truncation
- [x] Inference-mode picker: Local-only (Ollama detect) vs Hybrid BYOK (ZDR endpoints only) — key held in memory only

**Accept:** ✅ met 2026-12-14 — redaction suite green (11 scrub + 10 gate tests; seeded PII asserted absent from every block); send is *structurally impossible* without preview: Sprint 5's sender must call `assertGatePassed(payload, confirmedId)` matching the previewed fingerprint, and Sprint 4 ships no sender at all; local mode makes zero external requests beyond the user's own Ollama on localhost (CSP-enforced). Known scrubber limits documented in `scrub.ts` (context-free names, non-US formats) — Sprint 7 eval will measure.

## Sprint 5 — Inference pipeline (M/L)
*Goal: evidence-linked persona from sanitized summaries.*

- [x] 3-stage pipeline (domain → cross-domain → ad-broker/IAB) per architecture.md §7, prompts versioned in one place (`src/lib/inference/prompts.ts`, `persona-v1`)
- [x] Structured JSON output + schema validation + retry/repair on invalid output (tolerant extraction, one repair retry; provider errors not retried)
- [x] Evidence-linked claims; confidence; inferred-vs-stated labelling (evidence-free claims dropped by `sanitizeProfile` and reported)
- [x] Cache by dataset hash; re-run diff stub (seeds the phase-2 timeline) — payload fingerprint + provider/model/prompt-version key, IndexedDB-backed; `diffProfiles` implemented

**Accept:** ✅ met 2026-12-14 — unit suite green with scripted mock provider (incl. invented-claim drop + repair-retry + cache/gate interplay); **live run** against local `llama3.1:8b` via env-gated `live-ollama.test.ts`: 40 synthetic demo signals → evidence-backed profile, 0 dropped claims, ~5.4 min for 6 calls. Demo Mode also gains a rule-based no-LLM preview report. Provider decision D8: Ollama + user-configured OpenAI-compatible endpoint (no vendor hardcoding); `:cloud` Ollama models flagged in UI as leaving the device.

## Sprint 6 — Dashboard, report & export (M)
*Goal: the "mirror" moment, shareable.*

- [x] Dashboard: tier banner, demographic gauges, psychographics, IAB segment tags, anomalies (draft §5 layout as seed) — dark-first theme with persisted light toggle (user request)
- [x] Every claim expandable to its evidence; provenance footer (sources, coverage, model, prompt version) — evidence always visible with confidence + basis; provenance card on Report tab
- [x] Export: Markdown/PDF report + redacted **share card** (image) safe to post publicly — Markdown download, print-to-PDF, SVG share card (summary+tier+segments only, scrubbed, XML-escaped)
- [x] Print stylesheet; mobile-responsive pass

**Accept:** ✅ met 2026-12-14 — Markdown export is standalone (tier, claims+evidence, provenance, dropped-claims note); share-card tests prove seeded PII/evidence/demographics never appear. Report tab is fed by both Analyze inference and Demo previews.

## Sprint 7 — Hardening & evaluation (M)
*Goal: trust it with real data.*

- [x] Evaluation harness: synthetic ground-truth personas → inferred-vs-actual precision/recall; tune prompts/chunking 🔒 — `src/lib/eval/harness.ts` + `npm run eval`; **53/54 traits, precision = recall = 0.974** over 3 personas × 3 seeds (rule-based profiles; harness is LLM-ready, live sweep deferred — ~5 min/persona). One honest miss kept untuned: bargain-gamer seed 99 peak hour 18:00 vs trait ≥20:00.
- [x] Perf pass on large fixtures; memory caps; error recovery mid-parse — 30k-entry fixture truncates at documented 20k cap; total decoded cap (512 MB) added; **bug found+fixed**: truncated zip threw out of fflate instead of degrading — extractor now keeps completed entries and reports the corruption.
- [x] Security pass: zip-slip, malicious names, CSP review, dependency audit — path guards + regressions tested; CSP re-verified via preview headers; **vitest 3→5 upgrade clears all advisories (0 vulnerabilities)**; `@types/node` added; scans assert no `dangerouslySetInnerHTML`/analytics in src.
- [x] Accessibility pass (keyboard, contrast, screen-reader labels); README screenshots — skip link, `:focus-visible` outlines, main landmark; real Edge-headless screenshot of the dark Wizard embedded in README (visually verified). No automated axe/device pass — honest limit.

**Accept:** ✅ met 2026-12-14 — eval numbers in worklog; nasty-zip suite (zip-slip, binary, oversize, total-cap, truncation, cancel) fails safe with reasons, never crashes.

---

## Final polish & adversarial audit — ✅ done (Phase 2 Sprint 14)

Adversarial pass over the whole codebase after the backlog batch:
storage helpers that can't throw in storage-less environments, newline
collapse in LLM payload lines + Markdown exports (record/list injection
via untrusted export text), 500-page PDF extraction cap, overlapping-parse
guard on the Analyze dropzone, WCAG AA contrast verified numerically
(all pairs ≥5.0:1), README screenshot regenerated, and the win-unpack
exe rebuilt + render-verified via CDP (`scripts/verify-packaged.mjs`).
Residual known limits are documented in code/worklog (scrubber coverage,
loose provider formats, no OCR, unsigned exe).

---

## Phase 2 — backlog (value-ordered, not yet specced)

| Idea | Why it's valuable | Effort |
|---|---|---|
| ✅ **Broker-PDF cross-check** (draft §2) — *done Phase 2 Sprint 8*: local pdf.js extraction, heuristic record parser, résumé date/title + behavior-vs-paper findings, dispute links. Scanned-PDF OCR not included | Highest "wow" — official record vs. lived reality | L |
| ✅ **Opt-out assistant** — *done Phase 2 Sprint 9*: 12 targets (platforms + brokers + people-search), profile-relevance ranking, persisted checklist on Report tab. Link audit: most 200; several 403 bot-walls; Acxiom/LexisNexis deep paths failed live checks → root URLs | Turns insight into action; strong retention | M |
| ✅ Timeline snapshots — *done Phase 2 Sprint 11*: local IndexedDB snapshots (fingerprint-deduped, auto-saved), from/to comparison via `diffProfiles`, claims-over-time table, per-snapshot delete | Compare mirrors over time ("how you've changed") | M |
| ✅ More sources — *done Phase 2 Sprint 12*: TikTok, X, Spotify, Netflix, Amazon parsers + skeletal Apple (listening/search JSON+CSV). Reddit deferred (HTML-heavy exports, multi-week waits — wizard card explains). Worker registry auto-detects all; Meta walker refactored into shared | Coverage = accuracy; wizard cards mostly exist in data-acquisition.md | S–M each |
| ✅ In-app **deletion guides** — *done Phase 2 Sprint 13*: 9 services (Google, Meta, TikTok, X, Apple, Amazon, Microsoft, Netflix, Spotify) with official controls + steps on Report tab. Link audit: all resolve (403/429 = bot walls on real domains) | The mirror shows the profile; this lets users change it | S |
| Encrypted-zip wizard path (Apple) + password-in-memory only | Unblocks Apple source | S |
| ✅ Desktop packaging — *done Phase 2 Sprint 10 (Electron win-unpack `.exe`)*: `npm run dist:win` → `release/win-unpacked/Data Mirror.exe` (239 MB), launch-verified. Bundled local model still future work | True air-gapped mode for non-technical users | L |
| Browser companion for guided opt-outs | Nice-to-have; strict no-credential/no-auto-submit rules apply | M |
| CLI variant (Python) for power users | Reuses adapters' logic conceptually | M |

**Deliberately rejected:** server accounts, raw-upload cloud parsing,
credential handling, automated export requests, ads/analytics. (See
data-acquisition.md §2 and privacy-security.md.)

## Ideas not in the draft that shaped this roadmap

1. **Demo Mode** — waiting days for Takeout is the #1 drop-off risk.
2. **Export validator** — "wrong format / missing part" is the #1 support issue.
3. **Payload Preview + cost estimator** — trust is the product.
4. **Evidence-linked structured output** — free-form LLM profiles hallucinate demographics.
5. **"Inferred vs. stated" labelling** — platforms mix both; conflating them misleads.
6. **Opt-out/deletion actions** — a mirror you can't act on is a novelty.
7. **Eval harness with ground truth** — without it, prompt tuning is astrology.
