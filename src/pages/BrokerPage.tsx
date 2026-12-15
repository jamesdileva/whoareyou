import { useState } from "react";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { extractTextFromPdfDoc, type PdfDocLike } from "../lib/broker/extract";
import {
  crossCheck,
  parseBrokerText,
  type BrokerRecord,
  type Finding,
} from "../lib/broker/parse";
import { DISPUTE_LINKS, linksForKind } from "../config/disputes";

/**
 * Phase 2 Sprint 8 — official-records cross-check.
 * PDFs are parsed locally with pdf.js (dynamic import); résumé text and
 * findings never leave the device. Deterministic heuristics only —
 * no LLM is involved in this tab.
 */
export default function BrokerPage({
  profileOccupation,
}: {
  profileOccupation?: string | null;
}) {
  const [record, setRecord] = useState<BrokerRecord | null>(null);
  const [extractedText, setExtractedText] = useState("");
  const [resumeText, setResumeText] = useState("");
  const [findings, setFindings] = useState<Finding[] | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handlePdf(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setStatus(`Extracting text from ${file.name}… (locally, in this browser)`);
    setFindings(null);
    try {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
      const data = await file.arrayBuffer();
      const doc = (await pdfjs.getDocument({ data }).promise) as unknown as PdfDocLike;
      const extracted = await extractTextFromPdfDoc(doc);
      setExtractedText(extracted.text);
      setRecord(parseBrokerText(extracted.text));
      setStatus(
        extracted.text.trim().length < 50
          ? `Extracted only ${extracted.text.length} characters from ${extracted.pages} page(s) — this looks like a scanned/image PDF. Text extraction needs OCR, which isn't built yet.`
          : `Extracted ${extracted.text.length.toLocaleString()} characters from ${extracted.pages} page(s).`,
      );
    } catch (err) {
      setStatus(`Couldn't read that PDF: ${err instanceof Error ? err.message : String(err)}`);
      setRecord(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleResumeFile(file: File | undefined) {
    if (!file) return;
    setResumeText(await file.text());
  }

  function runCheck() {
    if (!record) return;
    const results = crossCheck(record, {
      resumeText: resumeText.trim() ? resumeText : undefined,
      profileOccupation: profileOccupation ?? null,
    });
    setFindings(results);
  }

  return (
    <>
      <section>
        <h2>Official records cross-check</h2>
        <p>
          Request your records first (links below), download the PDF, then
          drop it here. We extract its text <strong>locally</strong> and
          compare it against your résumé (optional) and your inferred
          profile — flagging date/title mismatches, inquiry volume, flags,
          and possible mixed files, with official dispute links. Heuristics
          only: findings say “check this”, never “this is wrong”.
        </p>
        {profileOccupation && (
          <p className="muted">
            Inferred occupation from your last inference: “{profileOccupation}” —
            used for the paper-vs-activity comparison.
          </p>
        )}
      </section>

      <section
        className="card dropzone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void handlePdf(e.dataTransfer.files?.[0]);
        }}
      >
        <h3>1 · Drop a broker/credit PDF</h3>
        <input
          type="file"
          accept=".pdf"
          aria-label="Choose broker or credit report PDF"
          disabled={busy}
          onChange={(e) => {
            void handlePdf(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {status && <p role="status">{status}</p>}
        {record && (
          <div>
            <p>
              <strong>{record.employment.length}</strong> employment snippet(s) ·{" "}
              <strong>{record.flags.length}</strong> flag keyword(s) · inquiries:{" "}
              <strong>{record.inquiriesLast12Months ?? "not detected"}</strong> · names:{" "}
              {record.possibleNames.join(", ") || "none detected"}
            </p>
            <details>
              <summary>Preview extracted text (first 2,000 chars)</summary>
              <pre className="payload-preview">{extractedText.slice(0, 2000)}</pre>
            </details>
          </div>
        )}
      </section>

      <section className="card">
        <h3>2 · (Optional) Paste résumé text</h3>
        <p className="muted">
          Paste plain text or load a .txt résumé. Used locally to compare
          dates/titles against the record.
        </p>
        <textarea
          value={resumeText}
          onChange={(e) => setResumeText(e.target.value)}
          rows={6}
          style={{ width: "100%" }}
          aria-label="Résumé text"
          placeholder="Paste résumé text here…"
        />
        <p>
          <input
            type="file"
            accept=".txt,.md"
            aria-label="Load résumé text file"
            onChange={(e) => {
              void handleResumeFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </p>
        <button type="button" onClick={runCheck} disabled={!record || busy}>
          Run cross-check
        </button>
      </section>

      {findings !== null && (
        <section className="card" aria-label="Cross-check findings">
          <h3>Findings</h3>
          {findings.length === 0 ? (
            <p role="status">No discrepancies detected by these heuristics. This is not a clean bill of health — verify directly with the bureaus below.</p>
          ) : (
            <ul className="check-list">
              {findings.map((f) => (
                <li key={`${f.kind}-${f.detail}`}>
                  <span className="badge">{f.severity === "warn" ? "check" : "info"}</span>{" "}
                  <strong>{f.detail}</strong>
                  {f.evidence.length > 0 && (
                    <div className="muted">Evidence: {f.evidence.join(" · ")}</div>
                  )}
                  <div>
                    {linksForKind(f.kind).map((l) => (
                      <span key={l.id}>
                        <a href={l.url} target="_blank" rel="noreferrer">
                          {l.label} ↗
                        </a>{" "}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="card">
        <h3>Get your records & dispute avenues</h3>
        <ul>
          {DISPUTE_LINKS.map((l) => (
            <li key={l.id}>
              <a href={l.url} target="_blank" rel="noreferrer">
                {l.label} ↗
              </a>{" "}
              — {l.note}
            </li>
          ))}
        </ul>
        <p className="muted">
          This app never submits forms or identity documents for you, and
          nothing here is legal advice. Disputes are filed by you, directly
          with the bureau, under your FCRA rights.
        </p>
      </section>
    </>
  );
}
