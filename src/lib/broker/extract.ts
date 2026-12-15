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

export async function extractTextFromPdfDoc(doc: PdfDocLike): Promise<ExtractedPdfText> {
  const pageTexts: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const line = content.items
      .map((item) => (typeof item.str === "string" ? item.str : ""))
      .join(" ");
    pageTexts.push(line);
  }
  return { text: pageTexts.join("\n"), pages: doc.numPages };
}
