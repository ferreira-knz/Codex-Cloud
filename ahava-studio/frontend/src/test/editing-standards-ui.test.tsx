import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  activate: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  clipboard: vi.fn(),
}));
vi.mock("@/lib/data/editing-standards", () => ({
  saveStandard: mocks.save,
  activateStandard: mocks.activate,
}));
vi.mock("sonner", () => ({ toast: { success: mocks.success, error: mocks.error } }));
import {
  StandardForm,
  ApprovalDialog,
  ManualInstructionsButton,
} from "@/components/standards/StandardDialogs";
import { manualInstructions, type EditingStandard } from "@/lib/validation/editing-standards";
import { PersistError } from "@/lib/data/errors";
const row = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Fiel",
  prompt: "Preservar o imóvel sem inventar características.",
  remove_clutter: false,
  fix_lighting: true,
  fix_colors: false,
  ai_model: "disabled" as const,
  is_active: false,
  approved_by: null,
  approved_at: null,
  created_at: "2026-12-18T12:00:00Z",
  updated_at: "2026-12-18T12:00:00.123456+00:00",
};
const show = (ui: ReactNode) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
    >
      {ui}
    </QueryClientProvider>,
  );
beforeEach(() => {
  vi.clearAllMocks();
  mocks.save.mockResolvedValue(row);
  mocks.activate.mockResolvedValue({ ...row, is_active: true });
  mocks.clipboard.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: mocks.clipboard },
  });
});
afterEach(cleanup);
describe("formulário e revisão explícita", () => {
  it("valida antes de salvar, não aprova automaticamente", async () => {
    const done = vi.fn();
    show(<StandardForm target={{ mode: "new" }} onClose={done} />);
    fireEvent.click(screen.getByRole("button", { name: "Salvar rascunho" }));
    expect(screen.getByText("Informe um nome.")).toBeInTheDocument();
    expect(mocks.save).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Nome do padrão"), { target: { value: "Fiel" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar rascunho" }));
    await waitFor(() =>
      expect(mocks.success).toHaveBeenCalledWith(
        "Rascunho salvo. Nenhuma aprovação ou edição foi iniciada.",
      ),
    );
    expect(mocks.save).toHaveBeenCalledWith(null, expect.objectContaining({ name: "Fiel" }));
    expect(mocks.activate).not.toHaveBeenCalled();
    expect(done).toHaveBeenCalled();
  });
  it("nova versão copia conteúdo, mas salva com ID nulo", async () => {
    show(
      <StandardForm
        target={{ mode: "copy", row: { ...row, is_active: true } }}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByLabelText("Nome do padrão")).toHaveValue("Fiel");
    fireEvent.click(screen.getByRole("button", { name: "Salvar rascunho" }));
    await waitFor(() =>
      expect(mocks.save).toHaveBeenCalledWith(
        null,
        expect.objectContaining({ prompt: row.prompt }),
      ),
    );
    expect(mocks.activate).not.toHaveBeenCalled();
  });
  it("edita rascunho com ID e aprovados ficam somente leitura", async () => {
    const ui = show(<StandardForm target={{ mode: "edit", row }} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Salvar rascunho" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(row.id, expect.anything()));
    ui.unmount();
    mocks.save.mockClear();
    show(
      <StandardForm
        target={{ mode: "edit", row: { ...row, is_active: true } }}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByLabelText("Prompt de edição")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Salvar rascunho" })).not.toBeInTheDocument();
    fireEvent.submit(screen.getByLabelText("Nome do padrão").closest("form")!);
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("retorno vazio não mostra sucesso nem fecha", async () => {
    mocks.save.mockRejectedValue(new PersistError("no-rows", "O servidor não confirmou."));
    const close = vi.fn();
    show(<StandardForm target={{ mode: "edit", row }} onClose={close} />);
    fireEvent.click(screen.getByRole("button", { name: "Salvar rascunho" }));
    await screen.findByRole("alert");
    expect(mocks.success).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });
  it("revisão exige checkbox e ação explícita", async () => {
    show(<ApprovalDialog row={row} onClose={vi.fn()} />);
    const approve = screen.getByRole("button", { name: "Aprovar e definir como padrão" });
    expect(approve).toBeDisabled();
    expect(mocks.activate).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Revisei o prompt, os ajustes e as regras fixas e confirmo esta aprovação.",
      }),
    );
    fireEvent.click(approve);
    await waitFor(() => expect(mocks.activate).toHaveBeenCalledWith(row.id, row.updated_at));
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("versão alterada durante revisão recarrega e exige nova revisão e checkbox", async () => {
    const changed = {
      ...row,
      name: "Versão alterada",
      updated_at: "2026-12-18T12:00:00.654321+00:00",
    };
    const load = vi.fn().mockResolvedValue({ rows: [changed], total: 1 });
    mocks.activate.mockRejectedValue(
      new PersistError(
        "stale",
        "Esta versão foi alterada durante a revisão. Revise a versão atual e confirme novamente.",
      ),
    );
    function Harness() {
      const [review, setReview] = useState<EditingStandard | null>(row);
      const { data } = useQuery({
        queryKey: ["editing-standards", "user", 1],
        queryFn: load,
        initialData: { rows: [row], total: 1 },
        staleTime: Infinity,
      });
      return (
        <>
          <output data-testid="loaded-version">{data.rows[0]?.updated_at}</output>
          {review ? (
            <ApprovalDialog row={review} onClose={() => setReview(null)} />
          ) : (
            <button onClick={() => setReview(data.rows[0] ?? null)}>Revisar novamente</button>
          )}
        </>
      );
    }
    show(<Harness />);
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Aprovar e definir como padrão" }));
    const reopen = await screen.findByRole("button", { name: "Revisar novamente" });
    expect(load).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("loaded-version")).toHaveTextContent(changed.updated_at);
    expect(mocks.activate).toHaveBeenCalledTimes(1);
    expect(mocks.success).not.toHaveBeenCalled();
    expect(mocks.error).toHaveBeenCalledWith(
      "Esta versão foi alterada durante a revisão. Revise a versão atual e confirme novamente.",
    );
    fireEvent.click(reopen);
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Aprovar e definir como padrão" })).toBeDisabled();
    expect(mocks.activate).toHaveBeenCalledTimes(1);
  });
  it("aprovação recusada mantém revisão e não mostra sucesso", async () => {
    mocks.activate.mockRejectedValue(new PersistError("forbidden", "Você não tem permissão."));
    const close = vi.fn();
    show(<ApprovalDialog row={row} onClose={close} />);
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Aprovar e definir como padrão" }));
    await screen.findByRole("alert");
    expect(close).not.toHaveBeenCalled();
    expect(mocks.success).not.toHaveBeenCalled();
  });
  it("instruções copiadas só após clique, sem chamadas de IA", async () => {
    show(<ManualInstructionsButton input={row} />);
    expect(mocks.clipboard).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Copiar instruções para edição manual" }));
    await waitFor(() => expect(mocks.clipboard).toHaveBeenCalled());
    const text = mocks.clipboard.mock.calls[0]?.[0] as string;
    expect(text).toContain(row.prompt);
    expect(text).toContain("Corrigir iluminação");
    expect(text).not.toContain("Remover bagunça");
    expect(text).not.toContain("Corrigir cores");
    expect(text).toContain("paredes");
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.activate).not.toHaveBeenCalled();
  });
  it("falha de clipboard apresenta alternativa manual sem sucesso", async () => {
    mocks.clipboard.mockRejectedValue(new Error("not allowed"));
    show(<ManualInstructionsButton input={row} />);
    fireEvent.click(screen.getByRole("button", { name: "Copiar instruções para edição manual" }));
    await screen.findByLabelText("Instruções para copiar manualmente");
    expect(mocks.success).not.toHaveBeenCalled();
  });
});

describe("instruções manuais sem ajustes omitidos", () => {
  it("todas as combinações listam exclusivamente os ajustes habilitados", () => {
    for (const remove_clutter of [false, true])
      for (const fix_lighting of [false, true])
        for (const fix_colors of [false, true]) {
          const text = manualInstructions({
            ...row,
            prompt: "Preservar o imóvel real sem inventar detalhes.",
            remove_clutter,
            fix_lighting,
            fix_colors,
          });
          expect(text.includes("Remover bagunça")).toBe(remove_clutter);
          expect(text.includes("Corrigir iluminação")).toBe(fix_lighting);
          expect(text.includes("Corrigir cores")).toBe(fix_colors);
          expect(text).toContain("prevalecem");
          if (!remove_clutter && !fix_lighting && !fix_colors)
            expect(text).toContain("Manter a foto original sem alterações");
        }
  });
});
