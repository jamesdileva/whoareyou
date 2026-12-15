import { useRef, useState } from "react";
import type { GoogleParseResult } from "../lib/adapters/google";
import {
  ParseCancelledError,
  createParserWorker,
  parseGoogleInWorker,
  pingParserWorker,
  type ParseHandle,
} from "../lib/parserClient";
import { summarizeSignals } from "../lib/demo/stats";

type Status = "idle" | "working" | "done" | "error" | "cancelled";

export default function AnalyzePage() {
  const [status, setStatus] = useState<Status>("idle");
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GoogleParseResult | null>(null);
  const [workerStatus, setWorkerStatus] = useState<string | null>(null);
  const handleRef = useRef<ParseHandle | null>(null);

  const stats = result ? summarizeSignals(result.signals) : null;
  const maxHour = stats ? Math.max(1, ...stats.hourHistogram) : 1;

  async function startParse(files: File[]) {
    if (files.length === 0) return;
    setStatus("working");
    setError(null);
    setResult(null);
    setProgress(`Starting on ${files.length} file(s)…`);
    const handle = parseGoogleInWorker(files, setProgress);
    handleRef.current = handle;
    try {
      const parsed = await handle.promise;
      setResult(parsed);
      setStatus("done");
      setProgress(null);
    } catch (err) {
      if (err instanceof ParseCancelledError) {
        setStatus("cancelled");
        setProgress("Parsing cancelled. Nothing was stored.");
      } else {
        setStatus("error");
        setError(err instanceof Error ? err.message : String(err));
        setProgress(null);
      }
    } finally {
      handleRef.current = null;
    }
  }

  async function handlePingWorker() {
    setWorkerStatus("Pinging parser worker…");
    const worker = createParserWorker();
    try {
      const reply = await pingParserWorker(worker);
      setWorkerStatus(`Parser worker replied: ${reply} (smoke test ✓)`);
    } catch (err) {
      setWorkerStatus(`Worker error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      worker.terminate();
    }
  }

  return (
    <>
      <section>
        <h2>Analyze a Google Takeout export</h2>
        <p>
          Drop the <strong>.zip part(s)</strong> from Google Takeout — or the
          unzipped folder's files. Everything is decompressed and parsed in a
          local worker on this device; the archive is never uploaded or
          stored. Large Takeouts (multiple 2 GB parts) are supported.
        </p>
      </section>

      <section
        className="card dropzone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void startParse(Array.from(e.dataTransfer.files));
        }}
      >
        <h3>Drop Takeout files here</h3>
        <p>
          <input
            type="file"
            multiple
            accept=".zip,.json,.html,.txt,.csv,.tsv,.js"
            aria-label="Choose Google Takeout files"
            disabled={status === "working"}
            onChange={(e) => {
              void startParse(e.target.files ? Array.from(e.target.files) : []);
              e.target.value = "";
            }}
          />
        </p>
        {status === "working" && (
          <p role="status">
            {progress}
            <br />
            <button type="button" onClick={() => handleRef.current?.cancel()}>
              Cancel parsing
            </button>
          </p>
        )}
        {status === "cancelled" && <p role="status">{progress}</p>}
        {status === "error" && (
          <p role="alert" className="notice">
            Couldn't parse: {error}
          </p>
        )}
        <p>
          <button type="button" className="quiet" onClick={handlePingWorker}>
            Test parser worker (smoke test)
          </button>
          {workerStatus !== null && <span role="status"> {workerStatus}</span>}
        </p>
      </section>

      {result && stats && (
        <>
          <section className="card" aria-label="Coverage report">
            <h3>Coverage report</h3>
            <p>
              <strong>{result.signals.length}</strong> signals extracted ·{" "}
              {result.coverage.dateFrom ?? "?"} → {result.coverage.dateTo ?? "?"}
            </p>
            <h4>Files found</h4>
            <ul>
              {result.coverage.filesFound.map((f) => (
                <li key={f}>✅ {f}</li>
              ))}
              {result.coverage.filesMissing.map((f) => (
                <li key={f}>⚠️ Missing: {f}</li>
              ))}
            </ul>
            <h4>Per file</h4>
            <ul>
              {result.coverage.perFile.map((f) => (
                <li key={f.file}>
                  <strong>{f.file}</strong>: {f.signals} signals from{" "}
                  {f.entriesParsed} entries
                  {f.error ? ` — ${f.error}` : ""}
                </li>
              ))}
            </ul>
            {result.coverage.truncatedFiles.length > 0 && (
              <p className="notice" role="note">
                Truncated for performance (signal cap reached):{" "}
                {result.coverage.truncatedFiles.join(", ")}. The report notes
                this as a coverage limit.
              </p>
            )}
          </section>

          <section className="card" aria-label="Signal summary">
            <h3>What we found (summaries, no inference yet)</h3>
            <h4>Top domains</h4>
            <ul>
              {stats.topDomains.map(([d, n]) => (
                <li key={d}>
                  {d}: {n}
                </li>
              ))}
            </ul>
            <h4>Most frequent items</h4>
            <ul>
              {stats.topTexts.map(([t, n]) => (
                <li key={t}>
                  “{t}” ×{n}
                </li>
              ))}
            </ul>
            <h4>Activity by hour (UTC)</h4>
            <div className="hour-bars" aria-hidden="true">
              {stats.hourHistogram.map((n, hour) => (
                <div
                  key={hour}
                  className="hour-bar"
                  style={{ height: `${Math.max(4, Math.round((n / maxHour) * 56))}px` }}
                  title={`${hour}:00 UTC — ${n} signals`}
                />
              ))}
            </div>
            <p className="muted">
              Persona inference (demographics, IAB segments) arrives in Sprint
              5 via the privacy gate in Sprint 4 — nothing has been sent
              anywhere.
            </p>
          </section>
        </>
      )}
    </>
  );
}
