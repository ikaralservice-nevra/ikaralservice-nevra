"use client";

import { useState } from "react";
import { Eye, EyeOff, Sparkles } from "lucide-react";
import { Button, Input, Label } from "@/components/ui";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Gagal login");
        return;
      }
      // 28 Okt 2026: role read-only (kasir/teknisi) langsung ke Inbox.
      const roleHome: Record<string, string> = { kasir: "/inbox", teknisi: "/inbox" };
      window.location.href = roleHome[data?.user?.role] || "/";
    } catch {
      setError("Terjadi kesalahan jaringan");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-primary text-white">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <p className="text-base font-bold tracking-tight text-text">iKARAL</p>
            <p className="text-[10px] font-medium uppercase tracking-wider text-text-muted">
              Command Center
            </p>
          </div>
        </div>

        <div className="rounded-[12px] border border-border bg-surface p-6 shadow-pop">
          <h1 className="text-lg font-semibold text-text">Masuk</h1>
          <p className="mt-1 text-xs text-text-muted">
            Akses terbatas — hanya untuk tim internal iKARAL.
          </p>

          <form onSubmit={submit} className="mt-5 space-y-4">
            <div>
              <Label>Email</Label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@ikaral.id"
                autoComplete="username"
                required
              />
            </div>
            <div>
              <Label>Password</Label>
              <div className="relative">
                <Input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Sembunyikan password" : "Lihat password"}
                  title={showPassword ? "Sembunyikan password" : "Lihat password"}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-[6px] p-1.5 text-text-muted transition-colors hover:text-text"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <p className="rounded-[8px] border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
                {error}
              </p>
            )}

            <Button type="submit" className="w-full" loading={loading}>
              Masuk
            </Button>
          </form>
        </div>

        <p className="mt-4 text-center text-[11px] text-text-muted">
          iKARAL Professional Service — Apple &amp; Android Specialist
        </p>
      </div>
    </div>
  );
}
