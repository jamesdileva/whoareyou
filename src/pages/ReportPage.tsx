import {
  deriveTier,
  profileToMarkdown,
  shareCardSvg,
  type ReportData,
} from "../lib/report/export";
import { useEffect, useMemo, useState } from "react";
import type { Claim, PersonaProfile } from "../lib/inference/schema";
import { flattenClaims } from "../lib/inference/schema";
import { diffProfiles } from "../lib/inference/pipeline";
import {
  deleteSnapshot,
  listSnapshots,
  type ReportSnapshot,
} from "../lib/snapshots";
import { buildOptOutPlan, parseDone, serializeDone } from "../lib/optoutPlan";
import { lsGet, lsSet } from "../storage/db";
import { DELETION_GUIDES } from "../config/deletionGuides";
import ProfileView from "./ProfileView";

/**
 * Sprint 6 dashboard ("My mirror" tab): tier banner, confidence gauges,
 * segment tags, anomalies, full evidence-linked detail, provenance —
 * plus Markdown / redacted share-card / print-PDF exports.
 */

function downloadText(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

interface GaugeItem {
  label: string;
  value: string;
  confidence: number;
}

function collectGauges(profile: PersonaProfile): GaugeItem[] {
  const rows: [string, Claim<string> | Claim<string[]> | null][] = [
    ["Age range", profile.demographics.ageRange],
    ["Income tier", profile.demographics.incomeTier],
    ["Education", profile.demographics.education],
    ["Occupation", profile.demographics.occupation],
    ["Household", profile.demographics.household],
    ["Tech savviness", profile.psychographics.techSavviness],
    ["Media habits", profile.psychographics.mediaHabits],
    ["Value tier", profile.commercial.valueTier],
  ];
  return rows
    .filter(([, claim]) => claim !== null)
    .map(([label, claim]) => ({
      label,
      value: Array.isArray(claim!.value) ? claim!.value.join(", ") : String(claim!.value),
      confidence: claim!.confidence,
    }));
}

export default function ReportPage({
  report,
  onNavigate,
}: {
  report: ReportData | null;
  onNavigate: (tab: "analyze" | "demo") => void;
}) {
  const [doneIds, setDoneIds] = useState<Set<string>>(() => parseDone(lsGet("optouts:done")));
  const optOutPlan = useMemo(() => buildOptOutPlan(report?.profile ?? null), [report]);

  // Timeline snapshots (Phase 2): loaded locally; auto-saved by App on each new report.
  const [snapshots, setSnapshots] = useState<ReportSnapshot[]>([]);
  const [fromId, setFromId] = useState<string | null>(null);
  const [toId, setToId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void listSnapshots().then((loaded) => {
      if (alive) setSnapshots(loaded);
    });
    return () => {
      alive = false;
    };
  }, [report]);

  useEffect(() => {
    if (snapshots.length >= 2) {
      setFromId((prev) => prev ?? snapshots[0].id);
      setToId((prev) => prev ?? snapshots[snapshots.length - 1].id);
    }
  }, [snapshots]);

  const fromSnap = snapshots.find((s) => s.id === fromId) ?? snapshots[0];
  const toSnap = snapshots.find((s) => s.id === toId) ?? snapshots[snapshots.length - 1];
  const timelineDiff = useMemo(
    () =>
      fromSnap && toSnap && fromSnap.id !== toSnap.id
        ? diffProfiles(fromSnap.profile, toSnap.profile)
        : [],
    [fromSnap, toSnap],
  );
  const claimPaths = useMemo(() => {
    const paths = new Set<string>();
    for (const s of snapshots) for (const key of flattenClaims(s.profile).keys()) paths.add(key);
    return [...paths].sort();
  }, [snapshots]);

  async function handleDeleteSnapshot(id: string) {
    await deleteSnapshot(id);
    setSnapshots(await listSnapshots());
    if (fromId === id) setFromId(null);
    if (toId === id) setToId(null);
  }

  function toggleDone(id: string) {
    setDoneIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      lsSet("optouts:done", serializeDone(next));
      return next;
    });
  }

  if (!report) {
    return (
      <section className="card">
        <h2>My mirror</h2>
        <p>No report yet. Run inference on the Analyze tab (through the privacy
        gate), or generate a rule-based demo preview — then your dashboard
        appears here.</p>
        <p>
          <button type="button" onClick={() => onNavigate("analyze")}>
            Go to Analyze
          </button>{" "}
          <button type="button" onClick={() => onNavigate("demo")}>
            Try Demo Mode
          </button>
        </p>
      </section>
    );
  }

  const { profile, meta } = report;
  const tier = deriveTier(profile);
  const gauges = collectGauges(profile);
  const tags = [
    ...(profile.commercial.iabSegments?.value ?? []),
    ...(profile.commercial.inMarket?.value ?? []),
    ...(profile.psychographics.hobbies?.value ?? []),
  ];

  return (
    <>
      <section className="app-header">
        <div>
          <h2>My mirror</h2>
          <p className="muted">Derived from: {meta.sourceLabel}</p>
        </div>
      </section>

      <div className="report-actions no-print">
        <button
          type="button"
          onClick={() =>
            downloadText("data-mirror-report.md", profileToMarkdown(report), "text/markdown")
          }
        >
          Download Markdown report
        </button>
        <button
          type="button"
          onClick={() => downloadText("data-mirror-share-card.svg", shareCardSvg(report), "image/svg+xml")}
        >
          Download redacted share card (SVG)
        </button>
        <button type="button" onClick={() => window.print()}>
          Print / save as PDF
        </button>
      </div>

      <section className="tier-banner" aria-label="Advertiser tier">
        <span className="muted">Overall advertiser-value tier</span>
        <p className="tier-label">{tier.label}</p>
        <p className="muted">{tier.detail}</p>
        {profile.summary && <p>{profile.summary}</p>}
      </section>

      {gauges.length > 0 && (
        <section className="card" aria-label="Confidence gauges">
          <h3>Profile confidence</h3>
          {gauges.map((g) => (
            <div key={g.label} className="gauge-row">
              <span>
                <strong>{g.label}</strong>
                <br />
                <span className="muted">{g.value}</span>
              </span>
              <span
                className="gauge-track"
                role="progressbar"
                aria-valuenow={Math.round(g.confidence * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${g.label} confidence`}
              >
                <span
                  className="gauge-fill"
                  style={{ display: "block", width: `${Math.round(g.confidence * 100)}%` }}
                />
              </span>
              <span>{Math.round(g.confidence * 100)}%</span>
            </div>
          ))}
        </section>
      )}

      {tags.length > 0 && (
        <section className="card" aria-label="Segments and tags">
          <h3>Segments & tags</h3>
          <p>
            {tags.map((tag) => (
              <span key={tag} className="badge interest-chip">
                {tag}
              </span>
            ))}
          </p>
        </section>
      )}

      {profile.anomalies.length > 0 && (
        <section className="card" aria-label="Anomalies">
          <h3>Surprising inferences</h3>
          <ul>
            {profile.anomalies.map((a) => (
              <li key={a.text}>
                {a.text}
                <br />
                <span className="muted">Evidence: {a.evidence.join(" · ")}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card" aria-label="Full report detail">
        <h3>Full report (every claim with evidence)</h3>
        <ProfileView profile={profile} />
      </section>

      <section className="card" aria-label="Timeline">
        <h3>Timeline — how you've changed</h3>
        {snapshots.length < 2 ? (
          <p className="muted">
            Snapshots save automatically (locally) each time a new distinct
            report is generated. Run inference on another export — or a
            different Demo Mode variation — and the comparison will appear
            here. ({snapshots.length} snapshot{snapshots.length === 1 ? "" : "s"} so far.)
          </p>
        ) : (
          <>
            <p>
              <label>
                From:{" "}
                <select value={fromSnap.id} onChange={(e) => setFromId(e.target.value)}>
                  {snapshots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.createdAt.slice(0, 10)} — {s.sourceLabel}
                    </option>
                  ))}
                </select>
              </label>{" "}
              <label>
                To:{" "}
                <select value={toSnap.id} onChange={(e) => setToId(e.target.value)}>
                  {snapshots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.createdAt.slice(0, 10)} — {s.sourceLabel}
                    </option>
                  ))}
                </select>
              </label>
            </p>
            {timelineDiff.length === 0 ? (
              <p role="status">No differences in tracked claims between these snapshots.</p>
            ) : (
              <ul>
                {timelineDiff.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
            <div style={{ overflowX: "auto" }}>
              <table>
                <thead>
                  <tr>
                    <th style={{ textAlign: "left", paddingRight: "1rem" }}>Claim</th>
                    {snapshots.map((s) => (
                      <th key={s.id} style={{ textAlign: "left", paddingRight: "1rem" }}>
                        {s.createdAt.slice(0, 10)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {claimPaths.map((path) => (
                    <tr key={path}>
                      <td style={{ paddingRight: "1rem" }}>{path}</td>
                      {snapshots.map((s) => (
                        <td key={s.id} style={{ paddingRight: "1rem" }}>
                          {flattenClaims(s.profile).get(path) ?? "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h4>Snapshots</h4>
            <ul>
              {snapshots.map((s) => (
                <li key={s.id}>
                  {s.createdAt.slice(0, 10)} — {s.sourceLabel}{" "}
                  <button
                    type="button"
                    className="quiet"
                    onClick={() => void handleDeleteSnapshot(s.id)}
                  >
                    delete
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="card" aria-label="Opt-out checklist">
        <h3>Act on this — opt-out checklist</h3>
        <p className="muted">
          {doneIds.size} of {optOutPlan.length} done (stored locally in this
          browser). Platforms first, then brokers relevant to your profile.
          The app never submits these forms for you — identity checks happen
          on each provider's own site.
        </p>
        <ul className="check-list">
          {optOutPlan.map((item) => (
            <li key={item.id}>
              <label>
                <input
                  type="checkbox"
                  checked={doneIds.has(item.id)}
                  onChange={() => toggleDone(item.id)}
                />{" "}
                <strong>{item.name}</strong>{" "}
                <span className="badge">{item.priority}</span>{" "}
                <span className="muted">
                  {item.category} · effort: {item.effort}
                </span>
              </label>
              <div className="muted">{item.reason}</div>
              <ul>
                {item.instructions.map((inst) => (
                  <li key={inst}>{inst}</li>
                ))}
              </ul>
              <a href={item.url} target="_blank" rel="noreferrer">
                Open official opt-out page ↗
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="card" aria-label="Deletion guides">
        <h3>Deletion guides — change what platforms keep</h3>
        <p className="muted">
          Opting out stops future targeting; deleting history removes the
          past. These are the official controls per service — the app never
          deletes anything for you.
        </p>
        {DELETION_GUIDES.map((guide) => (
          <details key={guide.id}>
            <summary>
              <strong>{guide.service}</strong>{" "}
              <span className="muted">— {guide.scope}</span>
            </summary>
            <ol>
              {guide.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <p>
              <a href={guide.url} target="_blank" rel="noreferrer">
                Open {guide.service} privacy controls ↗
              </a>
            </p>
          </details>
        ))}
      </section>

      <section className="card" aria-label="Provenance">
        <h3>Provenance</h3>
        <ul>
          <li>Source: {meta.sourceLabel}</li>
          {meta.coverageSummary && <li>Coverage: {meta.coverageSummary}</li>}
          {meta.providerLabel && <li>Provider: {meta.providerLabel}</li>}
          {meta.modelId && <li>Model: {meta.modelId}</li>}
          {meta.promptVersion && <li>Prompt version: {meta.promptVersion}</li>}
          {meta.generatedAt && <li>Generated: {new Date(meta.generatedAt).toLocaleString()}</li>}
          {meta.droppedClaims && meta.droppedClaims.length > 0 && (
            <li>Dropped for lack of evidence: {meta.droppedClaims.join(", ")}</li>
          )}
        </ul>
        <p className="muted">
          Inferred attributes are inferences, not facts — and the share card
          above is redacted (no evidence or demographics) by design.
        </p>
      </section>
    </>
  );
}
