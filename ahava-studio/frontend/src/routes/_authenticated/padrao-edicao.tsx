import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Plus, ShieldCheck } from "lucide-react";
import { z } from "zod";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageLoadError, PageSkeleton } from "@/components/layout/PageStates";
import {
  ApprovalDialog,
  FixedRules,
  ManualInstructionsButton,
  StandardForm,
  type StandardTarget,
} from "@/components/standards/StandardDialogs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useStaff } from "@/hooks/use-staff";
import { STANDARDS_PAGE_SIZE, standardsQuery } from "@/lib/data/editing-standards";
import {
  AI_DISABLED_NOTICE,
  isDraft,
  standardPage,
  standardStatus,
  type EditingStandard,
} from "@/lib/validation/editing-standards";
const title = "Padrão de edição";
const description =
  "Prepare e aprove regras fiéis ao imóvel. A edição por IA permanece desativada.";
export const Route = createFileRoute("/_authenticated/padrao-edicao")({
  validateSearch: z.object({ pagina: z.number().default(1).catch(1) }),
  loaderDeps: ({ search }) => ({ page: standardPage(search.pagina) }),
  loader: ({ context, deps }) => {
    if (context.access.status !== "ok") return;
    return context.queryClient.ensureQueryData(
      standardsQuery(deps.page, context.access.profile.id),
    );
  },
  head: () => ({
    meta: [
      { title: `${title} — Ahava Studio` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} — Ahava Studio` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StandardsPage,
  pendingComponent: PageSkeleton,
  errorComponent: PageLoadError,
  notFoundComponent: () => <p>Página não encontrada.</p>,
});
function StandardsPage() {
  const { profile } = useStaff();
  const page = standardPage(Route.useSearch().pagina);
  const navigate = Route.useNavigate();
  const { data, isFetching } = useSuspenseQuery(standardsQuery(page, profile.id));
  const [target, setTarget] = useState<StandardTarget | null>(null);
  const [review, setReview] = useState<EditingStandard | null>(null);
  const pages = Math.max(1, Math.ceil(data.total / STANDARDS_PAGE_SIZE));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader title={title} description={description} />
        <Button onClick={() => setTarget({ mode: "new" })}>
          <Plus /> Novo rascunho
        </Button>
      </div>
      <div
        role="note"
        className="flex items-start gap-3 rounded-xl border border-border bg-muted/60 p-4"
      >
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
        <div>
          <p className="text-sm font-medium">{AI_DISABLED_NOTICE}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Modelo: Não configurado / IA desativada. Nenhuma foto é enviada nesta tela.
          </p>
        </div>
      </div>
      <FixedRules />
      <section aria-labelledby="versions-title" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="versions-title" className="text-lg font-semibold">
            Versões do padrão
          </h2>
          <span className="text-xs text-muted-foreground">
            {isFetching
              ? "Atualizando…"
              : `${data.total} ${data.total === 1 ? "versão" : "versões"}`}
          </span>
        </div>
        {data.rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
            <p className="text-sm text-muted-foreground">
              {page === 1
                ? "Nenhum padrão de edição cadastrado. Crie um rascunho para começar; nada será aprovado automaticamente."
                : "Nenhuma versão nesta página."}
            </p>
            {page > 1 ? (
              <Button
                className="mt-4"
                variant="outline"
                onClick={() => void navigate({ to: ".", search: { pagina: 1 } })}
              >
                Voltar à primeira página
              </Button>
            ) : null}
          </div>
        ) : (
          data.rows.map((row) => (
            <article
              key={row.id}
              className="space-y-4 rounded-xl border border-border bg-card p-5"
              aria-label={`Versão ${row.name}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="break-words font-semibold">{row.name}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {row.approved_at
                      ? `Aprovado em ${new Date(row.approved_at).toLocaleString("pt-BR")}${row.approver?.full_name ? ` por ${row.approver.full_name}` : " · Autor não disponível para seu acesso"}`
                      : "Ainda não aprovado"}
                  </p>
                </div>
                <Badge variant={row.is_active ? "default" : "outline"}>{standardStatus(row)}</Badge>
              </div>
              <p className="line-clamp-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">
                {row.prompt}
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>Bagunça: {row.remove_clutter ? "habilitada" : "desabilitada"}</span>
                <span>Iluminação: {row.fix_lighting ? "habilitada" : "desabilitada"}</span>
                <span>Cores: {row.fix_colors ? "habilitadas" : "desabilitadas"}</span>
              </div>
              <div className="flex flex-wrap items-start gap-2">
                {isDraft(row) ? (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setTarget({ mode: "edit", row })}
                    >
                      Editar rascunho
                    </Button>
                    <Button size="sm" onClick={() => setReview(row)}>
                      Revisar aprovação
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setTarget({ mode: "view", row })}
                    >
                      Ver regras
                    </Button>
                    <Button size="sm" onClick={() => setTarget({ mode: "copy", row })}>
                      Criar nova versão
                    </Button>
                  </>
                )}
                <ManualInstructionsButton input={row} />
              </div>
            </article>
          ))
        )}
        {data.total > 0 || page > 1 ? (
          <nav
            aria-label="Paginação das versões"
            className="flex flex-wrap items-center justify-between gap-3"
          >
            <p className="text-sm text-muted-foreground">
              Página {page} de {pages}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => void navigate({ to: ".", search: { pagina: page - 1 } })}
              >
                Anterior
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= pages}
                onClick={() => void navigate({ to: ".", search: { pagina: page + 1 } })}
              >
                Próxima
              </Button>
            </div>
          </nav>
        ) : null}
      </section>
      <section
        aria-label="Teste de edição desativado"
        className="rounded-xl border border-border p-5"
      >
        <h2 className="font-semibold">Teste de edição</h2>
        <p className="mb-4 mt-1 text-sm text-muted-foreground">
          Indisponível enquanto a IA estiver desativada. Nenhuma imagem de exemplo é simulada.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled>
            Testar foto
          </Button>
          <Button variant="outline" disabled>
            Ver antes/depois
          </Button>
        </div>
      </section>
      {target ? <StandardForm target={target} onClose={() => setTarget(null)} /> : null}
      {review ? <ApprovalDialog row={review} onClose={() => setReview(null)} /> : null}
    </div>
  );
}
