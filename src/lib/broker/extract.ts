/**
 * PDF text extraction over a minimal structural interface, so the logic
 * is testable with fake documents (no pdf.js in unit tests).
 * The real pdf.js wiring lives in BrokerPage (dynamic import, local only).
 */

export interface PdfTextPageLike {
  getTextContent(): Promise<{ items: { str?: unknown }[] }>;
}

export interface PdfDocLike {
  numPages: number;
  getPage(pageNumber: number): Promise<PdfTextPageLike>;
}

export interface ExtractedPdfText {
  text: string;
  pages: number;
}

/** Hard cap so a pathological PDF can't hang the tab (Sprint 14 audit). */
export const MAX_PDF_PAGES = 500;

export async function extractTextFromPdfDoc(doc: PdfDocLike): Promise<ExtractedPdfText> {
  const pageTexts: string[] = [];
  const pageLimit = Math.min(doc.numPages, MAX_PDF_PAGES);
  for (let i = 1; i <= pageLimit; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const line = content.items
      .map((item) => (typeof item.str === "string" ? item.str : ""))
      .join(" ");
    pageTexts.push(line);
  }
  const truncated = doc.numPages > MAX_PDF_PAGES;
  if (truncated) pageTexts.push(`[TRUNCATED at ${MAX_PDF_PAGES} pages of ${doc.numPages}]`);
  return { text: pageTexts.join("\n"), pages: pageLimit };
}
