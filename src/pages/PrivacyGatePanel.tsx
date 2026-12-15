import { useEffect, useMemo, useState } from "react";
import type { Signal } from "../lib/signals";
import { assertGatePassed, buildPayload, estimateCostUsd } from "../lib/gate";
import { detectOllama, type OllamaStatus } from "../lib/ollama";

type Mode = "local" | "cloud";

/**
 * Sprint 4 🔒 Payload Preview + inference-mode picker.
 * The confirm checkbox + assertGatePassed() are structural requirements:
 * a future sender (Sprint 5) cannot send without the exact payload id
 * confirmed here. Sprint 4 sends nothing anywhere.
 */
export default function PrivacyGatePanel({ signals }: { signals: Signal[] }) {
  const payload = useMemo(() => buildPayload(signals), [signals]);
  const [confirmed, setConfirmed] = useState(false);
  const [mode, setMode] = useState<Mode>("local");
  const [apiKey, setApiKey] = useState("");
  const [pricePerM, setPricePerM] = useState("1.25");
  const [ollama, setOllama] = useState<OllamaStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [gateMsg, setGateMsg] = useState<string | null>(null);

  // Any new payload (new parse / different merge view) voids prior confirmation.
  useEffect(() => {
    setConfirmed(false);
    setGateMsg(null);
  }, [payload.id]);

  const price = Number.parseFloat(pricePerM);
  const estimatedCost = estimateCostUsd(payload.totalTokens, Number.isFinite(price) ? price : 0);
  const cloudReady = mode === "cloud" && apiKey.trim().length > 0;
  const sendDisabled = !confirmed || (mode === "cloud" && !cloudReady);

  async function handleCheckOllama() {
    setChecking(true);
    setOllama(await detectOllama());
    setChecking(false);
  }

  function handleSendAttempt() {
    try {
      assertGatePassed(payload, confirmed ? payload.id : null);
    } catch (err) {
      setGateMsg(err instanceof Error ? err.message : String(err));
      return;
    }
    if (mode === "cloud" && !apiKey.trim()) {
      setGateMsg("Cloud mode needs your API key (held in memory only, never stored).");
      return;
    }
    setGateMsg(
      mode === "local"
        ? "Gate passed for LOCAL mode. Inference arrives in Sprint 5 — in this build nothing was sent anywhere."
        : "Gate passed for CLOUD mode. Inference arrives in Sprint 5 — in this build nothing was sent anywhere.",
    );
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
                ✅ Ollama reachable — models: {ollama.models.join(", ") || "(none pulled yet)"}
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
          <span className="muted">
            Token estimate still applies (context-window limits), but local
            cost is $0.
          </span>
        </p>
      )}

      {mode === "cloud" && (
        <p>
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
        {mode === "local" ? "Send to local model (Sprint 5)" : "Send to cloud (Sprint 5)"}
      </button>
      {sendDisabled && (
        <span className="muted">
          {" "}
          {!confirmed
            ? "Disabled until the preview above is confirmed."
            : "Cloud mode also needs an API key above."}
        </span>
      )}
      {gateMsg !== null && (
        <p role="status" className="notice">
          {gateMsg}
        </p>
      )}
    </section>
  );
}
