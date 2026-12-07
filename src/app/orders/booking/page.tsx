"use client";

// 28 Okt 2026 (perintah Kapten): laman BOOKING SERVICE iKiko — kupon booking,
// data customer, sharelok, estimasi, teknisi. READ-ONLY untuk kasir/teknisi.
import { useCallback, useEffect, useState } from "react";
import { Ticket, Search, Eye, Download } from "lucide-react";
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

interface BookingRow {
  id: string;
  code: string;
  agentName: string;
  customerName: string;
  phone: string;
  address: string;
  brand: string;
  model: string;
  complaint: string;
  actualDamage: string;
  conditionNote: string;
  estCost: string;
  estDuration: string;
  technicianName: string;
  status: string;
  source: string;
  distanceM: number;
  hasKupon: boolean;
  kuponSentAt: string | null;
  createdAt: string;
}

const statusMeta: Record<string, { label: string; variant: "success" | "warning" | "danger" | "info" }> = {
  menunggu_data: { label: "Menunggu Data", variant: "warning" },
  menunggu_lokasi: { label: "Menunggu Sharelok", variant: "warning" },
  terverifikasi: { label: "Terverifikasi", variant: "info" },
  diterima: { label: "Unit Diterima", variant: "info" },
  dikerjakan: { label: "Dikerjakan", variant: "info" },
  selesai: { label: "Selesai", variant: "success" },
  batal: { label: "Batal", variant: "danger" },
};

const metaOf = (s: string) =>
  statusMeta[s] ?? { label: s || "-", variant: "info" as const };

export default function BookingServicePage() {
  const [rows, setRows] = useState<BookingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [detail, setDetail] = useState<BookingRow | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (filter !== "all") params.set("status", filter);
    const res = await fetchApi(`/api/service-bookings?${params.toString()}`);
    const data = (await res.json()) as { bookings: BookingRow[] };
    setRows(data.bookings ?? []);
  }, [q, filter]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Booking Service"
        description="Kupon booking service iKiko. Kupon hanya terbit setelah customer mengirim sharelok — lihat data, estimasi, dan teknisi di sini."
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari no. booking, nama, WA, merk…" className="pl-9" />
        </div>
        <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="sm:w-56">
          <option value="all">Semua Status</option>
          <option value="menunggu_data">Menunggu Data</option>
          <option value="menunggu_lokasi">Menunggu Sharelok</option>
          <option value="terverifikasi">Terverifikasi (kupon terbit)</option>
          <option value="diterima">Unit Diterima</option>
          <option value="dikerjakan">Dikerjakan</option>
          <option value="selesai">Selesai</option>
          <option value="batal">Batal</option>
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
          icon={<Ticket className="h-6 w-6" />}
          title="Belum ada booking service"
          description="Booking dari iKiko (WA/IG) muncul di sini setelah customer melengkapi data. Kupon terbit hanya setelah sharelok masuk."
        />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>No. Booking</TH>
              <TH>Pelanggan</TH>
              <TH>Unit</TH>
              <TH>Keluhan</TH>
              <TH>Estimasi</TH>
              <TH>Sumber</TH>
              <TH>Status</TH>
              <TH className="text-right">Aksi</TH>
            </tr>
          </THead>
          <tbody>
            {rows.map((b) => {
              const s = metaOf(b.status);
              return (
                <TR key={b.id}>
                  <TD>
                    <p className="font-medium text-text">{b.code}</p>
                    <p className="text-xs text-text-muted">{b.agentName}</p>
                  </TD>
                  <TD>
                    <p className="text-text">{b.customerName || "-"}</p>
                    <p className="text-xs text-text-muted">{b.phone || "-"}</p>
                    <p className="text-xs text-text-muted">{b.address || "alamat belum lengkap"}</p>
                  </TD>
                  <TD>
                    <p className="text-text">{[b.brand, b.model].filter(Boolean).join(" ") || "-"}</p>
                  </TD>
                  <TD>
                    <p className="max-w-[180px] truncate text-text">{b.complaint || "-"}</p>
                  </TD>
                  <TD>
                    <p className="text-xs text-text">{b.estCost || "menunggu diagnosa"}</p>
                    <p className="text-xs text-text-muted">{b.estDuration || "dicek teknisi"}</p>
                  </TD>
                  <TD>
                    <Badge variant={b.source === "instagram" ? "purple" : "info"}>
                      {b.source === "instagram" ? "📸 Instagram" : "🟢 WhatsApp"}
                    </Badge>
                  </TD>
                  <TD>
                    <Badge variant={s.variant}>{s.label}</Badge>
                  </TD>
                  <TD className="text-right">
                    <div className="flex justify-end gap-1.5">
                      <Button variant="ghost" size="sm" onClick={() => setDetail(b)}>
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      {b.hasKupon && (
                        <a href={`/api/service-bookings/${encodeURIComponent(b.id)}/kupon?format=png`} target="_blank" rel="noreferrer">
                          <Button variant="outline" size="sm">
                            <Download className="h-3.5 w-3.5" /> Kupon
                          </Button>
                        </a>
                      )}
                    </div>
                  </TD>
                </TR>
              );
            })}
          </tbody>
        </Table>
      )}

      <Modal open={!!detail} onClose={() => setDetail(null)} title={detail?.code ?? "Detail Booking"} description={detail ? `Dibuat ${formatDateTime(detail.createdAt)}` : undefined}>
        {detail && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-[8px] border border-border p-3">
                <p className="text-xs text-text-muted">Pelanggan</p>
                <p className="mt-1 text-sm font-medium text-text">{detail.customerName || "-"}</p>
                <p className="text-xs text-text-muted">{detail.phone || "-"}</p>
              </div>
              <div className="rounded-[8px] border border-border p-3">
                <p className="text-xs text-text-muted">Agent</p>
                <p className="mt-1 text-sm font-medium text-text">{detail.agentName}</p>
                <p className="text-xs text-text-muted">Sumber: {detail.source === "instagram" ? "Instagram" : "WhatsApp"}</p>
              </div>
              <div className="rounded-[8px] border border-border p-3">
                <p className="text-xs text-text-muted">Alamat</p>
                <p className="mt-1 text-sm text-text">{detail.address || "-"}</p>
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
                <p className="text-xs text-text-muted">Kerusakan nyata / kondisi diterima</p>
                <p className="mt-1 text-sm text-text">{detail.actualDamage || "dicek saat unit diterima"}</p>
                <p className="text-xs text-text-muted">{detail.conditionNote || ""}</p>
              </div>
              <div className="rounded-[8px] border border-border p-3">
                <p className="text-xs text-text-muted">Estimasi biaya</p>
                <p className="mt-1 text-sm font-semibold text-text">{detail.estCost || "menunggu diagnosa teknisi"}</p>
                <p className="text-xs text-text-muted">{detail.estDuration || "durasi dicek teknisi"}</p>
              </div>
              <div className="rounded-[8px] border border-border p-3">
                <p className="text-xs text-text-muted">Teknisi yang handle</p>
                <p className="mt-1 text-sm text-text">{detail.technicianName || "(belum ditentukan)"}</p>
                <p className="text-xs text-text-muted">Jarak dari store: {formatNumber(detail.distanceM)} m</p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              {detail.hasKupon && (
                <a href={`/api/service-bookings/${encodeURIComponent(detail.id)}/kupon?format=pdf&download=1`}>
                  <Button variant="outline">
                    <Download className="h-4 w-4" /> Unduh Kupon PDF
                  </Button>
                </a>
              )}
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
