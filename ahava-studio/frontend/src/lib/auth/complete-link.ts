import { supabase } from "@/lib/supabase";
import { callbackErrorMessage, destinationFor, parseAuthCallback } from "./callback";
import { allowSetPassword } from "./session";

export type LinkOutcome =
  { kind: "failure"; message: string } | { kind: "go"; to: "/definir-senha" | "/painel" };

// One result per link, kept outside React: the screen can mount or load more than once while
// the link is being validated, and the tokens are removed from the address bar on first read.
let current: Promise<LinkOutcome> | null = null;

export function linkInProgress() {
  return current !== null;
}

export function forgetLink() {
  current = null;
}

async function validate(search: string, hash: string): Promise<LinkOutcome> {
  const params = parseAuthCallback(search, hash);
  if (params.kind === "none") return { kind: "go", to: "/painel" };
  if (params.kind === "error")
    return { kind: "failure", message: callbackErrorMessage(params.code) };

  const { error } =
    params.kind === "tokens"
      ? await supabase.auth.setSession({
          access_token: params.accessToken,
          refresh_token: params.refreshToken,
        })
      : params.type === "unknown"
        ? { error: new Error("unknown link type") }
        : await supabase.auth.verifyOtp({ token_hash: params.tokenHash, type: params.type });

  if (error) return { kind: "failure", message: callbackErrorMessage(null) };

  const to = destinationFor(params.type);
  if (to === "/definir-senha") allowSetPassword();
  return { kind: "go", to };
}

/** Validates the invite, recovery or magic link in the current address with Supabase Auth. */
export function completeLinkFromUrl(): Promise<LinkOutcome> {
  if (current) return current;
  const { search, hash, pathname } = window.location;
  // Drop tokens from the address bar and history before anything else.
  window.history.replaceState(window.history.state, "", pathname);
  current = validate(search, hash);
  return current;
}
