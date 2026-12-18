import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AuthFrame } from "@/components/auth/AuthFrame";
import { Button } from "@/components/ui/button";
import { completeLinkFromUrl, forgetLink } from "@/lib/auth/complete-link";

/** Finishes an invite, recovery or magic link: validates it with Supabase Auth, then moves on. */
export function AuthCallback() {
  const navigate = useNavigate();
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void completeLinkFromUrl().then(async (outcome) => {
      if (!active) return;
      if (outcome.kind === "failure") {
        setFailure(outcome.message);
        return;
      }
      forgetLink();
      await navigate({ to: outcome.to, replace: true });
    });
    return () => {
      active = false;
    };
  }, [navigate]);

  if (failure) {
    return (
      <AuthFrame title="Link inválido">
        <p role="alert" className="text-sm text-foreground">
          {failure}
        </p>
        <Button asChild className="mt-5 w-full">
          <Link to="/login" onClick={forgetLink}>
            Ir para a entrada
          </Link>
        </Button>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title="Validando acesso…">
      <p role="status" className="text-sm text-muted-foreground">
        Aguarde um instante.
      </p>
    </AuthFrame>
  );
}
