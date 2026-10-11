"use client";

import { useCallback, useEffect, useState } from "react";
import { Search, Eye, FileText, Download, Receipt } from "lucide-react";
import { api } from "@/lib/api";
import { formatRupiah, formatDateTime } from "@/lib/utils";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  Skeleton,
  Table,
  THead,
  TH,
  TD,
  TR,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import type { Order, OrderStatus } from "@/lib/types";

// 11 Okt 2026 (perintah Kapten): halaman Penjualan — kupon yang sudah bertransaksi
// hilang dari laman Orderan dan masuk ke halaman ini sebagai omset.
const statusMeta: Record<string, { label: string; variant: "success" | "warning" | "danger" | "info" }> = {
  paid: { label: "Lunas", variant: "success" },
  shipped: { label: "Dikirim", variant: "info" },
  completed: { label: "Selesai", variant: "success" },
};
function metaOf(status: OrderStatus) {
  return statusMeta[status] ?? { label: String(status), variant: "info" as const };
}

export default function SalesPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<Order | null>(null);
  const [updating, setUpdating] = useState(false);
  const { toast } = useToast();
  const [me, setMe] = useState<{ role: string } | null>(null);
  const isAgent = me?.role === "agent";

  const load = useCallback(async () => {
    const params: { q?: string; scope?: string } = { scope: "transacted" };
    if (q) params.q = q;
    const res = await api.orders(params);
    setOrders(res.orders);
  }, [q]);

  useEffect(() => {
    load().finally(() => setLoading(false));
    api.authMe().then((r) => setMe(r.user)).catch(() => {});
  }, [load]);

  const changeStatus = async (o: Order, status: OrderStatus) => {
    setUpdating(true);
    try {
      await api.updateOrderStatus(o.id, status);
      toast({ title: `Order ${o.code} menjadi ${metaOf(status).label}` });
      await load();
      if (detail?.id === o.id) setDetail({ ...o, status });
    } catch {
      toast({ title: "Gagal mengubah status order", variant: "error" });
    } finally {
      setUpdating(false);
    }
  };

  const omset = orders.reduce((s, o) => s + Number(o.total || 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Penjualan / Transaksi"
        description="Order yang sudah dibayar (masuk omset). Kupon order pindah ke sini setelah kurir menjemput & pembayaran diterima."
      />

      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <div className="rounded-[10px] border border-border p-4">
          <p className="text-xs text-text-muted">Transaksi</p>
          <p className="mt-1 text-xl font-bold text-text">{orders.length}</p>
        </div>
        <div className="rounded-[10px] border border-border p-4">
          <p className="text-xs text-text-muted">Omset (tampil)</p>
          <p className="mt-1 text-xl font-bold text-primary">{formatRupiah(omset)}</p>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari kode order atau pelanggan…" className="pl-9" />
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">
          {[...Array(5)].map((_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          icon={<Receipt className="h-6 w-6" />}
          title="Belum ada transaksi"
          description="Order yang sudah dibayar akan muncul di halaman ini (dicatat sebagai omset)."
        />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Order</TH>
              <TH>Pelanggan</TH>
              <TH>Produk</TH>
              <TH>Total</TH>
              <TH>Status</TH>
              <TH>Dibayar</TH>
              <TH className="text-right">Aksi</TH>
            </tr>
          </THead>
          <tbody>
            {orders.map((o) => {
              const s = metaOf(o.status);
              return (
                <TR key={o.id}>
                  <TD>
                    <p className="font-medium text-text">{o.code}</p>
                    <p className="text-xs text-text-muted">{o.paymentMethod.toUpperCase()}</p>
                  </TD>
                  <TD>
                    <p className="text-text">{o.customerName}</p>
                    <p className="text-xs text-text-muted">{o.phone}</p>
                  </TD>
                  <TD>
                    <p className="text-text">
                      {o.items.reduce((acc, i) => acc + i.qty, 0)} item · {o.items[0]?.productName}
                    </p>
                  </TD>
                  <TD className="font-semibold text-text">{formatRupiah(o.total)}</TD>
                  <TD>
                    <Badge variant={s.variant}>{s.label}</Badge>
                  </TD>
                  <TD className="text-xs text-text-muted">{o.paidAt ? formatDateTime(o.paidAt) : "-"}</TD>
                  <TD className="text-right">
                    <div className="flex justify-end gap-1.5">
                      <Button variant="ghost" size="sm" onClick={() => setDetail(o)}>
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      {!isAgent && o.status === "paid" && (
                        <Button variant="ghost" size="sm" disabled={updating} onClick={() => changeStatus(o, "shipped")}>
                          Kirim
                        </Button>
                      )}
                      {!isAgent && o.status === "shipped" && (
                        <Button variant="ghost" size="sm" disabled={updating} onClick={() => changeStatus(o, "completed")}>
                          Selesai
                        </Button>
                      )}
                    </div>
                  </TD>
                </TR>
              );
            })}
          </tbody>
        </Table>
      )}

      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        title={detail?.code ?? "Detail Transaksi"}
        description={detail ? `Dibayar: ${detail.paidAt ? formatDateTime(detail.paidAt) : "-"}` : undefined}
        footer={
          <Button variant="ghost" onClick={() => setDetail(null)}>
            Tutup
          </Button>
        }
      >
        {detail && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-[8px] border border-border p-3">
                <p className="text-xs text-text-muted">Pelanggan</p>
                <p className="mt-1 text-sm font-medium text-text">{detail.customerName}</p>
                <p className="text-xs text-text-muted">{detail.phone}</p>
              </div>
              <div className="rounded-[8px] border border-border p-3">
                <p className="text-xs text-text-muted">Status</p>
                <div className="mt-1">
                  <Badge variant={metaOf(detail.status).variant}>{metaOf(detail.status).label}</Badge>
                </div>
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-text-soft">Item Produk</p>
              <div className="divide-y divide-border rounded-[8px] border border-border">
                {detail.items.map((it, i) => (
                  <div key={i} className="flex items-center justify-between px-3 py-2.5">
                    <div>
                      <p className="text-sm text-text">{it.productName}</p>
                      <p className="text-xs text-text-muted">
                        {it.qty} × {formatRupiah(it.price)}
                      </p>
                    </div>
                    <p className="text-sm font-semibold text-text">{formatRupiah(it.price * it.qty)}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2 rounded-[8px] border border-border p-4">
              <div className="flex justify-between text-sm">
                <span className="text-text-muted">Subtotal</span>
                <span className="text-text">{formatRupiah(detail.subtotal)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-text-muted">Ongkir</span>
                <span className="text-text">{formatRupiah(detail.shipping)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-text-muted">Diskon</span>
                <span className="text-text">-{formatRupiah(detail.discount)}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2 text-base font-bold">
                <span className="text-text">Total</span>
                <span className="text-primary">{formatRupiah(detail.total)}</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <a href={`/api/orders/${encodeURIComponent(detail.id)}/kupon?format=png`} target="_blank" rel="noreferrer">
                <Button variant="outline" size="sm">🎟️ Kupon Order</Button>
              </a>
              <a href={`/api/orders/${encodeURIComponent(detail.id)}/stiker?format=html`} target="_blank" rel="noreferrer">
                <Button variant="outline" size="sm">🖨️ Cetak Stiker</Button>
              </a>
              <a href={`/api/orders/${encodeURIComponent(detail.id)}/nota?format=pdf`} target="_blank" rel="noreferrer">
                <Button variant="outline" size="sm"><FileText className="h-3.5 w-3.5" /> Nota PDF</Button>
              </a>
              <a href={`/api/orders/${encodeURIComponent(detail.id)}/nota?format=pdf`} download={`${detail.code}.pdf`}>
                <Button variant="secondary" size="sm"><Download className="h-3.5 w-3.5" /> Download</Button>
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
