import { z } from "zod";

export const AI_DISABLED_NOTICE =
  "Edição por IA desativada. Aprovar regras não inicia processamento nem gera cobrança";
export const FIXED_RULES =
  "Preservar características reais, paredes, portas, janelas, móveis fixos, acabamentos, proporções e vista. Não inventar estruturas ou detalhes.";
export const draftSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Informe um nome.")
    .max(120, "O nome deve ter até 120 caracteres."),
  prompt: z
    .string()
    .trim()
    .min(20, "O prompt deve ter pelo menos 20 caracteres.")
    .max(12000, "O prompt deve ter até 12.000 caracteres."),
  remove_clutter: z.boolean(),
  fix_lighting: z.boolean(),
  fix_colors: z.boolean(),
});
export type DraftInput = z.infer<typeof draftSchema>;
export const standardIdSchema = z.uuid("Identificador de padrão inválido.");
export const standardRowSchema = draftSchema.extend({
  id: standardIdSchema,
  ai_model: z.literal("disabled"),
  is_active: z.boolean(),
  approved_by: z.uuid().nullable(),
  approved_at: z.iso.datetime({ offset: true }).nullable(),
  created_at: z.iso.datetime({ offset: true }),
  // Keep the database timestamp verbatim: approval compares its microseconds.
  updated_at: z.iso.datetime({ offset: true }),
  approver: z.object({ full_name: z.string() }).nullable().optional(),
});
export type EditingStandard = z.infer<typeof standardRowSchema>;
export function standardStatus(row: Pick<EditingStandard, "is_active" | "approved_at">) {
  if (row.is_active) return "Aprovado ativo";
  return row.approved_at ? "Aprovado anterior" : "Rascunho";
}
export function isDraft(row: Pick<EditingStandard, "is_active" | "approved_at" | "approved_by">) {
  return !row.is_active && row.approved_at === null && row.approved_by === null;
}
export function copyDraft(row: DraftInput): DraftInput {
  return {
    name: row.name,
    prompt: row.prompt,
    remove_clutter: row.remove_clutter,
    fix_lighting: row.fix_lighting,
    fix_colors: row.fix_colors,
  };
}
export function suggestedPrompt(
  adjustments: Pick<DraftInput, "remove_clutter" | "fix_lighting" | "fix_colors">,
) {
  const enabled = [
    adjustments.remove_clutter ? "Remover bagunça solta, sem remover elementos fixos." : "",
    adjustments.fix_lighting ? "Corrigir iluminação de forma natural." : "",
    adjustments.fix_colors ? "Corrigir cores sem alterar os acabamentos reais." : "",
  ].filter(Boolean);
  return [
    FIXED_RULES,
    "Realizar somente os ajustes habilitados:",
    ...(enabled.length
      ? enabled
      : ["Nenhum ajuste habilitado. Manter a foto original sem alterações."]),
  ].join("\n");
}
export function canManageStandards(access: unknown): boolean {
  const checked = z
    .object({ status: z.literal("ok"), profile: z.object({ role: z.enum(["owner", "manager"]) }) })
    .safeParse(access);
  return checked.success;
}
export function standardPage(page: number) {
  return Number.isSafeInteger(page) && page >= 1 && page <= 100000 ? page : 1;
}

export function manualInstructions(input: DraftInput) {
  const enabled = [
    input.remove_clutter ? "Remover bagunça" : "",
    input.fix_lighting ? "Corrigir iluminação" : "",
    input.fix_colors ? "Corrigir cores" : "",
  ].filter(Boolean);
  return [
    "INSTRUÇÕES PARA EDIÇÃO MANUAL",
    "Prompt:",
    input.prompt,
    "Ajustes habilitados:",
    enabled.length ? enabled.join("; ") : "Nenhum. Manter a foto original sem alterações.",
    "Regras fixas (prevalecem sobre qualquer instrução conflitante no prompt):",
    FIXED_RULES,
    "Aplicar somente os ajustes habilitados. Não executar ajustes desabilitados.",
  ].join("\n\n");
}
