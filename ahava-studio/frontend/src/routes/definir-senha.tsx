import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { AuthFrame } from "@/components/auth/AuthFrame";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSignOut } from "@/hooks/use-sign-out";
import { authErrorMessage, MIN_PASSWORD_LENGTH, passwordProblem } from "@/lib/auth/messages";
import { clearSetPassword, maySetPassword } from "@/lib/auth/session";
import { supabase } from "@/lib/supabase";

export const Route = createFileRoute("/definir-senha")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Definir senha — Ahava Studio" },
      { name: "description", content: "Definição de senha do painel Ahava Studio." },
      { property: "og:title", content: "Definir senha — Ahava Studio" },
      { property: "og:description", content: "Definição de senha do painel Ahava Studio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login", replace: true });
    // Only reachable right after an invite or recovery link was validated.
    if (!maySetPassword()) throw redirect({ to: "/painel", replace: true });
  },
  component: SetPasswordPage,
});

function SetPasswordPage() {
  const navigate = useNavigate();
  const { signOut, signingOut } = useSignOut();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const problem = passwordProblem(password, confirmation);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) {
      setError(authErrorMessage(updateError));
      return;
    }
    clearSetPassword();
    await navigate({ to: "/painel", replace: true });
  }

  return (
    <AuthFrame
      title="Definir senha"
      description={`Crie a senha que você vai usar para entrar. Mínimo de ${MIN_PASSWORD_LENGTH} caracteres.`}
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="new-password">Nova senha</Label>
          <Input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="confirm-password">Confirmar senha</Label>
          <Input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
            required
          />
        </div>
        {error ? (
          <p
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}
        <Button type="submit" className="w-full" disabled={busy || !password || !confirmation}>
          {busy ? "Salvando…" : "Salvar senha"}
        </Button>
      </form>
      <div className="mt-4 text-center">
        <button
          type="button"
          className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          onClick={() => void signOut()}
          disabled={signingOut}
        >
          Sair
        </button>
      </div>
    </AuthFrame>
  );
}
