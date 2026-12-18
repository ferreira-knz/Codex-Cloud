export type StaffRole = "owner" | "manager";

export type Profile = { id: string; fullName: string; role: StaffRole };

export type Access =
  | { status: "signed-out" }
  | { status: "expired" }
  | { status: "no-profile"; email: string | null }
  | { status: "ok"; email: string | null; profile: Profile };

export type ProfileRow = { id: string; full_name: string; role: string };

export type AccessDeps = {
  hasStoredSession: () => boolean;
  hasSession: () => Promise<boolean>;
  /** Asks Supabase Auth to validate the session. `failure` tells an invalid session from an unreachable server. */
  getUser: () => Promise<
    | { user: { id: string; email: string | null }; failure: null }
    | { user: null; failure: "auth" | "network" }
  >;
  signOutLocal: () => Promise<void>;
  /** Reads the user's own row in public.profiles. Never writes. */
  fetchProfile: (userId: string) => Promise<ProfileRow | null>;
};

export class AccessCheckError extends Error {
  constructor() {
    super("Não foi possível verificar o acesso.");
    this.name = "AccessCheckError";
  }
}

function isStaffRole(role: string): role is StaffRole {
  return role === "owner" || role === "manager";
}

/**
 * Decides what a visitor may see. Access needs a valid session AND a row in public.profiles;
 * the role comes from that row only, never from the session's user metadata.
 */
export async function loadAccess(deps: AccessDeps): Promise<Access> {
  const hadStored = deps.hasStoredSession();
  if (!(await deps.hasSession())) {
    return hadStored ? { status: "expired" } : { status: "signed-out" };
  }

  const result = await deps.getUser();
  if (!result.user) {
    if (result.failure === "network") throw new AccessCheckError();
    await deps.signOutLocal();
    return { status: "expired" };
  }

  const row = await deps.fetchProfile(result.user.id);
  if (!row || !isStaffRole(row.role)) {
    return { status: "no-profile", email: result.user.email };
  }
  return {
    status: "ok",
    email: result.user.email,
    profile: { id: row.id, fullName: row.full_name, role: row.role },
  };
}

export const roleLabels: Record<StaffRole, string> = { owner: "Dono", manager: "Gestor" };
