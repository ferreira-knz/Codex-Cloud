import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  session: true,
  user: { id: "u", email: "u@example.com" } as { id: string; email?: string } | null,
  userError: null as unknown,
  profile: { id: "u", full_name: "Italo", role: "owner" } as unknown,
  profileError: null as unknown,
  signOut: vi.fn(async () => ({ error: null as unknown })),
  setSession: vi.fn(async () => ({ error: null as unknown })),
  verifyOtp: vi.fn(async () => ({ error: null as unknown })),
}));
vi.mock("@/lib/supabase", () => ({
  AUTH_STORAGE_KEY: "test-auth",
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: m.session ? {} : null } }),
      getUser: async () => ({ data: { user: m.user }, error: m.userError }),
      signOut: m.signOut,
      setSession: m.setSession,
      verifyOtp: m.verifyOtp,
    },
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: m.profile, error: m.profileError }) }),
      }),
    }),
  },
}));
import { AuthRetryableFetchError } from "@supabase/supabase-js";
import {
  allowSetPassword,
  clearSetPassword,
  flagSessionExpired,
  isUserSignOut,
  loadBrowserAccess,
  maySetPassword,
  signOutEverywhere,
  takeLoginNotice,
} from "@/lib/auth/session";
import { completeLinkFromUrl, forgetLink, linkInProgress } from "@/lib/auth/complete-link";
beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  m.session = true;
  m.user = { id: "u", email: "u@example.com" };
  m.userError = null;
  m.profile = { id: "u", full_name: "Italo", role: "owner" };
  m.profileError = null;
  m.signOut.mockReset().mockResolvedValue({ error: null });
  m.setSession.mockReset().mockResolvedValue({ error: null });
  m.verifyOtp.mockReset().mockResolvedValue({ error: null });
  forgetLink();
  window.history.replaceState(null, "", "/");
});
describe("browser session", () => {
  it("validates session and reads own profile", async () => {
    expect(await loadBrowserAccess()).toMatchObject({
      status: "ok",
      profile: { id: "u", role: "owner" },
    });
  });
  it("records and consumes expired-session notice once", async () => {
    window.localStorage.setItem("test-auth", "stale");
    m.session = false;
    expect(await loadBrowserAccess()).toEqual({ status: "expired" });
    expect(takeLoginNotice()).toBe("sessao-expirada");
    expect(takeLoginNotice()).toBeNull();
  });
  it("signed-out without stale session", async () => {
    m.session = false;
    expect(await loadBrowserAccess()).toEqual({ status: "signed-out" });
  });
  it("rejects invalid session, but retains one on a network failure", async () => {
    m.user = null;
    m.userError = {};
    expect(await loadBrowserAccess()).toEqual({ status: "expired" });
    expect(m.signOut).toHaveBeenCalledWith({ scope: "local" });
    m.userError = new AuthRetryableFetchError("offline", 0);
    await expect(loadBrowserAccess()).rejects.toThrow("verificar o acesso");
  });
  it("blocks absent profile or reports profile query failure", async () => {
    m.profile = null;
    expect(await loadBrowserAccess()).toMatchObject({ status: "no-profile" });
    m.profileError = {};
    await expect(loadBrowserAccess()).rejects.toThrow();
  });
  it("allows no email in user and never reads metadata role", async () => {
    m.user = { id: "u" };
    expect(await loadBrowserAccess()).toMatchObject({ email: null, status: "ok" });
  });
  it("marks password completion and clears it", () => {
    expect(maySetPassword()).toBe(false);
    allowSetPassword();
    expect(maySetPassword()).toBe(true);
    clearSetPassword();
    expect(maySetPassword()).toBe(false);
  });
  it("clears notices on logout and falls back locally if global logout fails", async () => {
    flagSessionExpired();
    allowSetPassword();
    m.signOut.mockResolvedValueOnce({ error: {} }).mockResolvedValueOnce({ error: null });
    await signOutEverywhere();
    expect(m.signOut).toHaveBeenNthCalledWith(2, { scope: "local" });
    expect(isUserSignOut()).toBe(false);
    expect(maySetPassword()).toBe(false);
    expect(takeLoginNotice()).toBeNull();
  });
  it("marks a user-initiated logout until it finishes", async () => {
    let finish: ((v: { error: unknown }) => void) | undefined;
    m.signOut.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = signOutEverywhere();
    expect(isUserSignOut()).toBe(true);
    finish?.({ error: null });
    await pending;
    expect(isUserSignOut()).toBe(false);
  });
});
describe("complete auth link", () => {
  it("without parameters directs to panel; cached result survives remount", async () => {
    const result = completeLinkFromUrl();
    expect(linkInProgress()).toBe(true);
    expect(completeLinkFromUrl()).toBe(result);
    expect(await result).toEqual({ kind: "go", to: "/painel" });
    forgetLink();
    expect(linkInProgress()).toBe(false);
  });
  it("refuses expired link and removes error parameters", async () => {
    window.history.replaceState(null, "", "/?error_code=otp_expired");
    expect(await completeLinkFromUrl()).toMatchObject({ kind: "failure" });
    expect(window.location.search).toBe("");
  });
  it("validates invite tokens, removes tokens, allows setting password", async () => {
    window.history.replaceState(null, "", "/#access_token=a&refresh_token=r&type=invite");
    expect(await completeLinkFromUrl()).toEqual({ kind: "go", to: "/definir-senha" });
    expect(window.location.hash).toBe("");
    expect(maySetPassword()).toBe(true);
    expect(m.setSession).toHaveBeenCalledWith({ access_token: "a", refresh_token: "r" });
  });
  it("validates recovery token hash with Supabase", async () => {
    window.history.replaceState(null, "", "/?token_hash=h&type=recovery");
    expect(await completeLinkFromUrl()).toEqual({ kind: "go", to: "/definir-senha" });
    expect(m.verifyOtp).toHaveBeenCalledWith({ token_hash: "h", type: "recovery" });
  });
  it("refuses unknown OTP type and failed token validation", async () => {
    window.history.replaceState(null, "", "/?token_hash=h&type=evil");
    expect(await completeLinkFromUrl()).toMatchObject({ kind: "failure" });
    forgetLink();
    m.setSession.mockResolvedValueOnce({ error: {} });
    window.history.replaceState(null, "", "/#access_token=a&refresh_token=r&type=invite");
    expect(await completeLinkFromUrl()).toMatchObject({ kind: "failure" });
    expect(maySetPassword()).toBe(false);
  });
  it("magic link never allows changing password", async () => {
    window.history.replaceState(null, "", "/?token_hash=h&type=magiclink");
    expect(await completeLinkFromUrl()).toEqual({ kind: "go", to: "/painel" });
    expect(maySetPassword()).toBe(false);
  });
});
