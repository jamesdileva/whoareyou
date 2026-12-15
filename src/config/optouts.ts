/**
 * Opt-out / deletion targets (Phase 2 Sprint 9).
 * Official links only; the app never submits forms with user identity data.
 * Run `npm run check:links` periodically — broker pages move often.
 */

export type OptOutCategory = "platform" | "data broker" | "people search";

export interface OptOutTarget {
  id: string;
  name: string;
  category: OptOutCategory;
  url: string;
  effort: "minutes" | "web form" | "form + ID check" | "mail/phone possible";
  instructions: string[];
  /** relevance keywords matched (lowercase substring) against profile text */
  tags: string[];
}

export const OPT_OUT_TARGETS: OptOutTarget[] = [
  {
    id: "google-ads",
    name: "Google Ads personalization",
    category: "platform",
    url: "https://myadcenter.google.com",
    effort: "minutes",
    instructions: [
      "My Ad Center → Personalized ads → Off.",
      "Also review advertiser categories listed there — that's Google's own mirror of you.",
    ],
    tags: ["google"],
  },
  {
    id: "meta-ads",
    name: "Meta ad preferences",
    category: "platform",
    url: "https://accountscenter.facebook.com/",
    effort: "minutes",
    instructions: [
      "Accounts Center → Your information and permissions → Ad preferences.",
      "Review advertiser topics and activity information from partners; limit where controls exist.",
    ],
    tags: ["meta", "facebook"],
  },
  {
    id: "tiktok-ads",
    name: "TikTok ad personalization",
    category: "platform",
    url: "https://www.tiktok.com/",
    effort: "minutes",
    instructions: [
      "TikTok Settings → Privacy → Personalized ads → Off.",
    ],
    tags: ["tiktok"],
  },
  {
    id: "lexisnexis",
    name: "LexisNexis",
    category: "data broker",
    url: "https://www.lexisnexis.com/",
    effort: "form + ID check",
    instructions: [
      "Request your free Consumer Disclosure report first (see Official records tab).",
      "Follow their opt-out/suppression process for marketing uses; keep the confirmation email.",
    ],
    tags: ["real estate", "property", "vehicle", "mortgage", "address"],
  },
  {
    id: "acxiom",
    name: "Acxiom",
    category: "data broker",
    url: "https://www.acxiom.com/",
    effort: "web form",
    instructions: [
      "Privacy page → request your Personal Data Report (see what categories they hold).",
      "Opt out of marketing segment sharing from the same portal.",
    ],
    tags: ["marketing", "segments", "consumer"],
  },
  {
    id: "epsilon",
    name: "Epsilon",
    category: "data broker",
    url: "https://www.epsilon.com/",
    effort: "web form",
    instructions: [
      "Find Privacy Choices / do-not-sell links (usually footer) and submit an opt-out.",
      "Record the confirmation number somewhere private.",
    ],
    tags: ["marketing", "retail", "loyalty", "shopping"],
  },
  {
    id: "liveramp",
    name: "LiveRamp",
    category: "data broker",
    url: "https://privacymanager.io/",
    effort: "web form",
    instructions: [
      "Privacy Manager → opt out of LiveRamp's identity graph and partner sharing.",
      "Applies across many sites that use LiveRamp login/sync.",
    ],
    tags: ["identity", "sync", "partner"],
  },
  {
    id: "transunion-marketing",
    name: "TransUnion (marketing opt-outs)",
    category: "data broker",
    url: "https://www.transunion.com/",
    effort: "form + ID check",
    instructions: [
      "Separate from credit reports: use TransUnion's opt-out for prescreened/marketing offers.",
      "For credit files themselves, AnnualCreditReport.com (Official records tab) is the path.",
    ],
    tags: ["credit", "prescreened", "loan", "mortgage"],
  },
  {
    id: "whitepages",
    name: "Whitepages",
    category: "people search",
    url: "https://www.whitepages.com/",
    effort: "web form",
    instructions: [
      "Open your listing → Suppression/Opt-out flow (may require creating a free account or verifying the number).",
    ],
    tags: ["address", "phone", "listing"],
  },
  {
    id: "spokeo",
    name: "Spokeo",
    category: "people search",
    url: "https://www.spokeo.com/optout",
    effort: "web form",
    instructions: [
      "Search your name, open your profile, use the opt-out link at the bottom; confirm via email.",
    ],
    tags: ["address", "relatives", "listing"],
  },
  {
    id: "beenverified",
    name: "BeenVerified",
    category: "people search",
    url: "https://www.beenverified.com/",
    effort: "web form",
    instructions: [
      "Find your profile, then use the opt-out/suppression link (footer/help) and confirm by email.",
    ],
    tags: ["address", "relatives", "records"],
  },
  {
    id: "truepeoplesearch",
    name: "TruePeopleSearch",
    category: "people search",
    url: "https://www.truepeoplesearch.com/",
    effort: "web form",
    instructions: [
      "Open your listing → Remove/Opt-Out; confirm with the emailed link.",
    ],
    tags: ["address", "phone", "listing"],
  },
];
