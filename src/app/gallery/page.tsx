"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Images,
  Upload,
  Trash2,
  Link2,
  Eye,
  Loader2,
  Video,
  Music,
  FileText,
  Download,
  Play,
  Sparkles,
  Search,
  Database,
  FileSpreadsheet,
  CheckCircle2,
  RefreshCw,
  Percent,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatRupiah } from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Label,
  Modal,
  PageHeader,
  Select,
  Skeleton,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import type { GalleryPhoto, Product } from "@/lib/types";

interface MasterItem {
  id: string;
  kode_barang: string;
  nama: string;
  kategori: string;
  supplier: string;
  harga_beli: number;
  margin: number;
  harga_jual: number;
  stok: number;
  cabang: string;
  barcode: string;
}

function formatBytes(bytes: number) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

type FilterKey = "all" | "image" | "video" | "audio" | "document" | "diagnosa";
const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "all", label: "Semua" },
  { key: "image", label: "Foto" },
  { key: "video", label: "Video" },
  { key: "diagnosa", label: "Diagnosa Harga" },
  { key: "document", label: "Dokumen" },
];

function isImage(p: GalleryPhoto) {
  return p.mediaType.startsWith("image/");
}
function isVideo(p: GalleryPhoto) {
  return p.mediaType.startsWith("video/");
}
function isAudio(p: GalleryPhoto) {
  return p.mediaType.startsWith("audio/");
}

export default function GalleryPage() {
  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [masterRows, setMasterRows] = useState<MasterItem[]>([]);
  const [masterTotal, setMasterTotal] = useState(0);
  const [masterBranches, setMasterBranches] = useState<Record<string, number>>({});
  const [masterQ, setMasterQ] = useState("");
  const [masterBranch, setMasterBranch] = useState("");
  const [masterLoading, setMasterLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoProgress, setAutoProgress] = useState({ done: 0, target: 0, last: "" });
  const masterFileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<GalleryPhoto | null>(null);
  const [linkTarget, setLinkTarget] = useState<GalleryPhoto | null>(null);
  const [linkProductId, setLinkProductId] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  // 28 Okt 2026 — icon mata panel Master: detail + histori perubahan
  const [masterDetail, setMasterDetail] = useState<{
    nama: string;
    kode: string;
    kategori: string;
    palu?: MasterItem;
    tondano?: MasterItem;
  } | null>(null);
  const [masterHist, setMasterHist] = useState<
    Awaited<ReturnType<typeof api.productHistory>> | null
  >(null);
  // 28 Okt 2026 — Diagnosa Harga (Fase D): survey harga pasar per cabang
  type SurveyRow = Awaited<ReturnType<typeof api.priceSurveyList>>["rows"][number];
  const [surveys, setSurveys] = useState<SurveyRow[]>([]);
  const [surveyStats, setSurveyStats] = useState<Record<string, number>>({});
  const [surveyBranch, setSurveyBranch] = useState("Tondano");
  const [surveyBusy, setSurveyBusy] = useState(false);
  const [surveyMsg, setSurveyMsg] = useState("");

  const fileRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const load = useCallback(async () => {
    const [g, p] = await Promise.all([api.galleryList(), api.products({})]);
    setPhotos(g.photos);
    setProducts(p.products);
  }, []);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const loadMaster = useCallback(async (q = "", branch = "") => {
    setMasterLoading(true);
    try {
      const res = await api.masterItems({ q, branch, limit: 100 });
      setMasterRows(res.rows);
      setMasterTotal(res.total);
      setMasterBranches(res.branches);
    } catch {
      /* panel master tidak menghalangi galeri */
    } finally {
      setMasterLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMaster("", "");
  }, [loadMaster]);

  useEffect(() => {
    if (!masterDetail) {
      setMasterHist(null);
      return;
    }
    const mid = masterDetail.palu?.id ?? masterDetail.tondano?.id ?? "";
    if (!mid) return;
    let alive = true;
    api
      .productHistory({ masterItemId: mid })
      .then((r) => {
        if (alive) setMasterHist(r);
      })
      .catch(() => {
        if (alive) setMasterHist({ history: [], branchPrices: {}, supplier: "", master: null });
      });
    return () => {
      alive = false;
    };
  }, [masterDetail]);

  // ── Diagnosa Harga: antrean → analisa SerpAPI → simpan ke cabang ──
  const loadSurvey = useCallback(async () => {
    try {
      const res = await api.priceSurveyList();
      setSurveys(res.rows);
      setSurveyStats(res.stats);
    } catch {
      /* panel survey tidak menghalangi galeri */
    }
  }, []);

  useEffect(() => {
    if (filter === "diagnosa") void loadSurvey();
  }, [filter, loadSurvey]);

  const surveyEnqueue = async () => {
    setSurveyBusy(true);
    setSurveyMsg("");
    try {
      const res = (await api.priceSurveyAction({
        action: "enqueue",
        branch: surveyBranch,
        count: 250,
      })) as { added?: number };
      setSurveyMsg(`${res.added ?? 0} barang ${surveyBranch} (stok > 0) masuk antrean survey.`);
      await loadSurvey();
    } catch (e) {
      setSurveyMsg((e as Error).message);
    } finally {
      setSurveyBusy(false);
    }
  };

  const surveyRun = async () => {
    setSurveyBusy(true);
    setSurveyMsg("");
    try {
      for (let i = 0; i < 30; i++) {
        const res = (await api.priceSurveyAction({ action: "run", limit: 10 })) as {
          processed?: number;
          done?: number;
          failed?: number;
          remaining?: number;
        };
        await loadSurvey();
        setSurveyMsg(
          `Analisa berjalan — dapat harga: ${res.done ?? 0}, gagal: ${res.failed ?? 0}, sisa antrean: ${res.remaining ?? 0}.`
        );
        if (!res.remaining || !res.processed) break;
      }
    } catch (e) {
      setSurveyMsg((e as Error).message);
    } finally {
      setSurveyBusy(false);
    }
  };

  const surveyApply = async () => {
    setSurveyBusy(true);
    setSurveyMsg("");
    try {
      const res = (await api.priceSurveyAction({ action: "apply" })) as { applied?: number };
      setSurveyMsg(
        `${res.applied ?? 0} harga cabang diperbarui dari survey pasar + tercatat di histori.`
      );
      await loadSurvey();
    } catch (e) {
      setSurveyMsg((e as Error).message);
    } finally {
      setSurveyBusy(false);
    }
  };

  const visible = useMemo(() => {
    if (filter === "all") return photos;
    if (filter === "image") return photos.filter(isImage);
    if (filter === "video") return photos.filter(isVideo);
    if (filter === "audio") return photos.filter(isAudio);
    return photos.filter((p) => !isImage(p) && !isVideo(p) && !isAudio(p));
  }, [photos, filter]);

  const masterGroups = useMemo(() => {
    const map = new Map<string, { nama: string; kode: string; kategori: string; palu?: MasterItem; tondano?: MasterItem }>();
    for (const row of masterRows) {
      const key = row.nama.trim().toUpperCase();
      if (!map.has(key)) {
        map.set(key, { nama: row.nama, kode: row.kode_barang, kategori: row.kategori });
      }
      const group = map.get(key)!;
      if (row.cabang.toLowerCase().includes("palu")) group.palu = row;
      else if (row.cabang.toLowerCase().includes("tondano") || row.cabang.toLowerCase().includes("tdc")) group.tondano = row;
    }
    return [...map.values()].slice(0, 100);
  }, [masterRows]);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const form = new FormData();
      for (const file of Array.from(files)) {
        form.append("files", file, file.name);
      }
      const { photos: added } = await api.galleryUploadFiles(form);
      await load();
      toast({
        title: `${added.length} file ditambahkan`,
        description: "Foto dikompres + watermark WebP. Video/audio/dokumen disimpan sebagai file.",
      });
    } catch (e) {
      toast({ title: "Gagal upload", description: (e as Error).message, variant: "error" });
    } finally {
      setUploading(false);
    }
  };

  const remove = async (p: GalleryPhoto) => {
    if (!confirm(`Hapus "${p.name}" dari galeri?`)) return;
    try {
      await api.galleryDelete(p.id);
      await load();
      toast({ title: "File dihapus" });
    } catch (e) {
      toast({ title: "Gagal menghapus", description: (e as Error).message, variant: "error" });
    }
  };

  const openLink = (p: GalleryPhoto) => {
    setLinkTarget(p);
    setLinkProductId(p.productId ?? "");
  };

  const saveLink = async () => {
    if (!linkTarget || !linkProductId) {
      toast({ title: "Pilih produk tujuan", variant: "error" });
      return;
    }
    try {
      await api.gallerySetAsProduct(linkTarget.id, linkProductId);
      await load();
      toast({ title: "Foto ditautkan ke produk & dijadikan foto produk" });
      setLinkTarget(null);
      setLinkProductId("");
    } catch (e) {
      toast({ title: "Gagal menautkan", description: (e as Error).message, variant: "error" });
    }
  };

  const handleMasterImport = async (file: File | null) => {
    if (!file) return;
    setImporting(true);
    try {
      const res = await api.masterImport(file);
      await loadMaster(masterQ, masterBranch);
      toast({
        title: "Master Barang diimpor",
        description: `${res.inserted} baru · ${res.updated} diperbarui · ${res.skipped} dilewati. Total ${res.total} baris.`,
      });
    } catch (e) {
      toast({ title: "Impor gagal", description: (e as Error).message, variant: "error" });
    } finally {
      setImporting(false);
      if (masterFileRef.current) masterFileRef.current.value = "";
    }
  };

  const runAutoBatch = async (target = 12) => {
    setAutoBusy(true);
    setAutoProgress({ done: 0, target, last: "" });
    let done = 0;
    let published = 0;
    try {
      while (done < target) {
        const res = await api.galleryAutoName({ limit: 3, publish: true });
        if (!res.processed) break;
        done += res.processed;
        published += res.published;
        setAutoProgress({
          done,
          target,
          last: res.results.map((r) => `${r.name || r.id}: ${r.status}`).join(" · ").slice(0, 180),
        });
        await load();
        if (res.processed < 3) break;
      }
      toast({
        title: "Analisis AI selesai",
        description: `${done} foto diproses · ${published} masuk katalog.`,
      });
    } catch (e) {
      toast({ title: "Proses AI gagal", description: (e as Error).message, variant: "error" });
    } finally {
      setAutoBusy(false);
    }
  };

  const analyzeOne = async (p: GalleryPhoto) => {
    try {
      const res = await api.galleryAutoName({ ids: [p.id], limit: 1, publish: false });
      await load();
      const r = res.results[0];
      toast({
        title: r ? (r.status === "master" ? "Cocok dengan Master" : r.status === "web" ? "Ditemukan via web" : "Perlu review") : "Selesai",
        description: r?.name || r?.error || "",
      });
    } catch (e) {
      toast({ title: "Analisis gagal", description: (e as Error).message, variant: "error" });
    }
  };

  const publishOne = async (p: GalleryPhoto) => {
    try {
      const res = await api.galleryPublish(p.id);
      await load();
      toast({ title: res.created ? "Masuk katalog" : "Katalog diperbarui", description: res.productName });
    } catch (e) {
      toast({ title: "Gagal masuk katalog", description: (e as Error).message, variant: "error" });
    }
  };

  const editAiName = async (p: GalleryPhoto) => {
    const next = window.prompt("Nama barang (baku):", p.aiName || p.name || "");
    if (!next || !next.trim()) return;
    try {
      await api.galleryUpdateAi(p.id, { aiName: next.trim() });
      await load();
      toast({ title: "Nama diperbarui" });
    } catch (e) {
      toast({ title: "Gagal", description: (e as Error).message, variant: "error" });
    }
  };

  const savings = (p: GalleryPhoto) => {
    if (!p.originalBytes || p.sizeBytes <= 0 || p.originalBytes <= p.sizeBytes) return null;
    return Math.round((1 - p.sizeBytes / p.originalBytes) * 100);
  };

  const mediaIcon = (p: GalleryPhoto) => {
    if (isVideo(p)) return <Video className="h-8 w-8 text-text-muted" />;
    if (isAudio(p)) return <Music className="h-8 w-8 text-text-muted" />;
    if (!isImage(p)) return <FileText className="h-8 w-8 text-text-muted" />;
    return null;
  };

  const ext = (name: string) => {
    const parts = name.split(".");
    return parts.length > 1 ? parts.pop()!.toUpperCase() : "";
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Galeri Media"
        description="Foto, video, audio & dokumen. Foto otomatis dikompres WebP + watermark logo iKARAL. Semua file bisa diakses agent AI untuk penjualan WA."
        actions={
          <Button onClick={() => fileRef.current?.click()} loading={uploading}>
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            Upload File
          </Button>
        }
      />

      <input
        ref={fileRef}
        type="file"
        accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.zip"
        multiple
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Filter tabs */}
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
              filter === f.key
                ? "bg-accent text-accent-fg"
                : "bg-surface-2 text-text-muted hover:text-text"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* 28 Okt 2026 — Master Barang (Excel POS) di tab Dokumen */}
      {filter === "document" && (
        <Card className="space-y-4 p-4">
          <input
            ref={masterFileRef}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            onChange={(e) => handleMasterImport(e.target.files?.[0] ?? null)}
          />
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold text-text">
                <Database className="h-4 w-4 text-accent" /> Master Barang POS
              </p>
              <p className="mt-1 text-xs text-text-muted">
                Sumber nama & harga untuk Galeri AI. Excel: kodeBarang, namaBarang, kategori, hargaBeli,
                nilaiMargin, hargaJual, stok, barcode, cabang.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Badge variant="info">{masterTotal.toLocaleString("id-ID")} baris</Badge>
                {Object.entries(masterBranches).map(([branch, count]) => (
                  <Badge key={branch} variant="default">{branch}: {count.toLocaleString("id-ID")}</Badge>
                ))}
              </div>
            </div>
            <Button onClick={() => masterFileRef.current?.click()} loading={importing}>
              <FileSpreadsheet className="h-4 w-4" /> Import Excel Master
            </Button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
              <Input
                className="pl-9"
                placeholder="Cari nama / kode / barcode / kategori..."
                value={masterQ}
                onChange={(e) => setMasterQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void loadMaster(masterQ, masterBranch);
                }}
              />
            </div>
            <Select value={masterBranch} onChange={(e) => { setMasterBranch(e.target.value); void loadMaster(masterQ, e.target.value); }}>
              <option value="">Semua cabang</option>
              <option value="Palu">Palu</option>
              <option value="Tondano">Tondano</option>
            </Select>
            <Button variant="secondary" onClick={() => void loadMaster(masterQ, masterBranch)} loading={masterLoading}>
              <RefreshCw className="h-4 w-4" /> Cari
            </Button>
          </div>

          <div className="max-h-72 overflow-auto rounded-[8px] border border-border">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="sticky top-0 bg-surface-2 text-left text-xs uppercase text-text-muted">
                <tr>
                  <th className="px-3 py-2">Nama Barang</th>
                  <th className="px-3 py-2">Kode</th>
                  <th className="px-3 py-2">Kategori</th>
                  <th className="px-3 py-2 text-right">Palu (jual)</th>
                  <th className="px-3 py-2 text-right">Tondano (jual)</th>
                  <th className="px-3 py-2 w-[60px]"></th>
                </tr>
              </thead>
              <tbody>
                {masterGroups.map((g) => (
                  <tr key={`${g.kode}-${g.nama}`} className="border-t border-border">
                    <td className="px-3 py-2 font-medium text-text">{g.nama}</td>
                    <td className="px-3 py-2 text-text-muted">{g.kode}</td>
                    <td className="px-3 py-2 text-text-muted">{g.kategori}</td>
                    <td className="px-3 py-2 text-right">{g.palu ? formatRupiah(g.palu.harga_jual) : "-"}</td>
                    <td className="px-3 py-2 text-right">{g.tondano ? formatRupiah(g.tondano.harga_jual) : "-"}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        title="Detail modal, stok & histori (icon mata)"
                        onClick={() => setMasterDetail(g)}
                        className="rounded p-1 text-text-muted hover:text-text"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
                {!masterGroups.length && (
                  <tr><td colSpan={6} className="px-3 py-8 text-center text-text-muted">Belum ada master. Import Excel dulu.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-text-muted">
            {masterTotal > masterRows.length ? `Menampilkan ${masterRows.length} dari ${masterTotal.toLocaleString("id-ID")} baris. ` : ""}
            Harga Palu & Tondano disimpan terpisah; agent memakai harga sesuai cabang.
          </p>
        </Card>
      )}

      {(filter === "all" || filter === "image") && (
        <div className="flex flex-wrap items-center gap-2 rounded-[8px] border border-border bg-surface-2/60 p-3">
          <Sparkles className="h-4 w-4 text-accent" />
          <span className="text-sm font-medium text-text">Image-to-Catalog</span>
          <Button size="sm" onClick={() => runAutoBatch(12)} loading={autoBusy} disabled={autoBusy}>
            Proses AI 12 Foto
          </Button>
          <Button size="sm" variant="secondary" onClick={() => runAutoBatch(50)} disabled={autoBusy}>
            Proses 50 Foto
          </Button>
          {autoBusy && (
            <span className="text-xs text-text-muted">
              {autoProgress.done}/{autoProgress.target} · {autoProgress.last || "memproses..."}
            </span>
          )}
          {!autoBusy && <span className="text-xs text-text-muted">Vision → cocokkan Master → masuk katalog bila yakin.</span>}
        </div>
      )}

      {filter === "diagnosa" && (
        <Card className="space-y-4 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold text-text">
                <Percent className="h-4 w-4 text-accent" /> Diagnosa Harga — Survey Pasar
              </p>
              <p className="mt-1 max-w-2xl text-xs text-text-muted">
                Ambil barang acak stok &gt; 0 dari cabang terpilih → cari harga pasar nyata
                (SerpAPI Google Shopping, lokasi Sulawesi Utara & Sulawesi Tengah) → bandingkan
                dengan harga sekarang. Sumber dicatat apa adanya; harga boleh di bawah modal
                (data nyata untuk harga terbaik ke pelanggan).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={surveyBranch} onChange={(e) => setSurveyBranch(e.target.value)}>
                <option value="Tondano">Tondano (Sulawesi Utara)</option>
                <option value="Palu">Palu (Sulawesi Tengah)</option>
              </Select>
              <Button variant="secondary" onClick={surveyEnqueue} loading={surveyBusy}>
                Tambah 250
              </Button>
              <Button onClick={surveyRun} loading={surveyBusy}>
                Mulai Analisa
              </Button>
              <Button variant="secondary" onClick={surveyApply} loading={surveyBusy}>
                Simpan Harga
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Badge variant="default">Antrean: {surveyStats.queued ?? 0}</Badge>
            <Badge variant="info">Dapat harga: {surveyStats.done ?? 0}</Badge>
            <Badge variant="warning">Gagal: {surveyStats.failed ?? 0}</Badge>
            <Badge variant="info">Tersimpan: {surveyStats.applied ?? 0}</Badge>
          </div>

          <div className="max-h-[420px] overflow-auto rounded-[8px] border border-border">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="sticky top-0 bg-surface-2 text-left text-xs uppercase text-text-muted">
                <tr>
                  <th className="px-3 py-2">Nama Barang</th>
                  <th className="px-3 py-2">Cabang</th>
                  <th className="px-3 py-2 text-right">Harga Sekarang</th>
                  <th className="px-3 py-2 text-right">Harga Pasar</th>
                  <th className="px-3 py-2 text-right">Selisih</th>
                  <th className="px-3 py-2">Sumber</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {surveys.map((s) => (
                  <tr key={s.id} className="border-t border-border">
                    <td className="px-3 py-2 text-text">{s.nama}</td>
                    <td className="px-3 py-2 text-text-muted">{s.cabang}</td>
                    <td className="px-3 py-2 text-right">
                      {s.harga_sekarang > 0 ? formatRupiah(s.harga_sekarang) : "-"}
                    </td>
                    <td className="px-3 py-2 text-right font-medium text-text">
                      {s.harga_pasar ? formatRupiah(s.harga_pasar) : "-"}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-semibold ${
                        s.selisih_pct == null
                          ? "text-text-muted"
                          : s.selisih_pct >= 0
                            ? "text-success"
                            : "text-danger"
                      }`}
                    >
                      {s.selisih_pct == null
                        ? "-"
                        : `${s.selisih_pct > 0 ? "+" : ""}${s.selisih_pct.toFixed(1)}%`}
                    </td>
                    <td className="px-3 py-2 text-xs text-text-muted">
                      {s.sumber || s.error || "-"}
                    </td>
                    <td className="px-3 py-2">
                      <Badge
                        variant={
                          s.status === "failed"
                            ? "warning"
                            : s.status === "done" || s.status === "applied"
                              ? "info"
                              : "default"
                        }
                      >
                        {s.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
                {!surveys.length && (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-text-muted">
                      Belum ada survey. Pilih cabang lalu klik "Tambah 250" → "Mulai Analisa".
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {surveyMsg && <p className="text-xs text-text-muted">{surveyMsg}</p>}
        </Card>
      )}

      {filter !== "diagnosa" && filter !== "document" && (loading ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
          {[...Array(8)].map((_, i) => (
            <Skeleton key={i} className="h-44" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<Images className="h-6 w-6" />}
          title={photos.length === 0 ? "Belum ada media di galeri" : "Tidak ada file pada filter ini"}
          description="Upload foto, video, audio atau dokumen. Foto dikompres WebP & diberi watermark logo iKARAL."
          action={
            <Button onClick={() => fileRef.current?.click()}>
              <Upload className="h-4 w-4" /> Upload File
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
          {visible.map((p) => {
            const save = savings(p);
            return (
              <Card key={p.id} className="overflow-hidden">
                <div className="relative aspect-square bg-surface-2">
                  {isImage(p) ? (
                    <img
                      src={`data:${p.mediaType};base64,${p.thumb}`}
                      alt={p.name}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : isVideo(p) ? (
                    <div className="relative h-full w-full">
                      <video
                        src={`/api/gallery/${p.id}`}
                        className="h-full w-full object-cover"
                        muted
                        preload="metadata"
                      />
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="rounded-full bg-black/50 p-2 text-white">
                          <Play className="h-6 w-6" />
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center gap-2 p-3">
                      {mediaIcon(p)}
                      <p className="line-clamp-2 text-center text-xs font-medium text-text">{p.name}</p>
                      {ext(p.name) && (
                        <Badge variant="default">{ext(p.name)}</Badge>
                      )}
                    </div>
                  )}
                  <div className="absolute left-2 top-2 flex flex-wrap gap-1.5">
                    <Badge variant={p.productId ? "success" : "default"}>
                      {p.productId ? "Katalog" : "Galeri"}
                    </Badge>
                    {p.source === "product" && <Badge variant="info">Auto</Badge>}
                    {p.aiSource === "master" && <Badge variant="info">Master</Badge>}
                    {p.reviewStatus === "siap" && <Badge variant="success">Siap</Badge>}
                    {p.aiSource === "web" && <Badge variant="warning">Web</Badge>}
                    {p.aiSource === "failed" && <Badge variant="danger">Gagal</Badge>}
                  </div>
                </div>
                <div className="flex flex-col gap-2 p-3">
                  <div>
                    <p className="truncate text-sm font-semibold text-text">{p.productName || p.aiName || p.name}</p>
                    {p.aiName && p.aiName !== p.name && (
                      <p className="truncate text-[11px] text-accent">{p.aiName}</p>
                    )}
                    {p.caption && <p className="truncate text-xs text-text-muted">{p.caption}</p>}
                    {isImage(p) && (p.aiSource || p.masterScore) && (
                      <p className="text-[11px] text-text-muted">
                        {p.aiSource === "master" ? `Master · ${Math.round((p.masterScore ?? 0) * 100)}%` : p.aiSource === "web" ? "Hasil web · perlu review" : p.aiSource === "failed" ? "Analisis gagal" : ""}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-text-muted">
                    {isImage(p) ? (
                      <>
                        <span>{p.width}×{p.height}</span>
                        <span>{formatBytes(p.sizeBytes)}</span>
                        {save ? (
                          <span className="font-semibold text-success">−{save}% (dari {formatBytes(p.originalBytes)})</span>
                        ) : (
                          <span>{formatBytes(p.originalBytes)}</span>
                        )}
                      </>
                    ) : (
                      <span>{formatBytes(p.sizeBytes)}</span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-1">
                    <Button variant="ghost" size="sm" title="Pratinjau" onClick={() => setPreview(p)}>
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      title="Download"
                      onClick={() => {
                        window.open(`/api/gallery/${p.id}?download=1`, "_blank");
                      }}
                    >
                      <Download className="h-4 w-4" />
                    </Button>
                    {isImage(p) && (
                      <Button variant="ghost" size="sm" title="Tautkan ke produk / jadikan foto produk" onClick={() => openLink(p)}>
                        <Link2 className="h-4 w-4" />
                      </Button>
                    )}
                    {isImage(p) && (
                      <Button variant="ghost" size="sm" title="Analisis AI (vision + master)" onClick={() => analyzeOne(p)}>
                        <Sparkles className="h-4 w-4" />
                      </Button>
                    )}
                    {isImage(p) && p.masterItemId && !p.productId && (
                      <Button variant="ghost" size="sm" title="Masukkan ke Katalog" onClick={() => publishOne(p)}>
                        <CheckCircle2 className="h-4 w-4 text-success" />
                      </Button>
                    )}
                    <Button variant="danger" size="sm" title="Hapus" onClick={() => remove(p)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ))}

      {/* Preview */}
      <Modal
        open={preview !== null}
        onClose={() => setPreview(null)}
        title={preview?.productName || preview?.name || "Pratinjau"}
        description={preview?.caption || "Pratinjau file media."}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPreview(null)}>
              Tutup
            </Button>
            {preview && (
              <>
                <Button
                  variant="ghost"
                  onClick={() => window.open(`/api/gallery/${preview.id}?download=1`, "_blank")}
                >
                  <Download className="h-4 w-4" /> Download
                </Button>
                {isImage(preview) && (
                  <Button
                    onClick={() => {
                      openLink(preview);
                      setPreview(null);
                    }}
                  >
                    <Link2 className="h-4 w-4" /> Jadikan Foto Produk
                  </Button>
                )}
              </>
            )}
          </>
        }
      >
        {preview && (
          <div className="space-y-3">
            {isImage(preview) ? (
              <img
                src={`/api/gallery/${preview.id}`}
                alt={preview.name}
                className="max-h-[420px] w-full rounded-[8px] border border-border object-contain"
              />
            ) : isVideo(preview) ? (
              <video
                src={`/api/gallery/${preview.id}`}
                controls
                className="max-h-[420px] w-full rounded-[8px] border border-border"
              />
            ) : isAudio(preview) ? (
              <div className="space-y-3 rounded-[8px] border border-border bg-surface-2 p-6 text-center">
                <Music className="mx-auto h-10 w-10 text-text-muted" />
                <p className="font-medium text-text">{preview.name}</p>
                <audio src={`/api/gallery/${preview.id}`} controls className="w-full" />
              </div>
            ) : (
              <div className="space-y-3 rounded-[8px] border border-border bg-surface-2 p-6 text-center">
                <FileText className="mx-auto h-10 w-10 text-text-muted" />
                <p className="font-medium text-text">{preview.name}</p>
                <p className="text-xs text-text-muted">
                  {ext(preview.name)} · {formatBytes(preview.sizeBytes)}
                </p>
                <Button onClick={() => window.open(`/api/gallery/${preview.id}?download=1`, "_blank")}>
                  <Download className="h-4 w-4" /> Unduh File
                </Button>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-[8px] bg-surface-2 p-3">
                <p className="text-xs text-text-muted">Tipe</p>
                <p className="font-medium capitalize text-text">{preview.mediaType}</p>
              </div>
              <div className="rounded-[8px] bg-surface-2 p-3">
                <p className="text-xs text-text-muted">Ukuran</p>
                <p className="font-medium text-text">
                  {formatBytes(preview.sizeBytes)}
                  {savings(preview) ? ` (−${savings(preview)}%)` : ""}
                </p>
              </div>
              {isImage(preview) && (
                <div className="rounded-[8px] bg-surface-2 p-3">
                  <p className="text-xs text-text-muted">Dimensi</p>
                  <p className="font-medium text-text">{preview.width}×{preview.height}</p>
                </div>
              )}
              <div className="rounded-[8px] bg-surface-2 p-3">
                <p className="text-xs text-text-muted">Sumber</p>
                <p className="font-medium capitalize text-text">{preview.source}</p>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Tautkan ke produk */}
      <Modal
        open={linkTarget !== null}
        onClose={() => setLinkTarget(null)}
        title="Jadikan Foto Produk"
        description="Pilih produk. Foto akan ditautkan & dijadikan foto produk (siap dikirim agent AI)."
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setLinkTarget(null)}>
              Batal
            </Button>
            <Button onClick={saveLink}>
              <Link2 className="h-4 w-4" /> Tautkan
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <Label>Foto</Label>
            {linkTarget && (
              <img
                src={`data:${linkTarget.mediaType};base64,${linkTarget.thumb}`}
                alt={linkTarget.name}
                className="h-40 w-full rounded-[8px] border border-border object-cover"
              />
            )}
          </div>
          <div>
            <Label>Produk tujuan</Label>
            <Select value={linkProductId} onChange={(e) => setLinkProductId(e.target.value)}>
              <option value="">— Pilih produk —</option>
              {products.map((pr) => (
                <option key={pr.id} value={pr.id}>
                  {pr.name} · {pr.sku} · {pr.category}
                </option>
              ))}
            </Select>
          </div>
          <p className="text-xs text-text-muted">
            Tidak ada produk? Tambahkan dulu di halaman <b>Produk / Katalog</b>, atau gunakan tombol{" "}
            <b>Tambah dari Gambar</b> (OCR AI) untuk membuat produk baru dari foto ini.
          </p>
        </div>
      </Modal>

      {/* 28 Okt 2026 — icon mata Master: modal, harga cabang, stok, histori */}
      <Modal
        open={masterDetail !== null}
        onClose={() => setMasterDetail(null)}
        title={masterDetail?.nama ?? "Detail Master"}
        description="Detail master barang + histori perubahan."
        size="lg"
        footer={
          <Button variant="ghost" onClick={() => setMasterDetail(null)}>
            Tutup
          </Button>
        }
      >
        {masterDetail && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-[8px] bg-surface-2 p-3">
                <p className="text-xs text-text-muted">Kode</p>
                <p className="font-medium text-text">{masterDetail.kode || "-"}</p>
              </div>
              <div className="rounded-[8px] bg-surface-2 p-3">
                <p className="text-xs text-text-muted">Kategori</p>
                <p className="font-medium text-text">{masterDetail.kategori || "-"}</p>
              </div>
              <div className="rounded-[8px] bg-surface-2 p-3">
                <p className="text-xs text-text-muted">Supplier</p>
                <p className="font-medium text-text">
                  {masterDetail.palu?.supplier || masterDetail.tondano?.supplier || "-"}
                </p>
              </div>
              <div className="rounded-[8px] bg-surface-2 p-3">
                <p className="text-xs text-text-muted">Harga Modal (beli)</p>
                <p className="font-medium text-text">
                  {masterDetail.palu?.harga_beli || masterDetail.tondano?.harga_beli
                    ? formatRupiah(masterDetail.palu?.harga_beli || masterDetail.tondano?.harga_beli || 0)
                    : "-"}
                </p>
              </div>
            </div>
            <div className="rounded-[8px] border border-border p-3">
              <p className="mb-2 text-xs text-text-muted">Harga & Stok per Cabang</p>
              <div className="grid grid-cols-2 gap-2 text-sm">
                {(["palu", "tondano"] as const).map((k) => {
                  const row = masterDetail[k];
                  return (
                    <div key={k} className="rounded-[6px] bg-surface-2 p-2">
                      <p className="text-xs text-text-muted">
                        {k === "palu" ? "Palu" : "Tondano"}
                        {row ? ` · ${row.cabang}` : ""}
                      </p>
                      <p className="font-medium text-text">{row ? formatRupiah(row.harga_jual) : "-"}</p>
                      <p className="text-xs text-text-muted">stok {row ? row.stok : "-"}</p>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="rounded-[8px] border border-border p-3">
              <p className="mb-2 text-xs text-text-muted">Histori Perubahan</p>
              <div className="max-h-56 space-y-1.5 overflow-auto">
                {(masterHist?.history ?? []).length === 0 && (
                  <p className="text-xs text-text-muted">Belum ada perubahan tercatat.</p>
                )}
                {(masterHist?.history ?? []).map((h) => (
                  <div
                    key={h.id}
                    className="flex items-start justify-between gap-2 rounded-[6px] bg-surface-2 px-2 py-1.5 text-xs"
                  >
                    <div>
                      <span className="font-medium text-text">{h.field}</span>
                      <span className="text-text-muted">
                        : {h.old_value ?? "—"} → {h.new_value ?? "—"}
                      </span>
                      <p className="text-[10px] text-text-muted">
                        {h.source} · {h.actor}
                      </p>
                    </div>
                    <span className="whitespace-nowrap text-[10px] text-text-muted">
                      {new Date(h.created_at).toLocaleString("id-ID")}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
