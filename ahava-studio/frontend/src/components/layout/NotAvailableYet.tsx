import { Hammer } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";

/** Honest placeholder for a destination that is not built yet. Shows no data, real or invented. */
export function NotAvailableYet({ title, description }: { title: string; description: string }) {
  return (
    <>
      <PageHeader title={title} description={description} />
      <div className="mt-8 rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center">
        <Hammer className="mx-auto size-6 text-muted-foreground" aria-hidden />
        <p className="mt-3 text-sm font-medium text-foreground">Tela ainda não disponível</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
          Esta área será construída em uma próxima etapa. Nenhum dado é exibido aqui por enquanto.
        </p>
      </div>
    </>
  );
}
