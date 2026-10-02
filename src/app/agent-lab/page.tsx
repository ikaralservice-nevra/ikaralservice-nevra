"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bot,
  BrainCircuit,
  Check,
  FileUp,
  FlaskConical,
  Loader2,
  Plug,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wrench,
} from "lucide-react";
import { fetchApi } from "@/lib/api";
import { ChannelMark } from "@/components/channel-mark";
import { useToast } from "@/components/toast";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Label,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  Switch,
  Table,
  Tabs,
  TD,
  Textarea,
  TH,
  THead,
  ToggleGroup,
  TR,
} from "@/components/ui";

// 29 Sep 2026 (perintah Kapten): "DAPUR AGENT AI" — halaman khusus untuk
// membentuk karakter & kemampuan agent iKiko, mengunggah dokumen (OCR),
// menyambung sumber harga (pos.ikaral.id / service.ikaral.id), dan uji coba.
// Menggantikan kolom daftar-harga berupa textarea di halaman lama (dinilai jelek).
// OWNER ONLY.

type Profile = Record<string, string>;
type KnowledgeMeta = { id: string; name: string; kind: string; mime: string; size: number; active: number; created_at: string; len?: number };
type PriceItem = { id: string; name: string; price: number; category: string; source: string; updated_at: string };
type Machine = { enabled: boolean; mode: string; minGapSec: number; maxPerHour: number; windowHours: number };
type SourceTest = { ok: boolean; source: string; error: string | null; count: number; sample: { name: string; price: number; category: string }[]; categories: string[] };

const ACCESSORY_PRESETS = ["ACC", "ACCESSORIES", "TEMPER GLASS", "ANTI GORES", "AG", "TG", "CASING", "CHARGER", "KABEL DATA"];

export default function AgentLabPage() {
  const { toast } = useToast();
  const router = useRouter();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("identitas");
  const [profile, setProfile] = useState<Profile>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [knowledge, setKnowledge] = useState<KnowledgeMeta[]>([]);
  const [priceItems, setPriceItems] = useState<PriceItem[]>([]);
  const [machine, setMachine] = useState<Machine | null>(null);
  const [logs, setLogs] = useState<{ autoreply: { text: string; modified: string }; bridge: { text: string; modified: string } } | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteName, setNoteName] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [viewDoc, setViewDoc] = useState<KnowledgeMeta | null>(null);
  const [docBody, setDocBody] = useState("");
  const [newItem, setNewItem] = useState({ name: "", price: "", category: "" });
  const [testing, setTesting] = useState<string | null>(null);
  const [sourceResult, setSourceResult] = useState<Record<string, SourceTest | null>>({ pos: null, service: null });
  const [catOptions, setCatOptions] = useState<string[]>([]);
  const [playMsg, setPlayMsg] = useState("Halo kak, berapa harga ganti LCD iPhone 11?");
  const [playBusy, setPlayBusy] = useState(false);
  const [playResult, setPlayResult] = useState<{ reply: string; verdict: string; guard: string | null; handoff: boolean; usedPrices: number; usedKnowledge: number; priceSource: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetchApi("/api/agent-lab");
      if (res.status === 403 || res.status === 401) {
        setAllowed(false);
        router.replace("/");
        return;
      }
      if (!res.ok) throw new Error(`API ${res.status}`);
      const data = (await res.json()) as {
        profile: Profile;
        knowledge: KnowledgeMeta[];
        priceItems: PriceItem[];
        machine: Machine;
        logs: { autoreply: { text: string; modified: string }; bridge: { text: string; modified: string } };
      };
      setProfile(data.profile);
      setKnowledge(data.knowledge);
      setPriceItems(data.priceItems);
      setMachine(data.machine);
      setLogs(data.logs);
      setAllowed(true);
      setDirty(false);
    } catch (e) {
      toast({ title: "Gagal memuat dapur agent", description: (e as Error).message, variant: "error" });
    } finally {
      setLoading(false);
    }
  }, [router, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const set = (k: string, v: string) => {
    setProfile((p) => ({ ...p, [k]: v }));
    setDirty(true);
  };

  const autoPriceCount = useMemo(() => priceItems.filter((i) => i.source !== "manual").length, [priceItems]);

  async function saveProfile() {
    setSaving(true);
    try {
      const res = await fetchApi("/api/agent-lab", {
        method: "PATCH",
        body: JSON.stringify({ ...profile, machine: machine || undefined }),
      });
      if (!res.ok) throw new Error(`API ${res.status}`);
      const data = (await res.json()) as { profile: Profile; machine: Machine };
      setProfile(data.profile);
      setMachine(data.machine);
      setDirty(false);
      toast({ title: "Tersimpan", description: "Karakter & pengaturan agent diperbarui.", variant: "success" });
    } catch (e) {
      toast({ title: "Gagal menyimpan", description: (e as Error).message, variant: "error" });
    } finally {
      setSaving(false);
    }
  }

  async function saveMachine(next: Partial<Machine>) {
    const merged = { ...(machine || { enabled: true, mode: "draft", minGapSec: 300, maxPerHour: 60, windowHours: 24 }), ...next };
    setMachine(merged);
    try {
      const res = await fetchApi("/api/agent-lab", { method: "PATCH", body: JSON.stringify({ machine: merged }) });
      if (!res.ok) throw new Error(`API ${res.status}`);
      const data = (await res.json()) as { machine: Machine };
      setMachine(data.machine);
      toast({
        title: merged.mode === "send" ? "Mode: KIRIM OTOMATIS" : "Mode: Review (draft)",
        description: merged.mode === "send" ? "Agent akan membalas pelanggan otomatis." : "Agent hanya menyiapkan draft untuk ditinjau.",
        variant: merged.mode === "send" ? "info" : "success",
      });
    } catch (e) {
      toast({ title: "Gagal mengubah mesin", description: (e as Error).message, variant: "error" });
    }
  }

  async function uploadFile(file: File) {
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("name", file.name);
      const res = await fetch("/api/agent-lab/knowledge", { method: "POST", body: form, cache: "no-store" });
      const json = (await res.json().catch(() => null)) as { error?: string; chars?: number } | null;
      if (!res.ok) throw new Error(json?.error || `API ${res.status}`);
      toast({ title: "Dokumen dipelajari", description: `${file.name} — ${json?.chars ?? 0} karakter tersimpan.`, variant: "success" });
      await load();
    } catch (e) {
      toast({ title: "Gagal mengunggah", description: (e as Error).message, variant: "error" });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function addNote() {
    if (!noteBody.trim()) return;
    try {
      const res = await fetchApi("/api/agent-lab/knowledge", {
        method: "POST",
        body: JSON.stringify({ name: noteName || "Catatan", content: noteBody }),
      });
      if (!res.ok) throw new Error(`API ${res.status}`);
      setNoteOpen(false);
      setNoteName("");
      setNoteBody("");
      toast({ title: "Catatan tersimpan", variant: "success" });
      await load();
    } catch (e) {
      toast({ title: "Gagal", description: (e as Error).message, variant: "error" });
    }
  }

  async function openDoc(k: KnowledgeMeta) {
    setViewDoc(k);
    setDocBody("memuat…");
    try {
      const res = await fetchApi(`/api/agent-lab/knowledge?id=${encodeURIComponent(k.id)}`);
      const json = (await res.json()) as { item?: { content: string } };
      setDocBody(json.item?.content || "(kosong)");
    } catch {
      setDocBody("(gagal memuat)");
    }
  }

  async function removeDoc(id: string) {
    try {
      const res = await fetchApi(`/api/agent-lab/knowledge?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error(`API ${res.status}`);
      await load();
    } catch (e) {
      toast({ title: "Gagal menghapus", description: (e as Error).message, variant: "error" });
    }
  }

  async function toggleDoc(k: KnowledgeMeta) {
    try {
      await fetchApi("/api/agent-lab/knowledge", { method: "PATCH", body: JSON.stringify({ id: k.id, active: k.active !== 1 }) });
      await load();
    } catch {
      /* abaikan */
    }
  }

  async function addPrice() {
    if (newItem.name.trim().length < 2) {
      toast({ title: "Nama item minimal 2 huruf", variant: "error" });
      return;
    }
    try {
      const res = await fetchApi("/api/agent-lab/price-items", {
        method: "POST",
        body: JSON.stringify({ name: newItem.name, price: Number(newItem.price.replace(/[^0-9]/g, "")) || 0, category: newItem.category }),
      });
      if (!res.ok) throw new Error(`API ${res.status}`);
      const data = (await res.json()) as { items: PriceItem[] };
      setPriceItems(data.items);
      setNewItem({ name: "", price: "", category: "" });
      toast({ title: "Baris ditambahkan", variant: "success" });
    } catch (e) {
      toast({ title: "Gagal", description: (e as Error).message, variant: "error" });
    }
  }

  async function removePrice(id: string) {
    try {
      await fetchApi(`/api/agent-lab/price-items?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const res = await fetchApi("/api/agent-lab/price-items");
      const data = (await res.json()) as { items: PriceItem[] };
      setPriceItems(data.items);
    } catch {
      /* abaikan */
    }
  }

  async function testSource(source: "pos" | "service") {
    setTesting(source);
    setSourceResult((s) => ({ ...s, [source]: null }));
    try {
      const res = await fetchApi("/api/agent-lab/source-test", { method: "POST", body: JSON.stringify({ source }) });
      const json = (await res.json()) as SourceTest;
      setSourceResult((s) => ({ ...s, [source]: json }));
      if (json.ok && json.categories?.length && source === "pos") setCatOptions(json.categories);
    } catch (e) {
      setSourceResult((s) => ({ ...s, [source]: { ok: false, source, error: (e as Error).message, count: 0, sample: [], categories: [] } }));
    } finally {
      setTesting(null);
    }
  }

  async function runPlayground() {
    setPlayBusy(true);
    setPlayResult(null);
    try {
      // simpan profil dulu agar uji memakai pengaturan terbaru
      if (dirty) await saveProfile();
      const res = await fetchApi("/api/agent-lab/test", { method: "POST", body: JSON.stringify({ message: playMsg }) });
      const json = (await res.json()) as { error?: string; reply?: string; verdict?: string; guard?: string | null; handoff?: boolean; usedPrices?: number; usedKnowledge?: number; priceSource?: string };
      if (!res.ok) throw new Error(json.error || `API ${res.status}`);
      setPlayResult({
        reply: json.reply || "",
        verdict: json.verdict || "",
        guard: json.guard ?? null,
        handoff: !!json.handoff,
        usedPrices: json.usedPrices ?? 0,
        usedKnowledge: json.usedKnowledge ?? 0,
        priceSource: json.priceSource || "",
      });
    } catch (e) {
      toast({ title: "Uji coba gagal", description: (e as Error).message, variant: "error" });
    } finally {
      setPlayBusy(false);
    }
  }

  const allowCats = String(profile.source_allow_categories || "");

  function toggleCategory(c: string) {
    const list = allowCats.split(",").map((s) => s.trim()).filter(Boolean);
    const up = c.toUpperCase();
    const next = list.some((x) => x.toUpperCase() === up) ? list.filter((x) => x.toUpperCase() !== up) : [...list, c];
    set("source_allow_categories", next.join(", "));
  }

  if (allowed === false) return null;

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Dapur Agent AI"
        description="Bentuk karakter, ajari pengetahuan (upload dokumen/OCR), sambungkan sumber harga, lalu uji sebelum agent bicara ke pelanggan."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={() => void load()}>
              <RefreshCw className="h-4 w-4" /> Muat ulang
            </Button>
            <Button onClick={() => void saveProfile()} loading={saving} disabled={!dirty}>
              <Check className="h-4 w-4" /> {dirty ? "Simpan perubahan" : "Tersimpan"}
            </Button>
          </div>
        }
      >
        <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-3">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <Bot className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold">{profile.agent_name || "iKiko"}</span>
                    <ChannelMark channel="instagram" size={16} />
                  </div>
                  <div className="text-xs text-text-muted">Agent DM Instagram @ikaral_appleservicepalu</div>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-xs text-text-muted">Mesin balas otomatis</span>
                <Badge variant={machine?.mode === "send" ? "warning" : "info"}>{machine?.mode === "send" ? "Kirim otomatis" : "Review (draft)"}</Badge>
              </div>
              <div className="flex items-center gap-2">
                <Switch checked={!!machine?.enabled} onCheckedChange={(v) => void saveMachine({ enabled: v })} />
                <span className="text-xs text-text-soft">{machine?.enabled ? "Aktif" : "Nonaktif"}</span>
              </div>
              <div className="mt-2 text-[11px] text-text-muted">
                {logs?.autoreply.modified ? `Log mesin: ${new Date(logs.autoreply.modified).toLocaleString("id-ID")}` : "Belum ada log"}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-xs text-text-muted">
                <span>Pengetahuan</span>
                <span className="font-semibold text-text">{knowledge.length} dokumen</span>
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-text-muted">
                <span>Baris harga</span>
                <span className="font-semibold text-text">{priceItems.length}{autoPriceCount ? ` (${autoPriceCount} dari API)` : ""}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </PageHeader>

      <Tabs
        className="mb-4"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "identitas", label: "Identitas" },
          { value: "karakter", label: "Karakter & Aturan" },
          { value: "pengetahuan", label: "Pengetahuan", count: knowledge.length },
          { value: "harga", label: "Sumber Harga", count: priceItems.length },
          { value: "ujicoba", label: "Uji Coba" },
          { value: "mesin", label: "Mesin & Log" },
        ]}
      />

      {tab === "identitas" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Jati diri agent</CardTitle>
              <CardDescription>Nama dan cara agent memperkenalkan diri.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>Nama agent</Label>
                <Input value={profile.agent_name || ""} onChange={(e) => set("agent_name", e.target.value)} placeholder="iKiko" />
              </div>
              <div>
                <Label>Peran / deskripsi singkat</Label>
                <Input value={profile.role || ""} onChange={(e) => set("role", e.target.value)} />
              </div>
              <div>
                <Label>Sapaan pembuka (pakai {"{agent}"} untuk nama)</Label>
                <Input value={profile.greeting || ""} onChange={(e) => set("greeting", e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Gaya bahasa</Label>
                  <Select value={profile.tone || "santai-ramah"} onChange={(e) => set("tone", e.target.value)}>
                    <option value="santai-ramah">Santai &amp; ramah</option>
                    <option value="profesional">Profesional</option>
                    <option value="formal">Formal</option>
                  </Select>
                </div>
                <div>
                  <Label>Panggilan pelanggan</Label>
                  <Select value={profile.customer_call || "Kak"} onChange={(e) => set("customer_call", e.target.value)}>
                    <option value="Kak">Kak</option>
                    <option value="Bapak/Ibu">Bapak/Ibu</option>
                    <option value="Sobat iKaral">Sobat iKaral</option>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Maksimal kalimat</Label>
                  <Input type="number" min={1} max={6} value={profile.max_sentences || "3"} onChange={(e) => set("max_sentences", e.target.value)} />
                </div>
                <div className="flex items-end gap-3 pb-2">
                  <Switch checked={String(profile.use_emoji) === "true"} onCheckedChange={(v) => set("use_emoji", v ? "true" : "false")} />
                  <span className="text-xs text-text-soft">Boleh pakai emoji</span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Fakta toko (anti-halusinasi)</CardTitle>
              <CardDescription>Hanya informasi di sini yang boleh disebut agent soal alamat/outlet/jam.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Textarea rows={7} value={profile.store_facts || ""} onChange={(e) => set("store_facts", e.target.value)} />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Jam buka</Label>
                  <Input value={profile.hours_open || ""} onChange={(e) => set("hours_open", e.target.value)} />
                </div>
                <div>
                  <Label>Jam tutup</Label>
                  <Input value={profile.hours_close || ""} onChange={(e) => set("hours_close", e.target.value)} />
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Switch checked={String(profile.allow_outside_hours) === "true"} onCheckedChange={(v) => set("allow_outside_hours", v ? "true" : "false")} />
                <span className="text-xs text-text-soft">Tetap balas di luar jam buka</span>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "karakter" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Kepribadian agent</CardTitle>
              <CardDescription>Ditulis sebagai arahan langsung ke agent.</CardDescription>
            </CardHeader>
            <CardContent>
              <Textarea rows={5} value={profile.persona || ""} onChange={(e) => set("persona", e.target.value)} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Aturan wajib</CardTitle>
              <CardDescription>Satu aturan per baris. Agent harus menaatinya.</CardDescription>
            </CardHeader>
            <CardContent>
              <Textarea rows={7} value={profile.rules || ""} onChange={(e) => set("rules", e.target.value)} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Larangan</CardTitle>
              <CardDescription>Satu larangan per baris.</CardDescription>
            </CardHeader>
            <CardContent>
              <Textarea rows={7} value={profile.bans || ""} onChange={(e) => set("bans", e.target.value)} />
            </CardContent>
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Kebijakan alih ke manusia (handoff)</CardTitle>
              <CardDescription>Kapan agent berhenti dan menyerahkan ke tim.</CardDescription>
            </CardHeader>
            <CardContent>
              <Textarea rows={3} value={profile.handoff_policy || ""} onChange={(e) => set("handoff_policy", e.target.value)} />
              <div className="mt-3">
                <Label>Kalimat aman saat ragu</Label>
                <Input value={profile.fallback || ""} onChange={(e) => set("fallback", e.target.value)} />
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "pengetahuan" && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Unggah dokumen / gambar</CardTitle>
              <CardDescription>PDF &amp; teks dibaca langsung. Gambar (foto daftar harga, brosur) dibaca pakai OCR model AI.</CardDescription>
            </CardHeader>
            <CardContent>
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) void uploadFile(f);
                }}
                className="flex flex-col items-center justify-center gap-2 rounded-[12px] border-2 border-dashed border-border-strong bg-surface-2/40 p-8 text-center"
              >
                {uploading ? <Loader2 className="h-6 w-6 animate-spin text-primary" /> : <FileUp className="h-6 w-6 text-text-muted" />}
                <div className="text-sm text-text-soft">Tarik file ke sini, atau</div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} loading={uploading}>
                    <Upload className="h-4 w-4" /> Pilih file
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setNoteOpen(true)}>
                    <Plus className="h-4 w-4" /> Tulis catatan
                  </Button>
                </div>
                <div className="text-[11px] text-text-muted">PDF · TXT · MD · CSV · JSON · JPG · PNG · WEBP (maks 12 MB)</div>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.txt,.md,.csv,.json,.log,image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadFile(f);
                  }}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Perpustakaan pengetahuan</CardTitle>
              <CardDescription>{knowledge.length} dokumen dipelajari agent.</CardDescription>
            </CardHeader>
            <CardContent>
              {knowledge.length === 0 ? (
                <EmptyState title="Belum ada dokumen" description="Unggah daftar harga, SOP servis, atau catatan penting untuk diajarkan ke agent." />
              ) : (
                <Table>
                  <THead>
                    <TR>
                      <TH>Dokumen</TH>
                      <TH>Jenis</TH>
                      <TH>Isi</TH>
                      <TH>Aktif</TH>
                      <TH />
                    </TR>
                  </THead>
                  <tbody>
                    {knowledge.map((k) => (
                      <TR key={k.id}>
                        <TD className="font-medium">{k.name}</TD>
                        <TD>
                          <Badge variant={k.kind === "ocr" ? "purple" : "outline"}>{k.kind.toUpperCase()}</Badge>
                        </TD>
                        <TD className="text-xs text-text-muted">{((k.len ?? k.size) || 0).toLocaleString("id-ID")} char</TD>
                        <TD>
                          <Switch checked={k.active === 1} onCheckedChange={() => void toggleDoc(k)} />
                        </TD>
                        <TD>
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="sm" onClick={() => void openDoc(k)}>
                              Lihat
                            </Button>
                            <Button variant="danger" size="sm" onClick={() => void removeDoc(k.id)}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </TD>
                      </TR>
                    ))}
                  </tbody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "harga" && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Sumber harga agent</CardTitle>
              <CardDescription>Pilih dari mana agent mengambil harga. Bisa dicampur (manual + API).</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <ToggleGroup
                value={profile.price_source || "manual"}
                onChange={(v) => set("price_source", v)}
                options={[
                  { value: "manual", label: "Manual" },
                  { value: "pos", label: "pos.ikaral.id" },
                  { value: "service", label: "service.ikaral.id" },
                  { value: "both", label: "Keduanya" },
                ]}
              />
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="rounded-[10px] border border-border p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <Plug className="h-4 w-4 text-primary" />
                    <span className="text-sm font-semibold">pos.ikaral.id (master data barang)</span>
                  </div>
                  <div className="space-y-3">
                    <div>
                      <Label>Alamat server pos (Base URL)</Label>
                      <Input value={profile.source_pos_url || ""} onChange={(e) => set("source_pos_url", e.target.value)} placeholder="https://pos.ikaral.id" />
                    </div>
                    <div>
                      <Label>Kunci API agent (scope: agent.read)</Label>
                      <Input
                        type="password"
                        value={profile.source_pos_key || ""}
                        onChange={(e) => set("source_pos_key", e.target.value)}
                        placeholder="ikpos_…"
                      />
                      <div className="mt-1 text-[11px] text-text-muted">
                        Buat di aplikasi POS → menu “API Key &amp; Integrasi” (owner). Tanpa key, agent memakai endpoint publik (terbatas).
                      </div>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => void testSource("pos")} loading={testing === "pos"}>
                      <Plug className="h-4 w-4" /> Uji Koneksi
                    </Button>
                    {sourceResult.pos && (
                      <div className="rounded-[8px] bg-surface-2 p-3 text-xs">
                        {sourceResult.pos.ok ? (
                          <>
                            <div className="flex items-center gap-2 font-medium text-success">
                              <ShieldCheck className="h-4 w-4" /> Terhubung — {sourceResult.pos.count} item (filter aktif)
                            </div>
                            <div className="mt-2 space-y-0.5 text-text-soft">
                              {sourceResult.pos.sample.slice(0, 4).map((s, i) => (
                                <div key={i} className="flex justify-between gap-3">
                                  <span className="truncate">{s.name}</span>
                                  <span className="whitespace-nowrap">Rp{Number(s.price).toLocaleString("id-ID")}</span>
                                </div>
                              ))}
                            </div>
                            {sourceResult.pos.categories.length > 0 && (
                              <div className="mt-2 text-text-muted">Kategori: {sourceResult.pos.categories.slice(0, 12).join(" · ")}</div>
                            )}
                          </>
                        ) : (
                          <div className="flex items-center gap-2 text-danger">
                            <ShieldAlert className="h-4 w-4" /> {sourceResult.pos.error}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="rounded-[10px] border border-border p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <Wrench className="h-4 w-4 text-primary" />
                    <span className="text-sm font-semibold">service.ikaral.id (harga servis)</span>
                  </div>
                  <div className="space-y-3">
                    <div>
                      <Label>Alamat daftar harga servis</Label>
                      <Input value={profile.source_service_url || ""} onChange={(e) => set("source_service_url", e.target.value)} />
                    </div>
                    <Button variant="outline" size="sm" onClick={() => void testSource("service")} loading={testing === "service"}>
                      <Plug className="h-4 w-4" /> Uji Koneksi
                    </Button>
                    {sourceResult.service && (
                      <div className="rounded-[8px] bg-surface-2 p-3 text-xs">
                        {sourceResult.service.ok ? (
                          <div className="flex items-center gap-2 font-medium text-success">
                            <ShieldCheck className="h-4 w-4" /> Terhubung — {sourceResult.service.count} item
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 text-danger">
                            <ShieldAlert className="h-4 w-4" /> {sourceResult.service.error}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="rounded-[10px] border border-border p-4">
                  <div className="mb-2 text-sm font-semibold">Filter kategori</div>
                  <Label>Kategori yang BOLEH dibaca agent (pisah koma) — lainnya diblokir</Label>
                  <Input value={allowCats} onChange={(e) => set("source_allow_categories", e.target.value)} placeholder="ACC, ACCESSORIES, TEMPER GLASS" />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(catOptions.length ? catOptions.slice(0, 24) : ACCESSORY_PRESETS).map((c) => {
                      const on = allowCats.split(",").map((s) => s.trim().toUpperCase()).includes(c.toUpperCase());
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => toggleCategory(c)}
                          className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${on ? "border-primary bg-primary-soft text-primary" : "border-border text-text-muted hover:text-text"}`}
                        >
                          {c}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <Switch checked={String(profile.source_block_apple_parts) === "true"} onCheckedChange={(v) => set("source_block_apple_parts", v ? "true" : "false")} />
                    <span className="text-xs text-text-soft">Blokir part Apple asli (hanya jual aksesoris)</span>
                  </div>
                </div>
                <div className="rounded-[10px] border border-border p-4">
                  <div className="mb-2 text-sm font-semibold">Batas &amp; cache</div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label>Simpan sementara harga API (menit)</Label>
                      <Input type="number" value={profile.price_cache_minutes || "30"} onChange={(e) => set("price_cache_minutes", e.target.value)} />
                    </div>
                    <div>
                      <Label>Maksimal baris harga dibaca agent</Label>
                      <Input type="number" value={profile.max_prices_in_prompt || "40"} onChange={(e) => set("max_prices_in_prompt", e.target.value)} />
                    </div>
                  </div>
                  <div className="mt-3">
                    <Label>Jumlah dokumen pengetahuan dipakai per balasan</Label>
                    <Input type="number" value={profile.knowledge_top_n || "3"} onChange={(e) => set("knowledge_top_n", e.target.value)} />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Daftar harga manual</CardTitle>
              <CardDescription>Tambahkan satu per satu (rapi, tinggal cari). Ini yang paling diprioritaskan agent.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr_1fr_auto]">
                <Input placeholder="Nama layanan/barang (mis. LCD iPhone 11)" value={newItem.name} onChange={(e) => setNewItem({ ...newItem, name: e.target.value })} />
                <Input placeholder="Harga (Rp)" value={newItem.price} onChange={(e) => setNewItem({ ...newItem, price: e.target.value })} />
                <Input placeholder="Kategori (opsional)" value={newItem.category} onChange={(e) => setNewItem({ ...newItem, category: e.target.value })} />
                <Button onClick={() => void addPrice()}>
                  <Plus className="h-4 w-4" /> Tambah
                </Button>
              </div>
              {priceItems.length === 0 ? (
                <EmptyState title="Belum ada harga" description="Tambahkan baris harga, atau pilih sumber API di atas." />
              ) : (
                <div className="max-h-[420px] overflow-auto rounded-[10px] border border-border">
                  <Table>
                    <THead>
                      <TR>
                        <TH>Nama</TH>
                        <TH>Kategori</TH>
                        <TH>Sumber</TH>
                        <TH className="text-right">Harga</TH>
                        <TH />
                      </TR>
                    </THead>
                    <tbody>
                      {priceItems.map((p) => (
                        <TR key={p.id}>
                          <TD className="font-medium">{p.name}</TD>
                          <TD className="text-xs text-text-muted">{p.category || "—"}</TD>
                          <TD>
                            <Badge variant={p.source === "manual" ? "outline" : "info"}>{p.source === "manual" ? "Manual" : "API"}</Badge>
                          </TD>
                          <TD className="text-right tabular-nums">Rp{Number(p.price).toLocaleString("id-ID")}</TD>
                          <TD>
                            <div className="flex justify-end">
                              <Button variant="danger" size="sm" onClick={() => void removePrice(p.id)}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </TD>
                        </TR>
                      ))}
                    </tbody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "ujicoba" && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>
                <span className="flex items-center gap-2">
                  <FlaskConical className="h-4 w-4" /> Pesan pelanggan
                </span>
              </CardTitle>
              <CardDescription>Uji tanpa mengirim ke siapa pun. Draft nyata tetap masuk antrean “Balas DM IG”.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea rows={5} value={playMsg} onChange={(e) => setPlayMsg(e.target.value)} />
              <div className="flex flex-wrap gap-2">
                {["Halo kak", "Berapa ganti LCD iPhone 11?", "Toko yang di Tadulako buka?", "Bisa nego ga?"].map((s) => (
                  <Button key={s} variant="ghost" size="sm" onClick={() => setPlayMsg(s)}>
                    {s}
                  </Button>
                ))}
              </div>
              <Button onClick={() => void runPlayground()} loading={playBusy}>
                <Sparkles className="h-4 w-4" /> Jalankan uji
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Hasil</CardTitle>
              <CardDescription>Balasan yang akan dikirim + hasil penjaga fakta.</CardDescription>
            </CardHeader>
            <CardContent>
              {!playResult ? (
                <EmptyState title="Belum ada hasil" description="Tekan “Jalankan uji” untuk melihat cara agent menjawab." />
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    {playResult.handoff ? (
                      <Badge variant="warning">
                        <ShieldAlert className="h-3.5 w-3.5" /> {playResult.verdict}
                      </Badge>
                    ) : playResult.guard ? (
                      <Badge variant="danger">
                        <ShieldAlert className="h-3.5 w-3.5" /> {playResult.verdict}
                      </Badge>
                    ) : (
                      <Badge variant="success">
                        <ShieldCheck className="h-3.5 w-3.5" /> {playResult.verdict}
                      </Badge>
                    )}
                    <span className="text-[11px] text-text-muted">
                      harga: {playResult.priceSource} · {playResult.usedPrices} baris · pengetahuan: {playResult.usedKnowledge}
                    </span>
                  </div>
                  <div className="rounded-[10px] border border-border bg-surface-2 p-4 text-sm whitespace-pre-wrap">{playResult.reply || "(kosong)"}</div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "mesin" && machine && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Mesin balas otomatis</CardTitle>
              <CardDescription>Kendali utama. Mode aman = Review (draft).</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm">Mesin aktif</span>
                <Switch checked={machine.enabled} onCheckedChange={(v) => void saveMachine({ enabled: v })} />
              </div>
              <div>
                <Label>Mode</Label>
                <ToggleGroup
                  value={machine.mode}
                  onChange={(v) => void saveMachine({ mode: v })}
                  options={[
                    { value: "draft", label: "Review (draft)" },
                    { value: "send", label: "Kirim otomatis" },
                  ]}
                />
                <div className="mt-2 text-[11px] text-text-muted">
                  “Kirim otomatis” membuat agent membalas sendiri ke pelanggan (tetap dipagari penjaga fakta + handoff). Balik ke “Review” kapan saja.
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label>Jeda antar balas (detik)</Label>
                  <Input type="number" value={machine.minGapSec} onChange={(e) => void saveMachine({ minGapSec: Number(e.target.value) })} />
                </div>
                <div>
                  <Label>Maks per jam</Label>
                  <Input type="number" value={machine.maxPerHour} onChange={(e) => void saveMachine({ maxPerHour: Number(e.target.value) })} />
                </div>
                <div>
                  <Label>Window Meta (jam)</Label>
                  <Input type="number" value={machine.windowHours} onChange={(e) => void saveMachine({ windowHours: Number(e.target.value) })} />
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>
                <span className="flex items-center gap-2">
                  <BrainCircuit className="h-4 w-4" /> Log terakhir
                </span>
              </CardTitle>
              <CardDescription>Cuplikan aktivitas mesin & jembatan data.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <div className="mb-1 text-xs font-medium text-text-soft">Mesin balas otomatis</div>
                <pre className="max-h-40 overflow-auto rounded-[8px] bg-surface-2 p-3 text-[11px] leading-relaxed text-text-soft">{logs?.autoreply.text || "(belum ada log)"}</pre>
              </div>
              <div>
                <div className="mb-1 text-xs font-medium text-text-soft">Jembatan DM IG</div>
                <pre className="max-h-40 overflow-auto rounded-[8px] bg-surface-2 p-3 text-[11px] leading-relaxed text-text-soft">{logs?.bridge.text || "(belum ada log)"}</pre>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <Modal
        open={noteOpen}
        onClose={() => setNoteOpen(false)}
        title="Tulis catatan untuk agent"
        description="Catatan ini ikut dipelajari agent saat menjawab."
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setNoteOpen(false)}>
              Batal
            </Button>
            <Button onClick={() => void addNote()}>Simpan</Button>
          </div>
        }
      >
        <div className="space-y-3">
          <div>
            <Label>Judul</Label>
            <Input value={noteName} onChange={(e) => setNoteName(e.target.value)} placeholder="mis. SOP garansi" />
          </div>
          <Textarea rows={8} value={noteBody} onChange={(e) => setNoteBody(e.target.value)} placeholder="Tulis informasinya di sini…" />
        </div>
      </Modal>

      <Modal open={!!viewDoc} onClose={() => setViewDoc(null)} title={viewDoc?.name || "Dokumen"} size="lg">
        <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-[8px] bg-surface-2 p-3 text-xs text-text-soft">{docBody}</pre>
      </Modal>
    </div>
  );
}
