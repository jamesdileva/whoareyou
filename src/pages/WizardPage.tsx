import { useMemo, useState } from "react";
import { SOURCES, type SourceId } from "../config/sources";
import { lsGet, lsSet } from "../storage/db";
import {
  ADVANCE_LABEL,
  advanceWizard,
  deserializeWizard,
  resetWizard,
  serializeWizard,
  type WizardState,
} from "../lib/wizard";
import {
  validateExport,
  type FileEntry,
  type ValidationResult,
} from "../lib/validateExport";

const STEP_LABEL: Record<WizardState["step"], string> = {
  "not-started": "Not started",
  requested: "Requested — waiting on provider",
  waiting: "Waiting for download link",
  downloaded: "Downloaded",
  validated: "Validated ✓",
};

function loadState(id: SourceId): WizardState {
  return deserializeWizard(lsGet(`wizard:${id}`));
}

function statusIcon(status: string): string {
  return status === "ok" ? "✅" : status === "warn" ? "⚠️" : "⛔";
}

export default function WizardPage() {
  const [states, setStates] = useState<Record<string, WizardState>>(() =>
    Object.fromEntries(SOURCES.map((s) => [s.id, loadState(s.id)])),
  );
  const [validateSource, setValidateSource] = useState<SourceId>("google_takeout");
  const [result, setResult] = useState<ValidationResult | null>(null);

  const availableSources = useMemo(() => SOURCES.filter((s) => s.available), []);

  function persist(id: SourceId, next: WizardState) {
    setStates((prev) => ({ ...prev, [id]: next }));
    lsSet(`wizard:${id}`, serializeWizard(next));
  }

  function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const entries: FileEntry[] = Array.from(files).map((f) => ({
      name: f.name,
      size: f.size,
    }));
    setResult(validateExport(validateSource, entries));
  }

  return (
    <>
      <section>
        <h2>Get your data</h2>
        <p>
          Providers prepare your archive on their servers — that takes minutes
          to days and can't be automated by anyone (login, MFA, and their
          queue are in the way). So we guide you: official link, exact options
          to tick, realistic wait, and a validator for what you download.
          Nothing here touches your provider password — ever.
        </p>
      </section>

      {SOURCES.map((source) => {
        const state = states[source.id];
        return (
          <section key={source.id} className="card">
            <h3>
              {source.name}{" "}
              {!source.available && <span className="badge">Phase 2</span>}
            </h3>
            <p className="muted">Typical wait: {source.waitTime}</p>
            <p>
              <a href={source.officialUrl} target="_blank" rel="noreferrer">
                Open the official {source.name} export page ↗
              </a>
            </p>
            <ol>
              {source.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {source.checklist.length > 0 && (
              <>
                <h4>Choose these options</h4>
                <ul>
                  {source.checklist.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </>
            )}
            {source.pitfalls.length > 0 && (
              <>
                <h4>Watch out for</h4>
                <ul>
                  {source.pitfalls.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </>
            )}

            {source.available ? (
              <div className="wizard-controls">
                <span className="badge" aria-label={`Status: ${STEP_LABEL[state.step]}`}>
                  {STEP_LABEL[state.step]}
                </span>
                {ADVANCE_LABEL[state.step] !== null && (
                  <button
                    type="button"
                    onClick={() => persist(source.id, advanceWizard(state))}
                  >
                    {ADVANCE_LABEL[state.step]}
                  </button>
                )}
                {state.step !== "not-started" && (
                  <button
                    type="button"
                    className="quiet"
                    onClick={() => persist(source.id, resetWizard())}
                  >
                    Reset
                  </button>
                )}
                {state.updatedAt !== null && (
                  <span className="muted">
                    last updated {new Date(state.updatedAt).toLocaleString()}
                  </span>
                )}
              </div>
            ) : (
              <p className="muted">
                Coming in phase 2 — the checklist above is already written so
                you can request it now and drop it in later.
              </p>
            )}
          </section>
        );
      })}

      <section
        className="card dropzone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          handleFiles(e.dataTransfer.files);
        }}
      >
        <h3>Validate a download</h3>
        <p>
          Drop your export files (or the .zip parts) here to check format,
          missing parts, and expected files <em>before</em> analysis. Files
          are only read for their names/sizes in this browser — nothing is
          uploaded. Full inside-the-zip validation arrives with the parsers
          (Sprint 2/3).
        </p>
        <label>
          Source:{" "}
          <select
            value={validateSource}
            onChange={(e) => {
              setValidateSource(e.target.value as SourceId);
              setResult(null);
            }}
          >
            {availableSources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>{" "}
        <input
          type="file"
          multiple
          aria-label="Choose export files to validate"
          onChange={(e) => handleFiles(e.target.files)}
        />
        {result !== null && (
          <div aria-live="polite">
            <p>
              <strong>{result.fileCount}</strong> file(s) · format:{" "}
              <strong>{result.format.toUpperCase()}</strong> · expected-file
              coverage: <strong>{result.coveragePct}%</strong>
            </p>
            <ul className="check-list">
              {result.checks.map((check) => (
                <li key={check.id}>
                  {statusIcon(check.status)} <strong>{check.label}:</strong>{" "}
                  {check.detail}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="card">
        <h3>While you wait</h3>
        <p>
          Download links expire after a few days — check the email from the
          provider (sometimes it's in spam/promotions). Meanwhile, Demo Mode
          (tab 4) shows you exactly what a report looks like, instantly.
        </p>
        <h3>FAQ</h3>
        <dl>
          <dt>Do you need my password?</dt>
          <dd>
            Never. You log in only on the provider's own site. This app never
            asks for, stores, or transmits credentials.
          </dd>
          <dt>Where is my download link?</dt>
          <dd>
            In your email from the provider (Google/Meta), or as an in-app
            notification (Meta). Provider subject lines usually contain
            "download" / "your information is ready".
          </dd>
          <dt>How long will it really take?</dt>
          <dd>
            Google: minutes to ~2 days. Meta: minutes to hours. Apple/Reddit
            (phase 2): days to weeks. The cards above show typical ranges.
          </dd>
          <dt>Is my state saved?</dt>
          <dd>
            Yes — locally in this browser only (wizard progress, nothing
            else). "Delete my data" at the top wipes it.
          </dd>
          <dt>I downloaded HTML from Meta. Now what?</dt>
          <dd>
            Re-request with format = JSON — the validator above will spell
            out the exact options. HTML exports can't be parsed here.
          </dd>
        </dl>
      </section>
    </>
  );
}
