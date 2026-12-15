/**
 * SINGLE SOURCE OF TRUTH for provider acquisition data (data-acquisition.md §6).
 * Provider URLs rot — run `npm run check:links` periodically and fix here only.
 * Wait times are typical ranges, never promises.
 */

export type SourceId =
  | "google_takeout" | "meta" | "tiktok" | "x"
  | "spotify" | "netflix" | "amazon" | "apple" | "reddit";

export interface SourceGuide {
  id: SourceId;
  name: string;
  /** false = shown as a phase-2 card, wizard actions disabled */
  available: boolean;
  officialUrl: string;
  waitTime: string;
  steps: string[];
  checklist: string[];
  /** substrings matched (case-insensitive) against export file paths */
  expectedPatterns: string[];
  pitfalls: string[];
}

export const SOURCES: SourceGuide[] = [
  {
    id: "google_takeout",
    name: "Google Takeout",
    available: true,
    officialUrl: "https://takeout.google.com",
    waitTime: "Minutes to ~2 days (large accounts slower). Link arrives by email and expires after several days.",
    steps: [
      "Open Google Takeout (you'll be logged in on Google's own site).",
      "Tick the products below, choose \"Send download link via email\".",
      "Create export, wait for Google's email, download every part.",
      "Drop the .zip part(s) here — or unzip first and drop the folders.",
    ],
    checklist: [
      "My Activity, YouTube and YouTube Music, Chrome, Location History/Timeline, Search",
      "Skip huge media (Photos/Mail) unless you want them — we don't need them",
      "Format: .json where offered; delivery: email link; split size: 2 GB is fine",
    ],
    expectedPatterns: [
      "MyActivity.json",
      "SearchHistory.json",
      "WatchHistory.json",
      "Location History.json",
      "Chrome.json",
    ],
    pitfalls: [
      "Large exports arrive as multiple takeout-…-001.zip, -002.zip parts — all parts are needed.",
      "An empty MyActivity.json usually means Web & App Activity was paused — that's valid data, we'll flag it, not error.",
    ],
  },
  {
    id: "meta",
    name: "Meta — Facebook / Instagram",
    available: true,
    officialUrl: "https://accountscenter.facebook.com/",
    waitTime: "Minutes to hours (occasionally a day). Notification here + by email.",
    steps: [
      "Open Accounts Center → Your information and permissions → Download your information.",
      "Request a copy for Facebook and/or Instagram.",
      "Wait for the \"your download is ready\" notice, download, then drop it here.",
    ],
    checklist: [
      "Date range: All time (the 30-day default gives a very thin mirror)",
      "Format: JSON — NOT HTML (HTML exports can't be parsed by this app)",
      "Media quality: Low (we don't need your photos, and small = fast)",
      "Categories: ads & businesses / ad interests, about you, interactions, searches, videos watched",
    ],
    expectedPatterns: [
      "ads_and_businesses",
      "about_you",
      "interactions",
      "your_topics",
    ],
    pitfalls: [
      "HTML-format exports are the #1 mistake — the validator will catch it and show you how to re-request as JSON.",
      "Activity/comments are the most sensitive data in the app; they are scrubbed before any summary leaves this device (Sprint 4).",
    ],
  },
  {
    id: "tiktok",
    name: "TikTok",
    available: true,
    officialUrl: "https://www.tiktok.com/",
    waitTime: "Hours to days.",
    steps: [
      "TikTok app → Settings and privacy → Download your data.",
      "Request the export; choose JSON if offered (TXT also parses partially).",
      "Download when ready and drop the file here.",
    ],
    checklist: ["Format: JSON if offered.", "Include activity/search/video history categories."],
    expectedPatterns: ["user_data"],
    pitfalls: ["Export structure varies by version — the parser is tolerant and reports what it recognized."],
  },
  {
    id: "x",
    name: "X (Twitter)",
    available: true,
    officialUrl: "https://x.com/",
    waitTime: "~24 hours typical.",
    steps: [
      "X Settings → Your account → Download an archive of your data.",
      "Confirm via email, wait for the archive, drop the .zip here.",
    ],
    checklist: ["Confirm the email verification prompt."],
    expectedPatterns: ["tweet", "like"],
    pitfalls: ["Archive contains JS-wrapped JSON (window.YTD…) — handled by the parser."],
  },
  {
    id: "spotify",
    name: "Spotify",
    available: true,
    officialUrl: "https://www.spotify.com/",
    waitTime: "Minutes (account data) — Extended Streaming History can take up to 30 days.",
    steps: [
      "privacy.spotify.com → Privacy settings → Download your data.",
      "Request \"Extended streaming history\" separately for the full history file.",
      "Drop the downloaded JSON files here.",
    ],
    checklist: ["Tick Extended streaming history for listening history."],
    expectedPatterns: ["streaming"],
    pitfalls: ["Without Extended Streaming History you only get ~recent history (StreamingHistory0.json)."],
  },
  {
    id: "netflix",
    name: "Netflix",
    available: true,
    officialUrl: "https://www.netflix.com/",
    waitTime: "Hours to days (\"Request your information\").",
    steps: [
      "Netflix Account → Privacy and data → Request your information.",
      "Download the archive; drop ViewingActivity.csv here.",
    ],
    checklist: ["Viewing history is the high-value file for the mirror."],
    expectedPatterns: ["viewingactivity"],
    pitfalls: ["Profiles share one account export — titles may include other household members."],
  },
  {
    id: "amazon",
    name: "Amazon",
    available: true,
    officialUrl: "https://www.amazon.com/",
    waitTime: "Days (Privacy Data Request).",
    steps: [
      "Amazon → Privacy Central → Request your data / privacy data request.",
      "Download when ready; order-history files are what the mirror uses.",
    ],
    checklist: ["Include order history in the request where offered."],
    expectedPatterns: ["order"],
    pitfalls: ["Amazon's export categories vary by region; the parser looks for order records."],
  },
  {
    id: "apple",
    name: "Apple",
    available: true,
    officialUrl: "https://privacy.apple.com/",
    waitTime: "Days to weeks — Apple prepares a (sometimes password-protected) zip.",
    steps: [
      "privacy.apple.com → Request a copy of your data → choose categories.",
      "When the zip arrives (Apple may protect it with a password sent separately), unzip it yourself first, then drop the files here.",
    ],
    checklist: ["Apple Music / listening and Siri/search categories where offered."],
    expectedPatterns: ["apple", "music", "listening"],
    pitfalls: [
      "Password-protected zips can't be opened by the app yet (in-memory unlock is planned — see roadmap discussion). Unzip locally first.",
      "Apple formats vary widely; this parser covers listening/search JSON+CSV.",
    ],
  },
  {
    id: "reddit",
    name: "Reddit",
    available: false,
    officialUrl: "https://www.reddit.com/",
    waitTime: "Can take weeks (GDPR request).",
    steps: ["Reddit privacy portal → data access request."],
    checklist: ["Expect HTML-heavy exports."],
    expectedPatterns: [],
    pitfalls: ["Deferred: HTML-heavy format + multi-week waits. Request now, parser later."],
  },
];

export function getSource(id: SourceId): SourceGuide {
  const source = SOURCES.find((s) => s.id === id);
  if (!source) throw new Error(`Unknown source: ${id}`);
  return source;
}
