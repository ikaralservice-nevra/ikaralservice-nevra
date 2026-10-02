"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bot,
  Save,
  Plus,
  Pencil,
  Trash2,
  MessageSquare,
  ScrollText,
  BarChart3,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  Switch,
  Textarea,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import type {
  AiAgentConfig,
  AiAgentLog,
  AiAgentPerformance,
  Product,
  Device,
} from "@/lib/types";
import { PROVIDERS } from "@/lib/ai-providers";

const ALLOWED_ACTION_LABELS: Record<string, string> = {
  buat_order: "Buat order",
  cek_stok: "Cek stok",
  kirim_katalog: "Kirim katalog",
  tag_customer: "Tag customer",
  kirim_notifikasi: "Kirim notifikasi",
  panggil_webhook: "Panggil webhook",
};

const DAY_LABELS: Record<string, string> = {
  everyday: "Setiap hari",
  mon: "Senin",
  tue: "Selasa",
  wed: "Rabu",
  thu: "Kamis",
  fri: "Jumat",
  sat: "Sabtu",
  sun: "Minggu",
};

type AgentWithStats = AiAgentConfig & {
  totalChats?: number;
  autoReplied?: number;
  escalated?: number;
};

type AgentPreset = {
  key: "ikiko" | "nevra";
  role: "cs" | "sales";
  name: string;
  description: string;
  tone: string;
  language: string;
  provider: string;
  model: string;
  basePrompt: string;
  rules: string;
  knowledge: string;
  allowedActions: string[];
  prohibitions: string[];
};

interface FormState {
  name: string;
  description: string;
  tone: string;
  language: string;
  provider: string;
  model: string;
  basePrompt: string;
  rules: string;
  knowledge: string;
  productScopeMode: "all" | "categories" | "products";
  productCategories: string[];
  productIds: string[];
  priceSource: string;
  waNumbers: string;
  schedule: { day: string; start: string; end: string }[];
  timezone: string;
  escalationRules: string;
  allowedActions: string[];
  prohibitions: string;
  storeName: string;
  storeAddress: string;
  referenceLinks: string;
  liveDirection: string;
  active: boolean;
  apiKeyMode: "keep" | "manual" | "generate" | "clear";
  apiKey: string;
  dataAccess: {
    catalogMaster: boolean;
    servicePricelist: boolean;
    productMedia: boolean;
  };
}

export default function AiAgentPage() {
  const [agents, setAgents] = useState<AgentWithStats[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AgentWithStats | null>(null);
  const [deleting, setDeleting] = useState(false);

  // 30 Agu 2026: dialog pilih Otomatis (preset) / Custom.
  const [modeOpen, setModeOpen] = useState(false);
  const [presetLoading, setPresetLoading] = useState(false);

  const [testOpen, setTestOpen] = useState(false);
  const [testAgent, setTestAgent] = useState<AgentWithStats | null>(null);
  const [testMsg, setTestMsg] = useState("");
  const [testReply, setTestReply] = useState("");
  const [testing, setTesting] = useState(false);

  const [logsOpen, setLogsOpen] = useState(false);
  const [logsAgent, setLogsAgent] = useState<AgentWithStats | null>(null);
  const [logs, setLogs] = useState<AiAgentLog[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const [perfOpen, setPerfOpen] = useState(false);
  const [performance, setPerformance] = useState<AiAgentPerformance[]>([]);
  const [perfLoading, setPerfLoading] = useState(false);

  const [form, setForm] = useState<FormState>({
    name: "",
    description: "",
    tone: "friendly",
    language: "id",
    provider: "deepseek",
    model: "deepseek-chat",
    basePrompt: "",
    rules: "",
    knowledge: "",
    productScopeMode: "all",
    productCategories: [],
    productIds: [],
    priceSource: "catalog",
    waNumbers: "",
    schedule: [{ day: "everyday", start: "09:00", end: "21:00" }],
    timezone: "Asia/Makassar",
    escalationRules: "",
    allowedActions: ["buat_order", "cek_stok", "kirim_katalog", "kirim_notifikasi"],
    prohibitions: "",
    storeName: "",
    storeAddress: "",
    referenceLinks: "",
    liveDirection: "",
    active: true,
    apiKeyMode: "manual",
    apiKey: "",
    dataAccess: { catalogMaster: false, servicePricelist: false, productMedia: false },
  });
  const { toast } = useToast();

  const load = useCallback(async () => {
    const res = await api.aiAgents();
    setAgents(res.agents as AgentWithStats[]);
  }, []);

  useEffect(() => {
    Promise.all([load(), api.products({}), api.devices()])
      .then(([, p, d]) => {
        setProducts(p.products);
        setDevices(d.devices);
      })
      .finally(() => setLoading(false));
  }, [load]);

  const blankForm = (): FormState => ({
    name: "",
    description: "",
    tone: "friendly",
    language: "id",
    provider: "deepseek",
    model: "deepseek-chat",
    basePrompt: "",
    rules: "",
    knowledge: "",
    productScopeMode: "all",
    productCategories: [],
    productIds: [],
    priceSource: "catalog",
    waNumbers: "",
    schedule: [{ day: "everyday", start: "09:00", end: "21:00" }],
    timezone: "Asia/Makassar",
    escalationRules: "",
    allowedActions: ["buat_order", "cek_stok", "kirim_katalog", "kirim_notifikasi"],
    prohibitions: "",
    storeName: "",
    storeAddress: "",
    referenceLinks: "",
    liveDirection: "",
    active: true,
    apiKeyMode: "manual",
    apiKey: "",
    dataAccess: { catalogMaster: false, servicePricelist: false, productMedia: false },
  });

  const openCreate = () => {
    setEditing(null);
    setModeOpen(true);
  };

  const openCustom = () => {
    setForm(blankForm());
    setModeOpen(false);
    setModalOpen(true);
  };

  const applyPreset = async (key: "ikiko" | "nevra") => {
    setPresetLoading(true);
    try {
      const res = await api.aiAgentPresets();
      const p = res.presets.find((x) => x.key === key);
      if (!p) throw new Error("preset tidak ditemukan");
      setEditing(null);
      setForm({
        ...blankForm(),
        description: p.description,
        tone: p.tone,
        language: p.language,
        provider: p.provider,
        model: p.model,
        basePrompt: p.basePrompt,
        rules: p.rules,
        knowledge: p.knowledge,
        allowedActions: p.allowedActions,
        prohibitions: (p.prohibitions ?? []).join("\n"),
      });
      setModeOpen(false);
      setModalOpen(true);
    } catch (e) {
      toast({ title: "Gagal memuat preset", description: (e as Error).message, variant: "error" });
    } finally {
      setPresetLoading(false);
    }
  };

  const openEdit = (a: AgentWithStats) => {
    setEditing(a);
    const scope = a.productScope ?? { mode: "all", categories: [], productIds: [] };
    setForm({
      name: a.name,
      description: a.description,
      tone: a.tone,
      language: a.language,
      provider: a.provider || "deepseek",
      model: a.model,
      basePrompt: a.basePrompt,
      rules: a.rules,
      knowledge: a.knowledge,
      productScopeMode: scope.mode,
      productCategories: scope.categories ?? [],
      productIds: scope.productIds ?? [],
      priceSource: a.priceSource,
      waNumbers: (a.waNumbers ?? []).join(", "),
      schedule: a.schedule && a.schedule.length ? a.schedule : [{ day: "everyday", start: "09:00", end: "21:00" }],
      timezone: a.timezone,
      escalationRules: (a.escalationRules ?? []).map((r) => r.trigger).join("\n"),
      allowedActions: a.allowedActions ?? [],
      prohibitions: (a.prohibitions ?? []).join("\n"),
      storeName: a.storeName ?? "",
      storeAddress: a.storeAddress ?? "",
      referenceLinks: (a.referenceLinks ?? [])
        .map((l) => `${l.label} | ${l.url} | ${l.canSend ? "kirim" : "lihat"}`)
        .join("\n"),
      liveDirection: a.liveDirection ?? "",
      active: a.active,
      apiKeyMode: a.hasApiKey ? "keep" : "manual",
      apiKey: "",
      dataAccess: a.dataAccess ?? { catalogMaster: false, servicePricelist: false, productMedia: false },
    });
    setModalOpen(true);
  };

  const buildPayload = () => {
    return {
      name: form.name,
      description: form.description,
      tone: form.tone,
      language: form.language,
      provider: form.provider,
      model: form.model,
      basePrompt: form.basePrompt,
      rules: form.rules,
      knowledge: form.knowledge,
      productScope: {
        mode: form.productScopeMode,
        categories: form.productScopeMode === "categories" ? form.productCategories : [],
        productIds: form.productScopeMode === "products" ? form.productIds : [],
      },
      priceSource: form.priceSource,
      waNumbers: form.waNumbers
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      schedule: form.schedule,
      timezone: form.timezone,
      escalationRules: form.escalationRules
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((trigger) => {
          const match = trigger.match(/^(.+?)\s*[>=]\s*(\d+)$/);
          return match
            ? { trigger: match[1].trim(), threshold: Number(match[2]), action: "escalate" as const }
            : { trigger, action: "escalate" as const };
        }),
      allowedActions: form.allowedActions,
      prohibitions: form.prohibitions
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
      storeName: form.storeName,
      storeAddress: form.storeAddress,
      referenceLinks: form.referenceLinks
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((line) => {
          const [label, url, flag] = line.split("|").map((x) => x.trim());
          return { label: label ?? "", url: url ?? "", canSend: (flag ?? "").toLowerCase() === "kirim" };
        }),
      liveDirection: form.liveDirection,
      active: form.active,
      generateApiKey: form.apiKeyMode === "manual" || form.apiKeyMode === "generate",
      apiKey: form.apiKeyMode === "manual" ? form.apiKey.trim() : undefined,
      clearApiKey: form.apiKeyMode === "clear",
      dataAccess: form.dataAccess,
    };
  };

  const save = async () => {
    if (!form.name.trim()) {
      toast({ title: "Nama agent wajib diisi", variant: "error" });
      return;
    }
    if (!form.storeAddress.trim()) {
      toast({ title: "Alamat toko wajib diisi", variant: "error" });
      return;
    }
    if (form.apiKeyMode === "manual") {
      if (!form.apiKey.trim()) {
        toast({ title: "API key agent wajib diisi", variant: "error" });
        return;
      }
      if (!/^ik_[A-Za-z0-9_-]{16,}$/.test(form.apiKey.trim())) {
        toast({ title: "Format API key tidak valid", description: "Key agent harus diawali ik_ dan berisi minimal 16 karakter setelahnya.", variant: "error" });
        return;
      }
    }
    setSaving(true);
    try {
      const payload = buildPayload();
      if (editing) {
        const response = await api.updateAiAgentConfig(editing.id, payload) as { apiKey?: string };
        if (response.apiKey) window.alert(`API key baru untuk ${form.name}:\n\n${response.apiKey}\n\nSimpan sekarang. Key ini tidak akan ditampilkan lagi.`);
        toast({ title: "Agent diperbarui" });
      } else {
        const response = await api.createAiAgent(payload) as { apiKey?: string };
        if (response.apiKey) window.alert(`API key baru untuk ${form.name}:\n\n${response.apiKey}\n\nSimpan sekarang. Key ini tidak akan ditampilkan lagi.`);
        toast({ title: "Agent dibuat" });
      }
      setModalOpen(false);
      await load();
    } catch (e) {
      toast({ title: "Gagal menyimpan agent", description: (e as Error).message, variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (a: AgentWithStats) => {
    if (!confirm(`Hapus AI agent "${a.name}"?`)) return;
    setDeleting(true);
    try {
      await api.deleteAiAgent(a.id);
      toast({ title: "Agent dihapus" });
      await load();
    } catch {
      toast({ title: "Gagal menghapus agent", variant: "error" });
    } finally {
      setDeleting(false);
    }
  };

  const openTest = (a: AgentWithStats) => {
    setTestAgent(a);
    setTestMsg("");
    setTestReply("");
    setTestOpen(true);
  };

  const sendTest = async () => {
    if (!testAgent || !testMsg.trim()) return;
    setTesting(true);
    try {
      const res = await api.testAiAgent(testAgent.id, testMsg.trim());
      setTestReply(res.reply);
    } catch (e) {
      toast({ title: "Gagal tes chat", description: (e as Error).message, variant: "error" });
    } finally {
      setTesting(false);
    }
  };

  const openLogs = async (a: AgentWithStats) => {
    setLogsAgent(a);
    setLogs([]);
    setLogsOpen(true);
    setLogsLoading(true);
    try {
      const res = await api.aiAgentLogs(a.id);
      setLogs(res.logs);
    } catch {
      toast({ title: "Gagal memuat log", variant: "error" });
    } finally {
      setLogsLoading(false);
    }
  };

  const openPerformance = async () => {
    setPerfOpen(true);
    setPerfLoading(true);
    try {
      const res = await api.aiAgentPerformance();
      setPerformance(res.performance);
    } catch {
      toast({ title: "Gagal memuat performa", variant: "error" });
    } finally {
      setPerfLoading(false);
    }
  };

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    return [...set];
  }, [products]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Agent"
        description="Kelola asisten penjualan berbasis AI, pengetahuannya, dan jadwalnya."
        actions={
          <>
            <Button variant="outline" onClick={openPerformance}>
              <BarChart3 className="h-4 w-4" /> Performa
            </Button>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Buat Agent
            </Button>
          </>
        }
      />

      {loading ? (
        <div className="space-y-3">
          {[...Array(2)].map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : agents.length === 0 ? (
        <Card className="p-10 text-center">
          <p className="text-sm text-text-soft">Belum ada AI agent.</p>
          <Button className="mt-4" onClick={openCreate}>
            <Plus className="h-4 w-4" /> Buat Agent
          </Button>
        </Card>
      ) : (
        <div className="space-y-3">
          {agents.map((a) => (
            <Card key={a.id} className="p-5">
              <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-primary-soft text-primary">
                      <Bot className="h-4 w-4" />
                    </div>
                    <p className="truncate text-sm font-semibold text-text">{a.name}</p>
                    {a.active ? (
                      <Badge variant="success">Aktif</Badge>
                    ) : (
                      <Badge variant="danger">Nonaktif</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-text-muted">{a.description || "Tanpa deskripsi"}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Badge variant="default">{a.tone}</Badge>
                    <Badge variant="info">{a.language === "id" ? "Indonesia" : a.language}</Badge>
                    <Badge variant="outline">
                      {(PROVIDERS.find((p) => p.id === a.provider)?.label ?? a.provider) + " · " + a.model}
                    </Badge>
                    {a.waNumbers && a.waNumbers.length > 0 && (
                      <Badge variant="purple">{a.waNumbers.length} nomor WA</Badge>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-4 text-xs text-text-muted">
                    <span>Chat: <span className="font-semibold text-text">{a.totalChats ?? 0}</span></span>
                    <span>Auto-reply: <span className="font-semibold text-text">{a.autoReplied ?? 0}</span></span>
                    <span>Eskalasi: <span className="font-semibold text-text">{a.escalated ?? 0}</span></span>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => openTest(a)}>
                    <MessageSquare className="h-3.5 w-3.5" /> Tes Chat
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => openLogs(a)}>
                    <ScrollText className="h-3.5 w-3.5" /> Log
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => openEdit(a)}>
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button variant="danger" size="sm" disabled={deleting} onClick={() => remove(a)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Dialog pilih mode (Otomatis/Custom) */}
      <Modal
        open={modeOpen}
        onClose={() => setModeOpen(false)}
        title="Buat AI Agent"
        description="Pilih cara membuat agent baru."
      >
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Otomatis — preset persona siap pakai</p>
          <Button variant="outline" className="w-full justify-start" disabled={presetLoading} onClick={() => applyPreset("ikiko")}>
            <Bot className="h-4 w-4" /> ikiko — Customer Service (service iPhone & Apple)
          </Button>
          <Button variant="outline" className="w-full justify-start" disabled={presetLoading} onClick={() => applyPreset("nevra")}>
            <Bot className="h-4 w-4" /> Nevra — Sales & Marketing (jualan sampai transaksi)
          </Button>
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Custom</p>
          <Button variant="secondary" className="w-full justify-start" onClick={openCustom}>
            <Pencil className="h-4 w-4" /> Custom — isi manual (identitas, tugas, peran)
          </Button>
        </div>
      </Modal>

      {/* Create / edit modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit AI Agent" : "Buat AI Agent"}
        description="Konfigurasi identitas, pengetahuan, jadwal, dan tindakan yang diperbolehkan."
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button onClick={save} loading={saving}>
              <Save className="h-4 w-4" /> {editing ? "Simpan Perubahan" : "Simpan"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Nama Agent *</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <Label>Deskripsi</Label>
              <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div>
              <Label>Gaya Bahasa</Label>
              <Select value={form.tone} onChange={(e) => setForm({ ...form, tone: e.target.value })}>
                <option value="friendly">Friendly</option>
                <option value="formal">Formal</option>
                <option value="profesional">Profesional</option>
              </Select>
            </div>
            <div>
              <Label>Bahasa</Label>
              <Select value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>
                <option value="id">Indonesia</option>
                <option value="en">English</option>
              </Select>
            </div>
            <div>
              <Label>Provider AI</Label>
              <Select
                value={form.provider}
                onChange={(e) => {
                  const prov = e.target.value;
                  const models = PROVIDERS.find((x) => x.id === prov)?.models ?? [];
                  setForm({ ...form, provider: prov, model: models[0] ?? "" });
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
              <Label>Model AI</Label>
              <Select value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })}>
                {(PROVIDERS.find((p) => p.id === form.provider)?.models ?? []).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Timezone</Label>
              <Select value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })}>
                <option value="Asia/Makassar">Asia/Makassar</option>
                <option value="Asia/Jakarta">Asia/Jakarta</option>
                <option value="Asia/Singapore">Asia/Singapore</option>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Nama Toko / Cabang</Label>
              <Input value={form.storeName} onChange={(e) => setForm({ ...form, storeName: e.target.value })} placeholder="iKARAL Palu" />
            </div>
            <div>
              <Label>Alamat Toko (WAJIB) *</Label>
              <Input value={form.storeAddress} onChange={(e) => setForm({ ...form, storeAddress: e.target.value })} placeholder="Jl. H. Hayun, Besusu Barat, Palu" />
            </div>
          </div>

          <div>
            <Label>Base Prompt</Label>
            <Textarea rows={3} value={form.basePrompt} onChange={(e) => setForm({ ...form, basePrompt: e.target.value })} />
          </div>
          <div>
            <Label>Aturan</Label>
            <Textarea rows={2} value={form.rules} onChange={(e) => setForm({ ...form, rules: e.target.value })} />
          </div>
          <div>
            <Label>Knowledge (FAQ, profil toko, jam buka, kebijakan garansi)</Label>
            <Textarea rows={4} value={form.knowledge} onChange={(e) => setForm({ ...form, knowledge: e.target.value })} />
          </div>
          <div>
            <Label>Link / Promo Referensi (format: label | url | kirim/lihat — satu per baris)</Label>
            <Textarea rows={3} value={form.referenceLinks} onChange={(e) => setForm({ ...form, referenceLinks: e.target.value })} placeholder={"Promo Agustus | https://... | kirim\nSosmed resmi | https://... | lihat"} />
            <p className="text-xs text-text-muted">"kirim" = agent boleh kirim ke customer · "lihat" = hanya dipelajari agent.</p>
          </div>

          <div className="rounded-lg border border-amber-400/40 bg-amber-400/5 p-3">
            <Label className="text-amber-300">Instruksi TIBA-TIBA (direktif aktif — WAJIB dipatuhi agent)</Label>
            <Textarea rows={3} value={form.liveDirection} onChange={(e) => setForm({ ...form, liveDirection: e.target.value })} placeholder="Contoh: Promo potongan harga 10% sedang berjalan. Tawarkan promo ini ke semua customer yang chat dengan natural." />
            <p className="text-xs text-text-muted">Di-inject ke agent sebagai PRIORITAS #1. Kosongkan kalau tidak ada instruksi aktif. Setiap baris = satu arahan yang WAJIB dipatuhi agent.</p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Nomor WA Terpasang (pisahkan koma)</Label>
              <Input
                value={form.waNumbers}
                onChange={(e) => setForm({ ...form, waNumbers: e.target.value })}
                placeholder="6281234567890, 6289876543210"
                list="wa-list"
              />
              <datalist id="wa-list">
                {devices.map((d) => (
                  <option key={d.id} value={d.number} />
                ))}
              </datalist>
            </div>
            <div>
              <Label>Pengetahuan Produk</Label>
              <Select
                value={form.productScopeMode}
                onChange={(e) =>
                  setForm({ ...form, productScopeMode: e.target.value as FormState["productScopeMode"] })
                }
              >
                <option value="all">Semua produk</option>
                <option value="categories">Kategori tertentu</option>
                <option value="products">Produk tertentu</option>
              </Select>
            </div>
          </div>

          {form.productScopeMode === "categories" && (
            <div>
              <Label>Kategori yang boleh dibahas</Label>
              <div className="flex flex-wrap gap-2">
                {categories.map((c) => {
                  const on = form.productCategories.includes(c);
                  return (
                    <button
                      key={c}
                      onClick={() =>
                        setForm({
                          ...form,
                          productCategories: on
                            ? form.productCategories.filter((x) => x !== c)
                            : [...form.productCategories, c],
                        })
                      }
                      className={`rounded-full border px-3 py-1 text-xs ${
                        on ? "border-primary bg-primary-soft text-primary" : "border-border text-text-muted"
                      }`}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {form.productScopeMode === "products" && (
            <div>
              <Label>Produk yang boleh dibahas</Label>
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-[8px] border border-border p-2">
                {products.map((p) => {
                  const on = form.productIds.includes(p.id);
                  return (
                    <label key={p.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() =>
                          setForm({
                            ...form,
                            productIds: on
                              ? form.productIds.filter((x) => x !== p.id)
                              : [...form.productIds, p.id],
                          })
                        }
                      />
                      <span className="text-text">{p.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <Label>Jadwal Aktif</Label>
            <div className="space-y-2">
              {form.schedule.map((s, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Select
                    value={s.day}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        schedule: form.schedule.map((x, idx) => (idx === i ? { ...x, day: e.target.value } : x)),
                      })
                    }
                    className="w-40"
                  >
                    {Object.entries(DAY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </Select>
                  <Input
                    type="time"
                    value={s.start}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        schedule: form.schedule.map((x, idx) => (idx === i ? { ...x, start: e.target.value } : x)),
                      })
                    }
                    className="w-32"
                  />
                  <span className="text-text-muted">s/d</span>
                  <Input
                    type="time"
                    value={s.end}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        schedule: form.schedule.map((x, idx) => (idx === i ? { ...x, end: e.target.value } : x)),
                      })
                    }
                    className="w-32"
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setForm({ ...form, schedule: form.schedule.filter((_, idx) => idx !== i) })}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setForm({ ...form, schedule: [...form.schedule, { day: "everyday", start: "09:00", end: "21:00" }] })
                }
              >
                <Plus className="h-3.5 w-3.5" /> Tambah jadwal
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Kondisi Eskalasi ke Manusia (satu per baris; tambahkan {">=nominal"} untuk ambang)</Label>
              <Textarea
                rows={4}
                value={form.escalationRules}
                onChange={(e) => setForm({ ...form, escalationRules: e.target.value })}
                placeholder={"keluhan keras\nrefund\nminta bicara manusia\ntransaksi >=1000000"}
              />
            </div>
            <div>
              <Label>Larangan Wajib (satu per baris)</Label>
              <Textarea
                rows={4}
                value={form.prohibitions}
                onChange={(e) => setForm({ ...form, prohibitions: e.target.value })}
                placeholder={"Menyebut harga modal\nMenjanjikan stok tanpa cek database"}
              />
            </div>
          </div>

          <div>
            <Label>Aksi yang Diizinkan</Label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {Object.entries(ALLOWED_ACTION_LABELS).map(([k, label]) => {
                const on = form.allowedActions.includes(k);
                return (
                  <label key={k} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() =>
                        setForm({
                          ...form,
                          allowedActions: on
                            ? form.allowedActions.filter((x) => x !== k)
                            : [...form.allowedActions, k],
                        })
                      }
                    />
                    <span className="text-text">{label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-[8px] border border-border p-3">
            <div>
              <p className="text-sm font-medium text-text">Agent Aktif</p>
              <p className="text-xs text-text-muted">Matikan untuk menghentikan otomasi agent ini.</p>
            </div>
            <Switch checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} />
          </div>

          <div className="rounded-[8px] border border-border p-3">
            <Label>API Key Agent untuk katalog harga &amp; gambar</Label>
            <p className="mb-2 text-xs text-text-muted">
              Key disimpan terenkripsi. GET API hanya menampilkan status, bukan nilai key.
              Setelah membuat key baru, simpan nilainya di sistem agent Anda.
            </p>
            <Select value={form.apiKeyMode} onChange={(e) => setForm({ ...form, apiKeyMode: e.target.value as FormState["apiKeyMode"] })}>
              <option value="keep">Pertahankan key saat ini</option>
              <option value="manual">Masukkan / ganti key manual</option>
              <option value="generate">Buat / ganti key baru</option>
              <option value="clear">Hapus key</option>
            </Select>
            {form.apiKeyMode === "manual" && (
              <Input
                className="mt-2"
                type="password"
                value={form.apiKey}
                onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
                placeholder="Tempel API key dengan awalan ik_..."
                autoComplete="off"
                spellCheck={false}
              />
            )}
          </div>

          <div className="rounded-[8px] border border-border p-3">
            <p className="text-sm font-medium text-text">Hak Akses Data Agent</p>
            <p className="mb-3 text-xs text-text-muted">Semua akses default mati. Agent hanya boleh membaca data yang dicentang.</p>
            <div className="space-y-2">
              {([
                ["catalogMaster", "Master Data Barang", "Nama, SKU, harga jual, stok, dan kategori produk."],
                ["servicePricelist", "Daftar Harga Service", "Harga estimasi service Apple/Android dan statusnya."],
                ["productMedia", "Foto/Gambar Produk", "Foto katalog yang boleh dikirim ke customer."],
              ] as const).map(([key, label, description]) => (
                <label key={key} className="flex items-start gap-2 rounded-md border border-border/70 p-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.dataAccess[key]}
                    onChange={(e) => setForm({ ...form, dataAccess: { ...form.dataAccess, [key]: e.target.checked } })}
                  />
                  <span><span className="font-medium text-text">{label}</span><span className="block text-xs text-text-muted">{description}</span></span>
                </label>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {/* Test chat modal */}
      <Modal
        open={testOpen}
        onClose={() => setTestOpen(false)}
        title={`Tes Chat — ${testAgent?.name ?? ""}`}
        description="Simulasi percakapan untuk menguji agent sebelum aktif."
        footer={
          <>
            <Button variant="ghost" onClick={() => setTestOpen(false)}>
              Tutup
            </Button>
            <Button onClick={sendTest} loading={testing} disabled={!testMsg.trim()}>
              <MessageSquare className="h-4 w-4" /> Kirim
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <Label>Pesan Anda</Label>
            <Textarea rows={2} value={testMsg} onChange={(e) => setTestMsg(e.target.value)} placeholder="Halo, apakah serum ready?" />
          </div>
          {testReply && (
            <div className="rounded-[8px] border border-border bg-surface-2 p-3">
              <p className="mb-1 text-xs font-semibold text-text-muted">Balasan Agent</p>
              <p className="whitespace-pre-wrap text-sm text-text">{testReply}</p>
            </div>
          )}
        </div>
      </Modal>

      {/* Logs modal */}
      <Modal
        open={logsOpen}
        onClose={() => setLogsOpen(false)}
        title={`Log Percakapan — ${logsAgent?.name ?? ""}`}
        size="lg"
      >
        {logsLoading ? (
          <Skeleton className="h-40" />
        ) : logs.length === 0 ? (
          <p className="text-sm text-text-muted">Belum ada log.</p>
        ) : (
          <div className="space-y-2">
            {logs.map((l) => (
              <div key={l.id} className="rounded-[8px] border border-border p-3">
                <div className="mb-1 flex items-center justify-between">
                  <Badge variant={l.direction === "in" ? "default" : "success"}>
                    {l.direction === "in" ? "Masuk" : "Keluar"} · {l.kind}
                  </Badge>
                  <span className="text-xs text-text-muted">{l.createdAt}</span>
                </div>
                <p className="whitespace-pre-wrap text-sm text-text">{l.body}</p>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Performance modal */}
      <Modal
        open={perfOpen}
        onClose={() => setPerfOpen(false)}
        title="Performa AI Agent"
        size="lg"
      >
        {perfLoading ? (
          <Skeleton className="h-40" />
        ) : performance.length === 0 ? (
          <p className="text-sm text-text-muted">Belum ada data performa.</p>
        ) : (
          <div className="space-y-2">
            {performance.map((p) => (
              <div key={p.agentId} className="rounded-[8px] border border-border p-3">
                <p className="text-sm font-semibold text-text">{p.agentName}</p>
                <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-text-soft sm:grid-cols-4">
                  <div>Total chat: <span className="font-semibold text-text">{p.totalChats}</span></div>
                  <div>Auto-reply: <span className="font-semibold text-text">{p.autoReplied}</span></div>
                  <div>Eskalasi: <span className="font-semibold text-text">{p.escalated}</span></div>
                  <div>Konversi order: <span className="font-semibold text-text">{p.convertedOrders}</span></div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}