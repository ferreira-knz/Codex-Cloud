import type { Parsed } from "./telegram";
export function parseWhole(raw: string, minimum: number): Parsed<number> {
  if (!/^\d+$/.test(raw.trim())) return { ok: false, message: "Informe um número inteiro." };
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > 2147483647)
    return { ok: false, message: `Informe um inteiro entre ${minimum} e 2147483647.` };
  return { ok: true, value };
}
export function parseHttps(raw: string): Parsed<string> {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" || url.username || url.password) throw new Error();
    return { ok: true, value: url.href };
  } catch {
    return { ok: false, message: "Informe uma URL HTTPS válida, sem credenciais." };
  }
}
export function parseSecretName(raw: string): Parsed<string> {
  const value = raw.trim();
  if (!/^[A-Z][A-Z0-9_]{0,99}$/.test(value))
    return {
      ok: false,
      message:
        "Informe apenas o nome do secret, em letras maiúsculas, números e sublinhado. Nunca a chave.",
    };
  return { ok: true, value };
}
