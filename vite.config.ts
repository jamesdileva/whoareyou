import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// CSP is served as a response header (a <meta> tag would also apply in dev,
// where Vite's HMR client needs inline scripts + websockets).
// Production CSP is strict: same-origin only, plus Ollama on localhost —
// nothing else may be contacted from the page at all.
const PROD_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self' http://localhost:11434",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join("; ");

const DEV_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self' ws://localhost:* http://localhost:11434",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join("; ");

export default defineConfig({
  // Relative asset paths so the same dist/ works over http(s) AND inside
  // the Electron shell's app:// protocol (Sprint 10 blank-page fix).
  base: "./",
  plugins: [react()],
  server: { headers: { "Content-Security-Policy": DEV_CSP } },
  preview: { headers: { "Content-Security-Policy": PROD_CSP } },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    setupFiles: ["src/test.setup.ts"],
  },
});
