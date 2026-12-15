/**
 * Deletion / minimization guides (Phase 2 Sprint 13).
 * Official links only; the app never performs deletions on a user's behalf.
 * Verify URLs with `npm run check:links`.
 */

export interface DeletionGuide {
  id: string;
  service: string;
  url: string;
  scope: string;
  steps: string[];
}

export const DELETION_GUIDES: DeletionGuide[] = [
  {
    id: "google",
    service: "Google",
    url: "https://myaccount.google.com/",
    scope: "Search/YouTube/Maps activity history",
    steps: [
      "My Account → Data & privacy → Web & App Activity / YouTube History → Manage activity.",
      "Delete by date/product, or set auto-delete (3 or 18 months).",
      "Separately, My Ad Center lists the advertiser categories Google holds — turn off personalized ads there.",
    ],
  },
  {
    id: "meta",
    service: "Meta (Facebook/Instagram)",
    url: "https://accountscenter.facebook.com/",
    scope: "Posts, comments, reactions, off-platform activity",
    steps: [
      "Activity Log → review and delete posts/comments/reactions by category and date.",
      "Settings → Accounts Centre → Your information → Off-Facebook activity: disconnect history you don't want linked.",
      "Download first (wizard tab) if you want your own copy before deleting.",
    ],
  },
  {
    id: "tiktok",
    service: "TikTok",
    url: "https://www.tiktok.com/",
    scope: "Watch history, search history, liked videos",
    steps: [
      "Settings and privacy → Content preferences → Watch history → Clear.",
      "Clear search history in the same settings area; unlike videos to de-personalize recommendations.",
    ],
  },
  {
    id: "x",
    service: "X (Twitter)",
    url: "https://x.com/",
    scope: "Posts, likes, media",
    steps: [
      "X has no native bulk delete: delete posts/likes individually from your profile, or request account data first (wizard tab).",
      "Be cautious with third-party auto-delete tools — many ask for account credentials; this app never will.",
    ],
  },
  {
    id: "apple",
    service: "Apple",
    url: "https://privacy.apple.com/",
    scope: "Data associated with your Apple Account",
    steps: [
      "Sign in at privacy.apple.com to request a copy (done — wizard) or request deletion of specific data categories where available.",
      "Account deletion itself lives under Apple Account settings; export first if you want a copy.",
    ],
  },
  {
    id: "amazon",
    service: "Amazon",
    url: "https://www.amazon.com/",
    scope: "Browsing/order history visibility",
    steps: [
      "Privacy Central (from footer) → manage data requests and ad personalization.",
      "Your Orders → archived orders can be hidden from the default view (order records themselves are retained for transaction reasons).",
    ],
  },
  {
    id: "microsoft",
    service: "Microsoft",
    url: "https://privacy.microsoft.com/",
    scope: "Activity history across Microsoft services",
    steps: [
      "Privacy Dashboard → clear activity history per category (browsing, searches, app usage).",
      "Turn off diagnostic/activity collection you don't want going forward.",
    ],
  },
  {
    id: "netflix",
    service: "Netflix",
    url: "https://www.netflix.com/viewingactivity",
    scope: "Viewing history per profile",
    steps: [
      "Account → Profile & parental controls → Viewing activity → hide titles (or hide all).",
      "Hidden titles stop informing recommendations for that profile.",
    ],
  },
  {
    id: "spotify",
    service: "Spotify",
    url: "https://www.spotify.com/",
    scope: "Recently played / listening history",
    steps: [
      "In the app: clear recently played from Home/Library; use Private Session for listening you don't want saved.",
      "Account data requests/deletion live in Spotify's privacy settings (download your data first — wizard tab).",
    ],
  },
];
