"use client";

// 28 Okt 2026 (perintah Kapten): laman Order punya tab tambahan —
// Booking Service, Komplain, Home Service. Kasir hanya melihat tab Order Produk;
// teknisi melihat semua kecuali (sesuai aturan) semua READ-ONLY.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

const TABS: { href: string; label: string; roles?: string[] }[] = [
  { href: "/orders", label: "🛒 Order Produk" },
  { href: "/orders/batal", label: "🚫 Orderan Batal", roles: ["owner", "admin"] },
  { href: "/orders/booking", label: "🎟️ Booking Service", roles: ["owner", "admin", "teknisi"] },
  { href: "/orders/komplain", label: "🧾 Komplain", roles: ["owner", "admin", "teknisi"] },
  { href: "/orders/home-service", label: "🚗 Home Service", roles: ["owner", "admin", "teknisi"] },
];

export default function OrdersLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [role, setRole] = useState<string | null>(null);

  useEffect(() => {
    api.authMe()
      .then((r) => setRole(r.user?.role ?? ""))
      .catch(() => setRole(""));
  }, []);

  useEffect(() => {
    if (role === null) return;
    const allowed = TABS.filter((t) => !t.roles || t.roles.includes(role));
    const ok = allowed.some((t) => t.href === pathname);
    if (!ok && allowed.length) router.replace(allowed[0].href as never);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, pathname]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1.5 rounded-[10px] border border-border bg-surface p-1.5">
        {TABS.filter((t) => !t.roles || role === null || t.roles.includes(role)).map((t) => {
          const active = pathname === t.href;
          return (
            <Link
              key={t.href}
              href={t.href}
              className={cn(
                "rounded-[8px] px-3.5 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-primary text-white shadow-[0_2px_10px_var(--color-primary-soft)]"
                  : "text-text-soft hover:bg-surface-2"
              )}
            >
              {t.label}
            </Link>
          );
        })}
      </div>
      {children}
    </div>
  );
}
