import {
  Building2,
  CircleAlert,
  History,
  LayoutDashboard,
  Settings,
  SlidersHorizontal,
  Users,
  type LucideIcon,
} from "lucide-react";

export const navItems = [
  { to: "/painel", label: "Painel", icon: LayoutDashboard },
  { to: "/imoveis", label: "Imóveis", icon: Building2 },
  { to: "/pendencias", label: "Pendências", icon: CircleAlert },
  { to: "/padrao-edicao", label: "Padrão de edição", icon: SlidersHorizontal },
  { to: "/corretores", label: "Corretores", icon: Users },
  { to: "/historico", label: "Histórico", icon: History },
  { to: "/configuracoes", label: "Configurações", icon: Settings },
] as const satisfies readonly { to: string; label: string; icon: LucideIcon }[];
