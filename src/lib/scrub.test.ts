import { describe, expect, it } from "vitest";
import { scrubPii } from "./scrub";

/**
 * Sprint 0 redaction stub (hardened in Sprint 4): seeded PII in a fixture
 * string must never survive scrubbing. All values here are fictional
 * (555 numbers, example domains) — never real user data.
 */
describe("scrubPii (Sprint 0 stub)", () => {
  it("removes seeded email addresses", () => {
    const fixture = "contact ada.lovelace@example.com about the thing";
    const out = scrubPii(fixture);
    expect(out).not.toContain("ada.lovelace@example.com");
    expect(out).toContain("[EMAIL]");
  });

  it("removes seeded phone-like numbers", () => {
    const fixture = "call +1 (555) 010-2030 after lunch";
    const out = scrubPii(fixture);
    expect(out).not.toContain("555");
    expect(out).toContain("[PHONE]");
  });

  it("leaves ordinary text untouched", () => {
    expect(scrubPii("portable 3d printer spool under $40")).toBe(
      "portable 3d printer spool under $40",
    );
  });
});
