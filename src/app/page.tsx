"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Wallet,
  ShoppingCart,
  Users,
  MessageSquare,
  ArrowUpRight,
  Bot,
  Package,
  AlertCircle,
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Flame,
  Hand,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatRupiah, formatRupiahCompact, formatNumber, timeAgo } from "@/lib/utils";
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState, Skeleton, StatCard, PageHeader, Button } from "@/components/ui";
import { BarChart } from "@/components/chart";
import type {
  Agent,
  AgentPerformance,
  AiAgent,
  DashboardOperations,
  DashboardStat,
  Device,
  Order,
  RevenuePoint,
} from "@/lib/types";

const orderBadge: Record<Order["status"], { label: string; variant: "success" | "warning" | "danger" | "info" }> = {
  created: { label: "Baru", variant: "warning" },
  pending_payment: { label: "Menunggu Bayar", variant: "info" },
  paid: { label: "Dibayar", variant: "success" },
  shipped: { label: "Dikirim", variant: "info" },
  completed: { label: "Selesai", variant: "success" },
  cancelled: { label: "Batal", variant: "danger" },
  refunded: { label: "Refund", variant: "danger" },
  expired: { label: "Kedaluwarsa", variant: "danger" },
};

// Defensive: unknown status falls back to "Baru" instead of crashing.
function badgeOf(status: Order["status"]) {
  return orderBadge[status] ?? orderBadge.created;
}

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStat | null>(null);
  const [revenue, setRevenue] = useState<RevenuePoint[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [performance, setPerformance] = useState<AgentPerformance[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [aiAgent, setAiAgent] = useState<AiAgent | null>(null);
  const [operations, setOperations] = useState<DashboardOperations | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    const loadDashboard = async (initial = false) => {
      if (initial && mounted) setLoading(true);
      const results = await Promise.allSettled([
        api.dashboard(),
        api.orders({}),
        api.agentPerformance(),
        api.devices(),
        api.agents(),
        api.aiAgent(),
        api.dashboardOperations(),
      ]);
      if (!mounted) return;

      const [d, o, p, dev, ag, ai, ops] = results;
      if (d.status === "fulfilled") {
        setStats(d.value.stats);
        setRevenue(d.value.revenue);
      }
      if (o.status === "fulfilled") setOrders(o.value.orders.slice(0, 6));
      if (p.status === "fulfilled") setPerformance(p.value.performance);
      if (dev.status === "fulfilled") setDevices(dev.value.devices);
      if (ag.status === "fulfilled") setAgents(ag.value.agents);
      if (ai.status === "fulfilled") setAiAgent(ai.value.agent);
      if (ops.status === "fulfilled") setOperations(ops.value);
      if (initial) setLoading(false);
    };

    void loadDashboard(true);
    const refresh = window.setInterval(() => void loadDashboard(), 30_000);
    return () => {
      mounted = false;
      window.clearInterval(refresh);
    };
  }, []);

  const maxRevenueAgent = performance[0]?.revenue ?? 0;
  const onlineDevices = devices.filter((d) => d.status === "connected").length;
  const onlineAgents = agents.filter((a) => a.status === "online").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Ringkasan performa penjualan dan aktivitas agent kamu hari ini."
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
            label="Pendapatan (30 hari)"
            value={formatRupiah(stats?.revenue ?? 0)}
            delta={stats?.revenueDelta}
            icon={<Wallet className="h-5 w-5" />}
          />
          <StatCard
            label="Orders"
            value={formatNumber(stats?.orders ?? 0)}
            delta={stats?.ordersDelta}
            icon={<ShoppingCart className="h-5 w-5" />}
          />
          <StatCard
            label="Pelanggan Baru"
            value={formatNumber(stats?.customers ?? 0)}
            delta={stats?.customersDelta}
            icon={<Users className="h-5 w-5" />}
          />
          <StatCard
            label="Percakapan Aktif"
            value={formatNumber(stats?.conversations ?? 0)}
            delta={stats?.conversationsDelta}
            icon={<MessageSquare className="h-5 w-5" />}
          />
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>Pendapatan 14 Hari Terakhir</CardTitle>
              <p className="text-xs text-text-muted">Total order yang sudah lunas (paid)</p>
            </div>
            <Badge variant="outline">IDR</Badge>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-[220px]" />
            ) : revenue.reduce((s, r) => s + (r.revenue || 0), 0) === 0 ? (
              <EmptyState
                title="Belum ada pendapatan tercatat"
                description="Grafik akan terisi otomatis setelah ada order berstatus lunas (paid)."
              />
            ) : (
              <BarChart data={revenue} />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Performa Agent</CardTitle>
            <Bot className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent className="space-y-4">
            {loading ? (
              [...Array(3)].map((_, i) => <Skeleton key={i} className="h-9" />)
            ) : performance.length === 0 ? (
              <EmptyState
                title="Belum ada data agent"
                description="Aktifkan Human Agent dan tugaskan percakapan agar performa terukur di sini."
              />
            ) : (
              performance.map((p) => (
                <div key={p.agentId} className="flex items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary">
                    {p.agentName.split(" ").map((s) => s[0]).slice(0, 2).join("")}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-text">{p.agentName}</p>
                    {(p.bookings ?? 0) > 0 && (
                      <p className="text-[10px] text-text-muted">
                        🎟️ {p.bookings} booking service · {p.kupon ?? 0} kupon terbit
                      </p>
                    )}
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                      <div
                        className="h-full rounded-full bg-primary transition-all duration-300"
                        style={{
                          width: `${maxRevenueAgent ? Math.round((p.revenue / maxRevenueAgent) * 100) : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                  <p className="shrink-0 text-xs font-semibold text-text-soft">
                    {(p.bookings ?? 0) > 0 && p.revenue === 0 ? `🎟️ ${p.bookings} booking` : formatRupiahCompact(p.revenue)}
                  </p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-text">Pusat Operasi Pelayanan</h2>
            <p className="text-sm text-text-muted">
              Antrean prioritas, aktivitas AI agent, dan kejadian penting dari data nyata aplikasi.
            </p>
          </div>
          <Link
            href="/inbox"
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:text-primary-hover"
          >
            Buka inbox pelayanan <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24" />)}
          </div>
        ) : operations ? (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatCard
                label="Prioritas pelayanan"
                value={formatNumber(operations.summary.priorityCount)}
                icon={<Flame className="h-5 w-5" />}
              />
              <StatCard
                label="Handoff manusia"
                value={formatNumber(operations.summary.handoffCount)}
                icon={<Hand className="h-5 w-5" />}
              />
              <StatCard
                label="Lead hot"
                value={formatNumber(operations.summary.hotLeadCount)}
                icon={<Flame className="h-5 w-5" />}
              />
              <StatCard
                label="Aktivitas AI (24 jam)"
                value={formatNumber(operations.summary.aiMessages24h)}
                icon={<Activity className="h-5 w-5" />}
              />
            </div>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
              <Card className="xl:col-span-2">
                <CardHeader className="flex-row items-center justify-between">
                  <div>
                    <CardTitle>Antrean Customer Prioritas</CardTitle>
                    <p className="text-xs text-text-muted">Urutan dihitung dari handoff, unread, lead score, dan umur pesan.</p>
                  </div>
                  <Badge variant={operations.summary.priorityCount > 0 ? "danger" : "success"}>
                    {operations.summary.priorityCount} antrean
                  </Badge>
                </CardHeader>
                <CardContent className="p-0">
                  {operations.priorities.length === 0 ? (
                    <div className="p-5">
                      <EmptyState
                        icon={<CheckCircle2 className="h-5 w-5" />}
                        title="Tidak ada antrean prioritas"
                        description="Semua percakapan prioritas sudah tertangani."
                      />
                    </div>
                  ) : (
                    <div className="divide-y divide-border">
                      {operations.priorities.slice(0, 8).map((item) => (
                        <Link
                          key={item.conversationId}
                          href={`/inbox?conversation=${encodeURIComponent(item.conversationId)}`}
                          className="flex items-start gap-3 px-5 py-3 transition-colors hover:bg-surface-2/40"
                        >
                          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-danger/10 text-danger">
                            {item.handoff ? <Hand className="h-4 w-4" /> : <Flame className="h-4 w-4" />}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="truncate text-sm font-semibold text-text">{item.customerName}</p>
                              {item.leadScore >= 70 && <Badge variant="danger">Hot {item.leadScore}</Badge>}
                              {item.handoff && <Badge variant="warning">Handoff</Badge>}
                            </div>
                            <p className="mt-1 truncate text-xs text-text-soft">{item.lastMessage || "(pesan tanpa teks)"}</p>
                            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-text-muted">
                              <span>{item.reasons[0]}</span>
                              {item.assignedAgentName && <span>Agent: {item.assignedAgentName}</span>}
                              {item.deviceName && <span>{item.deviceName}</span>}
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="text-xs font-semibold text-danger">Skor {item.priorityScore}</p>
                            <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-text-muted">
                              <Clock3 className="h-3 w-3" /> {timeAgo(item.lastMessageAt)}
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex-row items-center justify-between">
                  <div>
                    <CardTitle>Aktivitas AI Agent</CardTitle>
                    <p className="text-xs text-text-muted">Ringkasan 24 jam terakhir</p>
                  </div>
                  <Bot className="h-4 w-4 text-primary" />
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-2 gap-2 text-center">
                    <div className="rounded-[8px] border border-border bg-surface-2/50 p-2">
                      <p className="text-lg font-bold text-text">{operations.summary.aiReplies24h}</p>
                      <p className="text-[11px] text-text-muted">Balasan AI</p>
                    </div>
                    <div className="rounded-[8px] border border-border bg-surface-2/50 p-2">
                      <p className="text-lg font-bold text-warning">{operations.summary.aiEscalations24h}</p>
                      <p className="text-[11px] text-text-muted">Eskalasi</p>
                    </div>
                  </div>
                  {operations.agents.length === 0 ? (
                    <EmptyState title="Belum ada aktivitas AI" />
                  ) : (
                    operations.agents.map((agent) => (
                      <div key={agent.agentId} className="rounded-[8px] border border-border p-3">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-medium text-text">{agent.agentName}</p>
                          <Badge variant={agent.active ? "success" : "default"}>{agent.active ? "Aktif" : "Nonaktif"}</Badge>
                        </div>
                        <div className="mt-2 grid grid-cols-3 gap-2 text-[11px] text-text-muted">
                          <span>{agent.totalMessages24h} pesan</span>
                          <span>{agent.autoReplies24h} balasan</span>
                          <span className={agent.failures24h > 0 ? "text-danger" : ""}>{agent.failures24h} gagal</span>
                        </div>
                      </div>
                    ))
                  )}
                  {operations.summary.aiFailures24h > 0 && (
                    <div className="flex items-start gap-2 rounded-[8px] border border-danger/30 bg-danger/5 p-3 text-xs text-danger">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{operations.summary.aiFailures24h} kegagalan AI perlu diperiksa di log.</span>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <div>
                  <CardTitle>Aktivitas Operasional Terbaru</CardTitle>
                  <p className="text-xs text-text-muted">Monitor event dari webhook, AI, login, dan pelayanan.</p>
                </div>
                <Activity className="h-4 w-4 text-text-muted" />
              </CardHeader>
              <CardContent className="p-0">
                {operations.events.length === 0 ? (
                  <div className="p-5"><EmptyState title="Belum ada event 24 jam terakhir" /></div>
                ) : (
                  <div className="divide-y divide-border sm:grid sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                    {operations.events.slice(0, 6).map((event) => (
                      <div key={event.id} className="flex gap-3 border-b border-border p-4 last:border-b-0 sm:nth-[n+3]:border-t">
                        <div className="mt-0.5 h-2 w-2 shrink-0 rounded-full bg-primary" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-text">{event.title || event.type}</p>
                          <p className="mt-1 line-clamp-2 text-xs text-text-soft">{event.detail || "Tidak ada detail"}</p>
                          <p className="mt-1 text-[11px] text-text-muted">{timeAgo(event.createdAt)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        ) : (
          <Card>
            <CardContent className="flex items-center gap-3 p-5 text-sm text-text-muted">
              <AlertTriangle className="h-4 w-4 text-warning" />
              Data pusat operasi belum dapat dimuat. Fitur dashboard lama tetap tersedia.
            </CardContent>
          </Card>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Order Terbaru</CardTitle>
            <Link
              href="/orders"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:text-primary-hover"
            >
              Lihat semua <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="space-y-2 p-5">
                {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-11" />)}
              </div>
            ) : orders.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<Package className="h-5 w-5" />}
                  title="Belum ada order"
                  description="Order akan muncul di sini begitu ada pembelian."
                  action={
                    <Link href="/orders">
                      <Button size="sm">Lihat orders</Button>
                    </Link>
                  }
                />
              </div>
            ) : (
              <div className="divide-y divide-border">
                {orders.map((o) => {
                  const b = badgeOf(o.status);
                  return (
                    <div key={o.id} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-2/40">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-text">{o.customerName}</p>
                        <p className="text-xs text-text-muted">
                          {o.code} · {timeAgo(o.createdAt)}
                        </p>
                      </div>
                      <div className="hidden text-sm text-text-soft sm:block">
                        {o.items.reduce((s, i) => s + i.qty, 0)} item
                      </div>
                      <p className="shrink-0 text-sm font-semibold text-text">
                        {formatRupiah(o.total)}
                      </p>
                      <Badge variant={b.variant}>{b.label}</Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Status Sistem</CardTitle>
            <AlertCircle className="h-4 w-4 text-text-muted" />
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between rounded-[8px] border border-border bg-surface-2/50 px-3 py-2.5">
              <span className="text-sm text-text-soft">Pesan belum dibaca</span>
              <Badge variant={stats && stats.unreadChats > 0 ? "danger" : "success"}>
                {stats?.unreadChats ?? 0}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-[8px] border border-border bg-surface-2/50 px-3 py-2.5">
              <span className="text-sm text-text-soft">Device WA</span>
              <Badge variant={onlineDevices > 0 ? "success" : "danger"}>
                {onlineDevices} online
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-[8px] border border-border bg-surface-2/50 px-3 py-2.5">
              <span className="text-sm text-text-soft">AI Agent</span>
              <Badge variant={aiAgent?.active ? "default" : "danger"}>
                {aiAgent?.active ? "Aktif" : "Nonaktif"}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-[8px] border border-border bg-surface-2/50 px-3 py-2.5">
              <span className="text-sm text-text-soft">Human Agent online</span>
              <Badge variant={onlineAgents > 0 ? "info" : "default"}>{onlineAgents}</Badge>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}