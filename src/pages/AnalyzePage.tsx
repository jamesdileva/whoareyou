import { useMemo, useRef, useState } from "react";
import {
  ParseCancelledError,
  createParserWorker,
  parseInWorker,
  pingParserWorker,
  type ParseHandle,
  type SourceMode,
} from "../lib/parserClient";
import type { CombinedParseResult } from "../lib/normalize";
import PrivacyGatePanel from "./PrivacyGatePanel";
import { CloudProvider, OllamaProvider } from "../lib/inference/providers";
import {
  runInference,
  type InferenceRequest,
  type InferenceRunResult,
} from "../lib/inference/pipeline";
import { kvCacheStore } from "../lib/inference/cache";
import type { ReportData } from "../lib/report/export";
import { summarizeSignals } from "../lib/demo/stats";
import type { FileCoverage } from "../lib/adapters/google";

type Status = "idle" | "working" | "done" | "error" | "cancelled";

interface CoverageView {
  filesFound: string[];
  filesMissing: string[];
  perFile: FileCoverage[];
  dateFrom: string | null;
  dateTo: string | null;
  truncatedFiles: string[];
}

function CoverageSection({ title, coverage }: { title: string; coverage: CoverageView }) {
  return (
    <section className="card" aria-label={`${title} coverage`}>
      <h3>{title} — coverage</h3>
      <p>
        {coverage.dateFrom ?? "?"} → {coverage.dateTo ?? "?"} · found:{" "}
        {coverage.filesFound.length} · missing: {coverage.filesMissing.length}
      </p>
      <ul>
        {coverage.filesFound.map((f) => (
          <li key={f}>✅ {f}</li>
        ))}
        {coverage.filesMissing.map((f) => (
          <li key={f}>⚠️ Missing: {f}</li>
        ))}
      </ul>
      <h4>Per file</h4>
      <ul>
        {coverage.perFile.map((f) => (
          <li key={f.file}>
            <strong>{f.file}</strong>: {f.signals} signals from {f.entriesParsed} entries
            {f.error ? ` — ${f.error}` : ""}
          </li>
        ))}
      </ul>
      {coverage.truncatedFiles.length > 0 && (
        <p className="notice" role="note">
          Truncated for performance (signal cap): {coverage.truncatedFiles.join(", ")}
        </p>
      )}
    </section>
  );
}

export default function AnalyzePage({
  onReportReady,
}: {
  onReportReady?: (report: ReportData) => void;
}) {
  const [status, setStatus] = useState<Status>("idle");
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CombinedParseResult | null>(null);
  const [sourceMode, setSourceMode] = useState<SourceMode>("auto");
  const [mergeOverride, setMergeOverride] = useState<boolean | null>(null);
  const [workerStatus, setWorkerStatus] = useState<string | null>(null);
  const handleRef = useRef<ParseHandle | null>(null);

  const bothSources = Boolean(result?.google && result?.meta);
  const effectiveMerged = mergeOverride ?? result?.merged.identitySuggestion.likelySame ?? true;

  const viewSignals = useMemo(() => {
    if (!result) return null;
    if (bothSources && !effectiveMerged) {
      return [...(result.google?.signals ?? []), ...(result.meta?.signals ?? [])];
    }
    return result.merged.signals;
  }, [result, bothSources, effectiveMerged]);

  const stats = viewSignals ? summarizeSignals(viewSignals) : null;
  const maxHour = stats ? Math.max(1, ...stats.hourHistogram) : 1;

  async function startParse(files: File[]) {
    if (files.length === 0 || status === "working") return; // Sprint 14: no overlapping parses
    setStatus("working");
    setError(null);
    setResult(null);
    setMergeOverride(null);
    setProgress(`Starting on ${files.length} file(s)…`);
    const handle = parseInWorker(files, sourceMode, setProgress);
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

  async function handleRunInference(req: InferenceRequest): Promise<InferenceRunResult> {
    const provider =
      req.mode === "local"
        ? new OllamaProvider({ model: req.model || undefined })
        : new CloudProvider({
            baseUrl: req.baseUrl ?? "",
            apiKey: req.apiKey ?? "",
            model: req.model,
          });
    const coverageSummary = [
      result?.google
        ? `Google ${result.google.coverage.dateFrom ?? "?"}→${result.google.coverage.dateTo ?? "?"} (${result.google.coverage.filesFound.join(", ")})`
        : null,
      result?.meta
        ? `Meta ${result.meta.coverage.dateFrom ?? "?"}→${result.meta.coverage.dateTo ?? "?"} (${result.meta.coverage.filesFound.join(", ")})`
        : null,
    ]
      .filter(Boolean)
      .join("; ");
    const inferenceResult = await runInference({
      provider,
      payload: req.payload,
      confirmationId: req.confirmationId,
      adInterests: result?.meta?.adInterests ?? [],
      coverageSummary,
      cache: kvCacheStore(),
    });
    onReportReady?.({
      profile: inferenceResult.profile,
      meta: {
        sourceLabel: `Analyze tab (${inferenceResult.providerLabel})`,
        generatedAt: inferenceResult.generatedAt,
        providerLabel: inferenceResult.providerLabel,
        modelId: inferenceResult.modelId,
        promptVersion: inferenceResult.promptVersion,
        droppedClaims: inferenceResult.droppedClaims,
        coverageSummary,
      },
    });
    return inferenceResult;
  }

  return (
    <>
      <section>
        <h2>Analyze an export</h2>
        <p>
          Drop <strong>Google Takeout</strong>,{" "}
          <strong>Meta (Facebook/Instagram)</strong>, TikTok, X, Spotify,
          Netflix, Amazon, or Apple export files — .zip part(s) or the
          unzipped folder's files; mix sources freely. Everything is decompressed
          and parsed in a local worker on this device; nothing is uploaded
          or stored. Multi-part archives are supported.
        </p>
        <label>
          Source:{" "}
          <select
            value={sourceMode}
            onChange={(e) => setSourceMode(e.target.value as SourceMode)}
            disabled={status === "working"}
          >
            <option value="auto">Auto-detect (recommended)</option>
            <option value="google_takeout">Google Takeout</option>
            <option value="meta">Meta (Facebook/Instagram)</option>
            <option value="tiktok">TikTok</option>
            <option value="x">X (Twitter)</option>
            <option value="spotify">Spotify</option>
            <option value="netflix">Netflix</option>
            <option value="amazon">Amazon</option>
            <option value="apple">Apple (unzipped)</option>
          </select>
        </label>
      </section>

      <section
        className="card dropzone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void startParse(Array.from(e.dataTransfer.files));
        }}
      >
        <h3>Drop export files here</h3>
        <p>
          <input
            type="file"
            multiple
            accept=".zip,.json,.html,.txt,.csv,.tsv,.js"
            aria-label="Choose export files"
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
          {bothSources && (
            <section className="card" aria-label="Identity merge">
              <h3>Google + Meta: same person?</h3>
              <p>
                Current view:{" "}
                <strong>
                  {effectiveMerged ? "merged into one stream" : "kept separate"}
                </strong>{" "}
                ({result.merged.duplicatesRemoved} cross-source duplicate(s)
                removed when merged). The heuristic below is only a
                suggestion — you know whose data this is.
              </p>
              <ul>
                {result.merged.identitySuggestion.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              <p>
                <button
                  type="button"
                  aria-pressed={effectiveMerged}
                  className={effectiveMerged ? "nav-button active" : "nav-button"}
                  onClick={() => setMergeOverride(true)}
                >
                  Same person — merge
                </button>{" "}
                <button
                  type="button"
                  aria-pressed={!effectiveMerged}
                  className={!effectiveMerged ? "nav-button active" : "nav-button"}
                  onClick={() => setMergeOverride(false)}
                >
                  Different people — keep separate
                </button>
              </p>
            </section>
          )}

          {result.meta && result.meta.adInterests.length > 0 && (
            <section className="card" aria-label="Advertiser-stated interests">
              <h3>Advertiser-stated interests (Meta's list)</h3>
              <p className="muted">
                These are labels Meta asserts about you — stated profile, not
                behavior. {result.meta.adInterests.length} distinct label(s);
                showing first 120.
              </p>
              <p>
                {result.meta.adInterests.slice(0, 120).map((interest) => (
                  <span key={interest} className="badge interest-chip">
                    {interest}
                  </span>
                ))}
              </p>
            </section>
          )}

          {result.google && (
            <CoverageSection title="Google" coverage={result.google.coverage} />
          )}
          {result.meta && <CoverageSection title="Meta" coverage={result.meta.coverage} />}
          {Object.entries(result.extra ?? {}).map(([id, parsed]) =>
            parsed ? <CoverageSection key={id} title={id} coverage={parsed.coverage} /> : null,
          )}

          <section className="card" aria-label="Signal summary">
            <h3>What we found (summaries, no inference yet)</h3>
            <p>
              <strong>{stats.total}</strong> signals in this view ·{" "}
              {stats.monthFrom ?? "?"} → {stats.monthTo ?? "?"} · by source:{" "}
              {Object.entries(result.merged.bySource)
                .map(([s, n]) => `${s} ${n}`)
                .join(" · ")}
            </p>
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
              5 via the Sprint 4 privacy gate — nothing has been sent anywhere.
            </p>
          </section>

          {viewSignals && (
            <PrivacyGatePanel signals={viewSignals} onRunInference={handleRunInference} />
          )}
        </>
      )}
    </>
  );
}
