import { describe, expect, it } from "vitest";
import { scrubPii, scrubWithReport } from "./scrub";

/**
 * Privacy-gate leak tests: seeded fictional PII must never survive
 * scrubbing. All values invented (555 numbers, example domains, fake
 * people/addresses) — never real user data.
 */
describe("scrubPii (Sprint 0 stub contract)", () => {
  it("removes seeded email addresses", () => {
    const out = scrubPii("contact ada.lovelace@example.com about the thing");
    expect(out).not.toContain("ada.lovelace@example.com");
    expect(out).toContain("[EMAIL]");
  });

  it("removes seeded phone-like numbers", () => {
    const out = scrubPii("call +1 (555) 010-2030 after lunch");
    expect(out).not.toContain("555");
    expect(out).toContain("[PHONE]");
  });

  it("leaves ordinary text untouched", () => {
    expect(scrubPii("portable 3d printer spool under $40")).toBe(
      "portable 3d printer spool under $40",
    );
    expect(scrubPii("internationalization of mechanical keyboards")).toBe(
      "internationalization of mechanical keyboards",
    );
  });
});

describe("scrubWithReport (Sprint 4 hardened)", () => {
  it("redacts URLs' query strings but keeps the path", () => {
    const { text, counts } = scrubWithReport(
      "see https://shop.example.com/item?id=42&token=SECRET123 for details",
    );
    expect(text).not.toContain("SECRET123");
    expect(text).toContain("https://shop.example.com/item?[REDACTED]");
    expect(counts["url-query"]).toBe(1);
  });

  it("redacts SSN-shaped and card-shaped numbers", () => {
    const { text, counts } = scrubWithReport("ssn 123-45-6789 card 4111 1111 1111 1111");
    expect(text).not.toContain("123-45-6789");
    expect(text).not.toContain("4111");
    expect(counts.ssn).toBe(1);
    expect(counts.card).toBe(1);
  });

  it("does not mislabel a phone number as a card", () => {
    const { text, counts } = scrubWithReport("call 555-010-2030");
    expect(text).toContain("[PHONE]");
    expect(counts.card).toBeUndefined();
  });

  it("redacts street addresses and IP addresses", () => {
    const { text, counts } = scrubWithReport("meet at 742 Evergreen Street, ping 192.168.0.1");
    expect(text).not.toContain("Evergreen");
    expect(text).not.toContain("192.168.0.1");
    expect(counts.address).toBe(1);
    expect(counts.ip).toBe(1);
  });

  it("coarsens ISO timestamps in text to YYYY-MM", () => {
    const { text, counts } = scrubWithReport("event on 2026-03-14T23:12:00.000Z confirmed");
    expect(text).toContain("2026-03");
    expect(text).not.toContain("2026-03-14");
    expect(counts.date).toBe(1);
  });

  it("redacts contextual person names", () => {
    const { text, counts } = scrubWithReport("Dr. Jane Smith said my name is John Doe");
    expect(text).not.toContain("Jane Smith");
    expect(text).not.toContain("John Doe");
    expect(text).toContain("[PERSON]");
    expect(counts.name).toBe(2);
  });

  it("redacts long token-shaped strings but keeps long plain words", () => {
    const { text, counts } = scrubWithReport(
      "session aB3dE5gH7jK9mN2pQ4sT6vW8 ended, internationalization efforts continue",
    );
    expect(text).not.toContain("aB3dE5gH7jK9mN2pQ4sT6vW8");
    expect(text).toContain("[TOKEN]");
    expect(text).toContain("internationalization");
    expect(counts.token).toBe(1);
  });

  it("counts every redaction type in a combined fixture", () => {
    const fixture =
      "Dr. Jane Smith (jane@example.com, 555-010-2030) at 742 Evergreen Street; " +
      "ssn 123-45-6789, card 4111 1111 1111 1111, ip 10.0.0.9, on 2026-01-05";
    const { text, counts } = scrubWithReport(fixture);
    for (const leaked of ["Jane Smith", "jane@example.com", "555", "Evergreen", "123-45-6789", "4111", "10.0.0.9", "2026-01-05"]) {
      expect(text).not.toContain(leaked);
    }
    expect(counts.email).toBe(1);
    expect(counts.phone).toBe(1);
    expect(counts.address).toBe(1);
    expect(counts.ssn).toBe(1);
    expect(counts.card).toBe(1);
    expect(counts.ip).toBe(1);
    expect(counts.date).toBe(1);
    expect(counts.name).toBe(1);
  });
});
