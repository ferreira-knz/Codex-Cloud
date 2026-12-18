import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { createBroker, updateBroker, type BrokerInput } from "@/lib/data/brokers";
import { errorText, PersistError } from "@/lib/data/errors";
import {
  parseFullName,
  parseTelegramUserId,
  parseTelegramUsername,
} from "@/lib/validation/telegram";

export type BrokerFormTarget =
  | {
      mode: "create";
      initial?: { fullName?: string; telegramUserId?: string; telegramUsername?: string };
    }
  | { mode: "edit"; id: string; initial: BrokerInput };

type Errors = {
  fullName?: string;
  telegramUserId?: string;
  telegramUsername?: string;
  form?: string;
};

export function BrokerFormDialog({
  target,
  onClose,
}: {
  target: BrokerFormTarget;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const initial = target.initial;
  const [fullName, setFullName] = useState(initial?.fullName ?? "");
  const [telegramUserId, setTelegramUserId] = useState(initial?.telegramUserId ?? "");
  const [telegramUsername, setTelegramUsername] = useState(initial?.telegramUsername ?? "");
  const [isActive, setIsActive] = useState(target.mode === "edit" ? target.initial.isActive : true);
  const [errors, setErrors] = useState<Errors>({});

  const save = useMutation({
    mutationFn: (input: BrokerInput) =>
      target.mode === "edit" ? updateBroker(target.id, input) : createBroker(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["brokers"] });
      toast.success(target.mode === "edit" ? "Corretor atualizado." : "Corretor cadastrado.");
      onClose();
    },
    onError: (error) => {
      if (error instanceof PersistError && error.kind === "duplicate") {
        setErrors({ telegramUserId: error.message });
      } else {
        setErrors({ form: errorText(error) });
      }
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const name = parseFullName(fullName);
    const id = parseTelegramUserId(telegramUserId);
    const username = parseTelegramUsername(telegramUsername);
    if (!name.ok || !id.ok || !username.ok) {
      setErrors({
        ...(name.ok ? {} : { fullName: name.message }),
        ...(id.ok ? {} : { telegramUserId: id.message }),
        ...(username.ok ? {} : { telegramUsername: username.message }),
      });
      return;
    }
    setErrors({});
    save.mutate({
      fullName: name.value,
      telegramUserId: id.value,
      telegramUsername: username.value,
      isActive,
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{target.mode === "edit" ? "Editar corretor" : "Novo corretor"}</DialogTitle>
          <DialogDescription>
            O ID do Telegram identifica quem envia as fotos ao bot. É o número da pessoa, não o do
            grupo ou da conversa.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="broker-name">Nome</Label>
            <Input
              id="broker-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              aria-invalid={Boolean(errors.fullName)}
              aria-describedby={errors.fullName ? "broker-name-error" : undefined}
            />
            {errors.fullName ? (
              <p id="broker-name-error" className="text-sm text-destructive">
                {errors.fullName}
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="broker-telegram-id">ID do Telegram</Label>
            <Input
              id="broker-telegram-id"
              inputMode="numeric"
              autoComplete="off"
              value={telegramUserId}
              onChange={(e) => setTelegramUserId(e.target.value)}
              aria-invalid={Boolean(errors.telegramUserId)}
              aria-describedby={errors.telegramUserId ? "broker-telegram-id-error" : undefined}
            />
            {errors.telegramUserId ? (
              <p id="broker-telegram-id-error" role="alert" className="text-sm text-destructive">
                {errors.telegramUserId}
              </p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="broker-username">Usuário do Telegram (opcional)</Label>
            <Input
              id="broker-username"
              autoComplete="off"
              placeholder="@usuario"
              value={telegramUsername}
              onChange={(e) => setTelegramUsername(e.target.value)}
              aria-invalid={Boolean(errors.telegramUsername)}
              aria-describedby={errors.telegramUsername ? "broker-username-error" : undefined}
            />
            {errors.telegramUsername ? (
              <p id="broker-username-error" className="text-sm text-destructive">
                {errors.telegramUsername}
              </p>
            ) : null}
          </div>
          <div className="flex items-center justify-between gap-4 rounded-md border border-border px-3 py-2">
            <Label htmlFor="broker-active" className="min-w-0">
              Ativo
              <span className="block text-xs font-normal text-muted-foreground">
                Corretores inativos continuam no cadastro.
              </span>
            </Label>
            <Switch id="broker-active" checked={isActive} onCheckedChange={setIsActive} />
          </div>
          {errors.form ? (
            <p
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              {errors.form}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
              Cancelar
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Salvando…" : "Salvar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
