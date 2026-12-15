import { useEffect, useState } from "react";
import AnalyzePage from "./pages/AnalyzePage";
import DemoPage from "./pages/DemoPage";
import BrokerPage from "./pages/BrokerPage";
import ReportPage from "./pages/ReportPage";
import WizardPage from "./pages/WizardPage";
import type { ReportData } from "./lib/report/export";
import { saveSnapshot } from "./lib/snapshots";
import { applyTheme, THEME_STORAGE_KEY, type Theme } from "./lib/theme";
import { deleteAllLocalData, lsSet } from "./storage/db";

type Page = "wizard" | "analyze" | "report" | "records" | "demo";

const PAGES: { id: Page; label: string }[] = [
  { id: "wizard", label: "1 · Get my data" },
  { id: "analyze", label: "2 · Analyze" },
  { id: "report", label: "3 · My mirror" },
  { id: "records", label: "4 · Official records" },
  { id: "demo", label: "Demo mode" },
];

export default function App() {
  const [page, setPage] = useState<Page>("wizard");
  const [notice, setNotice] = useState<string | null>(null);
  const [report, setReport] = useState<ReportData | null>(null);

  // Timeline (Phase 2): persist each distinct report as a local snapshot.
  useEffect(() => {
    if (report) void saveSnapshot(report).catch(() => undefined);
  }, [report]);
  const [theme, setTheme] = useState<Theme>(
    () => (document.documentElement.dataset.theme === "light" ? "light" : "dark"),
  );

  function toggleTheme() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    applyTheme(next);
    lsSet(THEME_STORAGE_KEY, next);
  }

  async function handleDeleteAll() {
    await deleteAllLocalData();
    setNotice("All locally stored Data Mirror data has been deleted.");
  }

  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="app-header">
        <div>
          <h1>Data Mirror</h1>
          <p className="tagline">
            See the digital persona advertisers built about you — from your own
            exports, analyzed on this device.
          </p>
        </div>
        <div className="header-actions">
          <button type="button" onClick={toggleTheme} aria-label="Toggle color theme">
            {theme === "dark" ? "Light mode" : "Dark mode"}
          </button>
          <button type="button" className="danger" onClick={handleDeleteAll}>
            Delete my data
          </button>
        </div>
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

      <main id="main-content" tabIndex={-1}>
        {page === "wizard" && <WizardPage />}

        {page === "analyze" && <AnalyzePage onReportReady={setReport} />}

        {page === "report" && <ReportPage report={report} onNavigate={setPage} />}

        {page === "records" && (
          <BrokerPage
            profileOccupation={report?.profile.demographics.occupation?.value ?? null}
          />
        )}

        {page === "demo" && <DemoPage onReportReady={setReport} />}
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
