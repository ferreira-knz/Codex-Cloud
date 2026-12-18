import { describe, expect, it, vi } from "vitest";
import { AccessCheckError, loadAccess, type AccessDeps } from "@/lib/auth/access";

function deps(overrides: Partial<AccessDeps> = {}): AccessDeps {
  return {
    hasStoredSession: () => true,
    hasSession: async () => true,
    getUser: async () => ({ user: { id: "u1", email: "gestor@ahava.test" }, failure: null }),
    signOutLocal: vi.fn(async () => {}),
    fetchProfile: async () => ({ id: "u1", full_name: "Italo", role: "manager" }),
    ...overrides,
  };
}

describe("panel access", () => {
  it("is signed out when there is no session at all", async () => {
    const access = await loadAccess(
      deps({ hasStoredSession: () => false, hasSession: async () => false }),
    );
    expect(access).toEqual({ status: "signed-out" });
  });

  it("is expired when a stored session can no longer be restored", async () => {
    const access = await loadAccess(deps({ hasSession: async () => false }));
    expect(access).toEqual({ status: "expired" });
  });

  it("is expired, and clears the local session, when Supabase rejects the session", async () => {
    const signOutLocal = vi.fn(async () => {});
    const access = await loadAccess(
      deps({ getUser: async () => ({ user: null, failure: "auth" }), signOutLocal }),
    );
    expect(access).toEqual({ status: "expired" });
    expect(signOutLocal).toHaveBeenCalledOnce();
  });

  it("does not sign the user out when the server is unreachable", async () => {
    const signOutLocal = vi.fn(async () => {});
    await expect(
      loadAccess(deps({ getUser: async () => ({ user: null, failure: "network" }), signOutLocal })),
    ).rejects.toBeInstanceOf(AccessCheckError);
    expect(signOutLocal).not.toHaveBeenCalled();
  });

  it("blocks a signed-in user who has no profile, without signing them out", async () => {
    const signOutLocal = vi.fn(async () => {});
    const access = await loadAccess(deps({ fetchProfile: async () => null, signOutLocal }));
    expect(access).toEqual({ status: "no-profile", email: "gestor@ahava.test" });
    expect(signOutLocal).not.toHaveBeenCalled();
  });

  it("takes the role from the profile row", async () => {
    const access = await loadAccess(
      deps({ fetchProfile: async () => ({ id: "u1", full_name: "Italo", role: "owner" }) }),
    );
    expect(access).toEqual({
      status: "ok",
      email: "gestor@ahava.test",
      profile: { id: "u1", fullName: "Italo", role: "owner" },
    });
  });

  it("blocks a profile whose role is not owner or manager", async () => {
    const access = await loadAccess(
      deps({ fetchProfile: async () => ({ id: "u1", full_name: "X", role: "broker" }) }),
    );
    expect(access.status).toBe("no-profile");
  });
});
