export type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

// Telegram IDs are Postgres bigint. They stay decimal strings end to end: a JS Number
// cannot hold every bigint, so nothing here converts through Number.
const INT64_MAX = BigInt("9223372036854775807");
const INT64_MIN = BigInt("-9223372036854775808");

/** A Telegram user ID: positive whole number within bigint. */
export function parseTelegramUserId(raw: string): Parsed<string> {
  const text = raw.trim();
  if (text === "") return { ok: false, message: "Informe o ID do Telegram." };
  if (!/^\d+$/.test(text)) {
    return {
      ok: false,
      message: "O ID do Telegram deve ter apenas números, sem sinais ou espaços.",
    };
  }
  const value = BigInt(text);
  if (value <= BigInt(0))
    return { ok: false, message: "O ID do Telegram deve ser maior que zero." };
  if (value > INT64_MAX)
    return { ok: false, message: "ID do Telegram grande demais para ser válido." };
  return { ok: true, value: value.toString() };
}

/** A Telegram chat ID: whole number within bigint; groups and channels are negative. Empty means none. */
export function parseTelegramChatId(raw: string): Parsed<string | null> {
  const text = raw.trim();
  if (text === "") return { ok: true, value: null };
  if (!/^-?\d+$/.test(text)) {
    return {
      ok: false,
      message:
        "O chat ID deve ter apenas números, com um sinal de menos na frente se for um grupo.",
    };
  }
  const value = BigInt(text);
  if (value === BigInt(0)) return { ok: false, message: "O chat ID não pode ser zero." };
  if (value > INT64_MAX || value < INT64_MIN) {
    return { ok: false, message: "Chat ID fora do intervalo válido." };
  }
  return { ok: true, value: value.toString() };
}

/** Optional @username, stored without the @. */
export function parseTelegramUsername(raw: string): Parsed<string | null> {
  const text = raw.trim().replace(/^@/, "");
  if (text === "") return { ok: true, value: null };
  if (!/^[A-Za-z0-9_]{4,32}$/.test(text)) {
    return {
      ok: false,
      message: "O usuário do Telegram deve ter de 4 a 32 letras, números ou sublinhado.",
    };
  }
  return { ok: true, value: text };
}

export function parseFullName(raw: string): Parsed<string> {
  const text = raw.trim().replace(/\s+/g, " ");
  if (text === "") return { ok: false, message: "Informe o nome." };
  if (text.length > 120) return { ok: false, message: "O nome deve ter no máximo 120 caracteres." };
  return { ok: true, value: text };
}
