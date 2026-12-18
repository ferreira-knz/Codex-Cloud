import { Link, useRouterState } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { navItems } from "@/components/layout/nav";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { useSignOut } from "@/hooks/use-sign-out";
import { roleLabels, type Profile } from "@/lib/auth/access";

function Menu({ profile, email }: { profile: Profile; email: string | null }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { setOpenMobile } = useSidebar();
  const { signOut, signingOut } = useSignOut();

  return (
    <Sidebar>
      <SidebarHeader className="px-4 py-5">
        <p className="font-display text-2xl leading-none text-sidebar-foreground">Ahava Studio</p>
        <p className="mt-1 text-[10px] font-medium uppercase tracking-[0.25em] text-sidebar-foreground/60">
          Fotos de imóveis
        </p>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <nav aria-label="Menu principal">
              <SidebarMenu>
                {navItems.map((item) => (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton
                      asChild
                      isActive={pathname === item.to || pathname.startsWith(`${item.to}/`)}
                    >
                      <Link to={item.to} onClick={() => setOpenMobile(false)}>
                        <item.icon />
                        <span>{item.label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="gap-3 border-t border-sidebar-border p-4">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-sidebar-foreground">{profile.fullName}</p>
          <p className="truncate text-xs text-sidebar-foreground/60">
            {roleLabels[profile.role]}
            {email ? ` · ${email}` : ""}
          </p>
        </div>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={() => void signOut()} disabled={signingOut}>
              <LogOut />
              <span>{signingOut ? "Saindo…" : "Sair"}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

export function AppShell({
  profile,
  email,
  children,
}: {
  profile: Profile;
  email: string | null;
  children: ReactNode;
}) {
  return (
    <SidebarProvider>
      <Menu profile={profile} email={email} />
      <SidebarInset>
        <header className="flex h-14 items-center gap-3 border-b border-border px-4 md:hidden">
          <SidebarTrigger aria-label="Abrir menu" />
          <span className="font-display text-xl text-foreground">Ahava Studio</span>
        </header>
        <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
