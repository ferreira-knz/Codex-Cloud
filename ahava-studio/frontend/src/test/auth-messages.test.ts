import { describe, expect, it } from "vitest";
import { authErrorMessage, isNotInvitedError, passwordProblem } from "@/lib/auth/messages";

describe("auth messages", () => {
  it("treats an uninvited email on a magic link as not-invited, not as a failure", () => {
    expect(isNotInvitedError({ code: "otp_disabled" })).toBe(true);
    expect(isNotInvitedError({ code: "invalid_credentials" })).toBe(false);
  });

  it("explains wrong credentials and rate limits", () => {
    expect(authErrorMessage({ code: "invalid_credentials" })).toBe("Email ou senha inválidos.");
    expect(authErrorMessage({ status: 429 })).toContain("Muitas tentativas");
  });

  it("requires 8 characters and a matching confirmation", () => {
    expect(passwordProblem("1234567", "1234567")).toContain("pelo menos 8");
    expect(passwordProblem("12345678", "1234567x")).toBe("As senhas não são iguais.");
    expect(passwordProblem("12345678", "12345678")).toBeNull();
  });
});

describe("additional auth errors", () => {
  it.each([
    ["email_not_confirmed", "confirmado"],
    ["user_banned", "bloqueado"],
    ["weak_password", "Senha fraca"],
    ["same_password", "diferente"],
    ["session_not_found", "expirou"],
    ["session_expired", "expirou"],
    ["unexpected", "Não foi possível"],
    ["over_request_rate_limit", "Muitas tentativas"],
  ])("explains %s", (code, expected) => {
    expect(authErrorMessage({ code })).toContain(expected);
  });
  it("explains retryable network failure", () => {
    expect(authErrorMessage({ name: "AuthRetryableFetchError" })).toContain("Sem conexão");
  });
});
