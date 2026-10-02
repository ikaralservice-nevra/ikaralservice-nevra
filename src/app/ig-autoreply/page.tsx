"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Bot, Clock, RefreshCw, Send, Settings2, Trash2 } from "lucide-react";
import { fetchApi } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";
import { useToast } from "@/components/toast";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  PageHeader,
  Skeleton,
  StatCard,
  Table,
  TD,
  Textarea,
  TH,
  THead,
  TR,
} from "@/components/ui";

type Row = {
  id: string;
  conversation_id: string;
  customer: string;
  incoming: string;
  draft: string;
  status: string;
  error: string;
  created_at: string;
  handled_at: string | null;
};



const statusMeta: Record<string, { label: string; variant: "default" | "info" | "success" | "warning" | "purple" | "danger" }> = {
  draft: { label: "Menunggu", variant: "warning" },
  sent: { label: "Terkirim (otomatis)", variant: "success" },
  sent_manual: { label: "Terkirim (manual)", variant: "success" },
  rejected: { label: "Ditolak", variant: "default" },
  skipped_handoff: { label: "Handoff → manusia", variant: "danger" },
  skipped_window: { label: "Lewat window 24 jam", variant: "default" },
  skipped_gap: { label: "Dilewati (jeda)", variant: "default" },
  superseded: { label: "Dilewati (ada pesan baru)", variant: "default" },
  error: { label: "Error", variant: "danger" },
};

export default function IgAutoReplyPage() {
  const { toast } = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string>("");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [isOwner, setIsOwner] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetchApi("/api/ig-autoreply");
      if (!res.ok) throw new Error(`API ${res.status}`);
      const data = (await res.json()) as { stats: Record<string, number>; rows: Row[] };
      setStats(data.stats);
      setRows(data.rows);
    } catch (e) {
      toast({ title: "Gagal memuat data auto-reply", description: (e as Error).message, variant: "error" });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetchApi("/api/auth/me");
        const data = (await res.json()) as { user?: { role?: string } | null };
        setIsOwner((data.user?.role ?? "") === "owner");
      } catch {
        setIsOwner(false);
      }
    })();
  }, []);

  const pending = useMemo(() => rows.filter((r) => r.status === "draft"), [rows]);
  const history = useMemo(() => rows.filter((r) => r.status !== "draft").slice(0, 100), [rows]);
  const sentCount = (stats.sent ?? 0) + (stats.sent_manual ?? 0);
  const skipped = (stats.skipped_window ?? 0) + (stats.skipped_gap ?? 0) + (stats.superseded ?? 0) + (stats.rejected ?? 0);

  async function act(row: Row, action: "send" | "save" | "reject") {
    setBusy(row.id);
    try {
      const res = await fetchApi("/api/ig-autoreply", {
        method: "POST",
        body: JSON.stringify({ id: row.id, action, text: edits[row.id] ?? row.draft }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || `API ${res.status}`);
      toast({
        title: action === "send" ? "Balasan terkirim ke Instagram" : action === "save" ? "Draft disimpan" : "Draft diabaikan",
      });
      await load();
    } catch (e) {
      toast({ title: "Aksi gagal", description: (e as Error).message, variant: "error" });
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Balas DM IG"
        description="Antrean balasan DM Instagram @ikaral_appleservicepalu — periksa, edit, lalu kirim. Pengaturan mesin AI ada di menu Pengaturan Auto-Reply IG (khusus owner)."
        actions={
          <div className="flex items-center gap-2">
            {isOwner && (
              <Link
                href="/ig-autoreply-setup"
                className="inline-flex items-center gap-1.5 rounded-[8px] border border-border px-3 py-1.5 text-xs font-medium text-text-soft transition-colors hover:bg-surface-2 hover:text-text"
              >
                <Settings2 className="h-3.5 w-3.5" /> Pengaturan mesin
              </Link>
            )}
            <Button variant="ghost" size="sm" onClick={() => void load()}>
              <RefreshCw className="h-4 w-4" /> Segarkan
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Menunggu persetujuan" value={String(stats.draft ?? 0)} icon={<Clock className="h-5 w-5" />} />
        <StatCard label="Terkirim" value={String(sentCount)} icon={<Send className="h-5 w-5" />} />
        <StatCard label="Handoff → manusia" value={String(stats.skipped_handoff ?? 0)} icon={<AlertTriangle className="h-5 w-5" />} />
        <StatCard label="Dilewati" value={String(skipped)} icon={<Bot className="h-5 w-5" />} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Menunggu persetujuan ({pending.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <Skeleton className="h-24" />
          ) : pending.length === 0 ? (
            <EmptyState
              icon={<Bot className="h-5 w-5" />}
              title="Tidak ada draft menunggu"
              description="Draft muncul di sini saat ada DM baru yang tidak masuk kategori handoff."
            />
          ) : (
            pending.map((row) => (
              <div key={row.id} className="space-y-3 rounded-[10px] border border-border bg-surface-2/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-text">
                    @{row.customer}
                    <Badge variant="warning">Draft</Badge>
                  </div>
                  <span className="text-xs text-text-muted">{formatDateTime(row.handled_at || row.created_at)}</span>
                </div>
                <div className="rounded-[8px] border border-border bg-surface px-3 py-2 text-sm text-text-soft">
                  <span className="mr-2 text-[10px] font-semibold uppercase tracking-wider text-text-muted">Masuk</span>
                  {row.incoming || "[media]"}
                </div>
                <Textarea
                  rows={3}
                  value={edits[row.id] ?? row.draft}
                  onChange={(e) => setEdits((p) => ({ ...p, [row.id]: e.target.value }))}
                />
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" loading={busy === row.id} onClick={() => void act(row, "send")}>
                    <Send className="h-3.5 w-3.5" /> Kirim ke Instagram
                  </Button>
                  <Button size="sm" variant="outline" disabled={busy === row.id} onClick={() => void act(row, "save")}>
                    Simpan edit
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busy === row.id} onClick={() => void act(row, "reject")}>
                    <Trash2 className="h-3.5 w-3.5" /> Abaikan
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Riwayat</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-5"><Skeleton className="h-24" /></div>
          ) : history.length === 0 ? (
            <div className="p-5">
              <EmptyState icon={<Clock className="h-5 w-5" />} title="Belum ada riwayat" description="Riwayat muncul setelah mesin memproses DM baru." />
            </div>
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH>Waktu</TH>
                  <TH>Pelanggan</TH>
                  <TH>Pesan masuk</TH>
                  <TH>Balasan / alasan</TH>
                  <TH>Status</TH>
                </TR>
              </THead>
              <tbody>
                {history.map((row) => {
                  const meta = statusMeta[row.status] ?? { label: row.status, variant: "default" as const };
                  return (
                    <TR key={row.id}>
                      <TD className="whitespace-nowrap text-xs text-text-muted">{formatDateTime(row.handled_at || row.created_at)}</TD>
                      <TD className="text-xs font-medium">@{row.customer}</TD>
                      <TD className="max-w-[240px] truncate text-xs text-text-soft">{row.incoming || "[media]"}</TD>
                      <TD className="max-w-[320px] truncate text-xs text-text-soft">{row.draft || row.error || "—"}</TD>
                      <TD><Badge variant={meta.variant}>{meta.label}</Badge></TD>
                    </TR>
                  );
                })}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
