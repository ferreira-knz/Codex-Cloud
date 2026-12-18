export type CallbackLinkType = "invite" | "recovery" | "magiclink" | "email" | "signup" | "unknown";

export type CallbackParams =
  | { kind: "error"; code: string | null; description: string | null }
  | { kind: "tokens"; accessToken: string; refreshToken: string; type: CallbackLinkType }
  | { kind: "token_hash"; tokenHash: string; type: CallbackLinkType }
  | { kind: "none" };

const KNOWN_TYPES: readonly CallbackLinkType[] = [
  "invite",
  "recovery",
  "magiclink",
  "email",
  "signup",
];

function linkType(raw: string | null): CallbackLinkType {
  return KNOWN_TYPES.find((t) => t === raw) ?? "unknown";
}

/** Reads Supabase Auth parameters from a URL's query string and fragment. */
export function parseAuthCallback(search: string, hash: string): CallbackParams {
  const query = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const fragment = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  const get = (key: string) => fragment.get(key) ?? query.get(key);

  const error = get("error");
  const errorCode = get("error_code");
  if (error || errorCode) {
    return { kind: "error", code: errorCode ?? error, description: get("error_description") };
  }

  const accessToken = fragment.get("access_token");
  const refreshToken = fragment.get("refresh_token");
  if (accessToken && refreshToken) {
    return { kind: "tokens", accessToken, refreshToken, type: linkType(fragment.get("type")) };
  }

  const tokenHash = query.get("token_hash");
  if (tokenHash) {
    return { kind: "token_hash", tokenHash, type: linkType(query.get("type")) };
  }

  return { kind: "none" };
}

export function hasAuthParams(search: string, hash: string): boolean {
  return parseAuthCallback(search, hash).kind !== "none";
}

/** Where a completed link sends the user. Only fixed in-app paths: nothing from the URL is followed. */
export function destinationFor(type: CallbackLinkType): "/definir-senha" | "/painel" {
  return type === "invite" || type === "recovery" ? "/definir-senha" : "/painel";
}

export function callbackErrorMessage(code: string | null): string {
  if (code === "otp_expired" || code === "access_denied") {
    return "Este link expirou ou já foi usado. Peça um novo link na tela de entrada.";
  }
  return "Não foi possível validar este link. Peça um novo link na tela de entrada.";
}
