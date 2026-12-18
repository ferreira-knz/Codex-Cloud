import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  results: [] as { data: unknown; error: unknown; count?: number | null }[],
  calls: [] as { table: string; method: string; args: unknown[] }[],
}));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const method of [
        "select",
        "order",
        "range",
        "eq",
        "is",
        "in",
        "or",
        "insert",
        "update",
        "delete",
        "maybeSingle",
      ]) {
        chain[method] = (...args: unknown[]) => {
          mock.calls.push({ table, method, args });
          return chain;
        };
      }
      chain["then"] = (resolve: (value: unknown) => unknown) =>
        Promise.resolve(mock.results.shift() ?? { data: [], error: null }).then(resolve);
      return chain;
    },
  },
}));
import {
  accountsQuery,
  ownProfileQuery,
  settingsQuery,
  usersQuery,
  saveAccount,
  saveOwnProfile,
  saveSettings,
} from "@/lib/data/settings";
import {
  brokersQuery,
  unknownSendersQuery,
  listBrokers,
  listUnknownSenders,
  createBroker,
  updateBroker,
  deleteBroker,
  setBrokerActive,
} from "@/lib/data/brokers";
const run = (options: unknown) => (options as { queryFn: () => Promise<unknown> }).queryFn();
beforeEach(() => {
  mock.results = [];
  mock.calls = [];
});
describe("settings reads", () => {
  it("uses singleton=1 and reads a missing singleton without creating it", async () => {
    mock.results.push({ data: null, error: null });
    expect(await run(settingsQuery())).toBeNull();
    expect(mock.calls).toContainEqual({
      table: "app_settings",
      method: "eq",
      args: ["singleton", 1],
    });
    expect(mock.calls.some((c) => c.method === "insert")).toBe(false);
  });
  it("reads only own profile and casts bigint chat ID to text", async () => {
    const row = { id: "me", telegram_chat_id: "-9223372036854775808" };
    mock.results.push({ data: row, error: null });
    expect(await run(ownProfileQuery("me"))).toEqual(row);
    expect(mock.calls).toContainEqual({ table: "profiles", method: "eq", args: ["id", "me"] });
    expect(mock.calls.find((c) => c.method === "select")?.args[0]).toContain(
      "telegram_chat_id::text",
    );
  });
  it("paginates accounts and users and handles null data/count", async () => {
    mock.results.push(
      { data: null, error: null, count: null },
      { data: [], error: null, count: 25 },
    );
    expect(await run(accountsQuery(2))).toEqual({ rows: [], total: 0 });
    expect(await run(usersQuery(3))).toEqual({ rows: [], total: 25 });
    expect(mock.calls).toContainEqual({
      table: "imoview_accounts",
      method: "range",
      args: [10, 19],
    });
    expect(mock.calls).toContainEqual({ table: "profiles", method: "range", args: [20, 29] });
  });
  it.each([settingsQuery(), ownProfileQuery("me"), accountsQuery(1), usersQuery(1)])(
    "reports read errors",
    async (q) => {
      mock.results.push({ data: null, error: { code: "42501" } });
      await expect(run(q)).rejects.toMatchObject({ kind: "forbidden" });
    },
  );
});
describe("real-return persistence contract", () => {
  const settings = { batch_close_minutes: 1, max_retries: 0, notify_manager_telegram: false };
  const account = {
    name: "Ahava",
    api_base_url: "https://example.com/",
    api_key_secret_name: "IMOVIEW_API_KEY",
    is_default: false,
  };
  const actions = [
    () => saveSettings("s1", settings),
    () => saveOwnProfile("me", "Italo", "-9223372036854775808"),
    () => saveAccount(null, account),
    () => saveAccount("a1", account),
  ];
  it.each(actions)("does not report success on an empty returned result", async (action) => {
    mock.results.push({ data: [], error: null });
    await expect(action()).rejects.toMatchObject({ kind: "no-rows" });
  });
  it.each(actions)("reports refused writes", async (action) => {
    mock.results.push({ data: null, error: { code: "42501" } });
    await expect(action()).rejects.toMatchObject({ kind: "forbidden" });
  });
  it.each(actions)("accepts a returned saved row", async (action) => {
    mock.results.push({ data: [{ id: "saved" }], error: null });
    await expect(action()).resolves.toBeUndefined();
  });
  it("writes only own name/chat, never role, preserving signed ID", async () => {
    await saveOwnProfile("me", "Italo", "-9223372036854775808").catch(() => {});
    expect(mock.calls).toContainEqual({
      table: "profiles",
      method: "update",
      args: [{ full_name: "Italo", telegram_chat_id: "-9223372036854775808" }],
    });
    expect(mock.calls).toContainEqual({ table: "profiles", method: "eq", args: ["id", "me"] });
  });
  it("updates existing singleton with first-photo rule; never upserts", async () => {
    mock.results.push({ data: [{ id: "s1" }], error: null });
    await saveSettings("s1", settings);
    expect(mock.calls).toContainEqual({
      table: "app_settings",
      method: "update",
      args: [{ ...settings, default_cover_rule: "first_photo" }],
    });
  });
});
describe("brokers reads and writes", () => {
  const input = {
    fullName: "Ana",
    telegramUserId: "9007199254740993",
    telegramUsername: null,
    isActive: true,
  };
  it("keeps decimal IDs and counts exactly; uses paginated stable order and filters", async () => {
    mock.results.push({
      data: [
        {
          id: "b1",
          full_name: "Ana",
          telegram_user_id: input.telegramUserId,
          telegram_username: null,
          is_active: true,
          photo_batches: [{ count: 7 }],
        },
      ],
      error: null,
      count: 42,
    });
    const data = await run(brokersQuery({ q: "Ana", status: "ativos", page: 2 }));
    expect(data).toMatchObject({
      total: 42,
      rows: [{ telegramUserId: input.telegramUserId, batchCount: 7 }],
    });
    expect(mock.calls).toContainEqual({ table: "brokers", method: "range", args: [20, 39] });
    expect(mock.calls).toContainEqual({
      table: "brokers",
      method: "eq",
      args: ["is_active", true],
    });
  });
  it("handles no rows and out-of-range pages", async () => {
    mock.results.push({ data: null, error: { code: "PGRST103" }, count: null });
    expect(await listBrokers({ q: "", status: "inativos", page: 3 })).toEqual({
      rows: [],
      total: 0,
    });
    mock.results.push({ data: [{ id: "b", photo_batches: null }], error: null, count: null });
    expect((await listBrokers({ q: "", status: "todos", page: 1 })).rows[0]?.batchCount).toBe(0);
  });
  it("reports list errors", async () => {
    mock.results.push({ data: null, error: { code: "42501" } });
    await expect(listBrokers({ q: "", status: "todos", page: 1 })).rejects.toMatchObject({
      kind: "forbidden",
    });
  });
  const actions = [
    () => createBroker(input),
    () => updateBroker("b1", input),
    () => setBrokerActive("b1", false),
    () => deleteBroker("b1"),
  ];
  it.each(actions)("requires a returned row for broker writes", async (action) => {
    mock.results.push({ data: [], error: null });
    await expect(action()).rejects.toMatchObject({ kind: "no-rows" });
    mock.results.push({ data: [{ id: "b1" }], error: null });
    await expect(action()).resolves.toBeUndefined();
  });
  it("preserves string on writes and handles duplicate", async () => {
    mock.results.push({ data: null, error: { code: "23505" } });
    await expect(createBroker(input)).rejects.toThrow("Esse Telegram já está cadastrado");
    expect(mock.calls.find((c) => c.method === "insert")?.args[0]).toMatchObject({
      telegram_user_id: "9007199254740993",
    });
  });
  it("reads unknown senders from from.id not chat ID, and removes registered IDs", async () => {
    const row = {
      sent_at: "2026-01-01T00:00:00Z",
      has_photo: false,
      from_id: "9007199254740993",
      from_username: null,
      from_first_name: null,
      from_last_name: null,
    };
    mock.results.push(
      { data: [row], error: null, count: 10 },
      { data: [{ telegram_user_id: row.from_id }], error: null },
    );
    expect(await run(unknownSendersQuery(200))).toEqual({
      senders: [],
      scanned: 1,
      totalUnlinked: 10,
    });
    const select = mock.calls.find((c) => c.table === "telegram_messages" && c.method === "select")
      ?.args[0];
    expect(select).toContain("raw_payload->message->from->>id");
    expect(select).not.toContain("telegram_chat_id");
  });
  it("handles no messages, known-ID lookup errors and null lookup results", async () => {
    mock.results.push({ data: null, error: null, count: null });
    expect(await listUnknownSenders(200)).toEqual({ senders: [], scanned: 0, totalUnlinked: 0 });
    const row = { from_id: "123", sent_at: "2026-01-01", has_photo: true };
    mock.results.push({ data: [row], error: null }, { data: null, error: { code: "42501" } });
    await expect(listUnknownSenders(200)).rejects.toMatchObject({ kind: "forbidden" });
    mock.results.push({ data: [row], error: null }, { data: null, error: null });
    expect((await listUnknownSenders(200)).senders).toHaveLength(1);
    mock.results.push({ data: null, error: { code: "42501" } });
    await expect(listUnknownSenders(200)).rejects.toMatchObject({ kind: "forbidden" });
  });
});

describe("unknown sender paging", () => {
  it("reads older messages in bounded pages", async () => {
    const row = { from_id: "123", sent_at: "2026-01-01", has_photo: true };
    mock.results.push(
      { data: Array.from({ length: 200 }, () => row), error: null, count: 201 },
      { data: [row], error: null, count: 201 },
      { data: [], error: null },
    );
    expect((await listUnknownSenders(201)).scanned).toBe(201);
    expect(mock.calls).toContainEqual({
      table: "telegram_messages",
      method: "range",
      args: [200, 200],
    });
  });
});
