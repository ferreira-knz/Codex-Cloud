export function PageHeader({ title, description }: { title: string; description: string }) {
  return (
    <header className="min-w-0">
      <h1 className="font-display text-4xl leading-tight text-foreground">{title}</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>
    </header>
  );
}
