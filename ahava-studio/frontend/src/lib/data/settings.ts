import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { requireRow, toPersistError } from "./errors";
export type Settings = {
  id: string;
  singleton: number;
  batch_close_minutes: number;
  max_retries: number;
  default_cover_rule: string;
  notify_manager_telegram: boolean;
};
export type OwnProfile = {
  id: string;
  full_name: string;
  telegram_chat_id: string | null;
  role: string;
};
export type ImoviewAccount = {
  id: string;
  name: string;
  api_base_url: string;
  api_key_secret_name: string;
  is_default: boolean;
};
export type AccountInput = Omit<ImoviewAccount, "id">;
export const settingsQuery = () =>
  queryOptions({
    queryKey: ["settings", "global"],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("app_settings")
        .select(
          "id,singleton,batch_close_minutes,max_retries,default_cover_rule,notify_manager_telegram",
        )
        .eq("singleton", 1)
        .maybeSingle();
      if (error) throw toPersistError(error);
      return data as Settings | null;
    },
  });
export const ownProfileQuery = (id: string) =>
  queryOptions({
    queryKey: ["settings", "profile", id],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id,full_name,telegram_chat_id::text,role")
        .eq("id", id)
        .maybeSingle();
      if (error) throw toPersistError(error);
      return data as OwnProfile | null;
    },
  });
export const accountsQuery = (page: number) =>
  queryOptions({
    queryKey: ["settings", "accounts", page],
    retry: false,
    queryFn: async () => {
      const { data, error, count } = await supabase
        .from("imoview_accounts")
        .select("id,name,api_base_url,api_key_secret_name,is_default", { count: "exact" })
        .order("name")
        .order("id")
        .range((page - 1) * 10, page * 10 - 1);
      if (error) throw toPersistError(error);
      return { rows: (data ?? []) as ImoviewAccount[], total: count ?? 0 };
    },
  });
export const usersQuery = (page: number) =>
  queryOptions({
    queryKey: ["settings", "users", page],
    retry: false,
    queryFn: async () => {
      const { data, error, count } = await supabase
        .from("profiles")
        .select("id,full_name,role", { count: "exact" })
        .order("full_name")
        .order("id")
        .range((page - 1) * 10, page * 10 - 1);
      if (error) throw toPersistError(error);
      return {
        rows: (data ?? []) as { id: string; full_name: string; role: string }[],
        total: count ?? 0,
      };
    },
  });
export async function saveSettings(
  id: string,
  input: Pick<Settings, "batch_close_minutes" | "max_retries" | "notify_manager_telegram">,
) {
  requireRow(
    await supabase
      .from("app_settings")
      .update({ ...input, default_cover_rule: "first_photo" })
      .eq("id", id)
      .eq("singleton", 1)
      .select("id"),
  );
}
export async function saveOwnProfile(id: string, fullName: string, chatId: string | null) {
  requireRow(
    await supabase
      .from("profiles")
      .update({ full_name: fullName, telegram_chat_id: chatId })
      .eq("id", id)
      .select("id"),
  );
}
export async function saveAccount(id: string | null, input: AccountInput) {
  const q = id
    ? supabase.from("imoview_accounts").update(input).eq("id", id)
    : supabase.from("imoview_accounts").insert(input);
  requireRow(await q.select("id"));
}
