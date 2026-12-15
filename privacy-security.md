# Privacy & Security — Data Mirror

This app processes some of the most sensitive data a person has: their full
behavioral history. These rules are product requirements, not decorations.
If a feature conflicts with this doc, change the feature (or amend this doc
deliberately, in the open, in worklog.md).

## 1. Principles

1. **Local by default.** Parsing, storage, and (optionally) inference happen
   on the user's device. No server component exists in the MVP.
2. **Show before you send.** No byte leaves the device without the user
   previewing the exact payload (sanitized summaries only — never raw files).
3. **Coarsen aggressively.** Month/hour buckets, city-level places,
   placeholder-redacted identifiers. We never need (or keep) precision that
   the analysis doesn't use.
4. **No accounts, no analytics, no tracking, no ads.** Nothing to breach
   because nothing is collected.
5. **Delete is one click and total.** Wizard state, cached signals, reports,
   keys — gone, verifiably.

## 2. Threat model (what we're defending against)

| Threat | Mitigation |
|---|---|
| Cloud LLM provider retains/logs payloads | ZDR endpoints only; sanitized summaries only; preview + per-run consent; document provider terms at integration time |
| Raw export exfiltrated via XSS/compromised dep | Strict CSP, no third-party requests in local mode, dependency auditing, worker isolation for parsing |
| Malicious archive (zip-slip, bomb, traversal names) | Streaming extraction with path sanitization, decompression caps, allowlisted extensions, content never executed |
| Shared/lost device | Opt-in persistence only; session-only default; "delete everything"; keys in memory only |
| Accidental commit of real data to this repo | `.gitignore` blocks exports/zips; synthetic fixtures only (AGENTS.md); pre-commit scans are a Sprint 0 task |
| User overshares a report screenshot | Share-card export is redacted by design; warnings on full-report export |
| Browser extensions reading page data | Out of our control — documented limitation; local mode still keeps data on-device |

## 3. Hard rules (🔒 gates in sprint-roadmap.md)

- Raw exports and raw parsed text are **never** sent to any network service.
- Only sanitized, chunked summaries may be sent, and only after Payload
  Preview confirmation for that run.
- API keys: memory/session only, never persisted, never logged.
- Encrypted archives (Apple): password held in memory for decryption only,
  never stored, never sent anywhere.
- No credentials are ever requested for any provider account. No password
  fields for logins. (Acquisition happens on provider sites, §2 of
  data-acquisition.md.)
- Reports label inferences as inferences, carry confidence + evidence, and
  state data coverage honestly. No deterministic-sounding demographic claims.

## 4. Data lifecycle

```
.zip dropped ─► parsed in worker ─► normalized signals ─► summaries ─► report
     │                 │                    │                 │
     └─ never          └─ never             └─ coarsened,     └─ only this
        uploaded          persisted            identifiers      may leave,
        or stored         beyond session       scrubbed         after preview
        by default        by default                           
```

- Persistence (IndexedDB) is opt-in and warned: "stored unencrypted on this
  device/browser profile."
- "Delete my data" wipes storage keys, caches, wizard state, and keys, then
  confirms with a storage-usage check.

## 5. Incident & honesty commitments

- If a privacy bug is found (e.g. unredacted text in a payload), treat it as
  release-blocking; add a regression fixture before fixing.
- Provider ZDR terms change — re-verify at each integration/release; record
  verification date in worklog.md.
- Marketing copy must match reality: "local" means local. When in doubt,
  under-claim.
