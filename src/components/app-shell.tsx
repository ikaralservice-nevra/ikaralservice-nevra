"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Menu,
  X,
  Sun,
  Moon,
  Bell,
  Sparkles,
  ChevronDown,
  Search,
  LogOut,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { NAV_SECTIONS } from "./nav";
import { useTheme } from "./providers";
import { api } from "@/lib/api";
import type { Device } from "@/lib/types";

function BrandMark() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-primary text-white shadow-[0_2px_10px_var(--color-primary-soft)]">
        <Sparkles className="h-5 w-5" />
      </div>
      <div className="leading-tight">
        <p className="text-sm font-bold tracking-tight text-text">iKARAL</p>
        <p className="text-[10px] font-medium uppercase tracking-wider text-text-muted">
          Command Center
        </p>
      </div>
    </div>
  );
}

// 08 Sep 2026: menu role "agent" (human agent login) SANGAT TERBATAS —
// hanya Dashboard, Inbox/Chat, dan Orders (lihat status pesanan pelanggan).
// 28 Okt 2026 (perintah Kapten): role kasir & teknisi = READ-ONLY, menu dibatasi.
const ROLE_ALLOWED_HREFS: Record<string, string[]> = {
  agent: ["/", "/inbox", "/orders"],
  kasir: ["/inbox", "/orders"],
  teknisi: ["/inbox", "/orders", "/orders/booking", "/orders/komplain", "/orders/home-service"],
};

function NavLinks({ onNavigate, role }: { onNavigate?: () => void; role?: string }) {
  const pathname = usePathname();
  const canSee = (href: string, roles?: string[]) => {
    // 28 Okt 2026: role terbatas (agent/kasir/teknisi) → filter per daftar.
    if (role && ROLE_ALLOWED_HREFS[role]) return ROLE_ALLOWED_HREFS[role].includes(href);
    // Menu bertanda roles hanya tampil untuk role terdaftar (mis. owner-only).
    if (roles && roles.length > 0) return roles.includes(role ?? "");
    return true;
  };
  const sections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => canSee(item.href, item.roles)),
  })).filter((section) => section.items.length > 0);
  return (
    <nav className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-4">
      {sections.map((section) => (
        <div key={section.label}>
          <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-wider text-text-muted">
            {section.label}
          </p>
          <div className="flex flex-col gap-0.5">
            {section.items.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  className={cn(
                    "group flex items-center gap-3 rounded-[8px] px-3 py-2 text-sm font-medium transition-all duration-150",
                    active
                      ? "bg-primary-soft text-primary"
                      : "text-text-soft hover:bg-surface-2 hover:text-text"
                  )}
                >
                  <item.icon
                    className={cn(
                      "h-4 w-4 transition-colors",
                      active ? "text-primary" : "text-text-muted group-hover:text-text-soft"
                    )}
                  />
                  {item.title}
                  {active && (
                    <span className="ml-auto h-1.5 w-1.5 rounded-full bg-primary" />
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function DeviceStatusPill({ device }: { device: Device | null }) {
  if (!device) return null;
  const map = {
    connected: { label: "Connected", cls: "text-success", dot: "bg-success" },
    connecting: { label: "Connecting", cls: "text-warning", dot: "bg-warning animate-pulse" },
    disconnected: { label: "Offline", cls: "text-danger", dot: "bg-danger" },
  } as const;
  const s = map[device.status] ?? map.disconnected;
  return (
    <div className="flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5">
      <span className={cn("h-2 w-2 rounded-full", s.dot)} />
      <span className={cn("text-xs font-medium", s.cls)}>{s.label}</span>
      <span className="hidden text-xs text-text-muted sm:inline">{device.name}</span>
    </div>
  );
}

function SidebarContent({ onNavigate, role }: { onNavigate?: () => void; role?: string }) {
  const [device, setDevice] = useState<Device | null>(null);
  useEffect(() => {
    // 21 Agu 2026: pilih device yang BENAR-BENAR terhubung, bukan device pertama
    // (sebelumnya selalu devices[0] → indikator merah padahal WA lain connected).
    api.devices()
      .then((d) => setDevice(d.devices.find((x) => x.status === "connected") ?? d.devices[0] ?? null))
      .catch(() => {});
  }, []);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-border px-5">
        <BrandMark />
      </div>
      <NavLinks onNavigate={onNavigate} role={role} />
      <div className="border-t border-border p-4">
        <div className="flex items-center gap-2">
          <DeviceStatusPill device={device} />
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [device, setDevice] = useState<Device | null>(null);
  const [user, setUser] = useState<{ name: string; role: string } | null>(null);
  const { theme, toggleTheme } = useTheme();
  const pathname = usePathname();

  useEffect(() => {
    // 21 Agu 2026: pilih device yang BENAR-BENAR terhubung, bukan device pertama
    // (sebelumnya selalu devices[0] → indikator merah padahal WA lain connected).
    api.devices()
      .then((d) => setDevice(d.devices.find((x) => x.status === "connected") ?? d.devices[0] ?? null))
      .catch(() => {});
  }, []);

  useEffect(() => {
    api.authMe()
      .then((r) => {
        const u = r.user ?? null;
        setUser(u ? { name: u.name, role: u.role } : null);
        // 28 Okt 2026: guard URL langsung — role terbatas (agent/kasir/teknisi)
        // tidak bisa membuka halaman di luar daftarnya via URL manual.
        const allowed = u ? ROLE_ALLOWED_HREFS[u.role] : null;
        if (allowed && !allowed.includes(window.location.pathname)) {
          window.location.href = allowed[0];
        }
      })
      .catch((e) => {
        setUser(null);
        // Belum login → redirect ke /login (kecuali sudah di /login).
        if (String((e as Error)?.message).includes("401") && window.location.pathname !== "/login") {
          window.location.href = "/login";
        }
      });
  }, []);

  // Halaman login tampil fullscreen tanpa shell (sidebar/topbar).
  if (pathname === "/login") return <>{children}</>;

  const logout = async () => {
    try {
      await api.authLogout();
    } catch {
      /* ignore */
    }
    window.location.href = "/login";
  };

  const initials = (user?.name ?? "").split(" ").map((s) => s[0]).join("").slice(0, 2).toUpperCase() || "IK";

  return (
    <div className="flex min-h-screen bg-bg">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-border bg-surface lg:block">
        <SidebarContent role={user?.role} />
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-overlay backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="animate-pop-in absolute inset-y-0 left-0 w-64 border-r border-border bg-surface">
            <SidebarContent onNavigate={() => setDrawerOpen(false)} role={user?.role} />
          </aside>
        </div>
      )}

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        {/* Topbar */}
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border bg-surface/80 px-4 backdrop-blur-md sm:px-6">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Buka menu navigasi"
            className="icon-button rounded-[8px] p-2 lg:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="relative hidden max-w-xs flex-1 sm:block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
            <input
              placeholder="Cari produk, order, pelanggan…"
              className="h-9 w-full rounded-[8px] border border-border bg-surface pl-9 pr-3 text-sm text-text placeholder:text-text-muted transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>

          <div className="ml-auto flex items-center gap-2">
            <div className="hidden md:block">
              <DeviceStatusPill device={device} />
            </div>

            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Notifikasi"
              className="icon-button relative rounded-[8px] p-2"
            >
              <Bell className="h-5 w-5" />
              <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-primary" />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              title={theme === "dark" ? "Aktifkan tema siang" : "Aktifkan tema malam"}
              aria-label={theme === "dark" ? "Aktifkan tema siang" : "Aktifkan tema malam"}
              className="rounded-[8px] bg-primary p-2 text-white shadow-[0_2px_10px_var(--color-primary-soft)] transition-colors hover:bg-primary-hover"
            >
              {theme === "dark" ? (
                <Sun className="h-5 w-5 text-white" aria-hidden="true" />
              ) : (
                <Moon className="h-5 w-5 text-white" aria-hidden="true" />
              )}
            </button>

            <div className="ml-1 flex items-center gap-2 rounded-[8px] border border-border bg-surface py-1 pl-1 pr-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-[7px] bg-primary-soft text-xs font-bold text-primary">
                {initials}
              </div>
              <div className="hidden leading-tight sm:block">
                <p className="text-xs font-semibold text-text">{user?.name ?? "Loading…"}</p>
                <p className="text-[10px] capitalize text-text-muted">{user?.role ?? "—"}</p>
              </div>
              <button
                type="button"
                onClick={logout}
                title="Keluar"
                aria-label="Keluar"
                className="icon-button ml-1 rounded-[6px] p-1.5"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div key={pathname} className="animate-fade-in mx-auto w-full max-w-7xl">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}