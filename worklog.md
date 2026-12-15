# Worklog — Data Mirror

Chronological record of progress and decisions. Agents/contributors: append
an entry per meaningful change (see AGENTS.md). Keep entries short and
factual: what changed, why, how it was verified.

## Decision log

| # | Date | Decision | Rationale |
|---|---|---|---|
| D1 | 2026-12-14 | Treat `roughdraft.md` as historical source; new doc set (README, architecture, sprint-roadmap, data-acquisition, privacy-security, AGENTS) is canonical | Working from one sprawling draft risks drift; docs supersede it explicitly |
| D2 | 2026-12-14 | Web-first local parsing (TS/React/Vite + workers) as recommended MVP; Python CLI deferred to phase 2 | Zero-install, browser sandbox satisfies "zero server upload" trivially; revisit in Sprint 0 |
| D3 | 2026-12-14 | No automated export requests / credential handling. Acquisition = wizard + validator + demo mode | Impossible/safe-to-automate: MFA, CAPTCHAs, ToS, async provider prep (data-acquisition.md §2) |
| D4 | 2026-12-14 | Demo Mode with synthetic personas is Sprint 1, before real parsers | Real exports take hours–weeks; without demo, first value is days away |
| D5 | 2026-12-14 | Broker-PDF cross-check (draft §2) deferred to phase 2; MVP = behavioral sources only | Scope control; PDF parsing is its own risky project |
| D6 | 2026-12-14 | Cloud inference gated behind sanitization + Payload Preview (Sprint 4) before any LLM integration | Privacy promise must be structural, not a promise (privacy-security.md) |
| D7 | 2026-12-14 | Stack confirmed: TS + React 19 + Vite 6, ESLint 9, Vitest 3; CSP served as response header (strict in preview/prod, relaxed only for dev HMR) | architecture.md §2 recommendation accepted; header CSP avoids dev/prod divergence |
| D8 | 2026-12-14 | Providers: Ollama (local) + any user-configured OpenAI-compatible cloud endpoint (BYOK); no vendor hardcoded. Cloud base URL must be https (or localhost gateway) | Vendor terms/ZDR change often; user owns endpoint choice + key. Ollama `:cloud` models flagged in UI as leaving the device |

## Entries

### 2026-12-14 — Documentation suite created
- Created README.md, architecture.md, sprint-roadmap.md, data-acquisition.md,
  privacy-security.md, AGENTS.md, worklog.md, and .gitignore (blocks real
  exports/secrets).
- Incorporated draft ideas (3-stage inference, IAB taxonomy, broker cross-check
  as phase 2) and added: Acquisition Wizard + validator, Demo Mode,
  evidence-linked structured output, payload preview/token budget, opt-out
  actions, evaluation harness.
- Verified: internal doc links consistent; `roughdraft.md` untouched.
- Next: Sprint 0 (confirm stack D2, scaffold app shell).

### 2026-12-14 — Sprint 0 scaffold complete
- Created Vite/React/TS app shell: 4-tab shell (Wizard/Analyze/Report/Demo
  placeholders with sprint notes), parser-worker scaffold with ping smoke
  test (Analyze tab), IndexedDB kv wrapper + "Delete my data" (wipes IDB +
  namespaced localStorage), strict header CSP (`vite.config.ts`), zero
  analytics/third-party requests, redaction stub (`src/lib/scrub.ts`) with
  tests proving seeded fictional PII is stripped.
- Verified: `npm run typecheck`, `npm run lint`, `npm test` (5 tests),
  `npm run build` all pass; `vite preview` smoke test returned 200 with the
  strict production CSP and 0 external URLs in the served HTML.
- Note: no hosted CI yet — scripts are the gate until a remote is chosen.
- Next: Sprint 1 (Acquisition Wizard + Demo Mode).

### 2026-12-14 — Sprint 1: Acquisition Wizard, validator, Demo Mode
- Plan/scope per sprint-roadmap Sprint 1; workflow note: plan → scope →
  implement → test → worklog → commit → push, every sprint (user request).
- Implemented: `src/config/sources.ts` (single source of truth for provider
  links/checklists/waits), Wizard UI with localStorage-persisted state
  machine + FAQ/"while you wait", export validator (format, split-part
  gaps, file inventory, empty-MyActivity explainer), Demo Mode with 3
  seeded synthetic personas → canonical signals → stats (hour histogram,
  top domains/texts/places), `npm run check:links` script.
- Scope honesty: validator sees file names/sizes (inside-zip inventory
  waits for Sprint 2/3 parsers); demo shows pipeline stats, LLM narrative
  is Sprint 5; no screenshots/notifications yet.
- Verified: typecheck/lint/test (22 tests)/build pass; `check:links` —
  all 4 URLs 200 after switching Meta to Accounts Center root (deep link
  404'd unauthenticated); preview smoke test 200, 0 external refs.
- Next: Sprint 2 (Google Takeout parser, streaming worker).

### 2026-12-14 — Sprint 2: Google Takeout parser
- Verified fflate streaming API empirically first: `UnzipPassThrough` alone
  fails on deflate (type 8); `UnzipInflate` + `UnzipPassThrough` streams
  entries correctly with synchronous final callbacks.
- Implemented: `src/lib/archive.ts` (streaming unzip, text allowlist,
  zip-slip guard, 100k-entry / 64 MB-per-entry caps, cancel), pure Google
  adapter `src/lib/adapters/google.ts` (MyActivity/Search/Watch/Chrome/
  Location → canonical signals; UTC month+hour coarsening; ~1° location
  grid; dedupe; 20k/file caps; drift-tolerant shapes), worker
  parse-google protocol with progress + cancel (+ terminate backstop),
  Analyze page with drop zone, Cancel button, coverage report and signal
  summary.
- Verified: typecheck/lint/test (34 tests, +12 incl. generated-zip
  roundtrip, corrupt/missing-file degradation)/build pass; preview smoke
  test 200 for root and worker asset (`parse-google` present).
- Known limits: part buffered via arrayBuffer(); giant entries accumulated
  before JSON.parse (incremental streaming deferred to Sprint 7).
- Next: Sprint 3 (Meta parser + normalization hardening).

### 2026-12-14 — Sprint 3: Meta parser + normalization hardening
- Extracted shared adapter helpers (`src/lib/adapters/shared.ts`: tolerant
  JSON shapes, timestamp dialects incl. Meta epoch-seconds, domain
  classifier, 500-char text cap, dedupe key); Google adapter refactored
  onto them with zero test changes (65 lines of duplication removed).
- Meta adapter (`src/lib/adapters/meta.ts`): path-categorized tolerant
  walker — ad interests (distinct advertiser-stated list + timed
  `advertiser-profile` signals), searches, videos watched, interactions;
  about-you/profile counted as coverage only and never emitted as signals
  (identifiers stay out of the stream); HTML exports get re-request-as-JSON
  guidance; corrupt files degrade per-file.
- Normalization (`src/lib/normalize.ts`): cross-source merge with dedupe,
  empty-text filtering, text truncation, sorted canonical stream,
  provenance counts, and a weak same-person heuristic presented as a
  user-overridable suggestion with reasons.
- Worker/client generalized to combined parses (auto-detect Google/Meta,
  both when present); Analyze UI gains source mode, merge toggle,
  advertiser-interests panel, per-source coverage.
- Verified: typecheck/lint/test (47 tests, +13)/build pass; preview smoke
  test 200 for root + worker asset. Two initial test failures were fixture/
  assertion bugs (string-vs-numeric sort, 2-vs-3 overlapping months),
  fixed in the fixture — implementation was correct in both cases.
- Next: Sprint 4 (sanitization gate 🔒: PII scrubber, Payload Preview,
  token/cost estimator). Meta text remains local-only until that gate.

### 2026-12-14 — Sprint 4: sanitization & token budget 🔒
- Hardened `src/lib/scrub.ts`: email, URL query stripping, SSN, card
  (15–16 digit, phone-safe), street address, IPv4, ISO-date → YYYY-MM,
  contextual names (titled / "my name is"), phone, long-token redaction;
  `scrubWithReport` returns per-type counts. Known limits documented in
  the file header (context-free names, non-US formats).
- Gate (`src/lib/gate.ts`): signals → sanitized domain-grouped blocks
  (default 16k tokens / 400 items per block, 2k items/domain cap with
  reported truncation), ~4 chars/token estimator + $-per-1M cost helper,
  deterministic payload fingerprint, and `assertGatePassed()` — the
  structural requirement Sprint 5's sender must satisfy. No send path
  exists in Sprint 4.
- Ollama detection (`src/lib/ollama.ts`): read-only localhost probe with
  timeout; mocked-fetch tests for up/down/HTTP-error.
- UI: Payload Preview panel in Analyze flow (exact block text, redaction
  summary, token/cost estimate with editable illustrative rate, local/
  cloud mode picker, memory-only API key field). Send button disabled
  until preview confirmed (+ key for cloud); confirmation resets whenever
  the payload changes; clicking it in Sprint 4 sends nothing (Sprint 5).
- Verified: typecheck/lint/test (68 tests, +21)/build pass; preview smoke
  200. Caught+fixed one TS nullability and one lint prefer-const en route.
- Next: Sprint 5 (inference pipeline) consuming this gate.

### 2026-12-14 — Sprint 5: inference pipeline
- Core (`src/lib/inference/`): versioned prompts (`persona-v1`, 3 stages),
  tolerant JSON extraction, persona schema + validation, evidence req.
  (`sanitizeProfile` drops evidence-free claims and reports them),
  providers (Ollama `/api/chat` format:json; OpenAI-compatible cloud with
  https-only base URL enforcement, D8), pipeline with gate-first assert,
  one repair retry (provider errors not retried), IndexedDB result cache
  keyed by payload fingerprint, `diffProfiles` stub.
- Rule-based `buildDemoProfile` (no LLM) + shared ProfileView; Analyze
  gate panel now runs real inference (local/cloud, model pickers, Ollama
  model chips with `:cloud` flagged as leaving the device); Demo Mode
  gains preview reports.
- Verified: typecheck/lint/test (86 passed, live test skipped by default;
  +18 inference tests incl. scripted-provider gate/repair/cache matrix).
  **Live run** vs local llama3.1:8b (env-gated test, synthetic data only,
  refuses `:cloud` models): profile produced, 0 dropped claims, 322 s for
  6 calls — local inference works but is slow; cloud BYOK path unit-tested
  with mocked fetch only (no key/endpoint exercised live).
- Next: Sprint 6 (dashboard + export/share card).

### 2026-12-14 — Sprint 6: dashboard, report & export (dark theme)
- Dark-first theming: CSS-variable palette (`:root` dark default,
  `[data-theme="light"]` overrides), persisted toggle in header,
  `initTheme()` before first paint; inputs/links/bars themed in both.
- Report dashboard (`src/pages/ReportPage.tsx`): tier banner (derived
  deterministically: value-tier claim → segment count → in-market →
  emerging), confidence gauges with progressbar semantics, segment/
  hobby tags, anomalies, full ProfileView detail, provenance card.
  Fed from Analyze inference (via `onReportReady`) and Demo previews;
  empty state guides to both.
- Exports (`src/lib/report/export.ts`): standalone Markdown (claims +
  evidence + provenance + dropped list); print stylesheet (report-only,
  white) for PDF via browser print; SVG share card — summary+tier+
  segments only, scrubbed + XML-escaped, explicitly excludes evidence
  and demographics (tested against seeded PII).
- Also fixed en route: Sprint 5's live test used `process.env` without
  Node types — full typecheck now green with a local declaration.
- Verified: typecheck/lint/test (94 passed, 1 skipped live)/build pass;
  preview smoke 200; built CSS verified to contain dark default, light
  override, and print rules. Mobile pass is CSS-only (no device/browser
  visual check performed — honest limit).
- Next: Sprint 7 (hardening & evaluation 🔒).

### 2026-12-14 — Sprint 7: hardening & evaluation 🔒
- Eval harness (`src/lib/eval/harness.ts`, `npm run eval`): ground-truth
  traits per demo persona scored against rule-based profiles over seeds
  42/7/99 → **53/54 traits, precision = recall = 0.974**. Single miss:
  bargain-gamer seed 99 peak hour 18:00 vs trait window ≥20:00 — profile
  reported its actual peak truthfully, so the trait was left untuned
  (floors P≥0.85/R≥0.80 pass). Harness is profile-source-agnostic; a live
  LLM sweep remains possible via the env-gated live test (~5 min/persona
  on this machine's llama3.1:8b) but was not re-run for all personas.
- Security/perf: extractor gained injectable per-entry + total (512 MB)
  decoded caps. **Bug found by new tests and fixed:** truncated zip made
  fflate's final push throw `invalid zip data` out of the extractor —
  now caught, completed entries kept, corruption reported in `skipped`.
  30k-entry perf test proves the 20k/file signal cap truncates cleanly.
  Regression scans: no `dangerouslySetInnerHTML`, no analytics IDs in src.
- Dependencies: `npm audit fix` alone couldn't clear advisories (fix =
  vitest 5, breaking) → upgraded vitest 3→5.1.2, full suite green,
  **0 vulnerabilities** (was 1 moderate + 2 critical). Added `@types/node`.
- A11y: skip link, `:focus-visible` outlines, labelled main landmark
  (existing progressbar/labels re-checked). Real screenshot captured via
  Edge headless from the preview build → `docs/images/app-dark.png`,
  visually verified (dark Wizard tab) and embedded in README.
- Verified: typecheck/lint/test (**107 passed**, 1 skipped live)/eval/
  build pass; preview smoke 200 (earlier builds this sprint).
- MVP sprints complete (0–7). Next: phase 2 backlog (broker PDF
  cross-check, opt-out assistant, timeline, more sources) — pick by value.

### 2026-12-14 — Phase 2 Sprint 8: broker-PDF cross-check
- New "Official records" tab: drop LexisNexis/credit/broker PDFs →
  pdf.js (dynamic import, code-split ~500 kB chunk + 1.3 MB worker asset)
  extracts text locally; heuristic parser pulls employment snippets,
  inquiries, flags (with negation guard — "No eviction records found"
  doesn't flag), possible names, address signals, normalized dates.
- Cross-check vs optional résumé text (date overlaps, title tokens with
  neighbor-line handling) and vs inferred occupation (paper-vs-activity
  gap); findings carry evidence + official dispute links
  (`src/config/disputes.ts`). Deterministic only, no LLM, nothing sent.
  LexisNexis deep link verified 404 live → switched to root URL.
- Verified: typecheck/lint/test (116 passed, +9)/build pass; one false
  positive (résumé title line above date line) found by tests and fixed
  via neighbor-line token collection. Limits: scanned PDFs need OCR
  (detected + messaged, not yet supported); heuristic extraction is
  best-effort across broker formats.
- Next: Phase 2 Sprint 9 (opt-out assistant), then packaging (.exe).

### 2026-12-14 — Phase 2 Sprint 9: opt-out assistant
- `src/config/optouts.ts`: 12 official targets (Google/Meta/TikTok ad
  controls, LexisNexis, Acxiom, Epsilon, LiveRamp, TransUnion marketing,
  Whitepages, Spokeo, BeenVerified, TruePeopleSearch) with instructions,
  effort labels, relevance tags.
- Plan builder (`src/lib/optoutPlan.ts`): platforms first, profile-tag-
  matched brokers boosted to "relevant", rest standard; done-state codec.
  Report tab gains the checklist (progress persisted in localStorage).
  App never submits forms — identity checks stay on provider sites.
- Link audit (`npm run check:links`, now scanning sources+disputes+
  optouts): 16 URLs — most 200; AnnualCreditReport/FTC/TransUnion/
  TruePeopleSearch 403 to bots (real domains); LexisNexis deep path and
  privacy.acxiom.com failed node fetch AND curl → both switched to
  verified root URLs (LexisNexis 302, acxiom.com 200).
- Verified: typecheck/lint/test (121 passed, +5)/build pass.
- Next: Phase 2 Sprint 10 (packaging .exe win-unpack) per user request
  to place it last among this batch.

### 2026-12-14 — Phase 2 Sprint 10: packaging (.exe win-unpack)
- Electron shell (`electron/main.cjs`): contextIsolation on,
  nodeIntegration off, sandbox on; strict CSP injected via
  session.webRequest (same posture as vite preview + file: allowances);
  target=_blank links forced to the system browser.
- `npm run dist:win` (electron-builder `--win --dir`) →
  `release/win-unpacked/Data Mirror.exe` (**239 MB**, default Electron
  icon, unsigned — SmartScreen will warn; code signing is future work).
  Launch-verified: process starts and responds. `release/` + `*.exe`
  gitignored — artifacts are rebuilt, never committed.
- Dependency note: electron/electron-builder dev toolchain introduces
  audit advisories in *build-time* packages; **production tree remains
  0 vulnerabilities** (`npm audit --omit=dev` verified).
- Chosen over Tauri for this batch: no Rust toolchain required, fastest
  path to a win-unpack exe. Bundled local model remains future work.
- Verified: dist build on every step; full test suite re-run below;
  exe launch smoke test passed.
- Remaining backlog (in roadmap order): timeline snapshots, more
  sources (TikTok/X/Spotify/Netflix/Amazon/Apple/Reddit), deletion
  guides, Apple encrypted-zip path, browser companion, Python CLI.

### 2026-12-14 — Bugfix: packaged .exe blank page (reported by user)
- Symptom: win-unpack exe showed only the dark window background.
  Root causes: (1) Vite emitted absolute asset paths (`/assets/…`)
  which 404 under file://; (2) Chromium blocks ES-module scripts over
  file:// (CORS null origin) — so React never loaded. The Sprint 10
  launch smoke test only checked the process responded, not the DOM —
  that gap is why it shipped.
- Fix: `base: "./"` in vite.config.ts (relative assets; web preview
  unaffected) + privileged `app://` protocol in electron/main.cjs
  serving dist/ from the asar with explicit MIME types and traversal
  guard; CSP updated for the app: origin (still no external requests
  except localhost Ollama).
- Verification upgrade: `scripts/verify-packaged.mjs` launches the exe
  with --remote-debugging-port, reads rendered #root text over CDP, and
  captures a screenshot (`docs/images/app-exe.png`, visually verified:
  full Wizard renders incl. all 5 tabs). Use it after every packaging
  change: `npm run dist:win`, launch exe with the flag, run the script.
- Verified: typecheck/lint/test (121 passed)/build pass; exe rebuilt
  and re-verified rendering via CDP (exit 0).

### 2026-12-14 — Phase 2 Sprint 11: timeline snapshots
- `src/lib/snapshots.ts`: IndexedDB-backed report snapshots (index +
  records), deduped by claim-fingerprint (re-runs don't spam), tolerant
  of corrupt index/records; save/list/delete with injectable store.
- App auto-saves each distinct report (inference or demo preview);
  Report tab gains Timeline section: from/to selectors, `diffProfiles`
  diff lines, claims-over-time table (union of claim paths × snapshots),
  per-snapshot delete. Hooks placed before the empty-state guard.
- Verified: typecheck/lint/test (126 passed, +5 snapshot tests)/build
  pass. Caught+fixed one wrong import source (diffProfiles lives in
  pipeline.ts, not schema.ts) at typecheck.
- Next backlog items in order: more sources, deletion guides, Apple
  encrypted-zip path, browser companion, Python CLI — then the final
  polish/adversarial audit sprint requested by the user.

### 2026-12-14 — Phase 2 Sprint 12: more sources
- Shared plumbing: timed-entry walker + generic adapter result moved to
  `adapters/shared.ts`; Meta adapter refactored onto it (19 adapter
  tests unchanged/green); FileCoverage centralized there.
- New adapters (`adapters/extra.ts`): TikTok (nested user_data search/
  video sections, epoch or ISO times), X (window.YTD JS-wrapped tweet/
  like archives), Spotify (extended + legacy streaming shapes ->
  media/audio), Netflix (ViewingActivity.csv incl. quoted commas, JSON
  fallback), Amazon (order records -> e-commerce interactions), Apple
  skeletal (listening/search JSON+CSV under Apple paths; password-
  protected zips still need local unzip — see discussion item).
  Reddit deliberately deferred: HTML-heavy exports + weeks-long waits;
  wizard card says so honestly.
- Worker: source registry with per-source markers; CombinedParseResult
  gains `extra` map; all detected sources merge into one stream.
  Analyze UI: source select + per-source coverage sections; wizard
  cards for all new sources (config single source of truth).
- Verified: typecheck/lint/test (135 passed, +9 source fixtures)/build.
  Caveat: several provider formats are loosely documented — adapters are
  tolerant walkers with coverage reporting rather than exact schemas;
  real-export shape drift will need fixture updates over time.
- Next: Phase 2 Sprint 13 (deletion guides), then discussion items.

### 2026-12-14 — Phase 2 Sprint 13: deletion guides
- `src/config/deletionGuides.ts`: 9 services with official control links
  + concise steps (activity history deletion, auto-delete, viewing
  history hiding, X bulk-delete caveat + credential-tool warning).
  Report tab gains a collapsible Deletion guides section after Opt-outs.
- Link audit (24 URLs across all configs): everything resolves;
  403/429s are bot walls on real domains (AnnualCreditReport, FTC,
  TransUnion, TruePeopleSearch, myaccount.google.com); LexisNexis root
  fails node-fetch TLS but curl-verified 302 earlier — kept, noted.
- Verified: typecheck/lint/test (136 passed, +1 config test)/build;
  check:links run recorded above in session log.
- Stopped here per user request for discussion before: Apple
  encrypted-zip path, browser companion, Python CLI. Final
  polish/adversarial audit sprint remains the last planned step.

### 2026-12-14 — Phase 2 Sprint 14: final polish & adversarial audit
- Fixes from adversarial review: (1) lsGet/lsSet no longer throw when
  localStorage is unavailable (private mode/quota) — persistence degrades
  silently instead of crashing wizard/theme/opt-outs; (2) gate payload
  lines collapse whitespace so untrusted export text cannot inject fake
  `- [date]` record lines into LLM blocks; (3) Markdown claim/anomaly
  lines collapse newlines (no list injection in exports); (4) PDF text
  extraction capped at 500 pages with truncation note; (5) Analyze
  dropzone/file input ignored while a parse is already running.
- A11y: contrast computed numerically — dark muted 7.58:1, dark text
  14.18:1, light muted 5.45:1, accents 9.26:1 (dark) / 5.02:1 (light),
  danger 7.36:1 — all pass WCAG AA for normal text. (DOM checks only;
  no screen-reader device pass performed.)
- Assets: README screenshot regenerated from current build (Edge
  headless, visually verified incl. Official records tab); exe rebuilt
  via `npm run dist:win` and re-verified rendering through CDP
  (`scripts/verify-packaged.mjs` PASS, screenshot updated).
- Verified: typecheck/lint/test (**140 passed**, +4 adversarial tests)/
  eval (53/54, P=R=0.974 unchanged)/build pass; prod audit 0 vulns.
- Residual known limits (accepted, documented): scrubber coverage on
  context-free names/non-US formats; loose provider export shapes;
  no OCR for scanned PDFs; unsigned exe; local-LLM latency (~5 min/run
  on this machine). Backlog items Apple-unlock / browser companion /
  Python CLI remain open decisions for the user.

### YYYY-MM-DD — Title
- What changed / why:
- Verified:
- Next:
-->
