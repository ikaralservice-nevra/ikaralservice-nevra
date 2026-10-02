"use client";

import { useCallback, useEffect, useState } from "react";
import { Send, Plus, Trash2, Megaphone, Clock, Bot, Users, ShieldCheck, Search } from "lucide-react";
import { api } from "@/lib/api";
import { formatNumber, formatDateTime } from "@/lib/utils";
import {
  Badge, Button, Card, EmptyState, Input, Label, Modal, PageHeader,
  Select, Skeleton, Textarea,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import type { Broadcast, Customer, Template } from "@/lib/types";

const statusMeta: Record<Broadcast["status"], { label: string; variant: "success" | "warning" | "info" | "default" | "danger" }> = {
  draft: { label: "Draft", variant: "default" }, scheduled: { label: "Terjadwal", variant: "info" },
  sending: { label: "Mengirim", variant: "warning" }, sent: { label: "Terkirim", variant: "success" },
  failed: { label: "Gagal", variant: "danger" }, paused: { label: "Dijeda (guardrail)", variant: "warning" },
};
const MAX_LENGTH = 500;
type CreateMode = "manual" | "ai";
type AudienceMode = "selected" | "all_opted_in";
type AiAgentOption = { id: string; name: string; active: boolean };

function errorMessage(error: unknown): string {
  const text = String((error as Error)?.message ?? error ?? "");
  const match = text.match(/\{.*\}$/s);
  if (match) {
    try { return String((JSON.parse(match[0]) as { error?: string }).error ?? text); } catch { /* use original */ }
  }
  return text;
}

export default function BroadcastPage() {
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [agents, setAgents] = useState<AiAgentOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [mode, setMode] = useState<CreateMode>("manual");
  const [audienceMode, setAudienceMode] = useState<AudienceMode>("selected");
  const [form, setForm] = useState({ title: "", body: "", context: "", agentId: "", audienceLimit: "" });
  const [audienceSearch, setAudienceSearch] = useState("");
  const [audiencePage, setAudiencePage] = useState(1);
  const [audienceCustomers, setAudienceCustomers] = useState<Customer[]>([]);
  const [audienceTotal, setAudienceTotal] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [audienceLoading, setAudienceLoading] = useState(false);
  const { toast } = useToast();

  const load = useCallback(async () => {
    const [broadcastResult, templateResult, agentResult] = await Promise.all([
      api.broadcasts(), api.templates(), api.aiAgents(),
    ]);
    setBroadcasts(broadcastResult.broadcasts);
    setTemplates(templateResult.templates);
    setAgents(agentResult.agents.map((agent) => ({ id: agent.id, name: agent.name, active: agent.active })));
    if (!form.agentId && agentResult.agents[0]) setForm((current) => ({ ...current, agentId: agentResult.agents[0].id }));
  }, [form.agentId]);

  const loadAudience = useCallback(async () => {
    if (audienceMode !== "selected") return;
    setAudienceLoading(true);
    try {
      const result = await api.customers({ q: audienceSearch, consent: "opted_in", page: audiencePage, pageSize: 100 });
      setAudienceCustomers(result.customers);
      setAudienceTotal(result.total);
    } catch { setAudienceCustomers([]); }
    finally { setAudienceLoading(false); }
  }, [audienceMode, audienceSearch, audiencePage]);

  useEffect(() => { load().finally(() => setLoading(false)); }, [load]);
  useEffect(() => { loadAudience(); }, [loadAudience]);

  const openCreate = () => {
    setMode("manual"); setAudienceMode("selected"); setAudienceSearch(""); setAudiencePage(1);
    setAudienceCustomers([]); setAudienceTotal(0); setSelectedIds([]);
    setForm({ title: "", body: "", context: "", agentId: agents[0]?.id ?? "", audienceLimit: "" });
    setModalOpen(true);
  };

  const create = async () => {
    if (!form.title.trim() || !form.body.trim()) { toast({ title: "Judul dan isi pesan wajib diisi", variant: "error" }); return; }
    if (form.body.length > MAX_LENGTH) { toast({ title: `Isi pesan maksimal ${MAX_LENGTH} karakter`, variant: "error" }); return; }
    if (audienceMode === "selected" && !selectedIds.length) { toast({ title: "Pilih minimal satu kontak yang sudah opted-in", variant: "error" }); return; }
    setSaving(true);
    try {
      await api.createBroadcast({
        title: form.title.trim(), body: form.body.trim(), channel: "whatsapp",
        audienceMode, customerIds: audienceMode === "selected" ? selectedIds : [],
        audienceLimit: form.audienceLimit ? Number(form.audienceLimit) : null,
      });
      toast({ title: "Broadcast draft dibuat", description: "Audience disimpan sebagai snapshot. Review sebelum mengirim." });
      setModalOpen(false); await load();
    } catch (error) { toast({ title: "Gagal membuat broadcast", description: errorMessage(error), variant: "error" }); }
    finally { setSaving(false); }
  };

  const generateDraft = async () => {
    if (!form.agentId || !form.context.trim()) { toast({ title: "Pilih agent dan isi konteks bisnis", variant: "error" }); return; }
    setDrafting(true);
    try {
      const result = await api.generateBroadcastDraft({ agentId: form.agentId, context: form.context });
      setForm((current) => ({ ...current, title: result.title, body: result.body }));
      toast({ title: "Draft dibuat agent", description: "Periksa dan edit hasilnya sebelum disimpan." });
    } catch (error) { toast({ title: "Agent gagal membuat draft", description: errorMessage(error), variant: "error" }); }
    finally { setDrafting(false); }
  };

  const saveAsTemplate = async () => {
    if (!form.title.trim() || !form.body.trim()) { toast({ title: "Judul dan isi pesan wajib diisi", variant: "error" }); return; }
    setSavingTemplate(true);
    try { await api.createTemplate({ name: form.title.trim(), body: form.body.trim(), category: "promo" }); toast({ title: "Tersimpan sebagai template" }); await load(); }
    catch (error) { toast({ title: "Gagal menyimpan template", description: errorMessage(error), variant: "error" }); }
    finally { setSavingTemplate(false); }
  };

  const sendNow = async (broadcast: Broadcast) => {
    if (!confirm(`Mulai kirim "${broadcast.title}" ke ${formatNumber(broadcast.audienceCount)} kontak opted-in?`)) return;
    try { await api.updateBroadcast(broadcast.id, { status: "sent" }); toast({ title: `Broadcast "${broadcast.title}" mulai dikirim` }); await load(); }
    catch (error) { toast({ title: "Gagal mengirim", description: errorMessage(error), variant: "error" }); }
  };

  const remove = async (broadcast: Broadcast) => {
    if (!confirm(`Hapus broadcast "${broadcast.title}"?`)) return;
    try { await api.deleteBroadcast(broadcast.id); toast({ title: "Broadcast dihapus" }); await load(); }
    catch (error) { toast({ title: "Gagal menghapus", description: errorMessage(error), variant: "error" }); }
  };

  const toggleSelected = (id: string) => setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);

  return (
    <div className="space-y-6">
      <PageHeader title="Broadcast" description="Kirim hanya kepada customer yang memiliki izin. Guardrail mengurangi risiko spam, tetapi tidak menjamin akun bebas dari pembatasan WhatsApp." actions={<Button onClick={openCreate}><Plus className="h-4 w-4" /> Buat Broadcast</Button>} />
      <Card className="flex items-start gap-3 border-success/30 bg-success/5 p-4"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" /><div className="text-xs text-text-soft"><p className="font-semibold text-text">Mode aman aktif</p><p className="mt-1">Penerima wajib <b>opted-in</b>, nomor dinormalisasi, duplikat dicegah, cooldown dan batas kirim tetap berjalan. Customer dapat membalas STOP untuk berhenti.</p></div></Card>
      {loading ? <div className="space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24" />)}</div> : broadcasts.length === 0 ? <EmptyState icon={<Megaphone className="h-6 w-6" />} title="Belum ada broadcast" description="Buat kampanye dengan audience yang memiliki izin." action={<Button onClick={openCreate}><Plus className="h-4 w-4" /> Buat Broadcast</Button>} /> : <div className="space-y-3">
        {broadcasts.map((broadcast) => { const meta = statusMeta[broadcast.status]; const progress = broadcast.audienceCount > 0 ? Math.round((broadcast.sentCount / broadcast.audienceCount) * 100) : 0; return <Card key={broadcast.id} className="p-5"><div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><p className="truncate text-sm font-semibold text-text">{broadcast.title}</p><Badge variant={meta.variant}>{meta.label}</Badge></div><p className="mt-1 truncate text-xs text-text-muted">{broadcast.body}</p><div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-text-muted"><span className="flex items-center gap-1"><Send className="h-3 w-3" /> WhatsApp</span><span className="flex items-center gap-1"><Users className="h-3 w-3" /> Audience: {formatNumber(broadcast.audienceCount)}</span>{broadcast.scheduledAt && <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> {formatDateTime(broadcast.scheduledAt)}</span>}</div></div><div className="flex shrink-0 items-center gap-2">{(broadcast.status === "draft" || broadcast.status === "scheduled" || broadcast.status === "paused") && <Button variant="outline" size="sm" onClick={() => sendNow(broadcast)}><Send className="h-3.5 w-3.5" /> {broadcast.status === "paused" ? "Lanjut Kirim" : "Kirim"}</Button>}<Button variant="ghost" size="sm" onClick={() => remove(broadcast)}><Trash2 className="h-3.5 w-3.5" /></Button></div></div>{(broadcast.status === "sent" || broadcast.status === "sending" || broadcast.status === "paused") && <div className="mt-3"><div className="flex justify-between text-[11px] text-text-muted"><span>Terkirim {formatNumber(broadcast.sentCount)}</span><span>{progress}%</span></div><div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} /></div></div>}</Card>; })}
      </div>}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Buat Broadcast" description="Pilih cara membuat pesan lalu tentukan audience secara terpisah." footer={<><Button variant="ghost" onClick={() => setModalOpen(false)}>Batal</Button><Button onClick={create} loading={saving}>Simpan Draft</Button></>} size="lg">
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => setMode("manual")} className={`rounded-lg border p-3 text-left ${mode === "manual" ? "border-primary bg-primary-soft" : "border-border"}`}><div className="flex items-center gap-2 text-sm font-semibold text-text"><PencilIcon /> Manual</div><p className="mt-1 text-xs text-text-muted">Tulis pesan sendiri.</p></button><button type="button" onClick={() => setMode("ai")} className={`rounded-lg border p-3 text-left ${mode === "ai" ? "border-primary bg-primary-soft" : "border-border"}`}><div className="flex items-center gap-2 text-sm font-semibold text-text"><Bot className="h-4 w-4" /> AI Agent</div><p className="mt-1 text-xs text-text-muted">Agent menyusun draft untuk direview.</p></button></div>
          {mode === "ai" && <div className="space-y-3 rounded-lg border border-primary/20 bg-primary-soft/30 p-3"><div><Label>AI Agent</Label><Select value={form.agentId} onChange={(e) => setForm({ ...form, agentId: e.target.value })}><option value="">Pilih agent aktif</option>{agents.filter((agent) => agent.active).map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}</Select></div><div><Label>Perintah/konteks bisnis</Label><Textarea rows={3} value={form.context} onChange={(e) => setForm({ ...form, context: e.target.value })} placeholder="Contoh: promo ganti LCD Samsung A05s, diskon 10% sampai Minggu, target customer lama, nada ramah." /></div><Button variant="outline" onClick={generateDraft} loading={drafting}><Bot className="h-4 w-4" /> Buat Draft dengan Agent</Button></div>}
          <div><Label>Judul Kampanye *</Label><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="cth. Promo Flash Sale" /></div>
          <div><Label>Template (opsional)</Label><Select value="" onChange={(e) => { const template = templates.find((item) => item.id === e.target.value); if (template) setForm((current) => ({ ...current, body: template.body, title: current.title || template.name })); }}><option value="">— Pilih template —</option>{templates.map((template) => <option key={template.id} value={template.id}>{template.name} ({template.usedCount}x dipakai)</option>)}</Select></div>
          <div><Label>Isi Pesan * (maks {MAX_LENGTH} karakter)</Label><Textarea rows={5} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Tulis pesan broadcast pendek…" /><div className="mt-1 flex items-center justify-between text-[11px]"><span className={form.body.length > MAX_LENGTH ? "text-red-500" : "text-text-muted"}>{form.body.length}/{MAX_LENGTH}</span><button type="button" className="text-primary hover:underline" onClick={saveAsTemplate} disabled={savingTemplate}>{savingTemplate ? "Menyimpan…" : "Simpan sebagai Template"}</button></div></div>
          <div className="border-t border-border-soft pt-4"><Label>Audience</Label><div className="mt-2 grid grid-cols-2 gap-2"><button type="button" onClick={() => setAudienceMode("selected")} className={`rounded-lg border p-3 text-left ${audienceMode === "selected" ? "border-primary bg-primary-soft" : "border-border"}`}><p className="text-sm font-semibold text-text">Pilih kontak</p><p className="mt-1 text-xs text-text-muted">{selectedIds.length} dipilih</p></button><button type="button" onClick={() => setAudienceMode("all_opted_in")} className={`rounded-lg border p-3 text-left ${audienceMode === "all_opted_in" ? "border-primary bg-primary-soft" : "border-border"}`}><p className="text-sm font-semibold text-text">Semua opted-in</p><p className="mt-1 text-xs text-text-muted">Diproses server, cocok untuk 20.000 kontak</p></button></div></div>
          {audienceMode === "selected" ? <div className="rounded-lg border border-border p-3"><div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" /><Input className="pl-9" value={audienceSearch} onChange={(e) => { setAudienceSearch(e.target.value); setAudiencePage(1); }} placeholder="Cari kontak opted-in…" /></div><p className="mt-2 text-[11px] text-text-muted">Hanya kontak dengan status “Boleh broadcast” yang tampil.</p>{audienceLoading ? <Skeleton className="mt-3 h-20" /> : <div className="mt-3 max-h-48 space-y-1 overflow-y-auto">{audienceCustomers.length === 0 ? <p className="py-4 text-center text-xs text-text-muted">Tidak ada kontak eligible.</p> : audienceCustomers.map((customer) => <label key={customer.id} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-surface-2"><input type="checkbox" checked={selectedIds.includes(customer.id)} onChange={() => toggleSelected(customer.id)} /><span className="min-w-0 flex-1"><span className="block truncate text-sm text-text">{customer.name}</span><span className="block text-xs text-text-muted">{customer.phone}</span></span><ShieldCheck className="h-4 w-4 text-success" /></label>)}</div>}<div className="mt-2 flex items-center justify-between text-[11px] text-text-muted"><span>{formatNumber(audienceTotal)} eligible</span><div className="flex gap-1"><Button variant="ghost" size="sm" disabled={audiencePage <= 1} onClick={() => setAudiencePage((current) => current - 1)}>‹</Button><Button variant="ghost" size="sm" disabled={audiencePage >= Math.max(1, Math.ceil(audienceTotal / 100))} onClick={() => setAudiencePage((current) => current + 1)}>›</Button></div></div></div> : null}
          <div><Label>Batas jumlah penerima (opsional)</Label><Input type="number" min={1} max={20000} value={form.audienceLimit} onChange={(e) => setForm({ ...form, audienceLimit: e.target.value })} placeholder="Kosongkan untuk semua opted-in" /><p className="mt-1 text-[11px] text-text-muted">Atur batch sendiri. Sistem tetap menerapkan kuota pengiriman dan cooldown.</p></div>
        </div>
      </Modal>
    </div>
  );
}

function PencilIcon() {
  return <span className="text-sm font-bold">✎</span>;
}