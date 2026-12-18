import { describe, expect, it } from "vitest";
import { can } from "@/lib/auth/permissions";
import { brokerSearchFilter, DUPLICATE_TELEGRAM, groupUnknownSenders } from "@/lib/data/brokers";
import { PersistError, requireRow, toPersistError } from "@/lib/data/errors";

describe("saving", () => {
  it("fails when the database returns zero rows, instead of reporting success", () => {
    expect(() => requireRow({ data: [], error: null })).toThrowError(PersistError);
    try {
      requireRow({ data: [], error: null });
    } catch (error) {
      expect((error as PersistError).kind).toBe("no-rows");
    }
  });

  it("returns the saved row", () => {
    expect(requireRow({ data: [{ id: "a" }], error: null })).toEqual({ id: "a" });
  });

  it("reports a duplicate Telegram ID with the agreed message", () => {
    const error = toPersistError(
      { code: "23505", message: "duplicate key value" },
      DUPLICATE_TELEGRAM,
    );
    expect(error.kind).toBe("duplicate");
    expect(error.message).toBe("Esse Telegram já está cadastrado");
  });

  it("explains a permission refusal and never shows raw database text", () => {
    const error = toPersistError({
      code: "42501",
      message: 'permission denied for table "brokers"',
    });
    expect(error.kind).toBe("forbidden");
    expect(error.message).not.toContain("brokers");
    expect(
      toPersistError({ code: "XX000", message: "internal secret detail" }).message,
    ).not.toContain("secret");
  });
});

describe("permissions", () => {
  it("lets only the owner delete brokers and change global settings", () => {
    expect(can.deleteBrokers("owner")).toBe(true);
    expect(can.deleteBrokers("manager")).toBe(false);
    expect(can.editGlobalSettings("manager")).toBe(false);
    expect(can.manageImoviewAccounts("manager")).toBe(false);
    expect(can.viewUsers("manager")).toBe(false);
    expect(can.editBrokers("manager")).toBe(true);
    expect(can.editOwnProfile("manager")).toBe(true);
  });
});

describe("broker search", () => {
  it("cannot be used to inject extra filter conditions", () => {
    const filter = brokerSearchFilter('ana",is_active.eq.true),or(id.neq.0');
    expect(filter).not.toMatch(/[()]/);
    expect(filter?.split(",")).toHaveLength(2);
  });

  it("matches an exact Telegram ID without rounding it", () => {
    expect(brokerSearchFilter("9007199254740993")).toContain(
      "telegram_user_id.eq.9007199254740993",
    );
  });
});

describe("unknown senders", () => {
  const row = (from_id: string | null, sent_at: string, has_photo = true) => ({
    sent_at,
    has_photo,
    from_id,
    from_username: null,
    from_first_name: "Ana",
    from_last_name: null,
  });

  it("groups by the sender's ID, keeps precision and ignores messages without a sender", () => {
    const senders = groupUnknownSenders([
      row("9007199254740993", "2026-01-02T10:00:00Z"),
      row("9007199254740993", "2026-01-03T10:00:00Z", false),
      row("9007199254740992", "2026-01-01T10:00:00Z"),
      row(null, "2026-01-04T10:00:00Z"),
      row("-100123", "2026-01-04T10:00:00Z"),
    ]);
    expect(senders.map((s) => s.telegramUserId)).toEqual(["9007199254740993", "9007199254740992"]);
    expect(senders[0]).toMatchObject({
      messageCount: 2,
      photoCount: 1,
      lastSentAt: "2026-01-03T10:00:00Z",
    });
  });
});

describe("additional persistence failures", () => {
  it.each(["23514", "23502", "22003", "22P02"])("explains invalid input %s", (code) => {
    expect(toPersistError({ code }).kind).toBe("invalid");
  });
  it("explains foreign key and network errors", () => {
    expect(toPersistError({ code: "23503" }).kind).toBe("in-use");
    expect(toPersistError({ message: "Failed to fetch" }).kind).toBe("network");
    expect(toPersistError({}).kind).toBe("unknown");
    expect(toPersistError({ code: "23505" }).message).toContain("Já existe");
  });
});
