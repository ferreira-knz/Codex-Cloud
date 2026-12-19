import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), storage: { from: vi.fn() } }));
vi.mock("@/lib/supabase", () => ({ supabase: mock }));
import {
  batchActivity,
  batchPreview,
  brokerOptions,
  dashboardCounts,
  detail,
  filteredBatches,
  listBatches,
  signed,
  stages,
} from "@/lib/data/batches";
const id = "7e7b269b-cb90-4a21-a240-2f22777e0462";
const row = {
  id,
  status: "awaiting_edit",
  detected_property_code: "02816",
  expected_photo_count: 3,
  updated_at: "2026-12-18T12:00:00Z",
  brokers: { full_name: "Corretor" },
  properties: null,
};
function query(result: unknown) {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "order", "range", "eq", "gte", "limit", "maybeSingle", "not"])
    chain[method] = vi.fn().mockReturnValue(chain);
  chain["then"] = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return chain as Record<string, ReturnType<typeof vi.fn>>;
}
beforeEach(() => vi.resetAllMocks());
describe("dashboard data contracts", () => {
  it("applies filters and deterministic pagination without converting the property code", async () => {
    const q = query({ data: [row], count: 21, error: null });
    mock.from.mockReturnValue(q);
    expect(
      await filteredBatches(2, { code: "02816", broker: id, since: "2026-12-18", pending: true }),
    ).toEqual({ rows: [row], total: 21 });
    expect(q["eq"]).toHaveBeenCalledWith("detected_property_code", "02816");
    expect(q["eq"]).toHaveBeenCalledWith("batch_exceptions.status", "open");
    expect(q["gte"]).toHaveBeenCalledWith("created_at", "2026-12-18T00:00:00Z");
    expect(q["range"]).toHaveBeenCalledWith(20, 39);
  });
  it("validates pages and rejects malformed rows", async () => {
    await expect(filteredBatches(0, {})).rejects.toThrow();
    await expect(listBatches(-1)).rejects.toThrow();
    mock.from.mockReturnValue(query({ data: [{ ...row, status: "unknown" }], count: 1 }));
    await expect(listBatches(1)).rejects.toThrow();
  });
  it("handles empty pages and propagates errors", async () => {
    mock.from.mockReturnValue(query({ data: null, count: null }));
    expect(await filteredBatches(1, {})).toEqual({ rows: [], total: 0 });
    mock.from.mockReturnValue(query({ error: new Error("offline") }));
    await expect(filteredBatches(1, {})).rejects.toThrow("offline");
    await expect(listBatches(1)).rejects.toThrow("offline");
  });
  it("requires all nine counters and nonnegative integers", async () => {
    const counts = {
      total_batches: 1,
      by_status: Object.fromEntries(Object.keys(stages).map((s) => [s, 0])),
      open_exceptions: 0,
    };
    mock.rpc.mockResolvedValue({ data: counts });
    expect(await dashboardCounts()).toEqual(counts);
    mock.rpc.mockResolvedValue({ data: { ...counts, by_status: {} } });
    await expect(dashboardCounts()).rejects.toThrow();
    mock.rpc.mockResolvedValue({ error: new Error("denied") });
    await expect(dashboardCounts()).rejects.toThrow("denied");
  });
  it("loads all broker pages and validates them", async () => {
    const first = Array.from({ length: 100 }, () => ({ id, full_name: "Nome" }));
    mock.from.mockReturnValueOnce(query({ data: first })).mockReturnValueOnce(query({ data: [] }));
    expect(await brokerOptions()).toHaveLength(100);
    mock.from.mockReturnValue(query({ error: new Error("denied") }));
    await expect(brokerOptions()).rejects.toThrow("denied");
  });
  it("validates activity and propagates either query error", async () => {
    mock.from
      .mockReturnValueOnce(
        query({ data: [{ id, to_status: "received", created_at: row.updated_at }] }),
      )
      .mockReturnValueOnce(query({ data: [{ id, message: "Verificar" }] }));
    expect((await batchActivity(id)).exceptions).toHaveLength(1);
    mock.from.mockReturnValue(query({ error: new Error("denied") }));
    await expect(batchActivity(id)).rejects.toThrow("denied");
  });
  it("returns missing batches and validates ordered photo pages", async () => {
    mock.from
      .mockReturnValueOnce(query({ data: null }))
      .mockReturnValueOnce(query({ data: [], count: 0 }));
    expect((await detail(id)).batch).toBeNull();
    const photos = query({
      data: [
        {
          id,
          sequence_number: 1,
          display_order: 1,
          original_path: `02816/${id}/original/1.jpg`,
          edited_path: null,
          status: "downloaded",
          last_error: null,
          width: 800,
          height: 600,
        },
      ],
      count: 25,
    });
    mock.from
      .mockReturnValueOnce(
        query({
          data: {
            ...row,
            original_zip_path: null,
            edited_zip_path: null,
            integrity_verified_at: null,
          },
        }),
      )
      .mockReturnValueOnce(photos);
    expect((await detail(id, 2)).photos).toHaveLength(1);
    expect(photos["range"]).toHaveBeenCalledWith(24, 47);
    mock.from.mockReturnValue(query({ error: new Error("offline") }));
    await expect(detail(id)).rejects.toThrow("offline");
  });
  it("signs only allowed buckets and paths for the requested batch, with a short expiry", async () => {
    const createSignedUrl = vi
      .fn()
      .mockResolvedValue({ data: { signedUrl: "https://example.test/private" } });
    mock.storage.from.mockReturnValue({ createSignedUrl });
    expect(await signed("batch-zips", `02816/${id}/original.zip`, id, true)).toBe(
      "https://example.test/private",
    );
    expect(createSignedUrl).toHaveBeenCalledWith(`02816/${id}/original.zip`, 300, {
      download: true,
    });
    await signed("photos-original", `02816/${id}/original/1.jpg`, id);
    expect(createSignedUrl).toHaveBeenLastCalledWith(`02816/${id}/original/1.jpg`, 300, undefined);
    await expect(signed("public", "anything", id)).rejects.toThrow();
    await expect(signed("batch-zips", "02816/other/original.zip", id)).rejects.toThrow();
    createSignedUrl.mockResolvedValue({ data: null });
    await expect(signed("batch-zips", `02816/${id}/original.zip`, id)).rejects.toThrow(
      "Arquivo indisponível",
    );
  });
});

it("loads only one original thumbnail while retaining the downloaded count", async () => {
  const q = query({ data: [{ original_path: `02816/${id}/original/1.jpg` }], count: 3 });
  mock.from.mockReturnValue(q);
  expect(await batchPreview(id)).toEqual({ path: `02816/${id}/original/1.jpg`, downloaded: 3 });
  expect(q["limit"]).toHaveBeenCalledWith(1);
  mock.from.mockReturnValue(query({ data: [], count: 0 }));
  expect(await batchPreview(id)).toEqual({ path: null, downloaded: 0 });
  mock.from.mockReturnValue(query({ error: new Error("denied") }));
  await expect(batchPreview(id)).rejects.toThrow("denied");
});
