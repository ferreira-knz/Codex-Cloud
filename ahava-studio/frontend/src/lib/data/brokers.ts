import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { parseTelegramUserId } from "@/lib/validation/telegram";
import { requireRow, toPersistError } from "./errors";

export const DUPLICATE_TELEGRAM = "Esse Telegram já está cadastrado";
export const BROKERS_PAGE_SIZE = 20;
export const UNKNOWN_MESSAGES_STEP = 200;

export type BrokerStatus = "todos" | "ativos" | "inativos";
export type BrokerFilters = { q: string; status: BrokerStatus; page: number };

export type Broker = {
  id: string;
  fullName: string;
  /** Decimal string: bigint in the database. */
  telegramUserId: string;
  telegramUsername: string | null;
  isActive: boolean;
  batchCount: number;
};

export type BrokerInput = {
  fullName: string;
  telegramUserId: string;
  telegramUsername: string | null;
  isActive: boolean;
};

type BrokerRow = {
  id: string;
  full_name: string;
  telegram_user_id: string;
  telegram_username: string | null;
  is_active: boolean;
  photo_batches: { count: number }[] | null;
};

/** Removes characters that have a meaning in a filter, so a search term is only ever text. */
export function sanitizeSearchTerm(raw: string): string {
  return raw
    .replace(/[%_*\\"'(),.:]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

/** The filter for a search term: name or username contains it, or the Telegram ID is exactly it. */
export function brokerSearchFilter(raw: string): string | null {
  const term = sanitizeSearchTerm(raw.replace(/^@/, ""));
  if (term === "") return null;
  const parts = [`full_name.ilike."*${term}*"`, `telegram_username.ilike."*${term}*"`];
  const asId = parseTelegramUserId(term);
  if (asId.ok) parts.push(`telegram_user_id.eq.${asId.value}`);
  return parts.join(",");
}

// bigint columns are read as text (::text) so no digit is lost in JSON.
const BROKER_COLUMNS =
  "id, full_name, telegram_user_id::text, telegram_username, is_active, photo_batches(count)";

export async function listBrokers(
  filters: BrokerFilters,
): Promise<{ rows: Broker[]; total: number }> {
  const from = (filters.page - 1) * BROKERS_PAGE_SIZE;
  let query = supabase
    .from("brokers")
    .select(BROKER_COLUMNS, { count: "exact" })
    .order("full_name", { ascending: true })
    .order("id", { ascending: true })
    .range(from, from + BROKERS_PAGE_SIZE - 1);

  if (filters.status === "ativos") query = query.eq("is_active", true);
  if (filters.status === "inativos") query = query.eq("is_active", false);
  const search = brokerSearchFilter(filters.q);
  if (search) query = query.or(search);

  const { data, error, count } = await query;
  // 416 / PGRST103: the page is past the end (rows were removed). Treat as an empty page.
  if (error && error.code !== "PGRST103") throw toPersistError(error);
  const rows = ((data ?? []) as unknown as BrokerRow[]).map((row) => ({
    id: row.id,
    fullName: row.full_name,
    telegramUserId: row.telegram_user_id,
    telegramUsername: row.telegram_username,
    isActive: row.is_active,
    batchCount: row.photo_batches?.[0]?.count ?? 0,
  }));
  return { rows, total: count ?? rows.length };
}

export const brokersQuery = (filters: BrokerFilters) =>
  queryOptions({
    queryKey: ["brokers", "list", filters],
    queryFn: () => listBrokers(filters),
    retry: false,
  });

function toColumns(input: BrokerInput) {
  return {
    full_name: input.fullName,
    // Sent as a string; Postgres reads it as bigint without rounding.
    telegram_user_id: input.telegramUserId,
    telegram_username: input.telegramUsername,
    is_active: input.isActive,
  };
}

export async function createBroker(input: BrokerInput): Promise<void> {
  requireRow(
    await supabase.from("brokers").insert(toColumns(input)).select("id"),
    DUPLICATE_TELEGRAM,
  );
}

export async function updateBroker(id: string, input: BrokerInput): Promise<void> {
  requireRow(
    await supabase.from("brokers").update(toColumns(input)).eq("id", id).select("id"),
    DUPLICATE_TELEGRAM,
  );
}

export async function setBrokerActive(id: string, isActive: boolean): Promise<void> {
  requireRow(
    await supabase.from("brokers").update({ is_active: isActive }).eq("id", id).select("id"),
  );
}

export async function deleteBroker(id: string): Promise<void> {
  requireRow(await supabase.from("brokers").delete().eq("id", id).select("id"));
}

// ---- Senders the bot heard from that are not registered as brokers ----

export type UnknownMessageRow = {
  sent_at: string;
  has_photo: boolean;
  from_id: string | null;
  from_username: string | null;
  from_first_name: string | null;
  from_last_name: string | null;
};

export type UnknownSender = {
  telegramUserId: string;
  username: string | null;
  name: string | null;
  messageCount: number;
  photoCount: number;
  lastSentAt: string;
};

/** Groups unlinked messages by the sender's Telegram user ID (message.from.id), newest first. */
export function groupUnknownSenders(rows: UnknownMessageRow[]): UnknownSender[] {
  const bySender = new Map<string, UnknownSender>();
  for (const row of rows) {
    const id = parseTelegramUserId(row.from_id ?? "");
    if (!id.ok) continue; // no identifiable sender in the payload
    const existing = bySender.get(id.value);
    if (existing) {
      existing.messageCount += 1;
      if (row.has_photo) existing.photoCount += 1;
      if (row.sent_at > existing.lastSentAt) existing.lastSentAt = row.sent_at;
      existing.username ??= row.from_username;
      continue;
    }
    const name = [row.from_first_name, row.from_last_name].filter(Boolean).join(" ").trim();
    bySender.set(id.value, {
      telegramUserId: id.value,
      username: row.from_username,
      name: name === "" ? null : name,
      messageCount: 1,
      photoCount: row.has_photo ? 1 : 0,
      lastSentAt: row.sent_at,
    });
  }
  return [...bySender.values()].sort((a, b) => (a.lastSentAt < b.lastSentAt ? 1 : -1));
}

// The sender is message.from.id inside the stored update. telegram_chat_id is the conversation,
// which is a different number in groups, so it is never used as the user ID.
const UNKNOWN_COLUMNS =
  "sent_at, has_photo, from_id:raw_payload->message->from->>id, from_username:raw_payload->message->from->>username, from_first_name:raw_payload->message->from->>first_name, from_last_name:raw_payload->message->from->>last_name";

export async function listUnknownSenders(
  messageLimit: number,
): Promise<{ senders: UnknownSender[]; scanned: number; totalUnlinked: number }> {
  const rows: UnknownMessageRow[] = [];
  let totalUnlinked = 0;
  // Read bounded pages: increasing the requested range beyond the server row limit would
  // silently miss messages and make "load older" stop progressing.
  for (let offset = 0; offset < messageLimit; offset += UNKNOWN_MESSAGES_STEP) {
    const size = Math.min(UNKNOWN_MESSAGES_STEP, messageLimit - offset);
    const { data, error, count } = await supabase
      .from("telegram_messages")
      .select(UNKNOWN_COLUMNS, { count: "exact" })
      .is("broker_id", null)
      .order("sent_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + size - 1);
    if (error) throw toPersistError(error);
    const pageRows = (data ?? []) as unknown as UnknownMessageRow[];
    rows.push(...pageRows);
    totalUnlinked = count ?? rows.length;
    if (pageRows.length < size) break;
  }
  let senders = groupUnknownSenders(rows);

  if (senders.length > 0) {
    // A sender registered after the message arrived is no longer unknown.
    const registered = await supabase
      .from("brokers")
      .select("telegram_user_id::text")
      .in(
        "telegram_user_id",
        senders.map((s) => s.telegramUserId),
      );
    if (registered.error) throw toPersistError(registered.error);
    const known = new Set(
      ((registered.data ?? []) as unknown as { telegram_user_id: string }[]).map(
        (r) => r.telegram_user_id,
      ),
    );
    senders = senders.filter((s) => !known.has(s.telegramUserId));
  }

  return { senders, scanned: rows.length, totalUnlinked };
}

export const unknownSendersQuery = (messageLimit: number) =>
  queryOptions({
    queryKey: ["brokers", "unknown", messageLimit],
    queryFn: () => listUnknownSenders(messageLimit),
    retry: false,
  });
