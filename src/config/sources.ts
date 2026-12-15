/**
 * SINGLE SOURCE OF TRUTH for provider acquisition data (data-acquisition.md §6).
 * Provider URLs rot — run `npm run check:links` periodically and fix here only.
 * Wait times are typical ranges, never promises.
 */

export type SourceId = "google_takeout" | "meta" | "tiktok" | "x";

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
    available: false,
    officialUrl: "https://www.tiktok.com/",
    waitTime: "Hours to days (phase 2).",
    steps: ["TikTok app → Settings → Download your data."],
    checklist: ["Request JSON if offered."],
    expectedPatterns: [],
    pitfalls: ["TXT exports exist too; the phase-2 parser must tolerate both."],
  },
  {
    id: "x",
    name: "X (Twitter)",
    available: false,
    officialUrl: "https://x.com/",
    waitTime: "~24 hours typical (phase 2).",
    steps: ["Settings → Your account → Download an archive of your data."],
    checklist: ["Confirm via email when prompted."],
    expectedPatterns: [],
    pitfalls: ["Archive contains JS-wrapped JSON in some exports."],
  },
];

export function getSource(id: SourceId): SourceGuide {
  const source = SOURCES.find((s) => s.id === id);
  if (!source) throw new Error(`Unknown source: ${id}`);
  return source;
}
