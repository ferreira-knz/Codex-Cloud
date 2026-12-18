import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  access: vi.fn(),
  rpc: vi.fn(),
  results: [] as unknown[],
  calls: [] as { method: string; args: unknown[] }[],
}));
vi.mock("@/lib/auth/session", () => ({ loadBrowserAccess: mock.access }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: mock.rpc,
    from: (table: string) => {
      mock.calls.push({ method: "from", args: [table] });
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "order", "range", "eq", "maybeSingle"])
        chain[method] = (...args: unknown[]) => {
          mock.calls.push({ method, args });
          return chain;
        };
      chain["then"] = (resolve: (v: unknown) => unknown) =>
        Promise.resolve(mock.results.shift()).then(resolve);
      return chain;
    },
  },
}));
import {
  draftSchema,
  suggestedPrompt,
  standardStatus,
  canManageStandards,
  standardPage,
  copyDraft,
} from "@/lib/validation/editing-standards";
import {
  listStandards,
  standardsQuery,
  saveStandard,
  activateStandard,
} from "@/lib/data/editing-standards";
const id = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
const input = {
  name: "Padrão fiel",
  prompt: "Preservar o imóvel real e corrigir apenas iluminação.",
  remove_clutter: false,
  fix_lighting: true,
  fix_colors: false,
};
export const row = {
  id,
  ...input,
  ai_model: "disabled",
  is_active: false,
  approved_by: null,
  approved_at: null,
  created_at: "2026-12-18T12:00:00Z",
  updated_at: "2026-12-18T12:00:00.123456+00:00",
};
beforeEach(() => {
  vi.clearAllMocks();
  mock.calls = [];
  mock.results = [];
  mock.access.mockResolvedValue({ status: "ok", profile: { id: userId, role: "manager" } });
  mock.rpc.mockResolvedValue({ data: row, error: null });
});
describe("regras de rascunho", () => {
  it("valida os limites exatos e remove espaços", () => {
    expect(draftSchema.parse({ ...input, name: " a ", prompt: "a".repeat(20) }).name).toBe("a");
    expect(
      draftSchema.safeParse({ ...input, name: "a".repeat(120), prompt: "a".repeat(12000) }).success,
    ).toBe(true);
    for (const bad of [
      { name: " " },
      { name: "a".repeat(121) },
      { prompt: "a".repeat(19) },
      { prompt: "a".repeat(12001) },
      { fix_colors: "true" },
    ])
      expect(draftSchema.safeParse({ ...input, ...bad }).success).toBe(false);
  });
  it("sugere apenas ajustes habilitados e mantém todas as restrições", () => {
    for (const remove_clutter of [false, true])
      for (const fix_lighting of [false, true])
        for (const fix_colors of [false, true]) {
          const prompt = suggestedPrompt({ remove_clutter, fix_lighting, fix_colors });
          for (const word of [
            "paredes",
            "portas",
            "janelas",
            "móveis fixos",
            "acabamentos",
            "proporções",
            "vista",
            "Não inventar",
          ])
            expect(prompt).toContain(word);
          expect(prompt.includes("Remover bagunça")).toBe(remove_clutter);
          expect(prompt.includes("Corrigir iluminação")).toBe(fix_lighting);
          expect(prompt.includes("Corrigir cores")).toBe(fix_colors);
        }
  });
  it("classifica versões, copia só conteúdo e nunca aprova ao copiar", () => {
    expect(standardStatus(row)).toBe("Rascunho");
    expect(standardStatus({ ...row, approved_at: "2026-12-18", is_active: true })).toBe(
      "Aprovado ativo",
    );
    expect(standardStatus({ ...row, approved_at: "2026-12-18" })).toBe("Aprovado anterior");
    const approved = { ...row, is_active: true, approved_by: userId };
    expect(copyDraft(approved)).toEqual(input);
  });
  it("permite apenas dono e gestor e normaliza paginação", () => {
    for (const role of ["owner", "manager"])
      expect(canManageStandards({ status: "ok", profile: { role } })).toBe(true);
    for (const access of [
      null,
      { status: "no-profile" },
      { status: "signed-out" },
      { status: "expired" },
      { status: "ok", profile: { role: "guest" } },
    ])
      expect(canManageStandards(access)).toBe(false);
    expect(standardPage(2)).toBe(2);
    for (const page of [0, -1, 1.2, Infinity, NaN]) expect(standardPage(page)).toBe(1);
  });
});
describe("contrato Supabase com mocks", () => {
  it("SELECT sob RLS com ordem estável e paginação", async () => {
    mock.results.push({ data: [row], error: null, count: 21 });
    expect(await listStandards(2)).toEqual({ rows: [row], total: 21 });
    expect(mock.calls).toContainEqual({ method: "range", args: [10, 19] });
    expect(mock.calls).toContainEqual({ method: "order", args: ["id", { ascending: false }] });
    expect(mock.rpc).not.toHaveBeenCalled();
  });
  it("trata lista vazia, página fora de alcance e erros", async () => {
    mock.results.push(
      { data: null, error: null, count: null },
      { data: null, error: { code: "PGRST103" }, count: 2 },
      { data: null, error: { code: "42501" } },
    );
    expect(await listStandards(1)).toEqual({ rows: [], total: 0 });
    expect(await listStandards(9)).toEqual({ rows: [], total: 2 });
    await expect(listStandards(1)).rejects.toMatchObject({ kind: "forbidden" });
  });
  it.each(["owner", "manager"])("%s salva novo rascunho somente via RPC", async (role) => {
    mock.access.mockResolvedValue({ status: "ok", profile: { role } });
    await expect(saveStandard(null, input)).resolves.toEqual(row);
    expect(mock.rpc).toHaveBeenCalledExactlyOnceWith("save_editing_standard", {
      p_standard_id: null,
      p_name: input.name,
      p_prompt: input.prompt,
      p_remove_clutter: false,
      p_fix_lighting: true,
      p_fix_colors: false,
    });
    expect(mock.calls).toEqual([]);
  });
  it("edita somente rascunho existente e envia ID canônico", async () => {
    mock.results.push({ data: row, error: null });
    await saveStandard(id, input);
    expect(mock.rpc.mock.calls[0]?.[1]).toMatchObject({ p_standard_id: id });
  });
  it.each(["save", "activate"])("%s rejeita versão aprovada antes da RPC", async (action) => {
    mock.results.push({ data: { ...row, approved_at: "2026-12-18T12:00:00Z" }, error: null });
    await expect(
      action === "save" ? saveStandard(id, input) : activateStandard(id, row.updated_at),
    ).rejects.toThrow("imutáveis");
    expect(mock.rpc).not.toHaveBeenCalled();
  });
  it.each(["owner", "manager"])(
    "%s aprova somente via RPC sem escrever lotes ou jobs",
    async (role) => {
      mock.access.mockResolvedValue({ status: "ok", profile: { role } });
      mock.results.push({ data: row, error: null });
      const approved = {
        ...row,
        is_active: true,
        approved_by: userId,
        approved_at: "2026-12-18T12:00:00Z",
      };
      mock.rpc.mockResolvedValue({ data: approved, error: null });
      await expect(activateStandard(id, row.updated_at)).resolves.toEqual(approved);
      expect(mock.rpc).toHaveBeenCalledExactlyOnceWith("activate_editing_standard", {
        standard_id: id,
        expected_updated_at: "2026-12-18T12:00:00.123456+00:00",
      });
      expect(mock.calls.filter((c) => c.method === "from")).toEqual([
        { method: "from", args: ["editing_standards"] },
      ]);
    },
  );
  it("versão alterada durante revisão usa o horário bruto antigo e não repete após 40001", async () => {
    mock.results.push({
      data: {
        ...row,
        name: "Alterada por outra pessoa",
        updated_at: "2026-12-18T12:00:00.654321+00:00",
      },
      error: null,
    });
    mock.rpc.mockResolvedValue({ data: null, error: { code: "40001" } });
    await expect(activateStandard(id, row.updated_at)).rejects.toMatchObject({ kind: "stale" });
    expect(mock.rpc).toHaveBeenCalledExactlyOnceWith("activate_editing_standard", {
      standard_id: id,
      expected_updated_at: "2026-12-18T12:00:00.123456+00:00",
    });
  });
  it.each(["signed-out", "no-profile", "expired"])("%s não escreve", async (status) => {
    mock.access.mockResolvedValue({ status });
    await expect(saveStandard(null, input)).rejects.toMatchObject({ kind: "forbidden" });
    await expect(activateStandard(id, row.updated_at)).rejects.toMatchObject({ kind: "forbidden" });
    expect(mock.rpc).not.toHaveBeenCalled();
  });
  it("guest não escreve e dados inválidos não chegam à RPC", async () => {
    mock.access.mockResolvedValue({ status: "ok", profile: { role: "guest" } });
    await expect(saveStandard(null, input)).rejects.toMatchObject({ kind: "forbidden" });
    mock.access.mockResolvedValue({ status: "ok", profile: { role: "manager" } });
    await expect(saveStandard("not-uuid", input)).rejects.toThrow();
    await expect(saveStandard(null, { ...input, name: "" })).rejects.toThrow();
    await expect(activateStandard("bad", row.updated_at)).rejects.toThrow();
    await expect(activateStandard(id, "data-normalizada")).rejects.toThrow();
    expect(mock.rpc).not.toHaveBeenCalled();
  });
  it.each([null, [], {}, { id }])(
    "não informa sucesso com retorno vazio/malformado/incompatível %j",
    async (data) => {
      mock.rpc.mockResolvedValue({ data, error: null });
      await expect(saveStandard(null, input)).rejects.toThrow();
      mock.results.push({ data: row, error: null });
      await expect(activateStandard(id, row.updated_at)).rejects.toThrow();
    },
  );
  it("rejeita ID divergente nas alterações", async () => {
    mock.rpc.mockResolvedValue({ data: { ...row, id: userId }, error: null });
    mock.results.push({ data: row, error: null }, { data: row, error: null });
    await expect(saveStandard(id, input)).rejects.toThrow();
    await expect(activateStandard(id, row.updated_at)).rejects.toThrow();
  });
  it("retorno de rascunho aprovado é recusado", async () => {
    mock.rpc.mockResolvedValue({ data: { ...row, is_active: true }, error: null });
    await expect(saveStandard(null, input)).rejects.toThrow();
  });
  it("erros de RPC, rede, registro removido e leitura são reportados", async () => {
    mock.rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    await expect(saveStandard(null, input)).rejects.toMatchObject({ kind: "forbidden" });
    mock.results.push({ data: row, error: null });
    await expect(activateStandard(id, row.updated_at)).rejects.toMatchObject({ kind: "forbidden" });
    mock.results.push({ data: null, error: null }, { data: null, error: { code: "42501" } });
    await expect(saveStandard(id, input)).rejects.toMatchObject({ kind: "no-rows" });
    await expect(activateStandard(id, row.updated_at)).rejects.toMatchObject({ kind: "forbidden" });
    mock.rpc.mockRejectedValue(new Error("network failed"));
    await expect(saveStandard(null, input)).rejects.toThrow();
  });
});

describe("cobertura dos caminhos restantes", () => {
  it("consulta cacheada é isolada por usuário e executa leitura", async () => {
    mock.results.push({ data: [row], error: null, count: 1 });
    const query = standardsQuery(1, userId);
    expect(query.queryKey).toEqual(["editing-standards", userId, 1]);
    const execute = query as unknown as { queryFn: () => Promise<unknown> };
    expect(await execute.queryFn()).toEqual({ rows: [row], total: 1 });
  });
  it("aprovação exige ativo, data e autor no retorno", async () => {
    for (const changes of [
      { is_active: false },
      { is_active: true, approved_at: null },
      { is_active: true, approved_at: "2026-12-18T12:00:00Z", approved_by: null },
    ]) {
      mock.results.push({ data: row, error: null });
      mock.rpc.mockResolvedValue({ data: { ...row, ...changes }, error: null });
      await expect(activateStandard(id, row.updated_at)).rejects.toMatchObject({ kind: "no-rows" });
    }
  });
  it("modelos habilitados não são aceitos como versão desativada", async () => {
    mock.rpc.mockResolvedValue({ data: { ...row, ai_model: "gpt-image" }, error: null });
    await expect(saveStandard(null, input)).rejects.toMatchObject({ kind: "no-rows" });
  });
});
