import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { LoadError } from "@/components/layout/PageStates";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { UNKNOWN_MESSAGES_STEP, unknownSendersQuery, type UnknownSender } from "@/lib/data/brokers";

const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

export function UnknownSenders({ onRegister }: { onRegister: (sender: UnknownSender) => void }) {
  const [limit, setLimit] = useState(UNKNOWN_MESSAGES_STEP);
  const query = useQuery(unknownSendersQuery(limit));

  return (
    <section aria-labelledby="unknown-senders-title" className="mt-12">
      <h2 id="unknown-senders-title" className="font-display text-2xl text-foreground">
        Remetentes não reconhecidos
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        Pessoas que escreveram ao bot e ainda não estão cadastradas como corretores.
      </p>

      <div className="mt-4">
        {query.isPending ? (
          <div role="status" aria-label="Carregando remetentes" className="space-y-2">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : query.isError ? (
          <LoadError
            message="Não foi possível carregar os remetentes não reconhecidos."
            onRetry={() => void query.refetch()}
          />
        ) : query.data.senders.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-card px-6 py-8 text-center text-sm text-muted-foreground">
            {query.data.totalUnlinked === 0
              ? "Nenhuma mensagem de remetente não cadastrado até agora."
              : "Nenhum remetente identificável nas mensagens verificadas."}
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {query.data.senders.map((sender) => (
              <li
                key={sender.telegramUserId}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {sender.name ?? "Sem nome no Telegram"}
                    {sender.username ? (
                      <span className="font-normal text-muted-foreground">
                        {" "}
                        · @{sender.username}
                      </span>
                    ) : null}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    ID {sender.telegramUserId} · {sender.messageCount}{" "}
                    {sender.messageCount === 1 ? "mensagem" : "mensagens"} ({sender.photoCount} com
                    foto) · última em {dateTime.format(new Date(sender.lastSentAt))}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  onClick={() => onRegister(sender)}
                  aria-label={`Cadastrar remetente ${sender.telegramUserId}`}
                >
                  Cadastrar
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {query.data && query.data.totalUnlinked > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span>
            Verificadas as {query.data.scanned} mensagens mais recentes de{" "}
            {query.data.totalUnlinked} sem corretor vinculado.
          </span>
          {query.data.scanned < query.data.totalUnlinked ? (
            <Button
              variant="ghost"
              size="sm"
              disabled={query.isFetching}
              onClick={() => setLimit((current) => current + UNKNOWN_MESSAGES_STEP)}
            >
              {query.isFetching ? "Carregando…" : "Verificar mensagens mais antigas"}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
