import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { AuthFrame } from "@/components/auth/AuthFrame";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { authErrorMessage, isNotInvitedError } from "@/lib/auth/messages";
import { takeLoginNotice } from "@/lib/auth/session";
import { supabase } from "@/lib/supabase";

export const Route = createFileRoute("/login")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Entrar — Ahava Studio" },
      {
        name: "description",
        content: "Entrada do painel Ahava Studio, apenas para usuários convidados.",
      },
      { property: "og:title", content: "Entrar — Ahava Studio" },
      {
        property: "og:description",
        content: "Entrada do painel Ahava Studio, apenas para usuários convidados.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    // The panel's own gate validates this session and the profile.
    if (data.session) throw redirect({ to: "/painel", replace: true });
  },
  component: LoginPage,
});

type Mode = "senha" | "link" | "recuperar";
type Feedback = { kind: "error" | "success" | "info"; text: string } | null;

const callbackUrl = () => `${window.location.origin}/auth/callback`;

function LoginPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("senha");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  useEffect(() => {
    if (takeLoginNotice() === "sessao-expirada") {
      setFeedback({ kind: "info", text: "Sua sessão expirou. Entre novamente." });
    }
  }, []);

  const changeMode = (next: Mode) => {
    setMode(next);
    setFeedback(null);
  };

  const trimmedEmail = email.trim();
  const canSubmit =
    trimmedEmail.includes("@") && (mode !== "senha" || password.length > 0) && !busy;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (mode === "senha") {
        const { error } = await supabase.auth.signInWithPassword({ email: trimmedEmail, password });
        if (error) {
          setFeedback({ kind: "error", text: authErrorMessage(error) });
          return;
        }
        await navigate({ to: "/painel", replace: true });
        return;
      }

      if (mode === "link") {
        const { error } = await supabase.auth.signInWithOtp({
          email: trimmedEmail,
          options: { shouldCreateUser: false, emailRedirectTo: callbackUrl() },
        });
        // An email that was never invited gets the same answer, so this screen never reveals who has access.
        if (error && !isNotInvitedError(error)) {
          setFeedback({
            kind: "error",
            text: `Não foi possível enviar o link. ${authErrorMessage(error)}`,
          });
          return;
        }
        setFeedback({
          kind: "success",
          text: "Se este email foi convidado, o link de entrada foi enviado. Verifique seu email.",
        });
        return;
      }

      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: callbackUrl(),
      });
      if (error && !isNotInvitedError(error)) {
        setFeedback({ kind: "error", text: authErrorMessage(error) });
        return;
      }
      setFeedback({
        kind: "success",
        text: "Se este email foi convidado, enviamos as instruções para definir uma nova senha.",
      });
    } finally {
      setBusy(false);
    }
  }

  const submitLabel =
    mode === "senha"
      ? busy
        ? "Entrando…"
        : "Entrar"
      : mode === "link"
        ? busy
          ? "Enviando…"
          : "Enviar link de entrada"
        : busy
          ? "Enviando…"
          : "Enviar instruções";

  return (
    <AuthFrame
      title={mode === "recuperar" ? "Recuperar senha" : "Entrar"}
      description={
        mode === "recuperar"
          ? "Informe seu email para receber o link de redefinição."
          : "Acesso apenas para usuários convidados."
      }
    >
      {mode !== "recuperar" ? (
        <Tabs
          value={mode}
          onValueChange={(value) => changeMode(value === "link" ? "link" : "senha")}
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="senha">Email e senha</TabsTrigger>
            <TabsTrigger value="link">Link mágico</TabsTrigger>
          </TabsList>
        </Tabs>
      ) : null}

      <form onSubmit={onSubmit} className="mt-5 space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        {mode === "senha" ? (
          <div className="space-y-1.5">
            <Label htmlFor="password">Senha</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
        ) : null}

        {feedback ? (
          <p
            role={feedback.kind === "error" ? "alert" : "status"}
            className={
              feedback.kind === "error"
                ? "rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
                : "rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground"
            }
          >
            {feedback.text}
          </p>
        ) : null}

        <Button type="submit" className="w-full" disabled={!canSubmit}>
          {submitLabel}
        </Button>
      </form>

      <div className="mt-4 text-center">
        {mode === "recuperar" ? (
          <button
            type="button"
            className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            onClick={() => changeMode("senha")}
          >
            Voltar para a entrada
          </button>
        ) : (
          <button
            type="button"
            className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            onClick={() => changeMode("recuperar")}
          >
            Esqueci minha senha
          </button>
        )}
      </div>
    </AuthFrame>
  );
}
