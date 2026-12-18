import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useState } from "react";
import { signOutEverywhere } from "@/lib/auth/session";

export function useSignOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);

  const signOut = useCallback(async () => {
    setSigningOut(true);
    await queryClient.cancelQueries();
    queryClient.clear();
    await signOutEverywhere();
    await navigate({ to: "/login", replace: true });
  }, [navigate, queryClient]);

  return { signOut, signingOut };
}
