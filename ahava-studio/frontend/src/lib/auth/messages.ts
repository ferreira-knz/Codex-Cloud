type AuthErrorLike = { code?: string | undefined; status?: number | undefined; name?: string };

/** Codes Supabase returns when a magic link is requested for an email that was never invited. */
const NOT_INVITED_CODES = new Set(["otp_disabled", "signup_disabled", "user_not_found"]);

export function isNotInvitedError(error: AuthErrorLike): boolean {
  return error.code !== undefined && NOT_INVITED_CODES.has(error.code);
}

export function authErrorMessage(error: AuthErrorLike): string {
  if (error.name === "AuthRetryableFetchError") {
    return "Sem conexão com o servidor. Verifique a internet e tente novamente.";
  }
  if (error.status === 429 || error.code?.startsWith("over_")) {
    return "Muitas tentativas. Aguarde alguns minutos e tente novamente.";
  }
  switch (error.code) {
    case "invalid_credentials":
      return "Email ou senha inválidos.";
    case "email_not_confirmed":
      return "Este email ainda não foi confirmado. Use o link do convite recebido por email.";
    case "user_banned":
      return "Este acesso está bloqueado.";
    case "weak_password":
      return "Senha fraca. Use uma senha mais longa e difícil de adivinhar.";
    case "same_password":
      return "A nova senha precisa ser diferente da anterior.";
    case "session_not_found":
    case "session_expired":
      return "Sua sessão expirou. Peça um novo link na tela de entrada.";
    default:
      return "Não foi possível concluir. Tente novamente.";
  }
}

export const MIN_PASSWORD_LENGTH = 8;

export function passwordProblem(password: string, confirmation: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  }
  if (password !== confirmation) return "As senhas não são iguais.";
  return null;
}
