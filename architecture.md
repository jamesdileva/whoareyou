# Data Mirror — System Architecture

Canonical technical design. Supersedes the architecture sections of
`roughdraft.md` (kept for history). Product flow in [README.md](README.md);
build order in [sprint-roadmap.md](sprint-roadmap.md); privacy rules in
[privacy-security.md](privacy-security.md) — that doc wins on any conflict
involving user data.

## 1. Goals and non-goals

**Goals**

- Turn a user's own platform exports into an evidence-linked persona report:
  inferred demographics, psychographics, in-market intent / IAB segments,
  anomalies, and (phase 2) discrepancies vs. official broker/screening records.
- Parse locally by default. The user must always be able to answer *"what
  exactly leaves my device?"* before anything does.
- Time-to-first-value under a minute (Demo Mode), even though real exports
  take hours–weeks to arrive ([data-acquisition.md](data-acquisition.md)).

**Non-goals**

- Automating login to, or requesting exports from, user accounts (see
  data-acquisition.md §2 — legally and technically not possible/safe).
- Server-side processing of raw exports, accounts, or analytics/telemetry.
- Presenting inferences as facts. Every claim carries confidence + evidence.
  This is not legal, medical, financial, or employment advice.
- Selling/sharing data, ads, or tracking of any kind.

## 2. Recommended MVP stack (decisions to confirm in Sprint 0)

Web-first, local-first. No install friction, and browser workers already
give us a sandbox for untrusted files.

| Layer | Choice (MVP) | Why / alternative |
|---|---|---|
| App | TypeScript + React + Vite (single-page app) | Fastest path to a polished dashboard; easy .zip-in-browser story |
| Parsing | Web Worker + streaming unzip (`fflate` or JSZip) | UI stays responsive on multi-GB Takeouts; worker is the trust boundary |
| Local storage | IndexedDB (opt-in only, off by default) | Cache parsed signals / wizard state; "delete everything" button |
| Charts/UI | Lightweight chart lib + design-system-lite components | Gauges, timelines, tag clouds |
| Local LLM | Ollama on `localhost` (user-installed), detected by the app | Zero-network mode; app never bundles a model in MVP |
| Cloud LLM | Bring-your-own-key, zero-data-retention endpoints only, payload preview mandatory | Hybrid convenience without silently exfiltrating raw exports |
| Desktop | Tauri packaging (phase 2, optional) | Only if needed for huge files / bundled local model |

Python was mentioned in the draft. It stays viable for the *offline CLI*
variant later, but the browser MVP should not need a Python server — parsing
in JS workers keeps the "zero server upload" promise trivially true.

## 3. System overview

```mermaid
flowchart LR
  A[Provider export<br/>Google Takeout, Meta…] -->|user downloads| B[Data Acquisition Wizard<br/>guides request, tracks wait]
  B --> C[Local Ingestion<br/>streaming unzip in Worker]
  C --> D[Source Adapters<br/>one parser per provider]
  D --> E[Normalization<br/>canonical signal stream]
  E --> F[Sanitization + Token Budget<br/>PII scrub, dedupe, previews]
  F --> G{Inference mode}
  G -->|Local| H[Ollama / local model]
  G -->|Hybrid| I[Cloud API, summaries only]
  H --> J[Persona Synthesis<br/>evidence-linked profile]
  I --> J
  J --> K[Dashboard + Export<br/>report, share card, opt-outs]
  E -.->|demo data| L[Synthetic Demo Mode]
  L --> F
```

Trust boundary: everything left of **Sanitization** never leaves the device.
Everything right of it is opt-in and previewable.

## 4. Module A — Ingestion & source adapters

Input: `.zip` / `.tgz` / already-uncompressed folder dropped by the user.
Decompression streams in a worker; never load a whole archive into memory
(Takeouts routinely exceed 2–50 GB; targets in §8).

**Adapter contract** — every source implements the same shape so adding a
provider is a contained task:

```
detect(files)        -> source id + confidence, or "unknown archive"
validate(files)      -> expected inventory found/missing (drives UI hints)
parse(files, sink)   -> emits normalized signals (see §5), progress + cancel
```

| Source | MVP? | Key files | Gotchas |
|---|---|---|---|
| Google Takeout | ✅ Sprint 2 | `MyActivity.json`, `SearchHistory.json`, `WatchHistory.json`, `Location History.json`, `Chrome.json` | Split archives (2 GB parts — accept all parts), HTML sometimes offered instead of JSON, history may be legitimately empty if paused |
| Meta (FB/IG) | ✅ Sprint 3 | `ads_and_businesses/`, `about_you/`, `interactions/`, `your_topics/` etc. | Must be requested as **JSON, not HTML**; replies/comments/ad-interest names are the most sensitive content — scrub hardest |
| TikTok | Phase 2 | JSON/TXT export (`user_data.txt`/`history…`) | Format varies; TXT needs a tolerant parser |
| X/Twitter | Phase 2 | `data/` archive JSON/JS | JS-wrapped JSON in some exports |
| YouTube-only / Netflix / Spotify / Amazon / Apple / Reddit | Phase 2+ | per-provider exports | Different wait times (Apple/Reddit can take weeks); see data-acquisition.md |

Adapters must tolerate provider format drift: unknown fields ignored,
missing files reported as *coverage gaps* in the report, never a crash.

## 5. Module B — Normalization & feature extraction

Raw dumps are padded with metadata/HTML/timestamps. Output of this module
is one canonical, deduplicated **signal stream** — this schema is the
contract between parsing and inference, so keep it boring and versioned:

```json
{
  "v": 1,
  "source": "google_takeout",
  "kind": "search_query | video_view | ad_click | topic_view | location_ping | interaction",
  "text": "portable 3d printer spool",
  "domain": "e-commerce",
  "ts_bucket": "2026-11",       
  "hour_bucket": 14,            
  "place": "city-level only",   
  "weight": 1.0
}
```

Rules:

- **Coarsen by default:** timestamps → month + hour-of-day buckets; places →
  city/region. Precise trails are reconstructed nowhere in the app.
- Feature extraction: search intent + domain categories (e-commerce,
  technical/code, health, finance…), media/topic clusters, circadian &
  coarse-geography patterns.
- Filtering/dedup: drop automated keep-alives, background pings, duplicate
  clicks, streaming-buffer noise; cap per-domain volume for token budget.
- **Coverage metadata** travels with the stream (which sources/files/date
  ranges were actually present) so the report can say "based on 3 sources,
  2021–2026" — and warn when based on almost nothing.

## 6. Module C — Sanitization & token budget (the privacy gate) ✅ Sprint 4

Implemented in `src/lib/scrub.ts` + `src/lib/gate.ts` + PrivacyGatePanel:
hardened PII scrubber with per-type counts, domain chunking (16k tokens /
400 items per block, 2k/domain cap), token+cost estimator, deterministic
payload fingerprint, and `assertGatePassed()` — Sprint 5's sender must
call it with the fingerprint confirmed in the Payload Preview. No send
path exists before Sprint 5.

Nothing reaches an LLM until it passes this module:

1. **PII scrub** — names, emails, phone numbers, addresses, account IDs,
   free-text identifiers → placeholders (`[PERSON]`, `[EMAIL]`).
2. **Payload preview** — a diff-able view: "these summaries, and only these,
   will be sent." Cloud mode is impossible without confirming this screen.
3. **Token/cost estimate** — projected tokens + rough cost shown *before*
   sending; chunking into 8k–32k-token domain blocks with per-block caps.
4. Consent is per-run, never a buried one-time toggle.

## 7. Module D — Inference engine

Three-stage pipeline (from the draft, hardened):

1. **Domain synthesis** — each stream (search, video, interactions…)
   summarized independently.
2. **Cross-domain mapping** — fuse summaries; surface overlaps and
   contradictions (behavior vs. stated profile).
3. **Ad-broker simulation** — classify into IAB-style segments, in-market
   intent, value tier.

Hardening vs. the draft's free-form Markdown output:

- **Structured JSON output** with a versioned schema (demographics with
  confidence, psychographics, IAB segments, anomalies), validated before
  rendering; free text only inside evidence/notes fields.
- **Evidence-linked claims:** every inferred attribute cites supporting
  signal counts/examples. Claims without evidence are dropped or flagged
  low-confidence — this is the main anti-hallucination control.
- **"Inferred" ≠ "stated":** label claims the user stated (profile/about
  data) separately from claims inferred from behavior.
- Prompts live in one versioned place (extract to `src/inference/prompts/`
  when scaffolded); the draft's system prompt (roughdraft §4) is the seed,
  reframed: the model *audits* inferences ad platforms would make, it does
  not assert them as truth about the user.
- Results cached per dataset hash; re-runs diff against the previous report
  (feeds the phase-2 timeline feature).

## 8. Performance & security constraints

- Handle multi-GB archives via streaming; progress bar + cancel everywhere.
- Zip-slip / path-traversal protection, decompression-size caps, allowlisted
  extensions (`.json/.html/.txt/.csv/.js/.tsv`), no script execution from
  archive content, strict CSP, no third-party requests in local mode
  (verifiable in devtools — it's a feature, advertise it).
- API keys live in memory/session only, never persisted; storage wiped by
  an explicit "Delete my data" action.
- See [privacy-security.md](privacy-security.md) for the full threat model.

## 9. Testing & evaluation strategy

- **Synthetic fixtures only.** Every adapter gets golden-file tests from
  fabricated mini-exports (fictional people, invented queries). Never commit
  real data — see `AGENTS.md`.
- **Evaluation harness (Sprint 7):** generate synthetic personas with known
  ground-truth traits → run the pipeline → score inferred-vs-actual
  precision. Tune prompts/chunking against this, not vibes.
- Redaction tests: seeded PII in fixtures must never appear in outbound
  payloads (asserted in CI).
- Format-drift tests: each adapter tolerates missing/renamed fields.

## 10. Open decisions (resolve in Sprint 0/1, log in worklog.md)

1. ~~Confirm TS/React/Vite MVP (vs. Python CLI first)~~ — **Resolved
   2026-12-14 (worklog D7): TS + React 19 + Vite 6 scaffolded in Sprint 0.**
2. Ollama UX: detect-only vs. guided install instructions (recommend detect +
   clear docs; bundling is phase 2).
3. ~~Cloud providers shortlist under ZDR terms~~ — **Resolved 2026-12-14
   (worklog D8): no vendor hardcoded. Ollama local + user-configured
   OpenAI-compatible endpoint (BYOK, https-only enforced in code).**
4. Phase-2 broker PDF parsing: client-side PDF text extraction
   (pdf.js) vs. user-pasted text. PDFs are messy; scope carefully.
5. Naming/branding finalization ("Data Mirror" is a working title).

## Appendix — persona schema (v1 sketch)

Mirrors roughdraft §4/§5, structured:

- `demographics`: age range, income tier, education, occupation,
  household/relationship status — each `{value, confidence, evidence[]}`
- `psychographics`: hobbies, tech savviness, media habits/attention
- `commercial`: in-market categories (IAB), high-value segments, LTV tier
- `anomalies`: surprising/misleading inferences with the triggering evidence
- `provenance`: sources, coverage, model/provider, prompt version, date
