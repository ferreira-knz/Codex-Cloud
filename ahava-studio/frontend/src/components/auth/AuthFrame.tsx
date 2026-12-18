import type { ReactNode } from "react";

export function AuthFrame({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="text-center">
          <p className="font-display text-4xl leading-none text-foreground">Ahava Studio</p>
          <p className="mt-2 text-[11px] font-medium uppercase tracking-[0.3em] text-muted-foreground">
            Fotos de imóveis
          </p>
        </div>
        <section className="mt-8 rounded-xl border border-border bg-card p-6 shadow-xs">
          <h1 className="text-lg font-semibold text-foreground">{title}</h1>
          {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
          <div className="mt-5">{children}</div>
        </section>
      </div>
    </main>
  );
}
