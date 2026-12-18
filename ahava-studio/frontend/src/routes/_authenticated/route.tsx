import { createFileRoute, Outlet, redirect, useRouter } from "@tanstack/react-router";
import { AccessNotGranted } from "@/components/auth/AccessNotGranted";
import { AuthFrame } from "@/components/auth/AuthFrame";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { useSignOut } from "@/hooks/use-sign-out";
import { loadBrowserAccess } from "@/lib/auth/session";

// Every page under this folder needs a valid session AND a row in public.profiles.
// The session lives in the browser, so this gate runs client-side only.
export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const access = await loadBrowserAccess();
    if (access.status === "signed-out" || access.status === "expired") {
      throw redirect({ to: "/login", replace: true });
    }
    return { access };
  },
  component: AuthenticatedLayout,
  errorComponent: AccessCheckFailed,
});

function AuthenticatedLayout() {
  const { access } = Route.useRouteContext();
  if (access.status === "no-profile") return <AccessNotGranted email={access.email} />;
  return (
    <AppShell profile={access.profile} email={access.email}>
      <Outlet />
    </AppShell>
  );
}

function AccessCheckFailed() {
  const router = useRouter();
  const { signOut, signingOut } = useSignOut();
  return (
    <AuthFrame title="Não foi possível verificar seu acesso">
      <p role="alert" className="text-sm text-muted-foreground">
        O servidor não respondeu. Verifique a internet e tente novamente.
      </p>
      <div className="mt-5 grid gap-2">
        <Button onClick={() => void router.invalidate()}>Tentar novamente</Button>
        <Button variant="outline" onClick={() => void signOut()} disabled={signingOut}>
          Sair
        </Button>
      </div>
    </AuthFrame>
  );
}
