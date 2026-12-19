import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { signed } from "@/lib/data/batches";
export function Media({ path, id, bucket }: { path: string; id: string; bucket: string }) {
  const [failed, setFailed] = useState(false);
  const q = useQuery({
    queryKey: ["signed", bucket, path, id],
    queryFn: () => signed(bucket, path, id),
    staleTime: 240000,
    refetchInterval: 240000,
    retry: false,
  });
  return q.data && !failed ? (
    <img
      className="max-h-96 w-full object-contain"
      src={q.data}
      alt="Foto do imóvel"
      loading="lazy"
      onError={() => setFailed(true)}
    />
  ) : (
    <p>
      {q.isError || failed ? "Foto indisponível" : "Carregando foto…"}{" "}
      <button
        onClick={() => {
          setFailed(false);
          void q.refetch();
        }}
      >
        Atualizar foto
      </button>
    </p>
  );
}
export function Zip({ path, id }: { path: string; id: string }) {
  const [valid, setValid] = useState(false);
  const q = useQuery({
    queryKey: ["zip", id, path],
    queryFn: () => signed("batch-zips", path, id, true),
    enabled: false,
    retry: false,
  });
  useEffect(() => {
    const remaining = q.dataUpdatedAt + 240000 - Date.now();
    setValid(!!q.data && remaining > 0);
    if (!q.data || remaining <= 0) return;
    const timer = setTimeout(() => setValid(false), remaining);
    return () => clearTimeout(timer);
  }, [q.data, q.dataUpdatedAt]);
  return (
    <div>
      <button
        disabled={q.isFetching}
        onClick={() => {
          setValid(false);
          void q.refetch();
        }}
      >
        Preparar download do ZIP original
      </button>
      {q.isFetching && <p>Preparando…</p>}
      {q.isError && <p role="alert">Não foi possível preparar o ZIP. Tente novamente.</p>}
      {q.data && valid && !q.isError && (
        <a className="underline" href={q.data} download>
          Baixar ZIP original · link temporário; prepare novamente se expirar
        </a>
      )}
    </div>
  );
}
