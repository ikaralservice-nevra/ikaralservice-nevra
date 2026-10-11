"use client";

import { useCallback, useEffect, useState } from "react";
import { ShoppingCart, Search, Eye, CheckCircle2, XCircle, FileText, Download } from "lucide-react";
import { api, fetchApi } from "@/lib/api";
import { formatRupiah, formatDateTime, formatNumber } from "@/lib/utils";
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
import { useToast } from "@/components/toast";
import type { Order, OrderStatus } from "@/lib/types";

const statusMeta: Record<OrderStatus, { label: string; variant: "success" | "warning" | "danger" | "info" }> = {
  created: { label: "Baru", variant: "warning" },
  pending_payment: { label: "Menunggu Bayar", variant: "info" },
  paid: { label: "Lunas (Transaksi)", variant: "success" },
  shipped: { label: "Dikirim", variant: "info" },
  completed: { label: "Selesai", variant: "success" },
  cancelled: { label: "Batal", variant: "danger" },
  refunded: { label: "Refund", variant: "danger" },
  expired: { label: "Kedaluwarsa", variant: "danger" },
};

// Defensive: unknown status (e.g. data lama) falls back to "Baru" instead of crashing.
function metaOf(status: OrderStatus) {
  return statusMeta[status] ?? statusMeta.created;
}

export default function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<Order | null>(null);
  const [updating, setUpdating] = useState(false);
  const { toast } = useToast();
  // 08 Sep 2026: human agent (role "agent") hanya boleh LIHAT orders — semua tombol aksi disembunyikan.
  const [me, setMe] = useState<{ role: string } | null>(null);

  const load = useCallback(async () => {
    const params: { q?: string; status?: string; scope?: string } = { scope: "active" };
    if (q) params.q = q;
    if (filter !== "all") params.status = filter;
    const res = await api.orders(params);
    setOrders(res.orders);
  }, [q, filter]);

  useEffect(() => {
    load().finally(() => setLoading(false));
    api.authMe().then((r) => setMe(r.user)).catch(() => {});
  }, [load]);
  const isAgent = me?.role === "agent";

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

  // F3 (23 Agu 2026): pembayaran order — list & kirim link/QRIS ke WA.
  const [payments, setPayments] = useState<
    { id: string; method: string; provider: string; amount: number; qrUrl: string; paymentUrl: string; status: string; createdAt: string }[]
  >([]);
  const [payLoading, setPayLoading] = useState(false);

  const loadPayments = useCallback(async (orderId: string) => {
    try {
      const res = await fetchApi(`/api/payments?orderId=${orderId}`);
      if (res.ok) {
        const data = (await res.json()) as { payments: typeof payments };
        setPayments(data.payments);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const sendPayment = async (o: Order) => {
    setPayLoading(true);
    try {
      const res = await fetchApi("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: o.id, method: "qris" }),
      });
      const data = (await res.json().catch(() => null)) as
        | { sent?: boolean; message?: string; error?: string }
        | null;
      if (!res.ok || !data) {
        toast({ title: "Gagal buat pembayaran", description: data?.error, variant: "error" });
        return;
      }
      toast({
        title: data.sent ? "Pembayaran terkirim ke WA" : "Pembayaran dibuat (WA offline)",
        description: data.message || undefined,
        variant: data.sent ? "success" : "info",
      });
      await loadPayments(o.id);
    } catch {
      toast({ title: "Gagal kirim pembayaran", variant: "error" });
    } finally {
      setPayLoading(false);
    }
  };

  const count = (s: string) =>
    s === "all" ? orders.length : orders.filter((o) => o.status === s).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Orders"
        description="Pesanan aktif (belum transaksi). Order yang sudah dibayar otomatis pindah ke halaman Penjualan sebagai omset."
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari kode order atau pelanggan…" className="pl-9" />
        </div>
        <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="sm:w-48">
          <option value="all">Semua Status (aktif)</option>
          <option value="created">Baru</option>
          <option value="pending_payment">Menunggu Bayar</option>
          <option value="cancelled">Batal</option>
        </Select>
        <a href="/sales" className="shrink-0">
          <Button variant="outline" className="w-full">🛒 Lihat Penjualan →</Button>
        </a>
      </div>

      {loading ? (
        <div className="space-y-2">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          icon={<ShoppingCart className="h-6 w-6" />}
          title="Belum ada order"
          description="Order dari chatbot dan agent muncul di sini. Setelah transaksi selesai, kupon order pindah ke halaman Penjualan."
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
              <TH>Waktu</TH>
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
                  <TD className="text-xs text-text-muted">{formatDateTime(o.createdAt)}</TD>
                  <TD className="text-right">
                    <div className="flex justify-end gap-1.5">
                      <Button variant="ghost" size="sm" onClick={() => setDetail(o)}>
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      {!isAgent && (
                        <>
                          {(o.status === "created" || o.status === "pending_payment") && (
                            <Button variant="outline" size="sm" disabled={updating} onClick={() => changeStatus(o, "paid")}>
                              <CheckCircle2 className="h-3.5 w-3.5 text-success" /> Dibayar
                            </Button>
                          )}
                          {o.status === "paid" && (
                            <Button variant="ghost" size="sm" disabled={updating} onClick={() => changeStatus(o, "shipped")}>
                              <CheckCircle2 className="h-3.5 w-3.5 text-info" /> Kirim
                            </Button>
                          )}
                          {o.status === "shipped" && (
                            <Button variant="ghost" size="sm" disabled={updating} onClick={() => changeStatus(o, "completed")}>
                              <CheckCircle2 className="h-3.5 w-3.5 text-success" /> Selesai
                            </Button>
                          )}
                          {(o.status === "created" || o.status === "pending_payment") && (
                            <Button variant="ghost" size="sm" disabled={updating} onClick={() => changeStatus(o, "cancelled")}>
                              <XCircle className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </>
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
        title={detail?.code ?? "Detail Order"}
        description={detail ? `Dibuat ${formatDateTime(detail.createdAt)}` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDetail(null)}>
              Tutup
            </Button>
            {!isAgent && (detail?.status === "created" || detail?.status === "pending_payment") && (
              <Button variant="outline" onClick={() => detail && sendPayment(detail)} loading={payLoading}>
                💳 Kirim Pembayaran
              </Button>
            )}
            {!isAgent && (detail?.status === "created" || detail?.status === "pending_payment") && (
              <Button onClick={() => detail && changeStatus(detail, "paid")} loading={updating}>
                <CheckCircle2 className="h-4 w-4" /> Tandai Dibayar
              </Button>
            )}
            {!isAgent && detail?.status === "paid" && (
              <Button onClick={() => detail && changeStatus(detail, "shipped")} loading={updating}>
                Tandai Dikirim
              </Button>
            )}
          </>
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
                  <Badge variant={metaOf(detail.status).variant}>
                    {metaOf(detail.status).label}
                  </Badge>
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
                      <p className="text-xs text-text-muted">{formatNumber(it.qty)} × {formatRupiah(it.price)}</p>
                    </div>
                    <p className="text-sm font-semibold text-text">
                      {formatRupiah(it.price * it.qty)}
                    </p>
                  </div>
                ))}
              </div>

              <div>
                <p className="mb-2 text-xs font-medium text-text-soft">Pembayaran</p>
                {payments.length === 0 ? (
                  <p className="text-xs text-text-muted">
                    Belum ada pembayaran. Klik "💳 Kirim Pembayaran" untuk buat link/QRIS dan kirim ke WA pelanggan.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {payments.map((pay) => (
                      <div key={pay.id} className="rounded-[8px] border border-border p-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-text">
                            {pay.method.toUpperCase()} · {pay.provider}
                          </span>
                          <Badge variant={pay.status === "paid" ? "success" : pay.status === "pending" ? "info" : "default"}>
                            {pay.status}
                          </Badge>
                        </div>
                        <p className="mt-1 text-text-muted">Rp{formatNumber(pay.amount)}</p>
                        {pay.paymentUrl && (
                          <a href={pay.paymentUrl} target="_blank" rel="noreferrer" className="mt-1 block truncate text-primary hover:underline">
                            {pay.paymentUrl}
                          </a>
                        )}
                        {pay.qrUrl && (
                          <p className="mt-1 break-words text-text-soft">{pay.qrUrl}</p>
                        )}
                        <p className="mt-1 text-[10px] text-text-muted">{formatDateTime(pay.createdAt)}</p>
                      </div>
                    ))}
                  </div>
                )}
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

            <div className="rounded-[8px] border border-border p-3">
              <p className="text-xs text-text-muted">Link Pembayaran</p>
              <code className="mt-1 block truncate text-xs text-primary">{detail.paymentUrl}</code>
            </div>

            <div className="flex flex-wrap gap-2">
              <a href={`/api/orders/${encodeURIComponent(detail.id)}/nota?format=pdf`} target="_blank" rel="noreferrer">
                <Button variant="outline" size="sm"><FileText className="h-3.5 w-3.5" /> Buka PDF</Button>
              </a>
              <a href={`/api/orders/${encodeURIComponent(detail.id)}/nota?format=pdf`} download={`${detail.code}.pdf`}>
                <Button variant="secondary" size="sm"><Download className="h-3.5 w-3.5" /> Download PDF</Button>
              </a>
              <a href={`/api/orders/${encodeURIComponent(detail.id)}/kupon?format=png`} target="_blank" rel="noreferrer">
                <Button variant="outline" size="sm">🎟️ Kupon Order</Button>
              </a>
              <a href={`/api/orders/${encodeURIComponent(detail.id)}/stiker?format=html`} target="_blank" rel="noreferrer">
                <Button variant="outline" size="sm">🖨️ Cetak Stiker</Button>
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}