"use client";

// 30 Okt 2026 (perintah Kapten): laman khusus "Orderan Batal".
// Order yang sudah 2 hari tidak dijemput OJOL otomatis pindah ke sini
// (status cancelled, cod_state batal). Admin bisa memulihkan ke laman Order.
import { useCallback, useEffect, useState } from "react";
import { RotateCcw, SearchX } from "lucide-react";
import { api } from "@/lib/api";
import { formatRupiah, formatDateTime } from "@/lib/utils";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  PageHeader,
  Skeleton,
  Table,
  THead,
  TH,
  TD,
  TR,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import type { Order } from "@/lib/types";

export default function OrderBatalPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [restoring, setRestoring] = useState<string | null>(null);
  const { toast } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params: { q?: string; status: string } = { status: "cancelled" };
      if (q) params.q = q;
      const res = await api.orders(params);
      setOrders(res.orders);
    } catch {
      toast({ title: "Gagal memuat order batal", variant: "error" });
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const restore = async (o: Order) => {
    if (!window.confirm(`Pulihkan ${o.code} ke laman Order aktif?`)) return;
    setRestoring(o.id);
    try {
      await api.updateOrderStatus(o.id, "created");
      toast({ title: `${o.code} dipulihkan ke laman Order` });
      load();
    } catch {
      toast({ title: "Gagal memulihkan order", variant: "error" });
    } finally {
      setRestoring(null);
    }
  };

  const filtered = orders.filter(
    (o) =>
      !q ||
      String(o.code).toLowerCase().includes(q.toLowerCase()) ||
      String(o.customerName).toLowerCase().includes(q.toLowerCase())
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Orderan Batal"
        description="Order yang >2 hari tidak dijemput OJOL otomatis pindah ke sini. Admin dapat memulihkan order bila masih mau dilanjut."
      />
      <div className="flex items-center gap-2">
        <Input
          placeholder="Cari kode / pelanggan…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="max-w-sm"
        />
      </div>
      {loading ? (
        <Skeleton className="h-64 w-full" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<SearchX className="h-6 w-6" />}
          title="Tidak ada order batal"
          description="Order yang dibatalkan otomatis (>2 hari tanpa penjemputan OJOL) akan tampil di sini."
        />
      ) : (
        <Table>
          <THead>
            <TR>
              <TH>Kode</TH>
              <TH>Pelanggan</TH>
              <TH>Barang</TH>
              <TH>Total</TH>
              <TH>Dibuat</TH>
              <TH>Dibatalkan</TH>
              <TH>Aksi</TH>
            </TR>
          </THead>
          <tbody>
            {filtered.map((o) => (
              <TR key={o.id}>
                <TD className="font-medium">{o.code}</TD>
                <TD>{o.customerName || "—"}</TD>
                <TD className="max-w-[260px] truncate">
                  {o.items[0]?.productName ?? "—"}
                  {o.items.length > 1 ? ` +${o.items.length - 1} item` : ""}
                </TD>
                <TD>{formatRupiah(o.total)}</TD>
                <TD>{formatDateTime(o.createdAt)}</TD>
                <TD>{o.cancelledAt ? formatDateTime(o.cancelledAt) : "—"}</TD>
                <TD>
                  <div className="flex items-center gap-2">
                    <Badge variant="danger">Batal</Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => restore(o)}
                      disabled={restoring === o.id}
                    >
                      <RotateCcw className="mr-1 h-3.5 w-3.5" />
                      {restoring === o.id ? "Memulihkan…" : "Pulihkan"}
                    </Button>
                  </div>
                </TD>
              </TR>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
