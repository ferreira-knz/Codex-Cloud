import { AuthFrame } from "@/components/auth/AuthFrame";
import { Button } from "@/components/ui/button";
import { useSignOut } from "@/hooks/use-sign-out";

export function AccessNotGranted({ email }: { email: string | null }) {
  const { signOut, signingOut } = useSignOut();
  return (
    <AuthFrame title="Acesso não liberado">
      <p className="text-sm text-muted-foreground">
        {email ? (
          <>
            Você entrou como <span className="font-medium text-foreground">{email}</span>, mas esta
            conta ainda não tem acesso ao painel.
          </>
        ) : (
          "Esta conta ainda não tem acesso ao painel."
        )}{" "}
        Peça a liberação ao responsável pelo Ahava Studio.
      </p>
      <Button
        className="mt-5 w-full"
        variant="outline"
        onClick={() => void signOut()}
        disabled={signingOut}
      >
        {signingOut ? "Saindo…" : "Sair"}
      </Button>
    </AuthFrame>
  );
}
