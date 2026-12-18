import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { loadBrowserAccess } from "@/lib/auth/session";
import {
  canManageStandards,
  draftSchema,
  isDraft,
  standardIdSchema,
  standardPage,
  standardRowSchema,
  type DraftInput,
  type EditingStandard,
} from "@/lib/validation/editing-standards";
import { PersistError, toPersistError } from "./errors";

export const STANDARDS_PAGE_SIZE = 10;
const columns =
  "id,name,prompt,remove_clutter,fix_lighting,fix_colors,ai_model,is_active,approved_by,approved_at,created_at,updated_at";
export async function listStandards(
  page: number,
): Promise<{ rows: EditingStandard[]; total: number }> {
  const safePage = standardPage(page);
  const { data, error, count } = await supabase
    .from("editing_standards")
    .select(`${columns},approver:profiles!editing_standards_approved_by_fkey(full_name)`, {
      count: "exact",
    })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range((safePage - 1) * STANDARDS_PAGE_SIZE, safePage * STANDARDS_PAGE_SIZE - 1);
  if (error && error.code !== "PGRST103") throw toPersistError(error);
  return { rows: standardRowSchema.array().parse(data ?? []), total: count ?? 0 };
}
export const standardsQuery = (page: number, userId: string) =>
  queryOptions({
    queryKey: ["editing-standards", userId, standardPage(page)],
    retry: false,
    queryFn: () => listStandards(page),
  });
async function requireStaff() {
  if (!canManageStandards(await loadBrowserAccess()))
    throw new PersistError("forbidden", "Você não tem permissão para esta ação.");
}
async function requireDraft(id: string) {
  const { data, error } = await supabase
    .from("editing_standards")
    .select(columns)
    .eq("id", id)
    .maybeSingle();
  if (error) throw toPersistError(error);
  if (!data)
    throw new PersistError(
      "no-rows",
      "Nada foi salvo. O padrão não existe mais ou seu acesso não está liberado.",
    );
  const row = standardRowSchema.parse(data);
  if (!isDraft(row))
    throw new PersistError("invalid", "Padrões aprovados são imutáveis. Crie uma nova versão.");
}
function returnedRow(data: unknown, id: string | null): EditingStandard {
  const parsed = standardRowSchema.safeParse(data);
  if (!parsed.success || (id !== null && parsed.data.id !== id))
    throw new PersistError(
      "no-rows",
      "O servidor não confirmou a alteração. Nenhum sucesso foi registrado; atualize a lista antes de tentar novamente.",
    );
  return parsed.data;
}
/** Browser checks are usability safeguards; the owner's RPC must authorize and validate atomically. Never fall back to direct writes. */
export async function saveStandard(id: string | null, input: DraftInput) {
  const parsedId = id === null ? null : standardIdSchema.parse(id);
  const draft = draftSchema.parse(input);
  await requireStaff();
  if (parsedId !== null) await requireDraft(parsedId);
  const { data, error } = await supabase.rpc("save_editing_standard", {
    p_standard_id: parsedId,
    p_name: draft.name,
    p_prompt: draft.prompt,
    p_remove_clutter: draft.remove_clutter,
    p_fix_lighting: draft.fix_lighting,
    p_fix_colors: draft.fix_colors,
  });
  if (error) throw toPersistError(error);
  const row = returnedRow(data, parsedId);
  if (!isDraft(row))
    throw new PersistError("invalid", "O servidor não confirmou um rascunho. Atualize a lista.");
  return row;
}
export async function activateStandard(id: string, expectedUpdatedAt: string) {
  const parsedId = standardIdSchema.parse(id);
  const parsedUpdatedAt = standardRowSchema.shape.updated_at.parse(expectedUpdatedAt);
  await requireStaff();
  // This read checks access/immutability only; never replace the reviewed timestamp with it.
  await requireDraft(parsedId);
  const { data, error } = await supabase.rpc("activate_editing_standard", {
    standard_id: parsedId,
    expected_updated_at: parsedUpdatedAt,
  });
  if (error?.code === "40001")
    throw new PersistError(
      "stale",
      "Esta versão foi alterada durante a revisão. Revise a versão atual e confirme novamente.",
    );
  if (error) throw toPersistError(error);
  const row = returnedRow(data, parsedId);
  if (!row.is_active || !row.approved_at || !row.approved_by)
    throw new PersistError(
      "no-rows",
      "O servidor não confirmou a aprovação. Atualize a lista antes de tentar novamente.",
    );
  return row;
}
