# Getting Your Data — Acquisition Guide & Wizard Spec

The single hardest part of Data Mirror is not parsing or prompting: it is
that **valid contributor data does not exist until a provider prepares it**,
and that takes minutes to weeks, through a differently-hidden button on
every platform. This doc (a) describes each source honestly, (b) defines
what "automation" can and cannot mean here, and (c) specs the in-app
Acquisition Wizard so getting data is as painless as physically possible.

## 1. TL;DR

- **Nobody can fully automate this for you** — not us, not a scraper, not a
  browser extension. Every provider requires you to be logged in (with MFA),
  click through their own privacy/export pages, and then they prepare the
  archive server-side and email a time-limited download link.
- What we *can* do: deep-link to the right page, checklist exactly which
  boxes to tick (JSON, not HTML!), tell you the realistic wait, remember
  where you left off, and validate what you download before parsing.
- **Demo Mode first:** synthetic data loads instantly. Users should never
  hit a multi-day wall before seeing value.

## 2. Why full automation is off the table

| Barrier | Reality |
|---|---|
| Authentication | Providers require session login + often 2FA/passkey on *their* domain. Handling user passwords is a non-starter (security + trust + ToS). |
| Bot defenses | CAPTCHAs, device fingerprinting, and rate limits block scripted export requests; attempts can lock the account. |
| Async preparation | Takeout/Meta/Apple etc. build the archive server-side. There is no API to poll-and-fetch faster than their email. |
| Terms of service | Automated account access for export requests violates major platforms' ToS. Official APIs (YouTube Data API, Meta Graph API) do **not** expose "download everything about me" — the export pages exist precisely because the APIs don't. |
| Consent surface | Selecting data categories is a legal consent act; it belongs to the user, on the provider's page. |

**Partial automation that *is* legitimate and valuable:**

- Deep links + pre-filled checklists per provider (in-app wizard).
- Local progress state ("requested Google on Tue, still waiting").
- An **export validator** on drop: detects "you downloaded HTML, re-request
  as JSON", split-archive parts still missing, truncated zips, empty history
  (paused) — with the fix spelled out.
- Optional local reminder (browser notification / calendar file) when a
  download link is expected to expire; providers' links typically die in
  days, so expiry nudges matter.
- A future browser companion could *guide* opt-outs/deletions — never
  submit exports or touch credentials. Phase 2, opt-in only.

## 3. Per-source guides (user-facing content for the wizard)

All links go to providers' official pages; verify destinations at build
time and keep them in one `sources` config (they rot). Times are typical
ranges, not promises.

### Google Takeout — *MVP source, Sprint 2*

- **Where:** takeout.google.com
- **Wait:** minutes to ~2 days (large accounts slower). Download link by
  email; archives split into 2 GB parts; link expires after several days.
- **Select:** My Activity, YouTube and YouTube Music, Chrome, Location
  History (now "Timeline" exports vary), Search — i.e. everything except
  huge media (Photos/Mail) unless wanted. Choose `.json` where offered.
- **Watch out:** "Download once" vs delivery options; missing parts =
  incomplete parse. Empty `MyActivity.json` usually means Web/App Activity
  was paused — tell the user, don't error.

### Meta — Facebook / Instagram Download Your Information — *MVP, Sprint 3*

- **Where:** accountscenter.facebook.com → *Your information and permissions*
  → *Download your information* (same flow serves IG).
- **Wait:** minutes to hours (sometimes a day).
- **Select (critical):** date range **All time**, format **JSON** (never
  HTML for this app), media quality Low (we don't need your photos for a
  persona report — and smaller = faster).
- **Categories the app uses:** Ads and businesses / Ad interests ("about
  you"), interactions, searches, videos watched, off-Facebook activity if
  present. Everything else can stay unticked — wizard should say so.
- **Watch out:** activity fields are the most sensitive in the app;
  comments/messages shouldn't be sent to any LLM (scrubbed in Sprint 4).

### TikTok — *phase 2*

- **Where:** TikTok app/settings → *Download your data* (or the TikTok
  privacy page in browser).
- **Wait:** hours to days. **Format:** JSON if offered, TXT tolerant-parsed.
- **Watch out:** `.txt` structure is quirky; adapter needs fixtures.

### X (Twitter) — *phase 2*

- **Where:** Settings → *Your account* → *Download an archive of your data*.
- **Wait:** ~24 h typical. Archive is a `.zip` of JSON/JS files.

### Netflix / Spotify / Amazon / Apple / Microsoft / Reddit — *phase 2+ backlog*

- **Netflix:** account → *Request your information*; viewing history.
- **Spotify:** privacy.spotify.com → *Download your data*; Extended
  Streaming History must be requested separately and can take up to 30 days.
- **Amazon:** Privacy Central → request a copy of your data (can take days;
  order history is the high-value part).
- **Apple:** privacy.apple.com → *Request a copy of your data* — notoriously
  slow (days to weeks), .zip may be password-protected by Apple; wizard must
  warn and ask for the password locally (never store it).
- **Microsoft:** Privacy Dashboard export — quick, shallow.
- **Reddit:** GDPR data request via privacy portal — can take weeks.
  Low priority; include with honest wait times or not at all.

### Official records & brokers — *phase 2 (the draft's §2 idea, kept)*

Users *manually* request these, then optionally drop PDFs into the app for
cross-checking. The app provides links + explanations, never submits forms
with user identity documents.

- **LexisNexis Consumer Disclosure** — statutory free full-file request
  (property/vehicle/address history, associated contacts). Typically a web
  form + identity verification; mail may be involved.
- **Acxiom Personal Data Report** — privacy.acxiom.com request page.
- **AnnualCreditReport.com** — the federally authorized source for
  Equifax/Experian/TransUnion reports.
- **Background-check firms** (Checkr, Sterling, HireRight…) — only if a
  recent check was run on you; they must provide the report on request.
- Output stages (phase 2): discrepancy detector (dates/titles vs. résumé
  or vs. behavioral profile), mixed-file flags, FCRA dispute action links.

## 4. Acquisition Wizard — product spec (Sprint 1)

Per source, a card with a 5-step state machine, persisted **locally only**:

```
1 Request ──► 2 Waiting ──► 3 Download ──► 4 Drop into app ──► 5 Validated ✓
   │             │                                       │
   └ deep link + └ realistic wait + expiry nudge         └ validator report:
     tick-box                                          JSON? complete?
     checklist                                         coverage summary
```

Wizard card contents: official link (opens provider page), "choose these
options" checklist, expected wait, *which files we need*, and a
**Request-help** explainer ("we can't click this for you — here's why, it's
30 seconds"). Resume-later state in IndexedDB; a "check on it" nudge
button. No account, no email collection, no server.

### Validator rules (v1)

- Wrong format (HTML export) → "Re-request as JSON" with exact steps.
- Split archive with missing parts → list missing part numbers.
- Expected files absent → coverage warning, not failure.
- Date range suspiciously short (e.g. last 30 days default) → warn that a
  fuller history gives a better mirror; offer re-request guidance.
- Empty source (paused history) → explain likely cause.

## 5. Tutorials & in-app help (ship with Sprint 1)

- **60-second start:** Demo Mode → "see your mirror now", then wizard.
- Per-source 3–5 step illustrated cards (screenshots captured at build
  time; text fallback always present — screenshots rot fastest).
- "While you wait" panel: what the report will contain, privacy explainer,
  optional opt-out prep list (phase 2 graduates this into the assistant).
- FAQ: Where's my download link? How long? Is my password needed? (Never.)
  Can I delete my data here? (Yes — one button, local.)

## 6. Rules for anyone touching acquisition code

1. Never ask for, store, or transmit account credentials. No password
   fields — including for Apple-style encrypted zips (password stays in
   memory for the decrypt only, with a loud warning).
2. Never automate clicks on provider pages (extensions included).
3. Links live in one config file with a quarterly/manual link-check task.
4. Wait times are ranges with "typical" labelled; overpromising kills trust.
