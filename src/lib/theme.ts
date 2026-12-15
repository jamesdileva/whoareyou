/** Theme handling: dark-first (Sprint 6), persisted locally, toggleable. */

export type Theme = "dark" | "light";

export const THEME_STORAGE_KEY = "theme";

/** Stored value wins; anything unrecognized falls back to dark (product default). */
export function resolveStoredTheme(raw: string | null): Theme {
  return raw === "light" ? "light" : "dark";
}

/** Applies the resolved theme to <html data-theme> before first paint. */
export function initTheme(): Theme {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(`data-mirror:${THEME_STORAGE_KEY}`);
  } catch {
    stored = null; // storage unavailable (private mode etc.) — dark default
  }
  const theme = resolveStoredTheme(stored);
  document.documentElement.dataset.theme = theme;
  return theme;
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
}
