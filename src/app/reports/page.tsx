"use client";

import { useCallback, useEffect, useState } from "react";
import {
  TrendingUp,
  Users,
  ShoppingBag,
  CreditCard,
  Package,
  Percent,
  Receipt,
} from "lucide-react";
import { api, fetchApi } from "@/lib/api";
import { formatRupiah, formatNumber } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  PageHeader,
  Select,
  Skeleton,
  StatCard,
} from "@/components/ui";
import { BarChart } from "@/components/chart";
import type { ReportSummary, RevenuePoint } from "@/lib/types";

export default function ReportsPage() {
  const [range, setRange] = useState("30");
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [revenue, setRevenue] = useState<RevenuePoint[]>([]);
  const [loading, setLoading] = useState(true);
  // F4 (23 Agu 2026): laporan sales — funnel, top produk, jam sibuk.
  const [sales, setSales] = useState<{
    funnel: { chats: number; orders: number; paid: number; completed: number; chatToOrder: number; orderToPaid: number; paidToCompleted: number };
    topProducts: { name: string; qty: number; revenue: number }[];
    revenueBySource: { source: string; revenue: number; orders: number }[];
    peakHours: { label: string; revenue: number; orders: number }[];
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.reportSummary(range);
      setSummary(res.summary);
      setRevenue(res.revenue);
      try {
        const salesRes = await fetchApi(`/api/reports/sales?range=${range}`);
        if (salesRes.ok) setSales(await salesRes.json());
      } catch {
        /* laporan sales opsional — jangan blok laman */
      }
    } catch {
      setSummary(null);
      setRevenue([]);
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Laporan"
        description="Analisis performa penjualan dan konversi."
        actions={
          <Select value={range} onChange={(e) => setRange(e.target.value)} className="w-40">
            <option value="7">7 Hari</option>
            <option value="14">14 Hari</option>
            <option value="30">30 Hari</option>
            <option value="90">90 Hari</option>
          </Select>
        }
      />

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Total Pendapatan"
            value={formatRupiah(summary?.totalRevenue ?? 0)}
            icon={<TrendingUp className="h-5 w-5" />}
          />
          <StatCard
            label="Total Orders"
            value={formatNumber(summary?.totalOrders ?? 0)}
            icon={<ShoppingBag className="h-5 w-5" />}
          />
          <StatCard
            label="Rata-rata Order"
            value={formatRupiah(summary?.avgOrderValue ?? 0)}
            icon={<Receipt className="h-5 w-5" />}
          />
          <StatCard
            label="Konversi Paid"
            value={`${summary?.conversionRate ?? 0}%`}
            icon={<Percent className="h-5 w-5" />}
          />
        </div>
      )}

      {sales && (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Funnel Konversi Sales</CardTitle>
              <CardDescription>Chat → Order → Dibayar → Selesai ({range} hari).</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <FunnelStep label="Chat Masuk" value={formatNumber(sales.funnel.chats)} />
                <FunnelStep label="Order Dibuat" value={formatNumber(sales.funnel.orders)} sub={`${sales.funnel.chatToOrder}% dari chat`} />
                <FunnelStep label="Dibayar" value={formatNumber(sales.funnel.paid)} sub={`${sales.funnel.orderToPaid}% dari order`} />
                <FunnelStep label="Selesai" value={formatNumber(sales.funnel.completed)} sub={`${sales.funnel.paidToCompleted}% dari paid`} />
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle>Produk Terlaris</CardTitle>
                <CardDescription>Berdasarkan jumlah terjual.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {sales.topProducts.length === 0 ? (
                  <p className="text-xs text-text-muted">Belum ada penjualan.</p>
                ) : (
                  sales.topProducts.map((p, i) => (
                    <div key={i} className="flex items-center justify-between gap-2 rounded-[8px] border border-border px-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-text">{p.name}</p>
                        <p className="text-xs text-text-muted">{formatNumber(p.qty)} terjual</p>
                      </div>
                      <p className="shrink-0 text-xs font-semibold text-text-soft">{formatRupiah(p.revenue)}</p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Jam Sibuk</CardTitle>
                <CardDescription>Jumlah order per jam (WITA).</CardDescription>
              </CardHeader>
              <CardContent>
                <PeakBars data={sales.peakHours} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Sumber Order</CardTitle>
                <CardDescription>Asal order yang sudah dibayar.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {sales.revenueBySource.length === 0 ? (
                  <p className="text-xs text-text-muted">Belum ada order paid.</p>
                ) : (
                  sales.revenueBySource.map((r, i) => (
                    <div key={i} className="flex items-center justify-between rounded-[8px] border border-border px-3 py-2">
                      <div>
                        <p className="text-sm font-medium text-text">{r.source}</p>
                        <p className="text-xs text-text-muted">{formatNumber(r.orders)} order</p>
                      </div>
                      <p className="text-xs font-semibold text-text-soft">{formatRupiah(r.revenue)}</p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Grafik Pendapatan</CardTitle>
            <CardDescription>Pendapatan dari order berstatus paid dalam {range} hari terakhir.</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-[240px]" /> : <BarChart data={revenue} height={240} />}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Ringkasan</CardTitle>
            <CardDescription>Metrik utama periode ini.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <SummaryRow icon={<CreditCard className="h-4 w-4 text-success" />} label="Order Paid" value={formatNumber(summary?.paidOrders ?? 0)} />
            <SummaryRow icon={<Package className="h-4 w-4 text-primary" />} label="Total Item Terjual" value={formatNumber(summary?.totalItems ?? 0)} />
            <SummaryRow icon={<Users className="h-4 w-4 text-info" />} label="Total Pelanggan" value={formatNumber(summary?.totalCustomers ?? 0)} />
            <SummaryRow icon={<Users className="h-4 w-4 text-purple" />} label="Pelanggan Baru" value={formatNumber(summary?.newCustomers ?? 0)} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function FunnelStep({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-[10px] border border-border bg-surface-2/50 p-3">
      <p className="text-[11px] uppercase tracking-wide text-text-muted">{label}</p>
      <p className="mt-1 text-xl font-bold text-text">{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-primary">{sub}</p>}
    </div>
  );
}

function PeakBars({ data }: { data: { label: string; orders: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.orders));
  return (
    <div className="space-y-1.5">
      {data.length === 0 ? (
        <p className="text-xs text-text-muted">Belum ada data.</p>
      ) : (
        data.map((d) => (
          <div key={d.label} className="flex items-center gap-2">
            <span className="w-11 shrink-0 text-[10px] text-text-muted">{d.label}</span>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-primary/60"
                style={{ width: `${Math.max(4, Math.round((d.orders / max) * 100))}%` }}
              />
            </div>
            <span className="w-6 shrink-0 text-right text-[10px] font-semibold text-text-soft">{d.orders}</span>
          </div>
        ))
      )}
    </div>
  );
}

function SummaryRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between rounded-[8px] border border-border px-3 py-2.5">
      <span className="flex items-center gap-2 text-sm text-text-soft">
        {icon} {label}
      </span>
      <span className="text-sm font-semibold text-text">{value}</span>
    </div>
  );
}