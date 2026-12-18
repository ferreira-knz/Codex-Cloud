import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  accountsQuery,
  saveAccount,
  usersQuery,
  type ImoviewAccount,
  type AccountInput,
} from "@/lib/data/settings";
import { parseFullName } from "@/lib/validation/telegram";
import { parseHttps, parseSecretName } from "@/lib/validation/settings";
import { errorText } from "@/lib/data/errors";
import { LoadError } from "@/components/layout/PageStates";
import { FormError } from "./SettingsForms";
function AccountForm({
  account,
  onClose,
}: {
  account: ImoviewAccount | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState(account?.name ?? ""),
    [url, setUrl] = useState(account?.api_base_url ?? ""),
    [secret, setSecret] = useState(account?.api_key_secret_name ?? "IMOVIEW_API_KEY"),
    [isDefault, setDefault] = useState(account?.is_default ?? false),
    [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (v: AccountInput) => saveAccount(account?.id ?? null, v),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["settings", "accounts"] });
      toast.success("Conta Imoview salva.");
      onClose();
    },
    onError: (e) => setError(errorText(e)),
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    const n = parseFullName(name),
      u = parseHttps(url),
      s = parseSecretName(secret);
    if (!n.ok) {
      setError(n.message);
      return;
    }
    if (!u.ok) {
      setError(u.message);
      return;
    }
    if (!s.ok) {
      setError(s.message);
      return;
    }
    setError(null);
    save.mutate({
      name: n.value,
      api_base_url: u.value,
      api_key_secret_name: s.value,
      is_default: isDefault,
    });
  }
  return (
    <Dialog open onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{account ? "Editar conta Imoview" : "Nova conta Imoview"}</DialogTitle>
          <DialogDescription>
            Guarde a chave somente no Supabase. Aqui vai apenas o nome do secret, nunca seu valor.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <Label htmlFor="account-name">Nome da conta</Label>
            <Input id="account-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="account-url">URL da API (HTTPS)</Label>
            <Input id="account-url" value={url} onChange={(e) => setUrl(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="account-secret">Nome do secret</Label>
            <Input
              id="account-secret"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              autoComplete="off"
            />
          </div>
          <div className="flex justify-between">
            <Label htmlFor="account-default">Conta padrão</Label>
            <Switch id="account-default" checked={isDefault} onCheckedChange={setDefault} />
          </div>
          <FormError message={error} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
              Cancelar
            </Button>
            <Button disabled={save.isPending}>
              {save.isPending ? "Salvando…" : "Salvar conta"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
function Pagination({
  page,
  total,
  onPage,
}: {
  page: number;
  total: number;
  onPage: (page: number) => void;
}) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <span>
        Página {page} · {total} registros
      </span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Anterior
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page * 10 >= total}
          onClick={() => onPage(page + 1)}
        >
          Próxima
        </Button>
      </div>
    </div>
  );
}
export function Accounts({
  editable,
  page,
  onPage,
}: {
  editable: boolean;
  page: number;
  onPage: (n: number) => void;
}) {
  const query = useQuery(accountsQuery(page));
  const [form, setForm] = useState<{ account: ImoviewAccount | null } | null>(null);
  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground">
        Apenas a referência ao secret é armazenada aqui. Nenhuma chave privada é exibida ou
        solicitada.
      </p>
      {editable ? (
        <Button variant="outline" onClick={() => setForm({ account: null })}>
          Nova conta
        </Button>
      ) : (
        <p className="text-xs text-muted-foreground">Somente o dono pode alterar as contas.</p>
      )}
      {query.isPending ? (
        <p role="status" className="mt-4 text-sm">
          Carregando contas…
        </p>
      ) : query.isError ? (
        <LoadError
          message="Não foi possível carregar as contas."
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>
          {query.data.rows.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              Configure a conta Imoview para liberar o envio automático.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {query.data.rows.map((a) => (
                <li key={a.id} className="rounded-md border border-border p-4">
                  <p className="font-medium">
                    {a.name}
                    {a.is_default ? " · Padrão" : ""}
                  </p>
                  <p className="mt-1 break-all text-sm text-muted-foreground">{a.api_base_url}</p>
                  <p className="mt-1 break-all text-xs text-muted-foreground">
                    Secret: {a.api_key_secret_name}
                  </p>
                  {editable ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-3"
                      onClick={() => setForm({ account: a })}
                      aria-label={`Editar conta ${a.name}`}
                    >
                      Editar
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <Pagination page={page} total={query.data.total} onPage={onPage} />
        </>
      )}
      <Button disabled variant="outline" className="mt-5">
        Testar conexão Imoview
      </Button>
      <p className="mt-2 text-xs text-muted-foreground">
        Indisponível até a Fase 2: o teste será feito pela automação no Supabase, sem expor a chave.
        Nenhum teste foi executado.
      </p>
      {form ? (
        <AccountForm
          key={form.account?.id ?? "new"}
          account={form.account}
          onClose={() => setForm(null)}
        />
      ) : null}
    </>
  );
}
export function Users({ page, onPage }: { page: number; onPage: (n: number) => void }) {
  const query = useQuery(usersQuery(page));
  return (
    <>
      <p className="text-sm text-muted-foreground">
        Convites e administração de papéis são feitos no Supabase. Nenhum papel pode ser alterado ou
        usuário excluído aqui.
      </p>
      {query.isPending ? (
        <p role="status">Carregando usuários…</p>
      ) : query.isError ? (
        <LoadError
          message="Não foi possível carregar os usuários."
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>
          <ul className="mt-4 divide-y divide-border">
            {query.data.rows.map((u) => (
              <li key={u.id} className="flex justify-between gap-3 py-3 text-sm">
                <span>{u.full_name}</span>
                <span className="text-muted-foreground">
                  {u.role === "owner"
                    ? "Dono"
                    : u.role === "manager"
                      ? "Gestor"
                      : "Papel não reconhecido"}
                </span>
              </li>
            ))}
          </ul>
          {query.data.rows.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">Nenhum perfil disponível.</p>
          ) : null}
          <Pagination page={page} total={query.data.total} onPage={onPage} />
        </>
      )}
    </>
  );
}
