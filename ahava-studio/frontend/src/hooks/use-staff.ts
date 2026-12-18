import { getRouteApi } from "@tanstack/react-router";

const gate = getRouteApi("/_authenticated");

/** The signed-in staff member, as loaded from public.profiles by the gate. */
export function useStaff() {
  const { access } = gate.useRouteContext();
  if (access.status !== "ok") throw new Error("Página aberta sem perfil liberado.");
  return access;
}
