import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { activateStandard, saveStandard } from "@/lib/data/editing-standards";
import { errorText, PersistError } from "@/lib/data/errors";
import {
  AI_DISABLED_NOTICE,
  FIXED_RULES,
  copyDraft,
  draftSchema,
  isDraft,
  manualInstructions,
  suggestedPrompt,
  type DraftInput,
  type EditingStandard,
} from "@/lib/validation/editing-standards";

export function FixedRules() {
  return (
    <section className="rounded-lg border border-border bg-muted/40 p-4" aria-label="Regras fixas">
      <h3 className="text-sm font-semibold">Regras fixas · não editáveis</h3>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{FIXED_RULES}</p>
    </section>
  );
}
export function ManualInstructionsButton({ input }: { input: DraftInput }) {
  const [fallback, setFallback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function copy() {
    setBusy(true);
    const text = manualInstructions(input);
    try {
      await navigator.clipboard.writeText(text);
      setFallback(null);
      toast.success("Instruções copiadas. Nenhuma foto foi enviada e nenhuma IA foi acionada.");
    } catch {
      setFallback(text);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        disabled={busy}
        className="h-auto min-h-9 whitespace-normal text-left"
        onClick={() => void copy()}
      >
        Copiar instruções para edição manual
      </Button>
      {fallback !== null ? (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-muted-foreground">
            Não foi possível copiar automaticamente. Selecione e copie o texto abaixo.
          </p>
          <Textarea
            aria-label="Instruções para copiar manualmente"
            readOnly
            value={fallback}
            rows={8}
            onFocus={(event) => event.target.select()}
          />
        </div>
      ) : null}
    </div>
  );
}
export type StandardTarget =
  { mode: "new" } | { mode: "edit" | "copy" | "view"; row: EditingStandard };
const adjustments = [
  { key: "remove_clutter", label: "Remover bagunça" },
  { key: "fix_lighting", label: "Corrigir iluminação" },
  { key: "fix_colors", label: "Corrigir cores" },
] as const;
export function StandardForm({ target, onClose }: { target: StandardTarget; onClose: () => void }) {
  const initialAdjustments = { remove_clutter: true, fix_lighting: true, fix_colors: true };
  const initial =
    target.mode === "new"
      ? { name: "", prompt: suggestedPrompt(initialAdjustments), ...initialAdjustments }
      : copyDraft(target.row);
  const [draft, setDraft] = useState<DraftInput>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const readonly = target.mode === "view" || (target.mode === "edit" && !isDraft(target.row));
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (input: DraftInput) =>
      saveStandard(target.mode === "edit" ? target.row.id : null, input),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["editing-standards"] });
      toast.success("Rascunho salvo. Nenhuma aprovação ou edição foi iniciada.");
      onClose();
    },
    onError: (error) => setErrors({ form: errorText(error) }),
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    if (readonly || save.isPending) return;
    const checked = draftSchema.safeParse(draft);
    if (!checked.success) {
      const next: Record<string, string> = {};
      for (const issue of checked.error.issues) next[String(issue.path[0])] = issue.message;
      setErrors(next);
      return;
    }
    setErrors({});
    save.mutate(checked.data);
  }
  const title = readonly
    ? "Regras do padrão"
    : target.mode === "edit"
      ? "Editar rascunho"
      : target.mode === "copy"
        ? "Criar nova versão"
        : "Novo rascunho";
  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {readonly
              ? "Versões aprovadas são imutáveis. Crie uma nova versão para alterar as regras."
              : "Salvar mantém esta versão como rascunho. A aprovação é uma ação separada."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="space-y-4">
          <fieldset disabled={readonly || save.isPending} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="standard-name">Nome do padrão</Label>
              <Input
                id="standard-name"
                maxLength={120}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                aria-invalid={Boolean(errors["name"])}
                aria-describedby={errors["name"] ? "standard-name-error" : undefined}
              />
              {errors["name"] ? (
                <p id="standard-name-error" role="alert" className="text-sm text-destructive">
                  {errors["name"]}
                </p>
              ) : null}
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {adjustments.map(({ key, label }) => (
                <div
                  key={key}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-3"
                >
                  <Label htmlFor={`standard-${key}`} className="text-xs">
                    {label}
                  </Label>
                  <Switch
                    id={`standard-${key}`}
                    checked={draft[key]}
                    onCheckedChange={(checked) => setDraft({ ...draft, [key]: checked })}
                  />
                </div>
              ))}
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="standard-prompt">Prompt de edição</Label>
                {!readonly ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setDraft({ ...draft, prompt: suggestedPrompt(draft) })}
                  >
                    Usar prompt sugerido
                  </Button>
                ) : null}
              </div>
              <Textarea
                id="standard-prompt"
                value={draft.prompt}
                rows={8}
                maxLength={12000}
                onChange={(e) => setDraft({ ...draft, prompt: e.target.value })}
                aria-invalid={Boolean(errors["prompt"])}
                aria-describedby="standard-prompt-hint"
              />
              <p id="standard-prompt-hint" className="text-xs text-muted-foreground">
                20 a 12.000 caracteres · {draft.prompt.length.toLocaleString("pt-BR")} caracteres. O
                prompt sugerido respeita somente os ajustes habilitados.
              </p>
              {errors["prompt"] ? (
                <p role="alert" className="text-sm text-destructive">
                  {errors["prompt"]}
                </p>
              ) : null}
            </div>
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="standard-model">Modelo de IA</Label>
            <Input id="standard-model" readOnly value="Não configurado / IA desativada" />
          </div>
          <FixedRules />
          <ManualInstructionsButton input={draft} />
          {errors["form"] ? (
            <p role="alert" className="text-sm text-destructive">
              {errors["form"]}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={save.isPending} onClick={onClose}>
              {readonly ? "Fechar" : "Cancelar"}
            </Button>
            {!readonly ? (
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? "Salvando…" : "Salvar rascunho"}
              </Button>
            ) : null}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
export function ApprovalDialog({ row, onClose }: { row: EditingStandard; onClose: () => void }) {
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const client = useQueryClient();
  const approve = useMutation({
    mutationFn: () => activateStandard(row.id, row.updated_at),
    retry: false,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["editing-standards"] });
      toast.success("Padrão aprovado e definido como ativo. A IA permanece desativada.");
      onClose();
    },
    onError: async (err) => {
      if (err instanceof PersistError && err.kind === "stale") {
        // A changed version must be reviewed again from scratch; never retry the approval.
        await client.invalidateQueries({ queryKey: ["editing-standards"] });
        toast.error(errorText(err));
        onClose();
        return;
      }
      setError(errorText(err));
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && !approve.isPending && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Revisar e aprovar padrão</DialogTitle>
          <DialogDescription>
            A versão ativa anterior ficará guardada. Esta aprovação torna a versão imutável e não
            reprocessa lotes.
          </DialogDescription>
        </DialogHeader>
        <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
          {AI_DISABLED_NOTICE}
        </p>
        <div>
          <h3 className="font-semibold">{row.name}</h3>
          <p className="mt-3 whitespace-pre-wrap break-words text-sm text-muted-foreground">
            {row.prompt}
          </p>
        </div>
        <ul className="space-y-1 text-sm">
          {adjustments.map(({ key, label }) => (
            <li key={key}>
              {label}: <strong>{row[key] ? "habilitado" : "desabilitado"}</strong>
            </li>
          ))}
        </ul>
        <FixedRules />
        <div className="flex items-start gap-3">
          <Checkbox
            id="confirm-approval"
            checked={confirmed}
            disabled={approve.isPending || !isDraft(row)}
            onCheckedChange={(value) => setConfirmed(value === true)}
          />
          <Label htmlFor="confirm-approval" className="text-sm leading-relaxed">
            Revisei o prompt, os ajustes e as regras fixas e confirmo esta aprovação.
          </Label>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" disabled={approve.isPending} onClick={onClose}>
            Cancelar
          </Button>
          <Button
            disabled={!confirmed || approve.isPending || !isDraft(row)}
            onClick={() => {
              if (confirmed && isDraft(row)) {
                setError(null);
                approve.mutate();
              }
            }}
          >
            {approve.isPending ? "Aprovando…" : "Aprovar e definir como padrão"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
