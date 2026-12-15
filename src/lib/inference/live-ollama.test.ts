import { describe, expect, it } from "vitest";

declare const process: { env: Record<string, string | undefined> };
import { buildPayload } from "../gate";
import { generateDemoSignals } from "../demo/generate";
import { runInference } from "./pipeline";
import { OllamaProvider } from "./providers";

/**
 * LIVE end-to-end verification against a real local Ollama model.
 * Skipped unless DATA_MIRROR_LIVE_OLLAMA=1 (never runs in CI).
 * Synthetic demo signals only — no real user data ever touches a live test.
 * Run: $env:DATA_MIRROR_LIVE_OLLAMA=1; npm test -- src/lib/inference/live-ollama.test.ts
 * Model override: DATA_MIRROR_LIVE_MODEL (default llama3.1:8b).
 * Refuses `:cloud` (Ollama-proxied) models — those leave the device.
 */
const LIVE = process.env.DATA_MIRROR_LIVE_OLLAMA === "1";
const MODEL = process.env.DATA_MIRROR_LIVE_MODEL ?? "llama3.1:8b";

describe.skipIf(!LIVE)("live Ollama inference (manual verification)", () => {
  it(
    "produces an evidence-backed profile from synthetic demo signals",
    { timeout: 900_000 },
    async () => {
      expect(MODEL.endsWith(":cloud")).toBe(false);
      const signals = generateDemoSignals("indie-game-dev", 42, 40);
      const payload = buildPayload(signals);
      expect(payload.blocks.length).toBeGreaterThan(0);

      const provider = new OllamaProvider({ model: MODEL, timeoutMs: 300_000 });
      const result = await runInference({
        provider,
        payload,
        confirmationId: payload.id,
        adInterests: ["game development", "3d modeling"],
        coverageSummary: "Demo synthetic signals, 40 items",
      });

      console.log("LIVE summary:", result.profile.summary);
      console.log("LIVE droppedClaims:", result.droppedClaims);
      expect(result.profile.summary.length).toBeGreaterThan(0);
      expect(result.providerId).toBe("ollama");
      expect(result.modelId).toBe(MODEL);
      // At least one evidenced claim somewhere in the profile.
      const sections = [
        result.profile.demographics,
        result.profile.psychographics,
        result.profile.commercial,
      ];
      const anyClaim = sections.some((s) =>
        Object.values(s).some((c) => c !== null && c.evidence.length > 0),
      );
      expect(anyClaim).toBe(true);
    },
  );
});
