import { describe, expect, it } from "vitest";
import { resolveStoredTheme } from "./theme";

describe("resolveStoredTheme", () => {
  it("defaults to dark with nothing stored", () => {
    expect(resolveStoredTheme(null)).toBe("dark");
  });
  it("honors an explicit light choice", () => {
    expect(resolveStoredTheme("light")).toBe("light");
  });
  it("honors dark and ignores garbage", () => {
    expect(resolveStoredTheme("dark")).toBe("dark");
    expect(resolveStoredTheme("solarized")).toBe("dark");
    expect(resolveStoredTheme("")).toBe("dark");
  });
});
