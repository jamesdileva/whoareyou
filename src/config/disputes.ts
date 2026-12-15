/**
 * Official dispute / disclosure links for broker-record findings.
 * Homepage-level URLs only (deep links rot — run `npm run check:links`).
 * The app never submits forms or identity documents on a user's behalf.
 */

export type FindingKind = "date" | "title" | "behavior-paper" | "flag" | "inquiry" | "mixed-file";

export interface DisputeLink {
  id: string;
  label: string;
  url: string;
  note: string;
  kinds: FindingKind[];
}

export const DISPUTE_LINKS: DisputeLink[] = [
  {
    id: "annualcreditreport",
    label: "AnnualCreditReport.com",
    url: "https://www.annualcreditreport.com",
    note: "Federally authorized free credit reports (Equifax/Experian/TransUnion).",
    kinds: ["flag", "inquiry", "mixed-file", "date"],
  },
  {
    id: "lexisnexis",
    label: "LexisNexis Consumer Disclosure",
    url: "https://www.lexisnexis.com/",
    note: "Free statutory full-file disclosure: property, vehicle, address history. Identity verification required.",
    kinds: ["flag", "mixed-file", "date", "title"],
  },
  {
    id: "acxiom",
    label: "Acxiom Privacy & Data Report",
    url: "https://privacy.acxiom.com",
    note: "Request Acxiom's personal data report and marketing profile categories.",
    kinds: ["flag", "behavior-paper", "inquiry"],
  },
  {
    id: "ftc",
    label: "FTC — Identity Theft & Credit Repair",
    url: "https://www.ftc.gov",
    note: "Your FCRA dispute rights explained by the regulator (search \"dispute\").",
    kinds: ["flag", "mixed-file", "date", "title", "behavior-paper", "inquiry"],
  },
];

export function linksForKind(kind: FindingKind): DisputeLink[] {
  return DISPUTE_LINKS.filter((l) => l.kinds.includes(kind));
}
