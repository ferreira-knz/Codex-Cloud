import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { z } from "zod";
import { PageHeader } from "@/components/layout/PageHeader";
import { PageLoadError, PageSkeleton } from "@/components/layout/PageStates";
import { Accounts, Users } from "@/components/settings/Accounts";
import { GlobalForm, ProfileForm } from "@/components/settings/SettingsForms";
import { can } from "@/lib/auth/permissions";
import { ownProfileQuery, settingsQuery } from "@/lib/data/settings";
import { useStaff } from "@/hooks/use-staff";
const description = "Conta Imoview, fechamento de lote, tentativas, capa e avisos.";
export const Route = createFileRoute("/_authenticated/configuracoes")({
  validateSearch: z.object({
    contas: z.number().default(1).catch(1),
    usuarios: z.number().default(1).catch(1),
  }),
  loader: async ({ context }) => {
    if (context.access.status !== "ok") return;
    await Promise.all([
      context.queryClient.ensureQueryData(settingsQuery()),
      context.queryClient.ensureQueryData(ownProfileQuery(context.access.profile.id)),
    ]);
  },
  head: () => ({
    meta: [
      { title: "Configurações — Ahava Studio" },
      { name: "description", content: description },
      { property: "og:title", content: "Configurações — Ahava Studio" },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SettingsPage,
  pendingComponent: PageSkeleton,
  errorComponent: PageLoadError,
  notFoundComponent: () => <p>Página não encontrada.</p>,
});
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
      <h2 className="mb-5 font-display text-2xl">{title}</h2>
      {children}
    </section>
  );
}
function pageNumber(n: number) {
  return Number.isInteger(n) && n > 0 ? n : 1;
}
function SettingsPage() {
  const staff = useStaff(),
    navigate = Route.useNavigate(),
    search = Route.useSearch();
  const settings = useSuspenseQuery(settingsQuery()).data,
    profile = useSuspenseQuery(ownProfileQuery(staff.profile.id)).data;
  return (
    <>
      <PageHeader title="Configurações" description={description} />
      <div className="mt-8 grid items-start gap-6 lg:grid-cols-2">
        <Section title="Regras da automação">
          {settings ? (
            <GlobalForm
              key={settings.id}
              settings={settings}
              editable={can.editGlobalSettings(staff.profile.role)}
            />
          ) : (
            <p role="alert" className="text-sm text-muted-foreground">
              As regras globais não estão disponíveis. Peça ao dono para conferir o registro
              singleton=1 no Supabase. Nenhum registro é criado por esta tela.
            </p>
          )}
        </Section>
        <Section title="Meu perfil">
          {profile ? (
            <ProfileForm key={profile.id} profile={profile} email={staff.email} />
          ) : (
            <p role="alert">Não foi possível carregar seu perfil.</p>
          )}
        </Section>
        <Section title="Contas Imoview">
          <Accounts
            editable={can.manageImoviewAccounts(staff.profile.role)}
            page={pageNumber(search.contas)}
            onPage={(n) => void navigate({ to: ".", search: (prev) => ({ ...prev, contas: n }) })}
          />
        </Section>
        {can.viewUsers(staff.profile.role) ? (
          <Section title="Usuários e papéis">
            <Users
              page={pageNumber(search.usuarios)}
              onPage={(n) =>
                void navigate({ to: ".", search: (prev) => ({ ...prev, usuarios: n }) })
              }
            />
          </Section>
        ) : null}
      </div>
    </>
  );
}
