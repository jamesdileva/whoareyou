import { getSource, type SourceId } from "../config/sources";

/** Minimal file abstraction so the validator works for File[], listings, fixtures. */
export interface FileEntry {
  name: string;
  size?: number;
}

export type CheckStatus = "ok" | "warn" | "error";

export interface ValidationCheck {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface ValidationResult {
  format: "json" | "html" | "mixed" | "unknown";
  checks: ValidationCheck[];
  /** % of expected patterns found (100 when the source defines none) */
  coveragePct: number;
  fileCount: number;
}

function basename(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] ?? path;
}

/** Best-effort source guess from file names (full detection arrives with parsers). */
export function guessSource(files: FileEntry[]): SourceId | null {
  const names = files.map((f) => f.name.toLowerCase()).join("\n");
  if (names.includes("myactivity") || names.includes("takeout-")) return "google_takeout";
  if (names.includes("ads_and_businesses") || names.includes("your_topics")) return "meta";
  return null;
}

export function validateExport(sourceId: SourceId, files: FileEntry[]): ValidationResult {
  const source = getSource(sourceId);
  const checks: ValidationCheck[] = [];

  // --- Format -------------------------------------------------------------
  const lower = files.map((f) => f.name.toLowerCase());
  const hasJson = lower.some((n) => n.endsWith(".json"));
  const hasHtml = lower.some((n) => n.endsWith(".html") || n.endsWith(".htm"));
  const format: ValidationResult["format"] =
    hasJson && hasHtml ? "mixed" : hasJson ? "json" : hasHtml ? "html" : "unknown";

  if (sourceId === "meta" && format === "html") {
    checks.push({
      id: "format",
      label: "Format",
      status: "error",
      detail:
        "This looks like an HTML export, which Data Mirror can't parse. Re-request from Meta with format = JSON (Accounts Center → Download your information → Date range: All time, Format: JSON, Media quality: Low).",
    });
  } else if (format === "mixed") {
    checks.push({
      id: "format",
      label: "Format",
      status: "warn",
      detail: "Both JSON and HTML files found. JSON files will be used; HTML ones ignored.",
    });
  } else if (format === "unknown") {
    checks.push({
      id: "format",
      label: "Format",
      status: "warn",
      detail:
        "No .json/.html files visible at this level. If you dropped the .zip itself, its inner files are checked fully once the parsers land (Sprint 2/3) — zip-part completeness is checked now.",
    });
  } else {
    checks.push({
      id: "format",
      label: "Format",
      status: "ok",
      detail: `Detected ${format.toUpperCase()} export.`,
    });
  }

  // --- Split-archive completeness (…-001.zip, …-002.zip) -------------------
  const partNumbers = files
    .map((f) => /-(\d{3})\.zip$/i.exec(basename(f.name))?.[1])
    .filter((n): n is string => n !== undefined)
    .map((n) => parseInt(n, 10));
  if (partNumbers.length > 0) {
    const unique = [...new Set(partNumbers)].sort((a, b) => a - b);
    const missing: number[] = [];
    for (let n = unique[0]; n <= unique[unique.length - 1]; n++) {
      if (!unique.includes(n)) missing.push(n);
    }
    if (missing.length > 0) {
      checks.push({
        id: "split-parts",
        label: "Archive parts",
        status: "error",
        detail: `Missing part(s): ${missing.map((n) => String(n).padStart(3, "0")).join(", ")}. Download every part from the provider's email before continuing — a missing part means a truncated history.`,
      });
    } else {
      checks.push({
        id: "split-parts",
        label: "Archive parts",
        status: "ok",
        detail: `${unique.length} part(s) present with no gaps (${String(unique[0]).padStart(3, "0")}–${String(unique[unique.length - 1]).padStart(3, "0")}).`,
      });
    }
  }

  // --- Expected-file inventory --------------------------------------------
  const patterns = source.expectedPatterns;
  let coveragePct = 100;
  if (patterns.length > 0) {
    const found = patterns.filter((p) =>
      lower.some((n) => n.includes(p.toLowerCase())),
    );
    const missingPatterns = patterns.filter((p) => !found.includes(p));
    coveragePct = Math.round((found.length / patterns.length) * 100);
    if (found.length === 0) {
      checks.push({
        id: "inventory",
        label: "Expected files",
        status: "warn",
        detail: `None of the expected ${source.name} files are visible yet${
          partNumbers.length > 0
            ? " (expected — they're inside the .zip parts; full inventory arrives with the Sprint 2/3 parsers)"
            : " — if you unzipped the export, make sure you selected the right folder/products"
        }.`,
      });
    } else if (missingPatterns.length > 0) {
      checks.push({
        id: "inventory",
        label: "Expected files",
        status: "warn",
        detail: `Found ${found.length}/${patterns.length}. Missing: ${missingPatterns.join(", ")}. The report will note this as a coverage gap — or re-request including those categories.`,
      });
    } else {
      checks.push({
        id: "inventory",
        label: "Expected files",
        status: "ok",
        detail: `All ${patterns.length} expected file groups found.`,
      });
    }
  }

  // --- Empty-history explainer (Google) ------------------------------------
  if (sourceId === "google_takeout") {
    const myActivity = files.find(
      (f) => basename(f.name).toLowerCase() === "myactivity.json",
    );
    if (myActivity && (myActivity.size ?? 1) < 10) {
      checks.push({
        id: "empty-history",
        label: "Activity history",
        status: "warn",
        detail:
          "MyActivity.json is essentially empty. That usually means Web & App Activity was paused in your Google Account — not a broken export. The mirror will be based on whatever other sources you provide.",
      });
    }
  }

  return { format, checks, coveragePct, fileCount: files.length };
}
