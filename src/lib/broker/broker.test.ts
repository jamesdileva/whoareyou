import { describe, expect, it } from "vitest";
import { extractTextFromPdfDoc, type PdfDocLike } from "./extract";
import { crossCheck, normalizeDatesIn, parseBrokerText } from "./parse";

/** All fixtures fictional (invented names/employers/dates). */
const brokerText = [
  "Name: Alex Example",
  "Consumer Disclosure — Sample Ventures Screening",
  "Employment: Acme Widgets",
  "Job Title: Support Specialist",
  "Employed March 2021 to June 2023",
  "3 inquiries in the last 12 months",
  "Verifier inquiries: SampleHR Inc (Jan 2026)",
  "No eviction records found",
  "Address on file: 742 Evergreen Street",
].join("\n");

describe("extractTextFromPdfDoc", () => {
  it("joins item strings per page with page breaks", async () => {
    const doc: PdfDocLike = {
      numPages: 2,
      async getPage(n) {
        return {
          async getTextContent() {
            return {
              items: n === 1 ? [{ str: "Name: Alex" }, { str: "Example" }] : [{ str: "Page two" }, {}],
            };
          },
        };
      },
    };
    const out = await extractTextFromPdfDoc(doc);
    expect(out.pages).toBe(2);
    expect(out.text).toBe("Name: Alex Example\nPage two ");
  });

  it("caps extraction at 500 pages with a truncation note (Sprint 14)", async () => {
    const doc: PdfDocLike = {
      numPages: 600,
      async getPage(n) {
        return { async getTextContent() { return { items: [{ str: `page-${n}` }] }; } };
      },
    };
    const out = await extractTextFromPdfDoc(doc);
    expect(out.pages).toBe(500);
    expect(out.text).toContain("[TRUNCATED at 500 pages of 600]");
    expect(out.text).not.toContain("page-501");
  });
});

describe("parseBrokerText", () => {
  const record = parseBrokerText(brokerText);

  it("extracts inquiries, employment dates/titles, names, addresses", () => {
    expect(record.inquiriesLast12Months).toBe(3);
    expect(record.possibleNames).toEqual(["Alex Example"]);
    expect(record.addressSignals).toBeGreaterThanOrEqual(1);
    expect(record.employment.length).toBeGreaterThan(0);
    expect(record.employment.flatMap((e) => e.dates)).toContain("2021-03");
  });

  it("does not flag negated mentions ('No eviction records found')", () => {
    expect(record.flags.some((f) => f.keyword === "eviction")).toBe(false);
    const positive = parseBrokerText("Eviction filing recorded 2024-02");
    expect(positive.flags.some((f) => f.keyword === "eviction")).toBe(true);
  });

  it("normalizes multiple date dialects", () => {
    expect(normalizeDatesIn("Mar 2021, 03/2022, 2023-05-17, April 2024")).toEqual([
      "2021-03",
    ].concat(["2022-03", "2023-05", "2024-04"]).sort());
  });
});

describe("crossCheck", () => {
  const record = parseBrokerText(brokerText);

  it("flags a résumé date mismatch with no overlapping month", () => {
    const findings = crossCheck(record, {
      resumeText: "Support Specialist at Acme Widgets\nApril 2021 - June 2023",
    });
    // Résumé says April 2021 start; broker employment window includes March 2021
    // so date sets overlap via June 2023 — construct a true no-overlap case:
    const findings2 = crossCheck(record, {
      resumeText: "Widget Analyst, January 2020 to February 2021",
    });
    expect(findings.some((f) => f.kind === "date")).toBe(false); // overlap exists (2023-06)
    expect(findings2.some((f) => f.kind === "date")).toBe(true);
    const dateFinding = findings2.find((f) => f.kind === "date")!;
    expect(dateFinding.detail).toContain("2021-03");
  });

  it("reports inquiry volume", () => {
    const findings = crossCheck(record, {});
    const inquiry = findings.find((f) => f.kind === "inquiry")!;
    expect(inquiry).toBeDefined();
    expect(inquiry.detail).toContain("3 inquiries");
    expect(inquiry.severity).toBe("warn");
  });

  it("flags possible mixed files from multiple names", () => {
    const mixed = parseBrokerText("Name: Alex Example\nName: Alexandra Sample\n3 inquiries");
    const findings = crossCheck(mixed, {});
    expect(findings.some((f) => f.kind === "mixed-file")).toBe(true);
  });

  it("surfaces behavior-vs-paper gap when titles share nothing", () => {
    const findings = crossCheck(record, { profileOccupation: "3D environment artist" });
    expect(findings.some((f) => f.kind === "behavior-paper")).toBe(true);
  });

  it("produces no findings on a clean minimal record with matching résumé", () => {
    const clean = parseBrokerText(
      ["Name: Alex Example", "Employment: Acme Widgets", "Job Title: Support Specialist", "Employed March 2021 to June 2023"].join("\n"),
    );
    const findings = crossCheck(clean, {
      resumeText: "Support Specialist, Acme Widgets\nMarch 2021 - June 2023",
    });
    expect(findings.filter((f) => f.severity === "warn")).toEqual([]);
  });
});
