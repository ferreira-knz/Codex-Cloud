import { describe, expect, it } from "vitest";
import { parseWhole, parseHttps, parseSecretName } from "@/lib/validation/settings";
describe("settings validation", () => {
  it("requires positive integer minutes and nonnegative retries", () => {
    expect(parseWhole("0", 1).ok).toBe(false);
    expect(parseWhole("1", 1)).toEqual({ ok: true, value: 1 });
    expect(parseWhole("0", 0)).toEqual({ ok: true, value: 0 });
    for (const s of ["-1", "1.5", "1e3", "abc", "2147483648"]) {
      expect(parseWhole(s, 0).ok, s).toBe(false);
    }
  });
  it("accepts only HTTPS API URLs without credentials", () => {
    expect(parseHttps("https://api.example.com/v1").ok).toBe(true);
    for (const s of [
      "http://api.example.com",
      "https://key:secret@api.example.com",
      "javascript:alert(1)",
      "abc",
    ]) {
      expect(parseHttps(s).ok).toBe(false);
    }
  });
  it("accepts secret names, never arbitrary secret values", () => {
    expect(parseSecretName("IMOVIEW_API_KEY")).toEqual({ ok: true, value: "IMOVIEW_API_KEY" });
    for (const s of ["sk-private-secret", "a.b.c", "https://example.com", ""]) {
      expect(parseSecretName(s).ok).toBe(false);
    }
  });
});
