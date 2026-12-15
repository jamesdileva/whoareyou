import { useEffect, useMemo, useState } from "react";
import type { Signal } from "../lib/signals";
import { assertGatePassed, buildPayload, estimateCostUsd } from "../lib/gate";
import { detectOllama, type OllamaStatus } from "../lib/ollama";
import type { InferenceRequest, InferenceRunResult } from "../lib/inference/pipeline";
import ProfileView from "./ProfileView";

type Mode = "local" | "cloud";

/**
 * Sprint 4 🔒 gate UI + Sprint 5 sender hook.
 * The confirm checkbox + assertGatePassed() are structural requirements:
 * the pipeline re-asserts the gate before any provider contact or cache
 * use. Without onRunInference (e.g. standalone rendering) send stays demo.
 */
export default function PrivacyGatePanel({
  signals,
  onRunInference,
}: {
  signals: Signal[];
  onRunInference?: (req: InferenceRequest) => Promise<InferenceRunResult>;
}) {
  const payload = useMemo(() => buildPayload(signals), [signals]);
  const [confirmed, setConfirmed] = useState(false);
  const [mode, setMode] = useState<Mode>("local");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [pricePerM, setPricePerM] = useState("1.25");
  const [ollama, setOllama] = useState<OllamaStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [gateMsg, setGateMsg] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<InferenceRunResult | null>(null);

  // Any new payload (new parse / different merge view) voids prior confirmation.
  useEffect(() => {
    setConfirmed(false);
    setGateMsg(null);
    setRunResult(null);
  }, [payload.id]);

  const price = Number.parseFloat(pricePerM);
  const estimatedCost = estimateCostUsd(payload.totalTokens, Number.isFinite(price) ? price : 0);
  const cloudReady =
    mode === "cloud" && apiKey.trim().length > 0 && baseUrl.trim().length > 0 && model.trim().length > 0;
  const sendDisabled = !confirmed || running || (mode === "cloud" && !cloudReady);

  async function handleCheckOllama() {
    setChecking(true);
    setOllama(await detectOllama());
    setChecking(false);
  }

  async function handleSendAttempt() {
    try {
      assertGatePassed(payload, confirmed ? payload.id : null);
    } catch (err) {
      setGateMsg(err instanceof Error ? err.message : String(err));
      return;
    }
    if (mode === "cloud") {
      if (!apiKey.trim()) {
        setGateMsg("Cloud mode needs your API key (held in memory only, never stored).");
        return;
      }
      if (!baseUrl.trim() || !model.trim()) {
        setGateMsg("Cloud mode needs a base URL and model name.");
        return;
      }
    }
    if (!onRunInference) {
      setGateMsg("Gate passed — but no inference runner is wired in this view, so nothing was sent.");
      return;
    }
    setRunning(true);
    setGateMsg(null);
    try {
      const result = await onRunInference({
        payload,
        confirmationId: payload.id,
        mode,
        model: model.trim(),
        baseUrl: baseUrl.trim() || undefined,
        apiKey: apiKey.trim() || undefined,
      });
      setRunResult(result);
    } catch (err) {
      setGateMsg(`Inference failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRunning(false);
    }
  }

  return (
    <section className="card" aria-label="Payload preview and privacy gate">
      <h3>🔒 Privacy gate — exactly what would leave this device</h3>
      <p>
        Only these <strong>sanitized summaries</strong> (identifiers replaced,
        timestamps/places already coarsened) may ever be sent to an LLM.
        Raw exports and raw signal text never leave. Preview fingerprint:{" "}
        <code>{payload.id}</code>
      </p>
      <p>
        <strong>{payload.blocks.length}</strong> block(s) ·{" "}
        <strong>{payload.itemCount}</strong> items · ~
        <strong>{payload.totalTokens.toLocaleString()}</strong> tokens
        {payload.truncatedItems > 0 && (
          <> · ⚠️ {payload.truncatedItems} item(s) truncated by caps</>
        )}
      </p>
      <p className="muted">
        Redactions applied:{" "}
        {Object.entries(payload.redactions)
          .map(([k, v]) => `${k} ×${v}`)
          .join(" · ") || "none needed"}
      </p>

      {payload.blocks.map((block) => (
        <div key={block.id}>
          <h4>
            {block.id} — {block.itemCount} items · ~{block.tokens.toLocaleString()} tokens
            {block.truncated && <span className="badge"> truncated</span>}
          </h4>
          <details>
            <summary>Show exact block text</summary>
            <pre className="payload-preview">
              {block.text.length > 6000
                ? `${block.text.slice(0, 6000)}\n… [preview truncated for display; full block is in what would be sent]`
                : block.text}
            </pre>
          </details>
        </div>
      ))}

      <h4>Inference mode</h4>
      <label>
        <input
          type="radio"
          name="inference-mode"
          checked={mode === "local"}
          onChange={() => setMode("local")}
        />{" "}
        Local only (Ollama — nothing leaves this device)
      </label>
      <br />
      <label>
        <input
          type="radio"
          name="inference-mode"
          checked={mode === "cloud"}
          onChange={() => setMode("cloud")}
        />{" "}
        Hybrid cloud (your API key, zero-retention endpoints only)
      </label>

      {mode === "local" && (
        <p>
          <button type="button" onClick={handleCheckOllama} disabled={checking}>
            {checking ? "Checking…" : "Check for Ollama on this machine"}
          </button>{" "}
          {ollama !== null &&
            (ollama.available ? (
              <span role="status">
                ✅ Ollama reachable — models:{" "}
                {ollama.models
                  .map((m) => (m.endsWith(":cloud") ? `${m} ☁ (Ollama Cloud — leaves this device!)` : m))
                  .join(", ") || "(none pulled yet)"}
              </span>
            ) : (
              <span role="status">
                ⚠️ Not reachable at {ollama.baseUrl} ({ollama.error}). Install from{" "}
                <a href="https://ollama.com" target="_blank" rel="noreferrer">
                  ollama.com
                </a>{" "}
                and pull a model, then check again.
              </span>
            ))}
          <br />
          <label>
            Model:{" "}
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="llama3.1 (default)"
              aria-label="Local model name"
            />
          </label>
          {ollama?.available && ollama.models.length > 0 && (
            <span>
              {" "}
              {ollama.models.map((m) => (
                <button
                  key={m}
                  type="button"
                  className="quiet"
                  onClick={() => setModel(m)}
                >
                  {m}
                </button>
              ))}
            </span>
          )}
          <br />
          <span className="muted">
            Token estimate still applies (context-window limits), but local
            cost is $0.
          </span>
        </p>
      )}

      {mode === "cloud" && (
        <p>
          <label>
            Base URL (OpenAI-compatible, https):{" "}
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://your-provider.example/v1"
              aria-label="Cloud base URL"
            />
          </label>
          <br />
          <label>
            Model:{" "}
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="provider model name"
              aria-label="Cloud model name"
            />
          </label>
          <br />
          <label>
            API key (memory only — never stored, never logged):{" "}
            <input
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              aria-label="Cloud API key"
            />
          </label>
          <br />
          <label>
            Assumed price $/1M tokens:{" "}
            <input
              type="number"
              min="0"
              step="0.05"
              value={pricePerM}
              onChange={(e) => setPricePerM(e.target.value)}
              aria-label="Price per million tokens"
            />
          </label>{" "}
          → estimated cost for this payload: <strong>${estimatedCost.toFixed(4)}</strong>{" "}
          <span className="muted">(illustrative rate — verify with your provider)</span>
        </p>
      )}

      <p>
        <label>
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />{" "}
          I previewed the exact payload above (fingerprint <code>{payload.id}</code>) and
          confirm these sanitized summaries may be sent.
        </label>
      </p>
      <button type="button" onClick={handleSendAttempt} disabled={sendDisabled}>
        {running
          ? "Running inference…"
          : mode === "local"
            ? "Run local inference"
            : "Run cloud inference"}
      </button>
      {sendDisabled && !running && (
        <span className="muted">
          {" "}
          {!confirmed
            ? "Disabled until the preview above is confirmed."
            : "Cloud mode also needs base URL, model, and API key above."}
        </span>
      )}
      {gateMsg !== null && (
        <p role="alert" className="notice">
          {gateMsg}
        </p>
      )}

      {runResult && (
        <div>
          <h4>Your mirror (inference result)</h4>
          <ProfileView
            profile={runResult.profile}
            footer={`Provider ${runResult.providerLabel} · model ${runResult.modelId} · prompts ${runResult.promptVersion} · ${runResult.fromCache ? "cached result · " : ""}${new Date(runResult.generatedAt).toLocaleString()} · ${runResult.droppedClaims.length} claim(s) dropped for lack of evidence${runResult.droppedClaims.length ? `: ${runResult.droppedClaims.join(", ")}` : ""}`}
          />
        </div>
      )}
    </section>
  );
}
