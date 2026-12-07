"use client";

import { useEffect, useState } from "react";
import { Save, Store, MessageCircle, CreditCard, Bell, Bot, Eye, PenLine, Play, Trash2 , Share2 } from "lucide-react";
import { api } from "@/lib/api";
import { PROVIDERS } from "@/lib/ai-providers";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  PageHeader,
  Select,
  Skeleton,
  Switch,
  Textarea,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import type { AiProviderConfig, Settings, SocialAutoReplyStatus } from "@/lib/types";

interface ProviderForm {
  key: string;
  active: boolean;
  clearKey: boolean;
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [providers, setProviders] = useState<AiProviderConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; text: string }>>({});
  const { toast } = useToast();

  const [form, setForm] = useState({
    storeName: "",
    storeDescription: "",
    whatsappNumber: "",
    autoReplyGreeting: "",
    paymentGateway: "Midtrans",
    handoffKeyword: "",
    timezone: "Asia/Makassar",
    language: "id",
    emailNotifications: true,
    webhookUrl: "",
    visionProvider: "openai",
    visionModel: "gpt-5-nano",
    textProvider: "deepseek",
    textModel: "deepseek-chat",
    omniBaseUrl: "",
    omniApiToken: "",
    knowledgeSearchEnabled: false,
    knowledgeSearchUrl: "",
    socialAutoReplyEnabled: false,
    aiEngine: "api" as "api" | "agent",
    metaPageId: "",
    igBusinessAccountId: "",
    tiktokClientKey: "",
  });

  const [providerForm, setProviderForm] = useState<Record<string, ProviderForm>>({});
  const [socialStatus, setSocialStatus] = useState<SocialAutoReplyStatus | null>(null);
  const [socialSecrets, setSocialSecrets] = useState({
    metaAppSecret: "",
    metaVerifyToken: "",
    metaPageAccessToken: "",
    tiktokClientSecret: "",
    tiktokAccessToken: "",
    tiktokVerifyToken: "",
  });

  useEffect(() => {
    api.settings()
      .then((res) => {
        setSettings(res.settings);
        setProviders(res.providers);
        setForm({
          storeName: res.settings.storeName,
          storeDescription: res.settings.storeDescription,
          whatsappNumber: res.settings.whatsappNumber,
          autoReplyGreeting: res.settings.autoReplyGreeting,
          paymentGateway: res.settings.paymentGateway,
          handoffKeyword: res.settings.handoffKeyword,
          timezone: res.settings.timezone,
          language: res.settings.language,
          emailNotifications: res.settings.emailNotifications,
          webhookUrl: res.settings.webhookUrl,
          visionProvider: res.settings.visionProvider,
          visionModel: res.settings.visionModel,
          textProvider: res.settings.textProvider,
          textModel: res.settings.textModel,
          omniBaseUrl: res.settings.omniBaseUrl ?? "",
          omniApiToken: "",
          knowledgeSearchEnabled: res.settings.knowledgeSearchEnabled ?? false,
          knowledgeSearchUrl: res.settings.knowledgeSearchUrl ?? "",
          socialAutoReplyEnabled: res.settings.socialAutoReplyEnabled ?? false,
          aiEngine: res.settings.aiEngine ?? "api",
          metaPageId: res.settings.metaPageId ?? "",
          igBusinessAccountId: res.settings.igBusinessAccountId ?? "",
          tiktokClientKey: res.settings.tiktokClientKey ?? "",
        });
        setSocialStatus(res.socialAutoReply ?? null);
        const pf: Record<string, ProviderForm> = {};
        for (const p of res.providers) {
          pf[p.provider] = { key: "", active: p.active, clearKey: false };
        }
        setProviderForm(pf);
      })
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const updated = await api.updateSettings({
        ...form,
        ...(form.omniApiToken.trim() ? { omniApiToken: form.omniApiToken.trim() } : {}),
        ...(socialSecrets.metaAppSecret.trim() ? { metaAppSecret: socialSecrets.metaAppSecret.trim() } : {}),
        ...(socialSecrets.metaVerifyToken.trim() ? { metaVerifyToken: socialSecrets.metaVerifyToken.trim() } : {}),
        ...(socialSecrets.metaPageAccessToken.trim() ? { metaPageAccessToken: socialSecrets.metaPageAccessToken.trim() } : {}),
        ...(socialSecrets.tiktokClientSecret.trim() ? { tiktokClientSecret: socialSecrets.tiktokClientSecret.trim() } : {}),
        ...(socialSecrets.tiktokAccessToken.trim() ? { tiktokAccessToken: socialSecrets.tiktokAccessToken.trim() } : {}),
        ...(socialSecrets.tiktokVerifyToken.trim() ? { tiktokVerifyToken: socialSecrets.tiktokVerifyToken.trim() } : {}),
        providers: Object.entries(providerForm).map(([provider, p]) => ({
          provider,
          key: p.key,
          clearKey: p.clearKey,
          active: p.active,
        })),
      });
      setSettings(updated.settings);
      setProviders(updated.providers);
      setSocialStatus(updated.socialAutoReply ?? null);
      setSocialSecrets({
        metaAppSecret: "",
        metaVerifyToken: "",
        metaPageAccessToken: "",
        tiktokClientSecret: "",
        tiktokAccessToken: "",
        tiktokVerifyToken: "",
      });
      const pf: Record<string, ProviderForm> = {};
      for (const p of updated.providers) {
        pf[p.provider] = { key: "", active: p.active, clearKey: false };
      }
      setProviderForm(pf);
      toast({ title: "Pengaturan disimpan" });
    } catch (e) {
      toast({
        title: "Gagal menyimpan pengaturan",
        description: (e as Error).message,
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const testProvider = async (provider: string) => {
    setTesting(provider);
    setTestResults((prev) => ({ ...prev, [provider]: { ok: false, text: "Mengetes…" } }));
    try {
      // 21 Agu 2026: kalau ada key baru di form, simpan DULU sebelum tes —
      // supaya tombol "Tes Koneksi" tidak gagal karena key belum di-Simpan.
      const pf = providerForm[provider];
      if (pf && pf.key.trim()) {
        const saved = await api.updateSettings({
          providers: [{ provider, key: pf.key.trim(), active: pf.active }],
        });
        setProviders(saved.providers);
        const pf2: Record<string, ProviderForm> = {};
        for (const p of saved.providers) pf2[p.provider] = { key: "", active: p.active, clearKey: false };
        setProviderForm(pf2);
        toast({ title: `Key ${provider} disimpan, mengetes…` });
      }
      const res = await api.testAiProvider({
        provider,
        message: "Halo! Ini tes koneksi.",
      });
      setTestResults((prev) => ({
        ...prev,
        [provider]: {
          ok: !!res.ok,
          text: res.ok ? `OK — balasan: "${res.reply}"` : `GAGAL: ${res.error}`,
        },
      }));
    } catch (e) {
      setTestResults((prev) => ({
        ...prev,
        [provider]: { ok: false, text: `GAGAL: ${(e as Error).message}` },
      }));
    } finally {
      setTesting(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Pengaturan" description="Kelola konfigurasi toko dan integrasi." />
        <Skeleton className="h-96" />
      </div>
    );
  }

  const visionModels = PROVIDERS.find((p) => p.id === form.visionProvider)?.models ?? [];
  const textModels = PROVIDERS.find((p) => p.id === form.textProvider)?.models ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengaturan"
        description="Kelola konfigurasi toko dan integrasi."
        actions={
          <Button onClick={save} loading={saving}>
            <Save className="h-4 w-4" /> Simpan
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-primary-soft text-primary">
                <Store className="h-4 w-4" />
              </div>
              <div>
                <CardTitle>Profil Toko</CardTitle>
                <CardDescription>Identitas dasar toko.</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label>Nama Toko</Label>
              <Input value={form.storeName} onChange={(e) => setForm({ ...form, storeName: e.target.value })} />
            </div>
            <div>
              <Label>Deskripsi</Label>
              <Textarea rows={3} value={form.storeDescription} onChange={(e) => setForm({ ...form, storeDescription: e.target.value })} />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label>Timezone</Label>
                <Select value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })}>
                  <option value="Asia/Makassar">Asia/Makassar</option>
                  <option value="Asia/Jakarta">Asia/Jakarta</option>
                  <option value="Asia/Singapore">Asia/Singapore</option>
                </Select>
              </div>
              <div>
                <Label>Bahasa</Label>
                <Select value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>
                  <option value="id">Indonesia</option>
                  <option value="en">English</option>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-primary-soft text-primary">
                <MessageCircle className="h-4 w-4" />
              </div>
              <div>
                <CardTitle>WhatsApp & Auto-reply</CardTitle>
                <CardDescription>Nomor pengirim dan sapaan otomatis.</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label>Nomor WhatsApp</Label>
              <Input value={form.whatsappNumber} onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })} />
            </div>
            <div>
              <Label>Pesan Sapaan Otomatis</Label>
              <Textarea rows={3} value={form.autoReplyGreeting} onChange={(e) => setForm({ ...form, autoReplyGreeting: e.target.value })} />
            </div>
            <div>
              <Label>Kata Kunci Handoff</Label>
              <Input value={form.handoffKeyword} onChange={(e) => setForm({ ...form, handoffKeyword: e.target.value })} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-primary-soft text-primary">
                <CreditCard className="h-4 w-4" />
              </div>
              <div>
                <CardTitle>Pembayaran</CardTitle>
                <CardDescription>Gateway pembayaran untuk checkout.</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label>Payment Gateway</Label>
              <Select value={form.paymentGateway} onChange={(e) => setForm({ ...form, paymentGateway: e.target.value })}>
                <option value="Midtrans">Midtrans</option>
                <option value="Xendit">Xendit</option>
                <option value="Tripay">Tripay</option>
                <option value="Manual">Manual Transfer</option>
              </Select>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-primary-soft text-primary">
                <Bell className="h-4 w-4" />
              </div>
              <div>
                <CardTitle>Notifikasi & Integrasi</CardTitle>
                <CardDescription>Webhook dan preferensi notifikasi.</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between rounded-[8px] border border-border p-3.5">
              <div>
                <p className="text-sm font-medium text-text">Notifikasi Email</p>
                <p className="text-xs text-text-muted">Kirim email saat ada order baru.</p>
              </div>
              <Switch checked={form.emailNotifications} onCheckedChange={(v) => setForm({ ...form, emailNotifications: v })} />
            </div>
            <div>
              <Label>Webhook URL</Label>
              <Input value={form.webhookUrl} onChange={(e) => setForm({ ...form, webhookUrl: e.target.value })} placeholder="https://api.kamu.id/webhook" />
            </div>
          </CardContent>
        </Card>

        {/* 08 Sep 2026: pencarian sumber eksternal (SearXNG) utk edukasi agent */}
        <Card>
          <CardHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <CardTitle>Pencarian Sumber Eksternal (AI)</CardTitle>
                <CardDescription>
                  Aktifkan agar iKiko mencari fakta dari internet untuk edukasi penyebab kerusakan (pakai SearXNG, tanpa API key).
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between rounded-[8px] border border-border p-3.5">
              <div>
                <p className="text-sm font-medium text-text">Aktifkan pencarian internet</p>
                <p className="text-xs text-text-muted">
                  iKiko boleh "googling" untuk edukasi; harga tetap dari data resmi IKARAL.
                </p>
              </div>
              <Switch
                checked={form.knowledgeSearchEnabled}
                onCheckedChange={(v) => setForm({ ...form, knowledgeSearchEnabled: v })}
              />
            </div>
            <div>
              <Label>URL Mesin Pencari (SearXNG)</Label>
              <Input
                value={form.knowledgeSearchUrl}
                onChange={(e) => setForm({ ...form, knowledgeSearchUrl: e.target.value })}
                placeholder="http://72.60.74.188:8888"
                disabled={!form.knowledgeSearchEnabled}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Omnichannel (F5) */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-primary-soft text-primary">
              <Share2 className="h-4 w-4" />
            </div>
            <div>
              <CardTitle>Omnichannel (Publish Multi-Kanal)</CardTitle>
              <CardDescription>
                Hubungkan ke engine scheduler (contoh: https://try-post.ikaral.id) supaya konten bisa dikirim ke semua akun sosial dari dashboard.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label>URL Engine Omnichannel</Label>
            <Input
              value={form.omniBaseUrl}
              onChange={(e) => setForm({ ...form, omniBaseUrl: e.target.value })}
              placeholder="https://try-post.ikaral.id"
            />
          </div>
          <div>
            <Label>Token API (JWT/Bearer)</Label>
            <Input
              type="password"
              value={form.omniApiToken}
              onChange={(e) => setForm({ ...form, omniApiToken: e.target.value })}
              placeholder="Kosongkan jika tidak ingin mengubah token"
            />
          </div>
        </CardContent>
      </Card>

      {/* 28 Sep 2026: Auto-reply Sosial (Meta + TikTok) */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-primary-soft text-primary">
              <Share2 className="h-4 w-4" />
            </div>
            <div>
              <CardTitle>Auto-reply Sosial (Messenger · IG · TikTok)</CardTitle>
              <CardDescription>
                Balas otomatis DM &amp; komentar. Webhook: <code>/api/meta/webhook</code> &amp;{" "}
                <code>/api/tiktok/webhook</code>.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between rounded-[8px] border border-border p-3.5">
            <div>
              <p className="text-sm font-medium text-text">Aktifkan auto-reply sosial</p>
              <p className="text-xs text-text-muted">Saklar utama balasan otomatis (default OFF).</p>
            </div>
            <Switch
              checked={form.socialAutoReplyEnabled}
              onCheckedChange={(v) => setForm({ ...form, socialAutoReplyEnabled: v })}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Meta App Secret</Label>
              <Input
                type="password"
                value={socialSecrets.metaAppSecret}
                onChange={(e) => setSocialSecrets({ ...socialSecrets, metaAppSecret: e.target.value })}
                placeholder="App Secret dari Meta Developers"
              />
            </div>
            <div>
              <Label>Meta Verify Token</Label>
              <Input
                value={socialSecrets.metaVerifyToken}
                onChange={(e) => setSocialSecrets({ ...socialSecrets, metaVerifyToken: e.target.value })}
                placeholder={socialStatus?.verifyTokenSet ? "•••••••• (terisi)" : "Token verifikasi webhook"}
              />
            </div>
            <div>
              <Label>Page Access Token</Label>
              <Input
                type="password"
                value={socialSecrets.metaPageAccessToken}
                onChange={(e) => setSocialSecrets({ ...socialSecrets, metaPageAccessToken: e.target.value })}
                placeholder={socialStatus?.pageAccessTokenSet ? "•••••••• (terisi)" : "Page Access Token Meta"}
              />
            </div>
            <div>
              <Label>Page ID</Label>
              <Input
                value={form.metaPageId}
                onChange={(e) => setForm({ ...form, metaPageId: e.target.value })}
                placeholder="ID halaman Facebook"
              />
            </div>
            <div>
              <Label>Instagram Business Account ID</Label>
              <Input
                value={form.igBusinessAccountId}
                onChange={(e) => setForm({ ...form, igBusinessAccountId: e.target.value })}
                placeholder="IGSID akun bisnis Instagram"
              />
            </div>
          </div>

          <div className="border-t border-border pt-4">
            <p className="mb-3 text-sm font-semibold text-text">TikTok</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label>Client Key</Label>
                <Input
                  value={form.tiktokClientKey}
                  onChange={(e) => setForm({ ...form, tiktokClientKey: e.target.value })}
                  placeholder="Client key TikTok"
                />
              </div>
              <div>
                <Label>Client Secret</Label>
                <Input
                  type="password"
                  value={socialSecrets.tiktokClientSecret}
                  onChange={(e) => setSocialSecrets({ ...socialSecrets, tiktokClientSecret: e.target.value })}
                  placeholder={socialStatus?.tiktok?.clientSecretSet ? "•••••••• (terisi)" : "Client secret TikTok"}
                />
              </div>
              <div>
                <Label>Access Token</Label>
                <Input
                  type="password"
                  value={socialSecrets.tiktokAccessToken}
                  onChange={(e) => setSocialSecrets({ ...socialSecrets, tiktokAccessToken: e.target.value })}
                  placeholder={socialStatus?.tiktok?.accessTokenSet ? "•••••••• (terisi)" : "Access token TikTok"}
                />
              </div>
              <div>
                <Label>Verify Token</Label>
                <Input
                  value={socialSecrets.tiktokVerifyToken}
                  onChange={(e) => setSocialSecrets({ ...socialSecrets, tiktokVerifyToken: e.target.value })}
                  placeholder={socialStatus?.tiktok?.verifyTokenSet ? "•••••••• (terisi)" : "Token verifikasi webhook"}
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Mesin AI: API vs Agent gateway */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-primary-soft text-primary">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <CardTitle>Mesin AI</CardTitle>
              <CardDescription>
                Pilih otak yang membalas pelanggan. Nomor WhatsApp tetap sama dan tetap bisa dihandle manusia.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setForm({ ...form, aiEngine: "api" })}
              className={`rounded-[10px] border p-4 text-left transition ${
                form.aiEngine === "api" ? "border-primary bg-primary-soft" : "border-border"
              }`}
            >
              <div className="text-sm font-semibold">1. Model API (sekarang)</div>
              <p className="mt-1 text-xs text-muted">
                OpenAI / Gemini / DeepSeek pakai API key. Respons cepat, biaya per token.
              </p>
            </button>
            <button
              type="button"
              onClick={() => setForm({ ...form, aiEngine: "agent" })}
              className={`rounded-[10px] border p-4 text-left transition ${
                form.aiEngine === "agent" ? "border-primary bg-primary-soft" : "border-border"
              }`}
            >
              <div className="text-sm font-semibold">2. Agent AI Gateway</div>
              <p className="mt-1 text-xs text-muted">
                Nevra / iKiko / ikpos dari gateway OpenClaw. Lebih murah, konsisten, WA tetap login.
              </p>
            </button>
          </div>
          {form.aiEngine === "agent" && (
            <p className="mt-3 text-xs text-muted">
              Aktif: sales → mkt-sales · CS → mkt-cs · komplain → mkt-complain. API key tidak dipakai
              selama mode ini aktif, tapi tidak dihapus.
            </p>
          )}
        </CardContent>
      </Card>

      {/* AI Provider */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-primary-soft text-primary">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <CardTitle>API AI (Terpusat)</CardTitle>
              <CardDescription>
                API key semua provider disimpan di sini (terenkripsi). AI Agent cukup memilih provider+model — tidak perlu isi key lagi.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {PROVIDERS.map((p) => {
              const cfg = providers.find((x) => x.provider === p.id);
              const pf = providerForm[p.id] ?? { key: "", active: true, clearKey: false };
              const result = testResults[p.id];
              return (
                <div key={p.id} className="rounded-[8px] border border-border p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-text">{p.label}</p>
                    <Switch
                      checked={pf.active}
                      onCheckedChange={(v) =>
                        setProviderForm((prev) => ({ ...prev, [p.id]: { ...prev[p.id], active: v } }))
                      }
                    />
                  </div>
                  <p className="mt-0.5 text-xs text-text-muted">
                    {p.supportsVision ? "Chat + Analisa Gambar" : "Chat & Teks saja"}
                  </p>
                  <div className="mt-3 space-y-2">
                    <Input
                      type="password"
                      placeholder={cfg?.hasKey ? "•••••••• (terisi — kosongkan = tetap)" : "Masukkan API key…"}
                      value={pf.key}
                      onChange={(e) =>
                        setProviderForm((prev) => ({
                          ...prev,
                          [p.id]: { ...prev[p.id], key: e.target.value, clearKey: false },
                        }))
                      }
                    />
                    {cfg?.hasKey && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setProviderForm((prev) => ({
                            ...prev,
                            [p.id]: { ...prev[p.id], key: "", clearKey: true },
                          }))
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Hapus key tersimpan
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      disabled={testing === p.id}
                      loading={testing === p.id}
                      onClick={() => testProvider(p.id)}
                    >
                      <Play className="h-3.5 w-3.5" /> Tes Koneksi
                    </Button>
                    {result && (
                      <p className={`text-xs ${result.ok ? "text-success" : "text-danger"}`}>
                        {result.text}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-[8px] border border-border p-4">
              <div className="mb-2 flex items-center gap-2">
                <Eye className="h-4 w-4 text-text-muted" />
                <p className="text-sm font-semibold text-text">Analisa Foto Produk (Vision)</p>
              </div>
              <p className="mb-3 text-xs text-text-muted">
                Dipakai fitur <b>Tambah dari Gambar</b> (OCR AI) di halaman Produk. Direkomendasikan{" "}
                <b>OpenAI gpt-5-nano</b> (murah &amp; hasil maksimal). Gemini / DeepSeek tetap bisa dipilih.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Provider</Label>
                  <Select
                    value={form.visionProvider}
                    onChange={(e) => {
                      const prov = e.target.value;
                      const models = PROVIDERS.find((x) => x.id === prov)?.models ?? [];
                      setForm({ ...form, visionProvider: prov, visionModel: models[0] ?? "" });
                    }}
                  >
                    {PROVIDERS.filter((x) => x.supportsVision).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Model</Label>
                  <Select
                    value={form.visionModel}
                    onChange={(e) => setForm({ ...form, visionModel: e.target.value })}
                  >
                    {visionModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            </div>

            <div className="rounded-[8px] border border-border p-4">
              <div className="mb-2 flex items-center gap-2">
                <PenLine className="h-4 w-4 text-text-muted" />
                <p className="text-sm font-semibold text-text">Generate Teks Produk</p>
              </div>
              <p className="mb-3 text-xs text-text-muted">
                Dipakai fitur saran deskripsi &amp; keunggulan produk di halaman Produk.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Provider</Label>
                  <Select
                    value={form.textProvider}
                    onChange={(e) => {
                      const prov = e.target.value;
                      const models = PROVIDERS.find((x) => x.id === prov)?.models ?? [];
                      setForm({ ...form, textProvider: prov, textModel: models[0] ?? "" });
                    }}
                  >
                    {PROVIDERS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label>Model</Label>
                  <Select
                    value={form.textModel}
                    onChange={(e) => setForm({ ...form, textModel: e.target.value })}
                  >
                    {textModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
