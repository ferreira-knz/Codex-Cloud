import { describe, expect, it } from "vitest";
import {
  parseFullName,
  parseTelegramChatId,
  parseTelegramUserId,
  parseTelegramUsername,
} from "@/lib/validation/telegram";

describe("Telegram user ID", () => {
  it("accepts a positive decimal string and keeps every digit beyond what a Number can hold", () => {
    expect(parseTelegramUserId("9007199254740993")).toEqual({
      ok: true,
      value: "9007199254740993",
    });
    expect(parseTelegramUserId("9223372036854775807")).toEqual({
      ok: true,
      value: "9223372036854775807",
    });
    expect(parseTelegramUserId(" 00123 ")).toEqual({ ok: true, value: "123" });
  });

  it("rejects values outside bigint, zero, negatives and non-decimal text", () => {
    for (const bad of [
      "9223372036854775808",
      "0",
      "-5",
      "+5",
      "12.5",
      "1e5",
      "12a",
      "",
      "１２３",
    ]) {
      expect(parseTelegramUserId(bad).ok, bad).toBe(false);
    }
  });
});

describe("Telegram chat ID", () => {
  it("accepts signed values within bigint and treats empty as none", () => {
    expect(parseTelegramChatId("-1001234567890123456")).toEqual({
      ok: true,
      value: "-1001234567890123456",
    });
    expect(parseTelegramChatId("-9223372036854775808")).toEqual({
      ok: true,
      value: "-9223372036854775808",
    });
    expect(parseTelegramChatId("  ")).toEqual({ ok: true, value: null });
  });

  it("rejects out-of-range, zero and non-decimal text", () => {
    for (const bad of ["9223372036854775808", "-9223372036854775809", "0", "--5", "5-", "abc"]) {
      expect(parseTelegramChatId(bad).ok, bad).toBe(false);
    }
  });
});

describe("name and username", () => {
  it("strips the @ and rejects invalid usernames", () => {
    expect(parseTelegramUsername("@joao_silva")).toEqual({ ok: true, value: "joao_silva" });
    expect(parseTelegramUsername("")).toEqual({ ok: true, value: null });
    expect(parseTelegramUsername("jo").ok).toBe(false);
    expect(parseTelegramUsername("joão silva").ok).toBe(false);
  });

  it("requires a name", () => {
    expect(parseFullName("  Ana   Lima ")).toEqual({ ok: true, value: "Ana Lima" });
    expect(parseFullName("   ").ok).toBe(false);
  });
});
