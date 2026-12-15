import { useMemo, useState } from "react";
import { DEMO_PERSONAS, generateDemoSignals } from "../lib/demo/generate";
import { summarizeSignals } from "../lib/demo/stats";

export default function DemoPage() {
  const [personaId, setPersonaId] = useState(DEMO_PERSONAS[0].id);
  const [seed, setSeed] = useState(42);

  const persona = DEMO_PERSONAS.find((p) => p.id === personaId) ?? DEMO_PERSONAS[0];
  const signals = useMemo(
    () => generateDemoSignals(personaId, seed),
    [personaId, seed],
  );
  const stats = useMemo(() => summarizeSignals(signals), [signals]);
  const maxHour = Math.max(1, ...stats.hourHistogram);

  return (
    <>
      <section>
        <p className="privacy-banner" role="note">
          🎭 <strong>DEMO DATA</strong> — synthetic persona, generated locally.
          Nothing here is real, and nothing leaves this device. This is the
          same signal pipeline your real export will flow through; the LLM
          persona narrative is Sprint 5.
        </p>
        <h2>Demo mode</h2>
        <p>Pick a fictional persona (seeded generator — same seed, same data):</p>
        <div className="page-nav" role="group" aria-label="Demo persona">
          {DEMO_PERSONAS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={p.id === personaId ? "nav-button active" : "nav-button"}
              aria-pressed={p.id === personaId}
              onClick={() => setPersonaId(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
        <p className="muted">
          {persona.blurb} · seed <code>{seed}</code>{" "}
          <button type="button" className="quiet" onClick={() => setSeed((s) => s + 1)}>
            New variation (seed +1)
          </button>
        </p>
      </section>

      <section className="card">
        <h3>Generated signal stream</h3>
        <p>
          <strong>{stats.total}</strong> signals ·{" "}
          {stats.monthFrom} → {stats.monthTo} · domains include{" "}
          {stats.topDomains.slice(0, 3).map(([d]) => d).join(", ")}
        </p>
        <h4>By kind</h4>
        <ul>
          {stats.byKind.map(([kind, n]) => (
            <li key={kind}>
              {kind}: {n}
            </li>
          ))}
        </ul>
        <h4>Most frequent items</h4>
        <ul>
          {stats.topTexts.map(([text, n]) => (
            <li key={text}>
              “{text}” ×{n}
            </li>
          ))}
        </ul>
        <h4>Top places (city-level, coarsened)</h4>
        <p>{stats.topPlaces.map(([place, n]) => `${place} (${n})`).join(" · ")}</p>
        <h4>Activity by hour of day</h4>
        <div className="hour-bars" aria-hidden="true">
          {stats.hourHistogram.map((n, hour) => (
            <div
              key={hour}
              className="hour-bar"
              style={{ height: `${Math.max(4, Math.round((n / maxHour) * 56))}px` }}
              title={`${hour}:00 — ${n} signals`}
            />
          ))}
        </div>
        <p className="muted">
          Hover a bar for its hour. Circadian pattern is one of the signals the
          Sprint 5 inference stage reasons over.
        </p>
      </section>
    </>
  );
}
