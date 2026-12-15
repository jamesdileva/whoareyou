import { useState } from "react";
import { createParserWorker, pingParserWorker } from "./lib/parserClient";
import { deleteAllLocalData } from "./storage/db";

type Page = "wizard" | "analyze" | "report" | "demo";

const PAGES: { id: Page; label: string }[] = [
  { id: "wizard", label: "1 · Get my data" },
  { id: "analyze", label: "2 · Analyze" },
  { id: "report", label: "3 · My mirror" },
  { id: "demo", label: "Demo mode" },
];

export default function App() {
  const [page, setPage] = useState<Page>("wizard");
  const [notice, setNotice] = useState<string | null>(null);
  const [workerStatus, setWorkerStatus] = useState<string | null>(null);

  async function handleDeleteAll() {
    await deleteAllLocalData();
    setNotice("All locally stored Data Mirror data has been deleted.");
  }

  async function handlePingWorker() {
    setWorkerStatus("Pinging parser worker…");
    const worker = createParserWorker();
    try {
      const reply = await pingParserWorker(worker);
      setWorkerStatus(`Parser worker replied: ${reply} (Sprint 0 smoke test ✓)`);
    } catch (err) {
      setWorkerStatus(`Worker error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      worker.terminate();
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <div>
          <h1>Data Mirror</h1>
          <p className="tagline">
            See the digital persona advertisers built about you — from your own
            exports, analyzed on this device.
          </p>
        </div>
        <button type="button" className="danger" onClick={handleDeleteAll}>
          Delete my data
        </button>
      </header>

      <p className="privacy-banner" role="note">
        🔒 Privacy-first: nothing you drop here is uploaded anywhere. Parsing
        happens locally; no account, no analytics, no tracking.
      </p>

      {notice !== null && <p className="notice" role="status">{notice}</p>}

      <nav className="page-nav" aria-label="Main">
        {PAGES.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-current={page === p.id ? "page" : undefined}
            className={page === p.id ? "nav-button active" : "nav-button"}
            onClick={() => setPage(p.id)}
          >
            {p.label}
          </button>
        ))}
      </nav>

      <main>
        {page === "wizard" && (
          <section>
            <h2>Get your data</h2>
            <p>
              Exports come from each provider's official page — Google
              Takeout, Meta's "Download your information", and more. Providers
              prepare the archive server-side; that takes minutes to days and
              can't be automated (see <code>data-acquisition.md</code>).
            </p>
            <p>
              <strong>Sprint 1</strong> builds the guided wizard here: deep
              links, tick-box checklists (JSON, not HTML!), realistic wait
              times, and resume-later state — all stored locally only.
            </p>
          </section>
        )}

        {page === "analyze" && (
          <section>
            <h2>Analyze an export</h2>
            <p>
              Drag-and-drop lands in <strong>Sprint 2</strong> (Google
              Takeout) and <strong>Sprint 3</strong> (Meta). Archives will be
              streamed through a local worker — the file itself never leaves
              this device and is never stored by default.
            </p>
            <p>
              <button type="button" onClick={handlePingWorker}>
                Test parser worker (Sprint 0)
              </button>
            </p>
            {workerStatus !== null && <p role="status">{workerStatus}</p>}
          </section>
        )}

        {page === "report" && (
          <section>
            <h2>My mirror</h2>
            <p>
              Your evidence-linked persona report arrives in{" "}
              <strong>Sprint 6</strong>: inferred demographics, IAB segments,
              anomalies — every claim showing its evidence and confidence.
              Inference itself (local Ollama or bring-your-own-key cloud,
              after the Sprint 4 privacy gate) lands in Sprint 5.
            </p>
          </section>
        )}

        {page === "demo" && (
          <section>
            <h2>Demo mode</h2>
            <p>
              <strong>Sprint 1</strong> adds synthetic personas that flow
              through the real pipeline, so you can see a full report in under
              a minute — no waiting days for Takeout, nothing to upload.
            </p>
          </section>
        )}
      </main>

      <footer className="app-footer">
        <p>
          Sprint 0 scaffold · Analysis runs 100% locally ·{" "}
          <span>Delete my data</span> (top right) wipes everything stored in
          this browser.
        </p>
      </footer>
    </div>
  );
}
