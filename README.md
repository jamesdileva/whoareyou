# Data Mirror

**See the digital persona that advertisers, platforms, and data brokers have built about you — from your own exported data, analyzed locally on your device.**

Data Mirror (working title, from `roughdraft.md`) takes archives you already have a legal right to download — Google Takeout, Meta / Facebook / Instagram, TikTok, and more — parses them **entirely on your machine**, and produces a transparent report: inferred demographics, psychographics, in-market intent (IAB segments), and the surprising or wrong inferences made about you. A later phase cross-checks this against official broker/screening records (LexisNexis, credit reports) to flag discrepancies.

> Status: **MVP complete (Sprints 0–7) + Phase 2 underway** — acquisition
> wizard, Google/Meta/TikTok/X/Spotify/Netflix/Amazon/Apple parsers,
> privacy gate, evidence-linked local/cloud
> inference, dark dashboard with exports, hardened/eval-tested build
> (53/54 traits, 0 vulnerabilities), plus the Official Records tab
> (local broker-PDF cross-check), opt-out assistant, timeline snapshots,
> final adversarial audit, and a Windows
> `.exe` (win-unpack) desktop build. Remaining phase-2 backlog in
> sprint-roadmap.md.
> Privacy is the product: raw exports are never uploaded. See [privacy-security.md](privacy-security.md).

![Data Mirror — Acquisition Wizard in dark mode (real screenshot of the Sprint 7 build)](docs/images/app-dark.png)

*The Acquisition Wizard in the dark-first theme (a light toggle is in the header).*

## Running locally

Requires Node 20+.

```powershell
npm install
npm run dev     # dev server (relaxed CSP for HMR)
npm run build   # production build into dist/
npm run preview # serves dist/ with the strict production CSP
npm test        # Vitest (includes redaction + storage-delete tests)
npm run typecheck; npm run lint
npm run check:links  # verify provider URLs in src/config/sources.ts still resolve
npm run eval         # ground-truth precision/recall over synthetic personas (Sprint 7)
```

Try it: tab 1 walks you through requesting a Google/Meta export (and
validates a download by file names); tab 4 (Demo Mode) generates a synthetic
persona instantly — no uploads, nothing leaves the device.

The shell has four tabs (Get my data / Analyze / My mirror / Demo mode).
The Analyze tab's "Test parser worker" button is the Sprint 0 smoke test.
"Delete my data" (top right) wipes everything stored in this browser.

## Desktop build (.exe, Windows unpacked)

```powershell
npm run dist:win   # production build + electron-builder --win --dir
# → release/win-unpacked/Data Mirror.exe  (portable folder; no installer)
```

The Electron shell (`electron/main.cjs`) loads the production build with
context isolation (no node integration in the renderer), injects the same
strict CSP as `vite preview`, and opens provider links in your system
browser. `release/` is gitignored — rebuild artifacts locally rather than
committing a 239 MB binary. (`npm run start:electron` runs the shell
against an existing `dist/` build without packaging.)

## The hardest problem is not the analysis — it's getting the data

Exports take minutes to weeks, every provider hides the download button somewhere different, and they can't be fully automated (login, MFA, CAPTCHAs, and provider-side preparation are all on the provider's clock). Data Mirror handles this honestly:

- a **guided Acquisition Wizard** (deep links, per-source checklists, wait-time expectations, resume-later state), and
- a **Demo Mode** with synthetic data so you get value in under a minute instead of days.

See **[data-acquisition.md](data-acquisition.md)** — read this before writing parser code.

## Documentation map

| Document | What it's for |
|---|---|
| [architecture.md](architecture.md) | Canonical system design: modules, data flow, stack decisions, inference schema, open decisions |
| [sprint-roadmap.md](sprint-roadmap.md) | Milestone-by-milestone plan with tasks, acceptance criteria, and a parking lot of phase-2 ideas |
| [data-acquisition.md](data-acquisition.md) | How users actually obtain each export; what can/cannot be automated; per-source step guides |
| [privacy-security.md](privacy-security.md) | Threat model and the hard privacy rules every feature must obey |
| [AGENTS.md](AGENTS.md) | Instructions for AI agents / contributors working in this repo |
| [worklog.md](worklog.md) | Chronological log of decisions and progress (update it as you build) |
| [roughdraft.md](roughdraft.md) | The original idea draft. Historical source material — the docs above supersede it where they differ |

## How it will be used (target flow)

1. **Request** — the wizard walks you to each provider's official export page (Google Takeout, Meta Download Your Information, …). Nothing is automated on your account; you stay logged in on the provider's own site.
2. **Wait** — provider emails a download link (minutes to days). The wizard remembers where you left off, locally.
3. **Drop** — drag the `.zip` onto the app. Parsing happens in a local worker; the archive never leaves the device.
4. **Review what's sent** — before any optional cloud inference, you preview the *sanitized summaries only* that would leave the device. Local-only (Ollama) mode sends nothing anywhere.
5. **Read your mirror** — demographic/psychographic profile, IAB segments, evidence for every claim, and what to fix/opt out of next.

## Roadmap at a glance

Sprint 0 scaffolding → **Sprint 1: Acquisition Wizard + Demo Mode** → Sprint 2: Google parser → Sprint 3: Meta parser + normalization → Sprint 4: sanitization/token budget → Sprint 5: inference pipeline → Sprint 6: dashboard/export → Sprint 7: hardening & evaluation. Phase 2: more sources, broker-PDF cross-check, opt-out assistant, timeline comparison. Details: [sprint-roadmap.md](sprint-roadmap.md).

## Contributing

Read [AGENTS.md](AGENTS.md) first — especially the privacy rules (synthetic test data only, never commit real exports; see `.gitignore`).
