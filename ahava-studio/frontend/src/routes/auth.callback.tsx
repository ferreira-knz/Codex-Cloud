import { createFileRoute } from "@tanstack/react-router";
import { AuthCallback } from "@/components/auth/AuthCallback";

export const Route = createFileRoute("/auth/callback")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Validando acesso — Ahava Studio" },
      { name: "description", content: "Validação do link de acesso ao Ahava Studio." },
      { property: "og:title", content: "Validando acesso — Ahava Studio" },
      { property: "og:description", content: "Validação do link de acesso ao Ahava Studio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AuthCallback,
});
