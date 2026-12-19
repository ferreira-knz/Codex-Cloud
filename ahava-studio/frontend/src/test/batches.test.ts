import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
import { safePath, batchId, filtersSchema, stages } from "@/lib/data/batches";
describe("batch boundaries", () => {
  const id = "7e7b269b-cb90-4a21-a240-2f22777e0462";
  it("keeps the leading zero in the property code", () => {
    expect(filtersSchema.parse({ code: "02816" }).code).toBe("02816");
    expect(safePath(`02816/${id}/original/1.jpg`, id)).toBe(`02816/${id}/original/1.jpg`);
  });
  it("rejects traversal, encoded paths and cross-batch files", () => {
    for (const p of [
      `02816/${id}/../x`,
      "02816/other/a",
      `02816/${id}/%2e%2e/a`,
      `02816/${id}/a\\b`,
    ])
      expect(() => safePath(p, id)).toThrow();
  });
  it("rejects invalid filters and identities", () => {
    expect(() => batchId.parse("02816")).toThrow();
    expect(() => filtersSchema.parse({ code: "x),id.gt.0" })).toThrow();
    expect(() => filtersSchema.parse({ broker: "invalid" })).toThrow();
    expect(() => filtersSchema.parse({ since: "bad" })).toThrow();
  });
  it("contains every stage without conflating failures", () =>
    expect(Object.keys(stages)).toHaveLength(9));
});
