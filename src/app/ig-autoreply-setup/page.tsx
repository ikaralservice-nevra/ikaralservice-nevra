"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

// 29 Sep 2026 (perintah Kapten): halaman lama "Pengaturan Auto-Reply IG"
// (daftar harga berupa textarea) digantikan oleh "Dapur Agent AI" (/agent-lab).
// Halaman ini hanya mengalihkan supaya tautan lama tidak mati.
export default function IgAutoReplySetupRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/agent-lab");
  }, [router]);
  return (
    <div className="flex h-64 items-center justify-center gap-2 text-sm text-text-muted">
      <Loader2 className="h-4 w-4 animate-spin" /> Mengalihkan ke Dapur Agent AI…
    </div>
  );
}
