"use client";

// 28 Okt 2026 (perintah Kapten): laman HOME SERVICE — permintaan home service
// (hanya dicatat; iKiko tidak pernah menjanjikan jadwal/harga).
// READ-ONLY untuk kasir/teknisi; pengisian teknisi/status oleh owner/admin.
import { useCallback, useEffect, useState } from "react";
import { Car, Search, Eye } from "lucide-react";
import { fetchApi } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/utils";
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

interface HomeRow {
  id: string;
  code: string;
  agentName: string;
  customerName: string;
  phone: string;
  address: string;
  brand: string;
  model: string;
  complaint: string;
  conditionNote: string;
  technicianName: string;
  status: string;
  distanceM: number;
  createdAt: string;
}

const statusMeta: Record<string, { label: string; variant: "success" | "warning" | "danger" | "info" }> = {
  baru: { label: "Baru", variant: "warning" },
  dikonfirmasi: { label: "Dikonfirmasi Teknisi", variant: "info" },
  dijadwalkan: { label: "Dijadwalkan", variant: "info" },
  selesai: { label: "Selesai", variant: "success" },
  ditolak: { label: "Ditolak", variant: "danger" },
};

export default function HomeServicePage() {
  const [rows, setRows] = useState<HomeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [detail, setDetail] = useState<HomeRow | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    const res = await fetchApi(`/api/home-service?${params.toString()}`);
    const data = (await res.json()) as { homeService: HomeRow[] };
    let list = data.homeService ?? [];
    if (filter !== "all") list = list.filter((h) => h.status === filter);
    setRows(list);
  }, [q, filter]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Home Service"
        description="Permintaan home service — hanya kerusakan ringan, ganti part interface (LCD/touchscreen/front glass), dan software. Semua menunggu konfirmasi teknisi."
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari kode, nama, alamat…" className="pl-9" />
        </div>
        <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="sm:w-52">
          <option value="all">Semua Status</option>
          <option value="baru">Baru</option>
          <option value="dikonfirmasi">Dikonfirmasi Teknisi</option>
          <option value="dijadwalkan">Dijadwalkan</option>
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
          icon={<Car className="h-6 w-6" />}
          title="Belum ada permintaan home service"
          description="Permintaan yang masuk ke iKiko (ditanya oleh customer) dicatat di sini untuk konfirmasi teknisi."
        />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>No.</TH>
              <TH>Agent</TH>
              <TH>Customer</TH>
              <TH>Alamat</TH>
              <TH>Unit & Keluhan</TH>
              <TH>Teknisi</TH>
              <TH>Status</TH>
              <TH className="text-right">Aksi</TH>
            </tr>
          </THead>
          <tbody>
            {rows.map((h) => {
              const s = statusMeta[h.status] ?? statusMeta.baru;
              return (
                <TR key={h.id}>
                  <TD>
                    <p className="font-medium text-text">{h.code}</p>
                    <p className="text-xs text-text-muted">{formatDateTime(h.createdAt)}</p>
                  </TD>
                  <TD>{h.agentName || "iKiko"}</TD>
                  <TD>
                    <p className="text-text">{h.customerName}</p>
                    <p className="text-xs text-text-muted">{h.phone}</p>
                  </TD>
                  <TD>
                    <p className="max-w-[180px] truncate text-text">{h.address || "-"}</p>
                    <p className="text-xs text-text-muted">{formatNumber(h.distanceM)} m dari store</p>
                  </TD>
                  <TD>
                    <p className="text-text">{[h.brand, h.model].filter(Boolean).join(" ") || "-"}</p>
                    <p className="max-w-[160px] truncate text-xs text-text-muted">{h.complaint || "-"}</p>
                  </TD>
                  <TD>{h.technicianName || "(belum)"}</TD>
                  <TD>
                    <Badge variant={s.variant}>{s.label}</Badge>
                  </TD>
                  <TD className="text-right">
                    <Button variant="ghost" size="sm" onClick={() => setDetail(h)}>
                      <Eye className="h-3.5 w-3.5" />
                    </Button>
                  </TD>
                </TR>
              );
            })}
          </tbody>
        </Table>
      )}

      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail?.code ?? "Detail Home Service"}>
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
                <p className="text-xs text-text-muted">Alamat</p>
                <p className="mt-1 text-sm text-text">{detail.address || "-"}</p>
                <p className="text-xs text-text-muted">Jarak: {formatNumber(detail.distanceM)} m</p>
              </div>
              <div className="rounded-[8px] border border-border p-3">
                <p className="text-xs text-text-muted">Unit</p>
                <p className="mt-1 text-sm text-text">{[detail.brand, detail.model].filter(Boolean).join(" ") || "-"}</p>
              </div>
              <div className="rounded-[8px] border border-border p-3">
                <p className="text-xs text-text-muted">Keluhan singkat</p>
                <p className="mt-1 text-sm text-text">{detail.complaint || "-"}</p>
              </div>
              <div className="rounded-[8px] border border-border p-3">
                <p className="text-xs text-text-muted">Kondisi saat diterima</p>
                <p className="mt-1 text-sm text-text">{detail.conditionNote || "dicek saat kunjungan"}</p>
              </div>
              <div className="rounded-[8px] border border-border p-3">
                <p className="text-xs text-text-muted">Teknisi yang handle</p>
                <p className="mt-1 text-sm text-text">{detail.technicianName || "(belum ditentukan)"}</p>
              </div>
            </div>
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
