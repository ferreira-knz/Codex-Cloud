import { Media } from "@/components/batches/BatchFiles";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import {
  filteredBatches,
  dashboardCounts,
  stages,
  brokerOptions,
  batchPreview,
} from "@/lib/data/batches";
import { useBatchUpdates } from "@/hooks/use-batch-updates";
export const Route = createFileRoute("/_authenticated/painel")({ component: Panel });
function Preview({ id }: { id: string }) {
  const q = useQuery({
    queryKey: ["batch-preview", id],
    queryFn: () => batchPreview(id),
    retry: false,
    refetchInterval: 30000,
  });
  return q.data ? (
    <>
      <p>{q.data.downloaded} fotos baixadas</p>
      {q.data.path && <Media bucket="photos-original" path={q.data.path} id={id} />}
    </>
  ) : (
    <p>{q.isError ? "Prévia indisponível" : "Carregando prévia…"}</p>
  );
}
function Panel() {
  const [page, setPage] = useState(1);
  const [code, setCode] = useState("");
  const [broker, setBroker] = useState("");
  const [since, setSince] = useState("");
  const [pending, setPending] = useState(false);
  const q = useQuery({
    queryKey: ["batches", page, code, since, pending, broker],
    queryFn: () => filteredBatches(page, { code, since, pending, broker }),
    retry: false,
  });
  const brokers = useQuery({ queryKey: ["batch-brokers"], queryFn: brokerOptions, retry: false });
  const counts = useQuery({
    queryKey: ["dashboard-counts"],
    queryFn: dashboardCounts,
    retry: false,
  });
  const { refetch: refetchBatches } = q;
  const { refetch: refetchCounts } = counts;
  const refresh = useCallback(() => {
    void refetchBatches();
    void refetchCounts();
  }, [refetchBatches, refetchCounts]);
  const live = useBatchUpdates(refresh);
  return (
    <>
      <PageHeader
        title="Painel de lotes"
        description="Acompanhe os lotes e confira fotos e arquivos."
      />
      <p className="my-4">IA desativada. Nenhum processamento de edição será iniciado.</p>
      <p>
        {live ? "Atualização automática ativa" : "Atualização automática pausada"}{" "}
        <button onClick={refresh}>Atualizar</button>
      </p>
      {counts.data && (
        <p>
          Totais gerais: {counts.data.total_batches} lotes · {counts.data.open_exceptions}{" "}
          pendências abertas
        </p>
      )}
      {counts.isError && <p role="alert">Não foi possível carregar os contadores gerais.</p>}
      {brokers.isError && (
        <p role="alert">
          Não foi possível carregar os corretores.{" "}
          <button onClick={() => void brokers.refetch()}>Tentar novamente</button>
        </p>
      )}
      <div className="my-4 flex flex-wrap gap-4">
        <label>
          Código do imóvel
          <input
            className="block border p-2"
            value={code}
            inputMode="numeric"
            onChange={(e) => {
              if (/^\d{0,30}$/.test(e.target.value)) {
                setCode(e.target.value);
                setPage(1);
              }
            }}
          />
        </label>
        <label>
          Corretor
          <select
            value={broker}
            onChange={(e) => {
              setBroker(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Todos</option>
            {brokers.data?.map((b) => (
              <option key={b.id} value={b.id}>
                {b.full_name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Recebidos desde
          <input
            className="block border p-2"
            type="date"
            value={since}
            onChange={(e) => {
              setSince(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={pending}
            onChange={(e) => {
              setPending(e.target.checked);
              setPage(1);
            }}
          />{" "}
          Somente com pendências
        </label>
      </div>
      {q.isPending ? (
        <p>Carregando lotes…</p>
      ) : q.isError ? (
        <p role="alert">
          Não foi possível carregar os lotes. <button onClick={refresh}>Tentar novamente</button>
        </p>
      ) : (
        <>
          <p>
            {q.data.total} lotes no filtro · Página {page} · Até 20 lotes por página
          </p>
          {!q.data.total && (
            <p>Nenhum lote encontrado. Envie fotos ao bot com o código do imóvel.</p>
          )}
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {Object.entries(stages).map(([key, label]) => (
              <section key={key} className="rounded-xl border p-4">
                <h2 className="font-semibold">
                  {label} · {counts.data?.by_status[key as keyof typeof stages] ?? "—"} no total
                  geral
                </h2>
                {q.data.rows
                  .filter((b) => b.status === key)
                  .map((b) => (
                    <div key={b.id} className="my-3 block rounded border p-3">
                      <Preview id={b.id} />
                      <a className="underline" href={`/lotes/${b.id}`}>
                        <strong>
                          {b.properties?.property_code ?? b.detected_property_code ?? "Sem código"}
                        </strong>
                      </a>
                      <p>{b.brokers?.full_name ?? "Corretor não identificado"}</p>
                      <p>{b.expected_photo_count} fotos esperadas</p>
                      <p>{new Date(b.updated_at).toLocaleString("pt-BR")}</p>
                    </div>
                  ))}
              </section>
            ))}
          </div>
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>
            Anterior
          </button>{" "}
          <button disabled={page * 20 >= q.data.total} onClick={() => setPage(page + 1)}>
            Próxima
          </button>
        </>
      )}
    </>
  );
}
