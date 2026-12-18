import { createFileRoute, redirect } from "@tanstack/react-router";
import { AuthCallback } from "@/components/auth/AuthCallback";
import { hasAuthParams } from "@/lib/auth/callback";
import { linkInProgress } from "@/lib/auth/complete-link";

const description =
  "Painel da Ahava para organizar, editar e publicar fotos de imóveis, do Telegram ao Imoview.";

// The home address has no page of its own: it sends people to the panel (which asks for sign-in).
// Invite emails sent from the Supabase dashboard may land here with tokens, so those are finished here.
export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Ahava Studio" },
      { name: "description", content: description },
      { property: "og:title", content: "Ahava Studio" },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  beforeLoad: () => {
    if (!linkInProgress() && !hasAuthParams(window.location.search, window.location.hash)) {
      throw redirect({ to: "/painel", replace: true });
    }
  },
  component: AuthCallback,
});
