import {
  LayoutDashboard,
  MessageSquare,
  Package,
  ShoppingCart,
  Users,
  UserRound,
  Bot,
  BrainCircuit,
  Send,
  BarChart3,
  Settings,
  ScrollText,
  Smartphone,
  Receipt,
  Printer,
  Share2,
  Images,
  Wrench,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  section: string;
  /** 29 Sep 2026: kalau diisi, menu hanya tampil untuk role yang terdaftar (mis. owner-only). */
  roles?: string[];
}

export const NAV_SECTIONS: { label: string; items: NavItem[] }[] = [
  {
    label: "Operasional",
    items: [
      { title: "Dashboard", href: "/", icon: LayoutDashboard, section: "Operasional" },
      { title: "Inbox / Chat", href: "/inbox", icon: MessageSquare, section: "Operasional" },
      { title: "Produk / Katalog", href: "/products", icon: Package, section: "Operasional" },
      { title: "Pricelist Service", href: "/service-pricelist", icon: Wrench, section: "Operasional" },
      { title: "Orders", href: "/orders", icon: ShoppingCart, section: "Operasional" },
      { title: "Penjualan", href: "/sales", icon: Receipt, section: "Operasional" },
      { title: "Print Center", href: "/print", icon: Printer, section: "Operasional" },
      { title: "Customer / CRM", href: "/customers", icon: Users, section: "Operasional" },
    ],
  },
  {
    label: "Agent & Otomasi",
    items: [
      { title: "Human Agent", href: "/agents", icon: UserRound, section: "Agent & Otomasi" },
      { title: "AI Agent Setup", href: "/ai-agent", icon: Bot, section: "Agent & Otomasi" },
      { title: "Dapur Agent AI", href: "/agent-lab", icon: BrainCircuit, section: "Agent & Otomasi", roles: ["owner"] },
      { title: "Balas DM IG", href: "/ig-autoreply", icon: MessageSquare, section: "Agent & Otomasi" },
      { title: "Broadcast", href: "/broadcast", icon: Send, section: "Agent & Otomasi" },
      { title: "Omnichannel", href: "/omnichannel", icon: Share2, section: "Agent & Otomasi" },
    ],
  },
  {
    label: "Sistem",
    items: [
      { title: "Perangkat / Kanal", href: "/devices", icon: Smartphone, section: "Sistem" },
      { title: "Laporan", href: "/reports", icon: BarChart3, section: "Sistem" },
      { title: "Galeri Foto", href: "/gallery", icon: Images, section: "Sistem" },
      { title: "Pengaturan", href: "/settings", icon: Settings, section: "Sistem" },
      { title: "Audit Log", href: "/audit-log", icon: ScrollText, section: "Sistem" },
    ],
  },
];

export const ALL_NAV_ITEMS = NAV_SECTIONS.flatMap((s) => s.items);