import { Media, Zip } from "@/components/batches/BatchFiles";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { detail, stages, batchActivity } from "@/lib/data/batches";
export const Route = createFileRoute("/_authenticated/lotes/$batch_id")({ component: Detail });
function Activity({ id }: { id: string }) {
  const q = useQuery({
    queryKey: ["batch-activity", id],
    queryFn: () => batchActivity(id),
    retry: false,
    refetchInterval: 30000,
  });
  return (
    <section className="my-5 rounded border p-4">
      <h2>Histórico e pendências · até 20 registros recentes</h2>
      {q.isError ? (
        <p role="alert">
          Não foi possível carregar o histórico.{" "}
          <button onClick={() => void q.refetch()}>Tentar novamente</button>
        </p>
      ) : q.data ? (
        <>
          <h3>Pendências abertas</h3>
          {!q.data.exceptions.length && <p>Nenhuma pendência aberta.</p>}
          {q.data.exceptions.map((e) => (
            <p key={e.id}>{e.message}</p>
          ))}
          <h3>Últimas mudanças de etapa</h3>
          {q.data.history.map((h) => (
            <p key={h.id}>
              {stages[h.to_status as keyof typeof stages] ?? h.to_status} ·{" "}
              {new Date(h.created_at).toLocaleString("pt-BR")}
            </p>
          ))}
        </>
      ) : (
        <p>Carregando histórico…</p>
      )}
    </section>
  );
}
function Detail() {
  const [page, setPage] = useState(1);
  const { batch_id: id } = Route.useParams();
  const q = useQuery({
    queryKey: ["batch", id, page],
    queryFn: () => detail(id, page),
    retry: false,
    refetchInterval: 30000,
  });
  if (q.isPending) return <p>Carregando lote…</p>;
  if (q.isError)
    return (
      <p role="alert">
        Não foi possível carregar o lote.{" "}
        <button onClick={() => void q.refetch()}>Tentar novamente</button>
      </p>
    );
  if (!q.data.batch)
    return (
      <p>
        Lote não encontrado. <a href="/painel">Voltar ao painel</a>
      </p>
    );
  const b = q.data.batch;
  return (
    <>
      <a href="/painel">Voltar ao painel</a>
      <h1 className="my-4 text-2xl">
        Lote {b.properties?.property_code ?? b.detected_property_code ?? "sem identificação"}
      </h1>
      <p>{stages[b.status as keyof typeof stages]}</p>
      <p className="my-4">IA desativada. Fotos editadas não são geradas nesta etapa.</p>
      <p>
        {q.data.total} fotos recebidas / {b.expected_photo_count} esperadas
      </p>
      <p>Integridade: {b.integrity_verified_at ? "Verificada" : "Ainda não verificada"}</p>
      {b.original_zip_path ? (
        <Zip path={b.original_zip_path} id={id} />
      ) : (
        <p>ZIP original ainda indisponível.</p>
      )}
      <p>Corretor: {b.brokers?.full_name ?? "Não identificado"}</p>
      <p>
        {b.properties?.cover_confirmed
          ? "Capa confirmada no Imoview."
          : "Capa não confirmada no Imoview."}
      </p>
      <Activity id={id} />
      {!q.data.total && <p>Fotos ainda sendo baixadas do Telegram.</p>}
      <div className="mt-5 space-y-5">
        {q.data.photos.map((p) => (
          <section key={p.id} className="rounded-xl border p-4">
            <h2>
              Foto {p.display_order} · sequência original {p.sequence_number}
            </h2>
            <p>
              {p.status} · {p.width} × {p.height}
            </p>
            {p.last_error && <p role="alert">Esta foto exige atenção.</p>}
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <h3>Original</h3>
                {p.original_path ? (
                  <Media path={p.original_path} id={id} key={id} bucket="photos-original" />
                ) : (
                  <p>Foto ainda sendo baixada do Telegram.</p>
                )}
              </div>
              <div>
                <h3>Editada</h3>
                {p.edited_path ? (
                  <Media path={p.edited_path} id={id} key={id} bucket="photos-edited" />
                ) : (
                  <p>Aguardando edição · IA desativada</p>
                )}
              </div>
            </div>
          </section>
        ))}
      </div>
      <p>Página {page} · até 24 fotos por página</p>
      <button disabled={page === 1} onClick={() => setPage(page - 1)}>
        Anterior
      </button>
      <button disabled={page * 24 >= q.data.total} onClick={() => setPage(page + 1)}>
        Próxima
      </button>
    </>
  );
}
