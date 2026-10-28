"use client";

// 28 Okt 2026 (perintah Kapten): laman KOMPLAIN — service / pembelian aksesoris,
// status proses + status garansi. READ-ONLY untuk kasir/teknisi.
import { useCallback, useEffect, useState } from "react";
import { ClipboardList, Search, Eye } from "lucide-react";
import { fetchApi } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  Table,
  THead,
  TH,
  TD,
  TR,
} from "@/components/ui";

interface ComplaintRow {
  id: string;
  code: string;
  agentName: string;
  customerName: string;
  phone: string;
  kind: string;
  itemName: string;
  complaint: string;
  warrantyStatus: string;
  status: string;
  resolution: string;
  createdAt: string;
}

const statusMeta: Record<string, { label: string; variant: "success" | "warning" | "danger" | "info" }> = {
  baru: { label: "Baru", variant: "warning" },
  diproses: { label: "Diproses", variant: "info" },
  selesai: { label: "Selesai", variant: "success" },
  ditolak: { label: "Ditolak", variant: "danger" },
};

const warrantyMeta: Record<string, string> = {
  garansi: "Masih Garansi",
  habis_garansi: "Habis Masa Garansi",
  tanpa_garansi: "Tanpa Garansi",
  unknown: "Belum Diketahui",
};

export default function KomplainPage() {
  const [rows, setRows] = useState<ComplaintRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [detail, setDetail] = useState<ComplaintRow | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    const res = await fetchApi(`/api/service-complaints?${params.toString()}`);
    const data = (await res.json()) as { complaints: ComplaintRow[] };
    let list = data.complaints ?? [];
    if (filter !== "all") list = list.filter((c) => c.status === filter);
    setRows(list);
  }, [q, filter]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Komplain"
        description="Komplain service & pembelian aksesoris — status proses dan status garansi."
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari kode, nama customer, keluhan…" className="pl-9" />
        </div>
        <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="sm:w-48">
          <option value="all">Semua Status</option>
          <option value="baru">Baru</option>
          <option value="diproses">Diproses</option>
          <option value="selesai">Selesai</option>
          <option value="ditolak">Ditolak</option>
        </Select>
      </div>

      {loading ? (
        <div className="space-y-2">
          {[...Array(5)].map((_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-6 w-6" />}
          title="Belum ada komplain"
          description="Komplain yang dicatat iKiko/admin muncul di sini."
        />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Kode</TH>
              <TH>Agent</TH>
              <TH>Customer</TH>
              <TH>Jenis</TH>
              <TH>Keluhan</TH>
              <TH>Garansi</TH>
              <TH>Status</TH>
              <TH className="text-right">Aksi</TH>
            </tr>
          </THead>
          <tbody>
            {rows.map((c) => {
              const s = statusMeta[c.status] ?? statusMeta.baru;
              return (
                <TR key={c.id}>
                  <TD>
                    <p className="font-medium text-text">{c.code}</p>
                    <p className="text-xs text-text-muted">{formatDateTime(c.createdAt)}</p>
                  </TD>
                  <TD>{c.agentName || "iKiko"}</TD>
                  <TD>
                    <p className="text-text">{c.customerName}</p>
                    <p className="text-xs text-text-muted">{c.phone}</p>
                  </TD>
                  <TD>
                    <Badge variant={c.kind === "accessory" ? "info" : "purple"}>
                      {c.kind === "accessory" ? "Pembelian Aksesoris" : "Service"}
                    </Badge>
                  </TD>
                  <TD>
                    <p className="max-w-[200px] truncate text-text">{c.itemName || c.complaint || "-"}</p>
                  </TD>
                  <TD>{warrantyMeta[c.warrantyStatus] ?? warrantyMeta.unknown}</TD>
                  <TD>
                    <Badge variant={s.variant}>{s.label}</Badge>
                  </TD>
                  <TD className="text-right">
                    <Button variant="ghost" size="sm" onClick={() => setDetail(c)}>
                      <Eye className="h-3.5 w-3.5" />
                    </Button>
                  </TD>
                </TR>
              );
            })}
          </tbody>
        </Table>
      )}

      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail?.code ?? "Detail Komplain"}>
        {detail && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-[8px] border border-border p-3">
                <p className="text-xs text-text-muted">Agent</p>
                <p className="mt-1 text-sm font-medium text-text">{detail.agentName || "iKiko"}</p>
              </div>
              <div className="rounded-[8px] border border-border p-3">
                <p className="text-xs text-text-muted">Customer</p>
                <p className="mt-1 text-sm font-medium text-text">{detail.customerName}</p>
                <p className="text-xs text-text-muted">{detail.phone}</p>
              </div>
              <div className="rounded-[8px] border border-border p-3">
                <p className="text-xs text-text-muted">Jenis komplain</p>
                <p className="mt-1 text-sm text-text">
                  {detail.kind === "accessory" ? "Pembelian Aksesoris" : "Service"}
                </p>
              </div>
              <div className="rounded-[8px] border border-border p-3">
                <p className="text-xs text-text-muted">Status garansi</p>
                <p className="mt-1 text-sm text-text">{warrantyMeta[detail.warrantyStatus] ?? warrantyMeta.unknown}</p>
              </div>
            </div>
            <div className="rounded-[8px] border border-border p-3">
              <p className="text-xs text-text-muted">Keluhan / barang</p>
              <p className="mt-1 text-sm text-text">{detail.itemName || "-"}</p>
              <p className="mt-1 text-sm text-text">{detail.complaint || "-"}</p>
            </div>
            {detail.resolution && (
              <div className="rounded-[8px] border border-border p-3">
                <p className="text-xs text-text-muted">Penyelesaian</p>
                <p className="mt-1 text-sm text-text">{detail.resolution}</p>
              </div>
            )}
            <div className="flex justify-end">
              <Button variant="ghost" onClick={() => setDetail(null)}>
                Tutup
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
