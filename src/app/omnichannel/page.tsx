"use client";

import { useCallback, useEffect, useState } from "react";
import { Share2, Plus, Send, RefreshCw, Clock, AlertCircle } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  EmptyState,
  Input,
  Label,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  Textarea,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import { fetchApi } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";

interface OmniAccount {
  id: string;
  name: string;
  platform: string;
  username?: string;
  avatar?: string;
}

interface OmniPost {
  id?: string;
  caption?: string;
  content?: string;
  platforms?: unknown;
  status?: string;
  scheduled_at?: string;
  created_at?: string;
}

const PLATFORM_META: Record<string, { label: string; emoji: string }> = {
  instagram: { label: "Instagram", emoji: "📸" },
  facebook: { label: "Facebook", emoji: "📘" },
  linkedin: { label: "LinkedIn", emoji: "💼" },
  twitter: { label: "Twitter/X", emoji: "🐦" },
  tiktok: { label: "TikTok", emoji: "🎵" },
  pinterest: { label: "Pinterest", emoji: "📌" },
  threads: { label: "Threads", emoji: "🧵" },
  youtube: { label: "YouTube", emoji: "▶️" },
  unknown: { label: "Sosial", emoji: "🌐" },
};

export default function OmnichannelPage() {
  const [configured, setConfigured] = useState(false);
  const [accounts, setAccounts] = useState<OmniAccount[]>([]);
  const [posts, setPosts] = useState<OmniPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const [form, setForm] = useState({
    caption: "",
    contentType: "text",
    scheduledAt: "",
  });
  const [selected, setSelected] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await fetchApi("/api/omnichannel");
      const data = (await res.json()) as {
        configured: boolean;
        accounts: OmniAccount[];
        posts: OmniPost[];
      };
      setConfigured(data.configured);
      setAccounts(data.accounts);
      setPosts(data.posts);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggleAccount = (id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const submit = async () => {
    if (!selected.length) {
      toast({ title: "Pilih minimal 1 akun sosial", variant: "error" });
      return;
    }
    if (form.contentType === "text" && !form.caption.trim()) {
      toast({ title: "Caption wajib diisi untuk konten teks", variant: "error" });
      return;
    }
    setSaving(true);
    try {
      const res = await fetchApi("/api/omnichannel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caption: form.caption.trim(),
          platforms: selected.map((id) => ({ socialAccountId: id, contentType: form.contentType })),
          scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; post?: OmniPost };
      if (!res.ok || !data.ok) {
        toast({ title: "Gagal kirim konten", description: data.error, variant: "error" });
        return;
      }
      toast({ title: "Konten terkirim ke engine!", variant: "success" });
      setModalOpen(false);
      setForm({ caption: "", contentType: "text", scheduledAt: "" });
      setSelected([]);
      await load();
    } catch {
      toast({ title: "Gagal kirim konten", variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Omnichannel"
        description="Publish konten ke semua akun sosial (IG, FB, LinkedIn, dll) dari satu dashboard — terhubung ke engine scheduler iKARAL."
        actions={
          <Button onClick={() => setModalOpen(true)} disabled={!configured || accounts.length === 0}>
            <Plus className="h-4 w-4" /> Buat Konten
          </Button>
        }
      />

      {!configured ? (
        <Card className="p-6">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 text-warning" />
            <div>
              <p className="text-sm font-semibold text-text">Omnichannel belum dikonfigurasi</p>
              <p className="mt-1 text-xs text-text-muted">
                Isi URL engine (mis. https://try-post.ikaral.id) & token API di halaman{" "}
                <span className="font-medium text-text-soft">Pengaturan → bagian Omnichannel</span>.
              </p>
              <a
                href="/settings"
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary transition-colors hover:text-primary-hover"
              >
                Buka Pengaturan →
              </a>
            </div>
          </div>
        </Card>
      ) : accounts.length === 0 ? (
        <EmptyState
          icon={<Share2 className="h-6 w-6" />}
          title="Belum ada akun sosial terhubung"
          description="Hubungkan akun Instagram/Facebook/LinkedIn dll di aplikasi engine (try-post), lalu refresh halaman ini."
          action={
            <Button variant="outline" onClick={load}>
              <RefreshCw className="h-4 w-4" /> Refresh Akun
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-1">
            <CardHeader>
              <p className="text-sm font-semibold text-text">Akun Sosial Terhubung</p>
              <p className="text-xs text-text-muted">Dari engine scheduler ({accounts.length} akun)</p>
            </CardHeader>
            <CardContent className="space-y-2">
              {accounts.map((a) => {
                const meta = PLATFORM_META[a.platform.toLowerCase()] ?? PLATFORM_META.unknown;
                return (
                  <div key={a.id} className="flex items-center gap-3 rounded-[8px] border border-border p-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-soft text-base">
                      {meta.emoji}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-text">{a.name || a.username}</p>
                      <p className="text-xs text-text-muted">{meta.label}</p>
                    </div>
                    <Badge variant="success">Terhubung</Badge>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <p className="text-sm font-semibold text-text">Konten Terjadwal / Terkirim</p>
              <p className="text-xs text-text-muted">Riwayat dari engine scheduler.</p>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-40" />
              ) : posts.length === 0 ? (
                <p className="text-sm text-text-muted">Belum ada konten. Klik "Buat Konten" untuk mulai.</p>
              ) : (
                <div className="space-y-2">
                  {posts.map((p, i) => (
                    <div key={p.id ?? i} className="rounded-[8px] border border-border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm text-text">
                          {p.caption || p.content || "(tanpa caption)"}
                        </p>
                        <Badge variant={p.status === "published" ? "success" : "info"}>
                          {p.status ?? "draft"}
                        </Badge>
                      </div>
                      {(p.scheduled_at || p.created_at) && (
                        <p className="mt-1 flex items-center gap-1 text-[11px] text-text-muted">
                          <Clock className="h-3 w-3" />
                          {formatDateTime(String(p.scheduled_at || p.created_at))}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Buat Konten Multi-Kanal"
        description="Caption akan dikirim ke semua akun yang dipilih."
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>Batal</Button>
            <Button onClick={submit} loading={saving}>
              <Send className="h-4 w-4" /> Kirim ke Engine
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <Label>Tipe Konten</Label>
            <Select value={form.contentType} onChange={(e) => setForm({ ...form, contentType: e.target.value })}>
              <option value="text">Text</option>
              <option value="image">Image</option>
              <option value="video">Video</option>
              <option value="reel">Reel</option>
              <option value="story">Story</option>
            </Select>
          </div>
          <div>
            <Label>Caption *</Label>
            <Textarea
              rows={4}
              value={form.caption}
              onChange={(e) => setForm({ ...form, caption: e.target.value })}
              placeholder="Tulis caption konten…"
            />
          </div>
          <div>
            <Label>Jadwal (kosongkan = kirim sekarang)</Label>
            <Input
              type="datetime-local"
              value={form.scheduledAt}
              onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })}
            />
          </div>
          <div>
            <Label>Kirim ke Akun *</Label>
            <div className="mt-1 space-y-2">
              {accounts.map((a) => {
                const meta = PLATFORM_META[a.platform.toLowerCase()] ?? PLATFORM_META.unknown;
                const on = selected.includes(a.id);
                return (
                  <label key={a.id} className="flex cursor-pointer items-center justify-between rounded-[8px] border border-border p-3 text-sm">
                    <span className="flex items-center gap-2 text-text">
                      <span>{meta.emoji}</span> {a.name || a.username}
                      <span className="text-xs text-text-muted">({meta.label})</span>
                    </span>
                    <input type="checkbox" checked={on} onChange={() => toggleAccount(a.id)} />
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
