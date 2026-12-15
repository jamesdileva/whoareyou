import { useState } from "react";
import AnalyzePage from "./pages/AnalyzePage";
import DemoPage from "./pages/DemoPage";
import WizardPage from "./pages/WizardPage";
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

  async function handleDeleteAll() {
    await deleteAllLocalData();
    setNotice("All locally stored Data Mirror data has been deleted.");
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
        {page === "wizard" && <WizardPage />}

        {page === "analyze" && <AnalyzePage />}

        {page === "report" && (
          <section>
            <h2>My mirror</h2>
            <p>
              Your evidence-linked persona report arrives in{" "}
              <strong>Sprint 6</strong>: inferred demographics, IAB segments,
              anomalies — every claim showing its evidence and confidence.
              Inference runs from the Analyze tab through the Sprint 4
              privacy gate (Sprint 5: local Ollama or bring-your-own-key
              cloud, evidence-linked claims only); this dashboard is
              Sprint 6.
            </p>
          </section>
        )}

        {page === "demo" && <DemoPage />}
      </main>

      <footer className="app-footer">
        <p>
          Analysis runs 100% locally ·{" "}
          <span>Delete my data</span> (top right) wipes everything stored in
          this browser.
        </p>
      </footer>
    </div>
  );
}
