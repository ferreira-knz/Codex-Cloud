import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { AUTH_STORAGE_KEY, supabase } from "@/lib/supabase";
import { AccessCheckError, loadAccess, type Access, type AccessDeps } from "./access";

const NOTICE_KEY = "ahava:aviso-login";
const SET_PASSWORD_KEY = "ahava:definir-senha";

let userSignOutInProgress = false;

const browserDeps: AccessDeps = {
  hasStoredSession: () => window.localStorage.getItem(AUTH_STORAGE_KEY) !== null,
  hasSession: async () => (await supabase.auth.getSession()).data.session !== null,
  getUser: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (data.user && !error) {
      return { user: { id: data.user.id, email: data.user.email ?? null }, failure: null };
    }
    return { user: null, failure: error && isAuthRetryableFetchError(error) ? "network" : "auth" };
  },
  signOutLocal: async () => {
    await supabase.auth.signOut({ scope: "local" });
  },
  fetchProfile: async (userId) => {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name, role")
      .eq("id", userId)
      .maybeSingle();
    if (error) throw new AccessCheckError();
    return data;
  },
};

export async function loadBrowserAccess(): Promise<Access> {
  const access = await loadAccess(browserDeps);
  if (access.status === "expired") flagSessionExpired();
  return access;
}

export function flagSessionExpired() {
  window.sessionStorage.setItem(NOTICE_KEY, "sessao-expirada");
}

/** Reads and clears the notice the sign-in screen shows once. */
export function takeLoginNotice(): "sessao-expirada" | null {
  const value = window.sessionStorage.getItem(NOTICE_KEY);
  window.sessionStorage.removeItem(NOTICE_KEY);
  return value === "sessao-expirada" ? value : null;
}

export function isUserSignOut() {
  return userSignOutInProgress;
}

/** Signs out everywhere it can; always clears this browser's session, even offline. */
export async function signOutEverywhere() {
  userSignOutInProgress = true;
  try {
    const { error } = await supabase.auth.signOut();
    if (error) await supabase.auth.signOut({ scope: "local" });
  } finally {
    window.sessionStorage.removeItem(NOTICE_KEY);
    window.sessionStorage.removeItem(SET_PASSWORD_KEY);
    userSignOutInProgress = false;
  }
}

export function allowSetPassword() {
  window.sessionStorage.setItem(SET_PASSWORD_KEY, "1");
}
export function maySetPassword() {
  return window.sessionStorage.getItem(SET_PASSWORD_KEY) === "1";
}
export function clearSetPassword() {
  window.sessionStorage.removeItem(SET_PASSWORD_KEY);
}
