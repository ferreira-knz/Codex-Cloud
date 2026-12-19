import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Media, Zip } from "@/components/batches/BatchFiles";
const sign = vi.hoisted(() => vi.fn());
vi.mock("@/lib/data/batches", () => ({ signed: sign }));
const id = "7e7b269b-cb90-4a21-a240-2f22777e0462";
const path = `02816/${id}/original.zip`;
function mount(
  element: React.ReactNode,
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  return render(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
}
beforeEach(() => {
  sign.mockReset();
  sign.mockResolvedValue("https://example.test/private");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
it("requests a ZIP only on demand and hides the link before expiry", async () => {
  vi.useFakeTimers();
  mount(<Zip id={id} path={path} />);
  expect(sign).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button"));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(50);
  });
  expect(screen.getByRole("link")).toHaveAttribute("download");
  expect(sign).toHaveBeenCalledWith("batch-zips", path, id, true);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(240001);
  });
  expect(screen.queryByRole("link")).toBeNull();
});
it("does not revive an expired link when mounting from cache", async () => {
  const client = new QueryClient();
  client.setQueryData(["zip", id, path], "https://example.test/expired", {
    updatedAt: Date.now() - 300001,
  });
  mount(<Zip id={id} path={path} />, client);
  expect(screen.queryByRole("link")).toBeNull();
  expect(sign).not.toHaveBeenCalled();
});
it("shows ZIP failure without leaving a download link", async () => {
  sign.mockRejectedValue(new Error("denied"));
  mount(<Zip id={id} path={path} />);
  fireEvent.click(screen.getByRole("button"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível");
  expect(screen.queryByRole("link")).toBeNull();
});
it("requires manual retry after an image load error", async () => {
  mount(<Media bucket="photos-original" id={id} path={`02816/${id}/original/1.jpg`} />);
  const image = await screen.findByRole("img");
  fireEvent.error(image);
  expect(screen.queryByRole("img")).toBeNull();
  expect(sign).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Atualizar foto" }));
  await waitFor(() => expect(sign).toHaveBeenCalledTimes(2));
  expect(await screen.findByRole("img")).toHaveAttribute("src", "https://example.test/private");
});
