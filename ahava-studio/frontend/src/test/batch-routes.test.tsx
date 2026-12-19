import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentType } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({
  filteredBatches: vi.fn(),
  dashboardCounts: vi.fn(),
  brokerOptions: vi.fn(),
  detail: vi.fn(),
  batchActivity: vi.fn(),
  batchPreview: vi.fn(),
  signed: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: object) => ({
    options,
    useParams: () => ({ batch_id: "7e7b269b-cb90-4a21-a240-2f22777e0462" }),
  }),
}));
vi.mock("@/hooks/use-batch-updates", () => ({ useBatchUpdates: () => false }));
vi.mock("@/lib/data/batches", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}));
import { Route as PanelRoute } from "@/routes/_authenticated/painel";
import { Route as DetailRoute } from "@/routes/_authenticated/lotes.$batch_id";
const id = "7e7b269b-cb90-4a21-a240-2f22777e0462";
function mount(component: unknown) {
  const Component = component as ComponentType;
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <Component />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  api.brokerOptions.mockResolvedValue([]);
  api.dashboardCounts.mockResolvedValue({
    total_batches: 1,
    open_exceptions: 0,
    by_status: { awaiting_edit: 1 },
  });
  api.batchPreview.mockResolvedValue({ path: null, downloaded: 3 });
  api.batchActivity.mockResolvedValue({ history: [], exceptions: [] });
  api.signed.mockResolvedValue("https://example.test/private");
});
afterEach(cleanup);
it("shows kanban, preserves 02816, filters and paginates read-only", async () => {
  api.filteredBatches.mockResolvedValue({
    rows: [
      {
        id,
        status: "awaiting_edit",
        detected_property_code: "02816",
        expected_photo_count: 3,
        updated_at: "2026-12-18T12:00:00Z",
        brokers: { full_name: "Corretor" },
      },
    ],
    total: 21,
  });
  mount(PanelRoute.options.component);
  expect(await screen.findByRole("link", { name: "02816" })).toHaveAttribute(
    "href",
    `/lotes/${id}`,
  );
  expect(await screen.findByText("3 fotos baixadas")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Próxima" }));
  await waitFor(() => expect(api.filteredBatches).toHaveBeenLastCalledWith(2, expect.anything()));
  fireEvent.change(screen.getByLabelText("Código do imóvel"), { target: { value: "02816" } });
  await waitFor(() =>
    expect(api.filteredBatches).toHaveBeenLastCalledWith(
      1,
      expect.objectContaining({ code: "02816" }),
    ),
  );
  expect(screen.getByText("Atualização automática pausada")).toBeInTheDocument();
});
it("renders the lote originals and signs the ZIP only after request", async () => {
  api.detail.mockResolvedValue({
    batch: {
      detected_property_code: "02816",
      status: "awaiting_edit",
      expected_photo_count: 3,
      integrity_verified_at: "2026-12-18T12:00:00Z",
      original_zip_path: `02816/${id}/original.zip`,
    },
    photos: [
      {
        id,
        display_order: 1,
        sequence_number: 1,
        status: "downloaded",
        width: 800,
        height: 600,
        original_path: `02816/${id}/original/1.jpg`,
        edited_path: null,
        last_error: null,
      },
    ],
    total: 1,
  });
  mount(DetailRoute.options.component);
  expect(await screen.findByRole("heading", { name: "Lote 02816" })).toBeInTheDocument();
  expect(await screen.findByRole("img")).toBeInTheDocument();
  expect(api.signed).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Aguardando edição · IA desativada")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Preparar download do ZIP original" }));
  expect(await screen.findByRole("link", { name: /Baixar ZIP/ })).toBeInTheDocument();
  expect(api.signed).toHaveBeenLastCalledWith("batch-zips", `02816/${id}/original.zip`, id, true);
});
it("handles missing batches and read failures", async () => {
  api.detail.mockResolvedValue({ batch: null, photos: [], total: 0 });
  const view = mount(DetailRoute.options.component);
  expect(await screen.findByText(/Lote não encontrado/)).toBeInTheDocument();
  view.unmount();
  api.detail.mockRejectedValue(new Error("offline"));
  mount(DetailRoute.options.component);
  expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar o lote");
});
