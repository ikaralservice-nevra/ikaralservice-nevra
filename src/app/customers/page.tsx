"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Users, Search, Pencil, Phone, Mail, StickyNote, Plus, Eye, Upload,
  History, ShieldCheck, ChevronLeft, ChevronRight, AtSign,
} from "lucide-react";
import { api } from "@/lib/api";
import { ChannelMark } from "@/components/channel-mark";
import { formatRupiah, formatNumber, formatDateTime, timeAgo, initials } from "@/lib/utils";
import {
  Badge, Button, Card, EmptyState, Input, Label, Modal, PageHeader,
  Select, Skeleton, Table, THead, TH, TD, TR,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import type { Customer, Order } from "@/lib/types";

const tagVariant: Record<string, "default" | "info" | "purple" | "success"> = {
  VIP: "purple", Wholesale: "info", Retail: "default",
};
const stageLabel: Record<string, string> = { baru: "Baru", pelanggan: "Pelanggan", loyal: "Loyal" };
const stageVariant: Record<string, "default" | "info" | "purple" | "success"> = {
  baru: "info", pelanggan: "success", loyal: "purple",
};
const consentMeta: Record<Customer["broadcastConsent"], { label: string; variant: "default" | "success" | "danger" }> = {
  unknown: { label: "Belum ada izin", variant: "default" },
  opted_in: { label: "Boleh broadcast", variant: "success" },
  opted_out: { label: "Tidak boleh", variant: "danger" },
};

type CrmNote = { id: string; note: string; author: string; createdAt: string };
type Consent = Customer["broadcastConsent"];
type CustomerForm = {
  name: string; email: string; tag: string; stage: string; address: string;
  city: string; notes: string; broadcastConsent: Consent; broadcastConsentSource: string;
};

function blankCustomerForm(): CustomerForm {
  return {
    name: "", email: "", tag: "", stage: "baru", address: "", city: "", notes: "",
    broadcastConsent: "unknown", broadcastConsentSource: "",
  };
}

function parseContactText(text: string): { name: string; wa: string; email?: string }[] {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return [];
  const parseLine = (line: string) => {
    const cells: string[] = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') { cell += '"'; i++; }
        else quoted = !quoted;
      } else if (!quoted && (ch === "," || ch === "\t" || ch === ";")) {
        cells.push(cell.trim()); cell = "";
      } else cell += ch;
    }
    cells.push(cell.trim());
    return cells;
  };
  const first = parseLine(lines[0]).map((x) => x.toLowerCase());
  const hasHeader = first.some((x) => ["nama", "name", "wa", "whatsapp", "nomor", "phone", "email"].includes(x));
  const data = hasHeader ? lines.slice(1) : lines;
  const header = hasHeader ? first : ["nama", "wa", "email"];
  const indexOf = (names: string[], fallback: number) => {
    const index = header.findIndex((x) => names.includes(x));
    return index >= 0 ? index : fallback;
  };
  const nameIndex = indexOf(["nama", "name"], 0);
  const waIndex = indexOf(["wa", "whatsapp", "nomor", "phone", "telepon"], 1);
  const emailIndex = indexOf(["email", "e-mail"], 2);
  return data.map((line) => {
    const cells = parseLine(line);
    return { name: cells[nameIndex] ?? "", wa: cells[waIndex] ?? "", email: cells[emailIndex] ?? "" };
  });
}

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [cabangs, setCabangs] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [tag, setTag] = useState("");
  const [stage, setStage] = useState("");
  const [cabang, setCabang] = useState("");
  const [consent, setConsent] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [consentCounts, setConsentCounts] = useState({ unknown: 0, optedIn: 0, optedOut: 0 });
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<CustomerForm>(blankCustomerForm());
  const [notes, setNotes] = useState<CrmNote[]>([]);
  const [newNote, setNewNote] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importConsent, setImportConsent] = useState<Consent>("unknown");
  const [importSource, setImportSource] = useState("");
  const [importing, setImporting] = useState(false);
  const [historyCustomer, setHistoryCustomer] = useState<Customer | null>(null);
  const [historyOrders, setHistoryOrders] = useState<Order[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const { toast } = useToast();
  const pageSize = 100;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  const load = useCallback(async () => {
    const res = await api.customers({ q, tag, stage, cabang, consent, page, pageSize });
    setCustomers(res.customers); setTags(res.tags ?? []); setCabangs(res.cabangs ?? []);
    setTotal(res.total ?? 0); setConsentCounts(res.consentCounts ?? { unknown: 0, optedIn: 0, optedOut: 0 });
  }, [q, tag, stage, cabang, consent, page]);

  useEffect(() => { load().finally(() => setLoading(false)); }, [load]);

  const setFilter = (setter: (value: string) => void, value: string) => { setPage(1); setter(value); };

  const openEdit = (customer: Customer) => {
    setEditing(customer);
    setForm({
      name: customer.name, email: customer.email ?? "", tag: customer.tag ?? "",
      stage: customer.stage || "baru", address: customer.address ?? "", city: customer.city ?? "",
      notes: customer.notes ?? "", broadcastConsent: customer.broadcastConsent,
      broadcastConsentSource: customer.broadcastConsentSource ?? "",
    });
    setNotes([]); setNewNote("");
    api.customerNotes(customer.id).then((result) => setNotes(result.notes ?? [])).catch(() => {});
  };

  const save = async () => {
    if (!editing || !form.name.trim()) { toast({ title: "Nama pelanggan wajib diisi", variant: "error" }); return; }
    if (form.broadcastConsent === "opted_in" && !form.broadcastConsentSource.trim()) {
      toast({ title: "Sumber izin wajib diisi untuk broadcast", variant: "error" }); return;
    }
    setSaving(true);
    try {
      await api.updateCustomer(editing.id, form);
      toast({ title: "Data pelanggan diperbarui" }); setEditing(null); await load();
    } catch (error) {
      toast({ title: "Gagal memperbarui pelanggan", description: (error as Error).message, variant: "error" });
    } finally { setSaving(false); }
  };

  const addNote = async () => {
    if (!editing || !newNote.trim()) return;
    setSavingNote(true);
    try {
      const result = await api.addCustomerNote(editing.id, newNote.trim());
      setNotes((previous) => [result.note, ...previous]); setNewNote(""); toast({ title: "Catatan tersimpan" });
    } catch { toast({ title: "Gagal menyimpan catatan", variant: "error" }); }
    finally { setSavingNote(false); }
  };

  const openHistory = async (customer: Customer) => {
    setHistoryCustomer(customer); setHistoryOrders([]); setHistoryLoading(true);
    try { setHistoryOrders((await api.customerOrders(customer.id)).orders); }
    catch { toast({ title: "Gagal memuat history transaksi", variant: "error" }); }
    finally { setHistoryLoading(false); }
  };

  const readImportFile = (file?: File) => {
    if (!file) return;
    const reader = new FileReader(); reader.onload = () => setImportText(String(reader.result ?? "")); reader.readAsText(file);
  };

  const importContacts = async () => {
    const contacts = parseContactText(importText);
    if (!contacts.length) { toast({ title: "Masukkan minimal satu kontak", variant: "error" }); return; }
    if (importConsent === "opted_in" && !importSource.trim()) { toast({ title: "Sumber izin wajib diisi untuk kontak opted-in", variant: "error" }); return; }
    setImporting(true);
    try {
      const result = await api.importCustomers({ contacts, consent: importConsent, consentSource: importSource.trim() || "import manual" });
      toast({ title: `${result.imported.toLocaleString("id-ID")} kontak diproses`, description: `${result.created} baru, ${result.updated} diperbarui, ${result.duplicates} duplikat, ${result.invalid} invalid.` });
      setImportOpen(false); setImportText(""); setPage(1); await load();
    } catch (error) { toast({ title: "Import gagal", description: (error as Error).message, variant: "error" }); }
    finally { setImporting(false); }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Customer / CRM" description="Kelola nama dan nomor customer. Kontak tanpa izin tidak akan masuk ke broadcast." actions={<Button onClick={() => setImportOpen(true)}><Upload className="h-4 w-4" /> Import Kontak</Button>} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4"><p className="text-xs text-text-muted">Total customer</p><p className="mt-1 text-xl font-semibold text-text">{formatNumber(total)}</p></Card>
        <Card className="p-4"><p className="flex items-center gap-1.5 text-xs text-text-muted"><ShieldCheck className="h-3.5 w-3.5 text-success" /> Boleh broadcast</p><p className="mt-1 text-xl font-semibold text-success">{formatNumber(consentCounts.optedIn)}</p></Card>
        <Card className="p-4"><p className="text-xs text-text-muted">Belum ada izin</p><p className="mt-1 text-xl font-semibold text-text">{formatNumber(consentCounts.unknown)}</p></Card>
      </div>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" /><Input value={q} onChange={(e) => setFilter(setQ, e.target.value)} placeholder="Cari nama, telepon, atau WA…" className="pl-9" /></div>
        <div className="flex flex-wrap gap-2">
          <Select value={consent} onChange={(e) => setFilter(setConsent, e.target.value)}><option value="">Semua Status Izin</option><option value="opted_in">Boleh broadcast</option><option value="unknown">Belum ada izin</option><option value="opted_out">Tidak boleh</option></Select>
          <Select value={tag} onChange={(e) => setFilter(setTag, e.target.value)}><option value="">Semua Tag</option>{tags.map((item) => <option key={item} value={item}>{item}</option>)}</Select>
          <Select value={stage} onChange={(e) => setFilter(setStage, e.target.value)}><option value="">Semua Stage</option><option value="baru">Baru</option><option value="pelanggan">Pelanggan</option><option value="loyal">Loyal</option></Select>
          <Select value={cabang} onChange={(e) => setFilter(setCabang, e.target.value)}><option value="">Semua Cabang</option>{cabangs.map((item) => <option key={item} value={item}>{item}</option>)}<option value="-tanpa-">Tanpa Cabang</option></Select>
        </div>
      </div>
      {loading ? <div className="space-y-2">{[...Array(6)].map((_, i) => <Skeleton key={i} className="h-16" />)}</div> : customers.length === 0 ? <EmptyState icon={<Users className="h-6 w-6" />} title="Belum ada pelanggan" description="Import daftar kontak atau tunggu customer menghubungi chatbot." action={<Button onClick={() => setImportOpen(true)}><Upload className="h-4 w-4" /> Import Kontak</Button>} /> : <>
        <Table><THead><tr><TH>Pelanggan</TH><TH>Kontak</TH><TH>Nomor WA / Cabang</TH><TH>Izin Broadcast</TH><TH>Stage</TH><TH>Total Belanja</TH><TH>Order</TH><TH className="text-right">Aksi</TH></tr></THead><tbody>
          {customers.map((customer) => { const meta = consentMeta[customer.broadcastConsent]; return <TR key={customer.id}>
            <TD><div className="flex items-center gap-3"><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-bold text-text-soft">{initials(customer.name)}</div><div><p className="font-medium text-text">{customer.name}</p><p className="text-xs text-text-muted">via {customer.source}</p></div></div></TD>
            <TD>{customer.channel === "instagram" ? (<p className="flex items-center gap-1.5 text-text-soft"><ChannelMark channel="instagram" size={14} /> {customer.name}</p>) : (<p className="flex items-center gap-1.5 text-text-soft"><ChannelMark channel="whatsapp" size={14} /> {customer.phone}</p>)}{customer.email && <p className="flex items-center gap-1.5 text-xs text-text-muted"><Mail className="h-3 w-3" /> {customer.email}</p>}</TD>
            <TD>{customer.channel === "instagram" ? (<div className="flex flex-col gap-1"><span className="inline-flex items-center gap-1 text-xs text-text-soft"><ChannelMark channel="instagram" size={14} />Instagram</span>{customer.cabang ? <Badge variant="outline">{customer.cabang}</Badge> : null}</div>) : (<><p className="text-xs text-text-soft">{customer.deviceNumber ? `+${customer.deviceNumber}` : <span className="text-text-muted">—</span>}</p>{customer.cabang ? <Badge variant="outline" className="mt-1">{customer.cabang}</Badge> : <span className="text-xs text-text-muted">{customer.deviceNumber ? "" : "nomor lama"}</span>}</>)}</TD>
            <TD><Badge variant={meta.variant}>{meta.label}</Badge>{customer.broadcastConsentSource && <p className="mt-1 max-w-[150px] truncate text-[10px] text-text-muted" title={customer.broadcastConsentSource}>{customer.broadcastConsentSource}</p>}</TD>
            <TD><Badge variant={stageVariant[customer.stage] ?? "default"}>{stageLabel[customer.stage] ?? customer.stage}</Badge></TD><TD className="font-semibold text-text">{formatRupiah(customer.totalSpent)}</TD><TD className="text-text-soft">{formatNumber(customer.orderCount)}</TD>
            <TD className="text-right"><div className="flex justify-end gap-1"><Button variant="ghost" size="icon" onClick={() => openHistory(customer)} title="Lihat history transaksi" aria-label={`Lihat history transaksi ${customer.name}`}><Eye className="h-3.5 w-3.5" /></Button><Button variant="ghost" size="icon" onClick={() => openEdit(customer)} title="Edit customer" aria-label={`Edit ${customer.name}`}><Pencil className="h-3.5 w-3.5" /></Button></div>{customer.lastActivity && <p className="mt-1 text-[10px] text-text-muted">{timeAgo(customer.lastActivity)}</p>}</TD>
          </TR>; })}
        </tbody></Table>
        <div className="flex items-center justify-between text-xs text-text-muted"><span>Menampilkan {formatNumber((page - 1) * pageSize + 1)}–{formatNumber(Math.min(page * pageSize, total))} dari {formatNumber(total)}</span><div className="flex items-center gap-2"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}><ChevronLeft className="h-3.5 w-3.5" /> Sebelumnya</Button><span>Halaman {page} / {pageCount}</span><Button variant="outline" size="sm" disabled={page >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>Berikutnya <ChevronRight className="h-3.5 w-3.5" /></Button></div></div>
      </>}

      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit Pelanggan (CRM)" description={editing ? `${editing.name} · ${editing.cabang ?? "tanpa cabang"}${editing.deviceNumber ? ` · +${editing.deviceNumber}` : ""}` : ""} footer={<><Button variant="ghost" onClick={() => setEditing(null)}>Batal</Button><Button onClick={save} loading={saving}>Simpan</Button></>} size="lg">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2"><div><Label>Nama</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div><div><Label>Email</Label><Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="opsional" /></div><div><Label>Tag</Label><Select value={form.tag} onChange={(e) => setForm({ ...form, tag: e.target.value })}><option value="">Tanpa Tag</option>{tags.map((item) => <option key={item} value={item}>{item}</option>)}</Select></div><div><Label>Stage</Label><Select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })}><option value="baru">Baru</option><option value="pelanggan">Pelanggan</option><option value="loyal">Loyal</option></Select></div><div><Label>Kota</Label><Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="opsional" /></div><div><Label>Alamat</Label><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="opsional" /></div><div><Label>Status izin broadcast</Label><Select value={form.broadcastConsent} onChange={(e) => setForm({ ...form, broadcastConsent: e.target.value as Consent })}><option value="unknown">Belum ada izin</option><option value="opted_in">Boleh broadcast</option><option value="opted_out">Tidak boleh / berhenti</option></Select></div><div><Label>Sumber izin / pencabutan</Label><Input value={form.broadcastConsentSource} onChange={(e) => setForm({ ...form, broadcastConsentSource: e.target.value })} placeholder="mis. form toko, chat 02-09-2026" /></div><div className="sm:col-span-2"><Label>Catatan internal</Label><textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} className="w-full resize-none rounded-[8px] border border-border bg-surface px-3 py-2.5 text-sm text-text placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30" /></div></div>
        <div className="mt-5 border-t border-border-soft pt-4"><p className="mb-2 flex items-center gap-1.5 text-sm font-medium text-text"><StickyNote className="h-4 w-4 text-text-muted" /> Catatan Timeline</p><div className="flex gap-2"><Input value={newNote} onChange={(e) => setNewNote(e.target.value)} placeholder="Tambah catatan follow-up…" onKeyDown={(e) => { if (e.key === "Enter") addNote(); }} /><Button onClick={addNote} loading={savingNote}><Plus className="h-4 w-4" /></Button></div><div className="mt-3 max-h-48 space-y-2 overflow-y-auto">{notes.length === 0 ? <p className="text-xs text-text-muted">Belum ada catatan.</p> : notes.map((note) => <div key={note.id} className="rounded-lg bg-surface-2 px-3 py-2"><p className="text-sm text-text">{note.note}</p><p className="mt-0.5 text-[11px] text-text-muted">{note.author ? `${note.author} · ` : ""}{formatDateTime(note.createdAt)}</p></div>)}</div></div>
      </Modal>

      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Import Daftar Kontak" description="Maksimal 20.000 baris per import. Format: nama, nomor WhatsApp, email (email opsional)." footer={<><Button variant="ghost" onClick={() => setImportOpen(false)}>Batal</Button><Button onClick={importContacts} loading={importing}><Upload className="h-4 w-4" /> Proses Import</Button></>} size="lg"><div className="space-y-4"><div className="rounded-lg border border-info/30 bg-info/10 p-3 text-xs text-text-soft">Kontak baru berstatus <b>Belum ada izin</b>. Pilih “Boleh broadcast” hanya jika memiliki bukti izin yang sah dari customer.</div><div><Label>Pilih file CSV/TSV (opsional)</Label><Input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" onChange={(e) => { const file = e.target.files?.[0]; if (file) { const reader = new FileReader(); reader.onload = () => setImportText(String(reader.result ?? "")); reader.readAsText(file); } }} /></div><div><Label>Atau tempel data kontak</Label><textarea value={importText} onChange={(e) => setImportText(e.target.value)} rows={10} placeholder={'nama,nomor,email\nBudi,081234567890,budi@email.com\nSari,628123456789,'} className="w-full resize-y rounded-[8px] border border-border bg-surface px-3 py-2.5 font-mono text-xs text-text placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30" /><p className="mt-1 text-[11px] text-text-muted">Bisa memakai koma, titik koma, atau tab. Header didukung.</p></div><div className="grid grid-cols-1 gap-4 sm:grid-cols-2"><div><Label>Status izin data ini</Label><Select value={importConsent} onChange={(e) => setImportConsent(e.target.value as Consent)}><option value="unknown">Belum ada izin (aman)</option><option value="opted_in">Boleh broadcast</option><option value="opted_out">Tidak boleh / berhenti</option></Select></div><div><Label>Sumber izin</Label><Input value={importSource} onChange={(e) => setImportSource(e.target.value)} placeholder="wajib jika opted-in" /></div></div></div></Modal>

      <Modal open={!!historyCustomer} onClose={() => setHistoryCustomer(null)} title={`History Transaksi · ${historyCustomer?.name ?? ""}`} description={historyCustomer ? `${historyCustomer.phone} · ${historyCustomer.orderCount} order · ${formatRupiah(historyCustomer.totalSpent)}` : ""} footer={<Button variant="ghost" onClick={() => setHistoryCustomer(null)}>Tutup</Button>} size="lg">{historyLoading ? <div className="space-y-2"><Skeleton className="h-20" /><Skeleton className="h-20" /></div> : historyOrders.length === 0 ? <EmptyState icon={<History className="h-6 w-6" />} title="Belum ada transaksi" description="Riwayat order customer akan tampil di sini." /> : <div className="space-y-3">{historyOrders.map((order) => <Card key={order.id} className="p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-text">{order.code}</p><p className="mt-0.5 text-xs text-text-muted">{formatDateTime(order.createdAt)} · {order.status}</p></div><p className="font-semibold text-text">{formatRupiah(order.total)}</p></div><div className="mt-3 space-y-1 border-t border-border-soft pt-2">{order.items.map((item) => <div key={`${order.id}-${item.productId}`} className="flex justify-between text-xs text-text-soft"><span>{item.productName} × {item.qty}</span><span>{formatRupiah(item.price * item.qty)}</span></div>)}</div></Card>)}</div>}</Modal>
    </div>
  );
}