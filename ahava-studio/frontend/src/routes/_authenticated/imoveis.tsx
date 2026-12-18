import { createFileRoute } from "@tanstack/react-router";
import { NotAvailableYet } from "@/components/layout/NotAvailableYet";

const title = "Imóveis";
const description = "Lista dos imóveis por código, com etapa atual e última confirmação.";

export const Route = createFileRoute("/_authenticated/imoveis")({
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
