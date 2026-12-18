import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  saveOwnProfile: vi.fn(),
  saveSettings: vi.fn(),
  invalidate: vi.fn(),
  success: vi.fn(),
  recover: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({ useRouter: () => ({ invalidate: mocks.invalidate }) }));
vi.mock("sonner", () => ({ toast: { success: mocks.success } }));
vi.mock("@/lib/data/settings", () => ({
  saveOwnProfile: mocks.saveOwnProfile,
  saveSettings: mocks.saveSettings,
}));
vi.mock("@/lib/supabase", () => ({ supabase: { auth: { resetPasswordForEmail: mocks.recover } } }));
import { GlobalForm, ProfileForm } from "@/components/settings/SettingsForms";
import { PersistError } from "@/lib/data/errors";
const settings = {
  id: "s1",
  singleton: 1,
  batch_close_minutes: 10,
  max_retries: 3,
  default_cover_rule: "first_photo",
  notify_manager_telegram: true,
};
const profile = {
  id: "me",
  full_name: "Italo",
  role: "manager",
  telegram_chat_id: "-9007199254740993",
};
function show(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  return client;
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.saveOwnProfile.mockResolvedValue(undefined);
  mocks.saveSettings.mockResolvedValue(undefined);
  mocks.invalidate.mockResolvedValue(undefined);
});
afterEach(cleanup);
describe("settings form permissions and persistence", () => {
  it("manager sees global fields read-only and cannot submit", () => {
    show(<GlobalForm settings={settings} editable={false} />);
    expect(screen.getByLabelText("Janela de fechamento (minutos)")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Salvar regras" })).not.toBeInTheDocument();
    fireEvent.submit(screen.getByLabelText("Janela de fechamento (minutos)").closest("form")!);
    expect(mocks.saveSettings).not.toHaveBeenCalled();
  });
  it("owner input errors prevent writes and valid values save then invalidate", async () => {
    const client = show(<GlobalForm settings={settings} editable />);
    const inv = vi.spyOn(client, "invalidateQueries");
    fireEvent.change(screen.getByLabelText("Janela de fechamento (minutos)"), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar regras" }));
    expect(screen.getByRole("alert")).toHaveTextContent("entre 1");
    expect(mocks.saveSettings).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Janela de fechamento (minutos)"), {
      target: { value: "15" },
    });
    fireEvent.change(screen.getByLabelText("Máximo de tentativas"), { target: { value: "-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar regras" }));
    expect(mocks.saveSettings).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Máximo de tentativas"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar regras" }));
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith("Regras salvas."));
    expect(inv).toHaveBeenCalledWith({ queryKey: ["settings"] });
    expect(mocks.saveSettings).toHaveBeenCalledWith("s1", {
      batch_close_minutes: 15,
      max_retries: 0,
      notify_manager_telegram: true,
    });
  });
  it("does not show success when global persistence returns no rows", async () => {
    mocks.saveSettings.mockRejectedValue(new PersistError("no-rows", "Nada foi salvo."));
    show(<GlobalForm settings={settings} editable />);
    fireEvent.click(screen.getByRole("button", { name: "Salvar regras" }));
    await screen.findByRole("alert");
    expect(mocks.success).not.toHaveBeenCalled();
  });
  it("own profile preserves chat precision, updates only own ID and refreshes gate", async () => {
    show(<ProfileForm profile={profile} email="me@example.com" />);
    expect(screen.getByLabelText("Seu chat ID do Telegram (opcional)")).toHaveValue(
      "-9007199254740993",
    );
    fireEvent.change(screen.getByLabelText("Seu chat ID do Telegram (opcional)"), {
      target: { value: "-9223372036854775808" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar perfil" }));
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith("Perfil salvo."));
    expect(mocks.saveOwnProfile).toHaveBeenCalledWith("me", "Italo", "-9223372036854775808");
    expect(mocks.invalidate).toHaveBeenCalled();
  });
  it("invalid profile or out-of-range ID never saves; refused persistence has no success", async () => {
    show(<ProfileForm profile={profile} email={null} />);
    fireEvent.change(screen.getByLabelText("Seu nome"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar perfil" }));
    expect(mocks.saveOwnProfile).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Seu nome"), { target: { value: "Italo" } });
    fireEvent.change(screen.getByLabelText("Seu chat ID do Telegram (opcional)"), {
      target: { value: "9223372036854775808" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar perfil" }));
    expect(mocks.saveOwnProfile).not.toHaveBeenCalled();
    mocks.saveOwnProfile.mockRejectedValue(
      new PersistError("forbidden", "Você não tem permissão."),
    );
    fireEvent.change(screen.getByLabelText("Seu chat ID do Telegram (opcional)"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Salvar perfil" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("permissão"));
    expect(mocks.success).not.toHaveBeenCalled();
  });
  it("recovery requests a link only after a click and never changes credentials", async () => {
    mocks.recover.mockResolvedValue({ error: null });
    show(<ProfileForm profile={profile} email="me@example.com" />);
    expect(mocks.recover).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Solicitar recuperação de senha" }));
    await screen.findByRole("status");
    expect(mocks.recover).toHaveBeenCalledWith("me@example.com", {
      redirectTo: `${window.location.origin}/auth/callback`,
    });
    expect(mocks.saveOwnProfile).not.toHaveBeenCalled();
  });
});
