import { createFileRoute } from "@tanstack/react-router";
import { NotAvailableYet } from "@/components/layout/NotAvailableYet";

const title = "Pendências";
const description = "Fila das exceções que precisam de uma decisão sua.";

export const Route = createFileRoute("/_authenticated/pendencias")({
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
  component: () => <NotAvailableYet title={title} description={description} />,
});
