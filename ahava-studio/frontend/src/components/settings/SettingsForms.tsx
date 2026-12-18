import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { saveOwnProfile, saveSettings, type OwnProfile, type Settings } from "@/lib/data/settings";
import { errorText } from "@/lib/data/errors";
import { parseFullName, parseTelegramChatId } from "@/lib/validation/telegram";
import { parseWhole } from "@/lib/validation/settings";
import { supabase } from "@/lib/supabase";
export function FormError({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="text-sm text-destructive">
      {message}
    </p>
  ) : null;
}
export function GlobalForm({ settings, editable }: { settings: Settings; editable: boolean }) {
  const qc = useQueryClient();
  const [minutes, setMinutes] = useState(String(settings.batch_close_minutes));
  const [retries, setRetries] = useState(String(settings.max_retries));
  const [notify, setNotify] = useState(settings.notify_manager_telegram);
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (v: {
      batch_close_minutes: number;
      max_retries: number;
      notify_manager_telegram: boolean;
    }) => saveSettings(settings.id, v),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["settings"] });
      toast.success("Regras salvas.");
    },
    onError: (e) => setError(errorText(e)),
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!editable) return;
    const m = parseWhole(minutes, 1),
      r = parseWhole(retries, 0);
    if (!m.ok) {
      setError(m.message);
      return;
    }
    if (!r.ok) {
      setError(r.message);
      return;
    }
    setError(null);
    save.mutate({
      batch_close_minutes: m.value,
      max_retries: r.value,
      notify_manager_telegram: notify,
    });
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={!editable || save.isPending} className="space-y-4">
        <div>
          <Label htmlFor="minutes">Janela de fechamento (minutos)</Label>
          <Input
            id="minutes"
            inputMode="numeric"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="retries">Máximo de tentativas</Label>
          <Input
            id="retries"
            inputMode="numeric"
            value={retries}
            onChange={(e) => setRetries(e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="cover-rule">Regra de capa</Label>
          <Input id="cover-rule" value="Primeira foto" readOnly />
        </div>
        <div className="flex items-center justify-between">
          <Label htmlFor="notify">Avisos ao gestor pelo Telegram</Label>
          <Switch id="notify" checked={notify} onCheckedChange={setNotify} />
        </div>
      </fieldset>
      <FormError message={error} />
      {editable ? (
        <Button disabled={save.isPending}>{save.isPending ? "Salvando…" : "Salvar regras"}</Button>
      ) : (
        <p className="text-xs text-muted-foreground">
          Somente o dono pode alterar as regras globais.
        </p>
      )}
    </form>
  );
}
export function ProfileForm({ profile, email }: { profile: OwnProfile; email: string | null }) {
  const qc = useQueryClient(),
    router = useRouter();
  const [name, setName] = useState(profile.full_name),
    [chat, setChat] = useState(profile.telegram_chat_id ?? ""),
    [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false),
    [notice, setNotice] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (v: { name: string; chat: string | null }) =>
      saveOwnProfile(profile.id, v.name, v.chat),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["settings"] });
      await router.invalidate();
      toast.success("Perfil salvo.");
    },
    onError: (e) => setError(errorText(e)),
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    const n = parseFullName(name),
      c = parseTelegramChatId(chat);
    if (!n.ok) {
      setError(n.message);
      return;
    }
    if (!c.ok) {
      setError(c.message);
      return;
    }
    setError(null);
    save.mutate({ name: n.value, chat: c.value });
  }
  async function recover() {
    if (!email) return;
    setSending(true);
    setNotice(null);
    const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/callback`,
    });
    setSending(false);
    setNotice(
      err
        ? "Não foi possível enviar. Tente novamente."
        : "Solicitação enviada. Verifique seu email para definir uma nova senha.",
    );
  }
  return (
    <>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <Label htmlFor="own-name">Seu nome</Label>
          <Input id="own-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="own-chat">Seu chat ID do Telegram (opcional)</Label>
          <Input id="own-chat" value={chat} onChange={(e) => setChat(e.target.value)} />
          <p className="mt-1 text-xs text-muted-foreground">
            Pode ser negativo para grupos. Deixe vazio para remover.
          </p>
        </div>
        <FormError message={error} />
        <Button disabled={save.isPending}>{save.isPending ? "Salvando…" : "Salvar perfil"}</Button>
      </form>
      <div className="mt-6 border-t border-border pt-4">
        <p className="text-sm text-muted-foreground">
          A senha é definida por um link seguro enviado ao seu email.
        </p>
        <Button
          type="button"
          variant="outline"
          className="mt-3"
          disabled={sending || !email}
          onClick={() => void recover()}
        >
          {sending ? "Enviando…" : "Solicitar recuperação de senha"}
        </Button>
        {notice ? (
          <p role="status" className="mt-2 text-sm text-muted-foreground">
            {notice}
          </p>
        ) : null}
      </div>
    </>
  );
}
