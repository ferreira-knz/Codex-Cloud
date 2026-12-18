import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { BrokerFormDialog, type BrokerFormTarget } from "@/components/brokers/BrokerFormDialog";
import { UnknownSenders } from "@/components/brokers/UnknownSenders";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageLoadError, PageSkeleton } from "@/components/layout/PageStates";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useStaff } from "@/hooks/use-staff";
import { can } from "@/lib/auth/permissions";
import {
  BROKERS_PAGE_SIZE,
  brokersQuery,
  deleteBroker,
  setBrokerActive,
  type Broker,
  type BrokerFilters,
  type BrokerStatus,
} from "@/lib/data/brokers";
import { errorText } from "@/lib/data/errors";

const title = "Corretores";
const description = "Cadastro dos corretores que enviam fotos pelo Telegram.";

const searchSchema = z.object({
  q: z.string().optional(),
  status: z.string().optional(),
  pagina: z.number().default(1).catch(1),
});

function toFilters(search: {
  q?: string | undefined;
  status?: string | undefined;
  pagina: number;
}): BrokerFilters {
  const status: BrokerStatus =
    search.status === "ativos" || search.status === "inativos" ? search.status : "todos";
  const page = Number.isInteger(search.pagina) && search.pagina >= 1 ? search.pagina : 1;
  return { q: search.q ?? "", status, page };
}

export const Route = createFileRoute("/_authenticated/corretores")({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => toFilters(search),
  loader: ({ context, deps }) => {
    if (context.access.status !== "ok") return;
    return context.queryClient.ensureQueryData(brokersQuery(deps));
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
  component: BrokersPage,
  pendingComponent: PageSkeleton,
  errorComponent: PageLoadError,
  notFoundComponent: () => <p className="text-sm text-muted-foreground">Página não encontrada.</p>,
});

const statusOptions: { value: BrokerStatus; label: string }[] = [
  { value: "todos", label: "Todos" },
  { value: "ativos", label: "Ativos" },
  { value: "inativos", label: "Inativos" },
];

function BrokersPage() {
  const filters = toFilters(Route.useSearch());
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const { profile } = useStaff();
  const { data } = useSuspenseQuery(brokersQuery(filters));

  const [term, setTerm] = useState(filters.q);
  const [form, setForm] = useState<BrokerFormTarget | null>(null);
  const [toDelete, setToDelete] = useState<Broker | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["brokers"] });

  const toggle = useMutation({
    mutationFn: (v: { id: string; isActive: boolean }) => setBrokerActive(v.id, v.isActive),
    onSuccess: async (_data, v) => {
      await refresh();
      toast.success(v.isActive ? "Corretor ativado." : "Corretor desativado.");
    },
    onError: async (error) => {
      toast.error(errorText(error));
      await refresh();
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteBroker(id),
    onSuccess: async () => {
      setToDelete(null);
      await refresh();
      toast.success("Corretor excluído.");
    },
    onError: (error) => {
      setToDelete(null);
      toast.error(errorText(error));
    },
  });

  const go = (next: BrokerFilters) =>
    navigate({
      to: ".",
      search: {
        pagina: next.page,
        ...(next.q ? { q: next.q } : {}),
        ...(next.status !== "todos" ? { status: next.status } : {}),
      },
    });

  function onSearch(event: FormEvent) {
    event.preventDefault();
    void go({ ...filters, q: term.trim(), page: 1 });
  }

  const pageCount = Math.max(1, Math.ceil(data.total / BROKERS_PAGE_SIZE));
  const filtered = filters.q !== "" || filters.status !== "todos";
  const canDelete = can.deleteBrokers(profile.role);

  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
        <PageHeader title={title} description={description} />
        <Button className="shrink-0" onClick={() => setForm({ mode: "create" })}>
          <Plus /> Novo corretor
        </Button>
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <form onSubmit={onSearch} role="search" className="flex min-w-0 flex-1 gap-2 sm:max-w-md">
          <Input
            aria-label="Buscar corretor"
            placeholder="Nome, @usuário ou ID do Telegram"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
          <Button type="submit" variant="outline" className="shrink-0">
            <Search /> Buscar
          </Button>
        </form>
        <div role="group" aria-label="Filtrar por situação" className="flex gap-1">
          {statusOptions.map((option) => (
            <Button
              key={option.value}
              size="sm"
              variant={filters.status === option.value ? "default" : "ghost"}
              aria-pressed={filters.status === option.value}
              onClick={() => void go({ ...filters, status: option.value, page: 1 })}
            >
              {option.label}
            </Button>
          ))}
        </div>
      </div>

      {data.rows.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center">
          <p className="mx-auto max-w-md text-sm text-muted-foreground">
            {filtered
              ? "Nenhum corretor encontrado com esse filtro."
              : "Nenhum corretor cadastrado. Peça para enviarem uma mensagem ao bot e cadastre a partir dos remetentes não reconhecidos."}
          </p>
          {filtered ? (
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => {
                setTerm("");
                void go({ q: "", status: "todos", page: 1 });
              }}
            >
              Limpar filtros
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>Usuário</TableHead>
                <TableHead>ID do Telegram</TableHead>
                <TableHead className="text-right">Lotes</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map((broker) => (
                <TableRow key={broker.id}>
                  <TableCell className="font-medium">{broker.fullName}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {broker.telegramUsername ? `@${broker.telegramUsername}` : "—"}
                  </TableCell>
                  <TableCell className="tabular-nums">{broker.telegramUserId}</TableCell>
                  <TableCell className="text-right tabular-nums">{broker.batchCount}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={broker.isActive}
                        disabled={toggle.isPending}
                        aria-label={`${broker.isActive ? "Desativar" : "Ativar"} ${broker.fullName}`}
                        onCheckedChange={(checked) =>
                          toggle.mutate({ id: broker.id, isActive: checked })
                        }
                      />
                      <Badge variant={broker.isActive ? "secondary" : "outline"}>
                        {broker.isActive ? "Ativo" : "Inativo"}
                      </Badge>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Editar ${broker.fullName}`}
                        onClick={() =>
                          setForm({
                            mode: "edit",
                            id: broker.id,
                            initial: {
                              fullName: broker.fullName,
                              telegramUserId: broker.telegramUserId,
                              telegramUsername: broker.telegramUsername,
                              isActive: broker.isActive,
                            },
                          })
                        }
                      >
                        <Pencil />
                      </Button>
                      {canDelete ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Excluir ${broker.fullName}`}
                          onClick={() => setToDelete(broker)}
                        >
                          <Trash2 />
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {data.total > 0 ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          <span>
            {data.total} {data.total === 1 ? "corretor" : "corretores"} · página {filters.page} de{" "}
            {pageCount}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={filters.page <= 1}
              onClick={() => void go({ ...filters, page: filters.page - 1 })}
            >
              Anterior
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={filters.page >= pageCount}
              onClick={() => void go({ ...filters, page: filters.page + 1 })}
            >
              Próxima
            </Button>
          </div>
        </div>
      ) : null}

      <UnknownSenders
        onRegister={(sender) =>
          setForm({
            mode: "create",
            initial: {
              telegramUserId: sender.telegramUserId,
              ...(sender.name ? { fullName: sender.name } : {}),
              ...(sender.username ? { telegramUsername: sender.username } : {}),
            },
          })
        }
      />

      {form ? (
        <BrokerFormDialog
          key={form.mode === "edit" ? form.id : `new-${form.initial?.telegramUserId ?? ""}`}
          target={form}
          onClose={() => setForm(null)}
        />
      ) : null}

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir {toDelete?.fullName}?</AlertDialogTitle>
            <AlertDialogDescription>
              O cadastro é removido e não pode ser recuperado. Os {toDelete?.batchCount ?? 0} lotes
              e as mensagens já recebidas continuam guardados, mas deixam de estar ligados a este
              corretor. Para apenas mantê-lo no cadastro como inativo, desative o corretor.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              onClick={(event) => {
                event.preventDefault();
                if (toDelete) remove.mutate(toDelete.id);
              }}
            >
              {remove.isPending ? "Excluindo…" : "Excluir corretor"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
