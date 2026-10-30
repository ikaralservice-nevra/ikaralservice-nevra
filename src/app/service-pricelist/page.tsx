"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, RefreshCw, Search, Smartphone, Wrench } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Select,
  Skeleton,
  Table,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui";
import { formatNumber, formatRupiah } from "@/lib/utils";

type Platform = "APPLE" | "ANDROID";

interface ServicePriceItem {
  platform: string;
  brand: string;
  model: string;
  serviceCategory: string;
  subCategory: string;
  grade: string;
  warranty: string;
  partPrice: number | null;
  servicePrice: number | null;
  totalPrice: number | null;
  stock: number;
  status: string;
  source: string;
}

const PLATFORM_LABEL: Record<Platform, string> = {
  APPLE: "Apple Devices",
  ANDROID: "Android",
};

function statusBadge(status: string) {
  const s = status.toUpperCase();
  if (s === "TERSEDIA" || s === "ACTIVE") return <Badge variant="success">Tersedia</Badge>;
  if (s === "HABIS") return <Badge variant="danger">Habis</Badge>;
  if (s === "HUBUNGI_KAMI") return <Badge variant="warning">Hubungi kami</Badge>;
  return <Badge variant="default">{status || "—"}</Badge>;
}

export default function ServicePricelistPage() {
  const [platform, setPlatform] = useState<Platform>("APPLE");
  const [items, setItems] = useState<ServicePriceItem[]>([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");

  const load = useCallback(
    async (force = false) => {
      if (force) setRefreshing(true);
      else setLoading(true);
      setError("");
      try {
        const res = await fetch(
          `/api/service-pricelist?platform=${platform}${force ? "&refresh=1" : ""}`,
          { credentials: "include", cache: "no-store" }
        );
        const json = (await res.json().catch(() => null)) as
          | { items?: ServicePriceItem[]; total?: number; updatedAt?: string; error?: string }
          | null;
        if (!res.ok || !json) throw new Error(json?.error || "Gagal memuat pricelist.");
        setItems(Array.isArray(json.items) ? json.items : []);
        setTotal(Number(json.total ?? json.items?.length ?? 0));
        setUpdatedAt(String(json.updatedAt ?? ""));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Gagal memuat pricelist.");
        setItems([]);
        setTotal(0);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [platform]
  );

  useEffect(() => {
    setCategory("");
    void load();
  }, [load]);

  const categories = useMemo(
    () => [...new Set(items.map((it) => it.serviceCategory).filter(Boolean))].sort(),
    [items]
  );

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((it) => {
      if (category && it.serviceCategory !== category) return false;
      if (!needle) return true;
      return [it.brand, it.model, it.serviceCategory, it.subCategory, it.grade, it.warranty]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [items, q, category]);

  const shown = filtered.slice(0, 150);
  const ready = filtered.filter((it) => ["TERSEDIA", "ACTIVE"].includes(it.status.toUpperCase())).length;
  const models = new Set(filtered.map((it) => it.model).filter(Boolean)).size;
  const priced = filtered.filter((it) => Number(it.totalPrice ?? 0) > 0).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pricelist Service"
        description="Daftar harga service Apple Devices dan Android — sumber data produk.ikaral.id. Harga Apple live dari service.ikaral.id."
        actions={
          <Button variant="outline" size="sm" onClick={() => void load(true)} loading={refreshing} disabled={refreshing}>
            <RefreshCw className="h-3.5 w-3.5" /> Segarkan
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2">
        {(["APPLE", "ANDROID"] as Platform[]).map((p) => (
          <button
            key={p}
            onClick={() => setPlatform(p)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
              platform === p
                ? "bg-accent text-accent-fg"
                : "bg-surface-2 text-text-muted hover:text-text"
            }`}
          >
            {PLATFORM_LABEL[p]}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-[10px] border border-border p-4">
          <p className="text-xs text-text-muted">Item</p>
          <p className="mt-1 text-xl font-bold text-text">{formatNumber(filtered.length)}</p>
        </div>
        <div className="rounded-[10px] border border-border p-4">
          <p className="text-xs text-text-muted">Tersedia</p>
          <p className="mt-1 text-xl font-bold text-success">{formatNumber(ready)}</p>
        </div>
        <div className="rounded-[10px] border border-border p-4">
          <p className="text-xs text-text-muted">Model</p>
          <p className="mt-1 text-xl font-bold text-text">{formatNumber(models)}</p>
        </div>
        <div className="rounded-[10px] border border-border p-4">
          <p className="text-xs text-text-muted">Ada harga</p>
          <p className="mt-1 text-xl font-bold text-primary">{formatNumber(priced)}</p>
        </div>
      </div>

      <Card className="space-y-3 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari model, kategori, sparepart, atau garansi…"
              className="pl-9"
            />
          </div>
          <Select value={category} onChange={(e) => setCategory(e.target.value)} className="sm:w-60">
            <option value="">Semua kategori</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </div>
        <p className="text-xs text-text-muted">
          {platform === "ANDROID"
            ? "Data Android dari produk.ikaral.id berisi daftar diagnosis/kerusakan; sebagian belum memiliki harga."
            : "Harga Apple mengikuti service.ikaral.id (satu pintu). Estimasi dapat berubah setelah pengecekan teknisi."}
          {updatedAt ? ` · Dimuat ${new Date(updatedAt).toLocaleString("id-ID")}` : ""}
        </p>
      </Card>

      {error && (
        <div className="flex items-start gap-2 rounded-[10px] border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Gagal memuat pricelist</p>
            <p className="text-xs">{error}</p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-2">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={platform === "APPLE" ? <Wrench className="h-6 w-6" /> : <Smartphone className="h-6 w-6" />}
          title="Tidak ada data"
          description={q || category ? "Coba kata kunci atau kategori lain." : "Pricelist belum tersedia dari sumber."}
        />
      ) : (
        <div className="space-y-2">
          <Table>
            <THead>
              <tr>
                <TH>Model</TH>
                <TH>Kategori</TH>
                <TH>Sparepart / Kerusakan</TH>
                <TH>Grade</TH>
                <TH>Garansi</TH>
                <TH>Harga</TH>
                <TH>Stok</TH>
                <TH>Status</TH>
              </tr>
            </THead>
            <tbody>
              {shown.map((it, idx) => (
                <TR key={`${it.model}-${it.serviceCategory}-${it.subCategory}-${it.grade}-${idx}`}>
                  <TD className="font-medium text-text">{it.model || "—"}</TD>
                  <TD>{it.serviceCategory || "—"}</TD>
                  <TD className="max-w-[300px]">{it.subCategory || "—"}</TD>
                  <TD>{it.grade || "—"}</TD>
                  <TD>{it.warranty || "—"}</TD>
                  <TD className="whitespace-nowrap font-semibold text-text">
                    {Number(it.totalPrice ?? 0) > 0 ? formatRupiah(Number(it.totalPrice)) : "—"}
                  </TD>
                  <TD>{formatNumber(Number(it.stock ?? 0))}</TD>
                  <TD>{statusBadge(it.status)}</TD>
                </TR>
              ))}
            </tbody>
          </Table>
          <p className="text-xs text-text-muted">
            Menampilkan {formatNumber(shown.length)} dari {formatNumber(filtered.length)} item
            {total > items.length ? ` (total sumber ${formatNumber(total)})` : ""}. Gunakan pencarian untuk mempersempit.
          </p>
        </div>
      )}
    </div>
  );
}
