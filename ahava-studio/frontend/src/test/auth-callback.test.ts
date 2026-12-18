import { describe, expect, it } from "vitest";
import { destinationFor, hasAuthParams, parseAuthCallback } from "@/lib/auth/callback";

describe("auth callback links", () => {
  it("reads invite tokens from the fragment and sends the user to set a password", () => {
    const parsed = parseAuthCallback("", "#access_token=a&refresh_token=r&type=invite");
    expect(parsed).toEqual({ kind: "tokens", accessToken: "a", refreshToken: "r", type: "invite" });
    expect(destinationFor("invite")).toBe("/definir-senha");
  });

  it("sends a recovery link to set a password and a magic link to the panel", () => {
    expect(destinationFor("recovery")).toBe("/definir-senha");
    expect(destinationFor("magiclink")).toBe("/painel");
    expect(destinationFor("unknown")).toBe("/painel");
  });

  it("reports an expired link as an error, even when tokens are also present", () => {
    const parsed = parseAuthCallback(
      "",
      "#error=access_denied&error_code=otp_expired&access_token=a&refresh_token=r",
    );
    expect(parsed).toEqual({ kind: "error", code: "otp_expired", description: null });
  });

  it("never accepts tokens from the query string or a redirect target from the URL", () => {
    expect(
      parseAuthCallback("?access_token=a&refresh_token=r&redirect_to=https://evil.example", ""),
    ).toEqual({
      kind: "none",
    });
    expect(hasAuthParams("?next=https://evil.example", "")).toBe(false);
  });

  it("reads a token_hash link", () => {
    expect(parseAuthCallback("?token_hash=h&type=recovery", "")).toEqual({
      kind: "token_hash",
      tokenHash: "h",
      type: "recovery",
    });
  });
});
