"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Package,
  Plus,
  Search,
  Pencil,
  Trash2,
  Boxes,
  Camera,
  Info,
  ImagePlus,
  ScanSearch,
  Sparkles,
  Percent,
  X,
  Loader2,
  FileText,
  Images,
  Eye,
  EyeOff,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatRupiah, formatNumber, cn } from "@/lib/utils";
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
  Textarea,
  Switch,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import type { GalleryPhoto, Product } from "@/lib/types";

interface FormState {
  name: string;
  sku: string;
  price: string;
  cost: string;
  brand: string;
  stock: string;
  category: string;
  description: string;
  sellingPoints: string;
  unit: string;
  active: boolean;
}

interface PickedImage {
  data: string; // base64 (no data: prefix)
  mediaType: string;
  preview: string; // data url for <img>
}

const emptyForm: FormState = {
  name: "",
  sku: "",
  price: "",
  cost: "",
  brand: "",
  stock: "",
  category: "",
  description: "",
  sellingPoints: "",
  unit: "pcs",
  active: true,
};

/** Konversi data URL (mis. WebP) → JPEG base64 (tanpa prefix) untuk kolom products.image. */
function previewToJpegBase64(src: string, maxDim = 900): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas tidak didukung"));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const jpeg = canvas.toDataURL("image/jpeg", 0.85);
      const m = jpeg.match(/^data:(.+?);base64,(.+)$/);
      if (!m) {
        reject(new Error("Konversi gambar ke JPEG gagal"));
        return;
      }
      resolve(m[2]);
    };
    img.onerror = () => reject(new Error("Gambar tidak valid"));
    img.src = src;
  });
}


/**
 * Baca & kompres foto di browser (canvas → WebP) sebelum dikirim ke API.
 * Mengurangi ukuran payload & biaya OCR AI, sekaligus menjaga aplikasi tetap ringan.
 */
function fileToPicked(file: File): Promise<PickedImage> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result);
      const img = new Image();
      img.onload = () => {
        const maxDim = 1400;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas tidak didukung"));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const preview = canvas.toDataURL("image/webp", 0.8);
        const match = preview.match(/^data:(.+?);base64,(.+)$/);
        if (!match) {
          reject(new Error("Kompres gambar gagal"));
          return;
        }
        resolve({ data: match[2], mediaType: match[1], preview });
      };
      img.onerror = () => reject(new Error("Gambar tidak valid"));
      img.src = src;
    };
    reader.onerror = () => reject(new Error("Gagal membaca file"));
    reader.readAsDataURL(file);
  });
}

const FIELD_LABELS: Record<string, string> = {
  created: "Dibuat",
  deleted: "Dihapus",
  name: "Nama",
  cost: "Harga Modal",
  price: "Harga Jual",
  stock: "Stok",
  publish: "Publish Galeri",
  import_master: "Import Master",
  master_import_update: "Update Import Master",
};

function fieldLabel(field: string): string {
  if (FIELD_LABELS[field]) return FIELD_LABELS[field];
  if (field.startsWith("price:")) return `Harga Jual ${field.slice(6)}`;
  return field;
}

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [detail, setDetail] = useState<Product | null>(null);
  // 28 Okt 2026 — icon mata: harga modal + histori (owner/admin saja)
  const [costs, setCosts] = useState<Record<string, number>>({});
  const [showCost, setShowCost] = useState(true);
  const [canSeeCost, setCanSeeCost] = useState(true);
  const [detailExtra, setDetailExtra] = useState<
    Awaited<ReturnType<typeof api.productHistory>> | null
  >(null);

  const [form, setForm] = useState<FormState>(emptyForm);
  const [images, setImages] = useState<PickedImage[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [existingMatch, setExistingMatch] = useState<string | null>(null);
  // Reverse image search (nama → gambar)
  const [searchTarget, setSearchTarget] = useState<Product | null>(null);
  const [searchQ, setSearchQ] = useState("");
  const [searchResults, setSearchResults] = useState<{ url: string; thumbnail: string | null; title: string; source: string | null }[]>([]);
  const [searching, setSearching] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  // ── 03 Sep 2026: Pilih foto dari Galeri (menu paling bawah) → jadi foto produk ──
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryPhotos, setGalleryPhotos] = useState<GalleryPhoto[]>([]);
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [pickedGalleryId, setPickedGalleryId] = useState<string | null>(null);
  // Bulk ubah harga jual (margin %)
  const [priceOpen, setPriceOpen] = useState(false);
  const [priceScope, setPriceScope] = useState("all");
  const [priceScopeVal, setPriceScopeVal] = useState("");
  const [priceMargin, setPriceMargin] = useState("");
  const [priceBranch, setPriceBranch] = useState("Palu");
  const [savingPrice, setSavingPrice] = useState(false);

  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const costOf = (p: Product): number => Number(p.cost ?? costs[p.id] ?? 0);

  const load = useCallback(async () => {
    const res = await api.products({ q, category });
    setProducts(res.products);
    setCategories(res.categories ?? []);
    // Harga modal diambil terpisah (endpoint khusus owner/admin).
    try {
      const c = await api.productCosts();
      setCosts(c.costs);
      setCanSeeCost(true);
    } catch {
      setCosts({});
      setCanSeeCost(false);
    }
  }, [q, category]);

  // Panel icon mata: harga cabang + supplier + histori.
  useEffect(() => {
    if (!detail) {
      setDetailExtra(null);
      return;
    }
    let alive = true;
    api
      .productHistory({ productId: detail.id })
      .then((r) => {
        if (alive) setDetailExtra(r);
      })
      .catch(() => {
        if (alive) setDetailExtra({ history: [], branchPrices: {}, supplier: "", master: null });
      });
    return () => {
      alive = false;
    };
  }, [detail]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const resetForm = () => {
    setForm(emptyForm);
    setImages([]);
    setPickedGalleryId(null);
  };

  const openCreate = () => {
    setEditing(null);
    resetForm();
    setPickedGalleryId(null);
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      name: p.name,
      sku: p.sku,
      price: String(p.price),
      cost: String(costOf(p)),
      brand: p.brand ?? "",
      stock: String(p.stock),
      category: p.category,
      description: p.description,
      sellingPoints: p.sellingPoints ?? "",
      unit: p.unit ?? "pcs",
      active: p.active,
    });
    setImages([]);
    setPickedGalleryId(null);
    setModalOpen(true);
  };

  const handleFiles = async (files: FileList | null, autoAnalyze = false) => {
    if (!files || files.length === 0) return;
    const picked: PickedImage[] = [];
    for (const file of Array.from(files)) {
      if (!file.type.startsWith("image/")) continue;
      try {
        picked.push(await fileToPicked(file));
      } catch (e) {
        toast({ title: (e as Error).message, variant: "error" });
      }
    }
    setImages((prev) => [...prev, ...picked]);
    // 02 Sep 2026: "Tambah dari Gambar" → langsung OCR/vision isi form otomatis.
    if (autoAnalyze && picked.length > 0) await analyze(picked);
  };

  const analyze = async (imgsArg?: PickedImage[]) => {
    const imgs = imgsArg ?? images;
    if (imgs.length === 0) {
      toast({ title: "Pilih atau ambil foto terlebih dahulu", variant: "error" });
      return;
    }
    setAnalyzing(true);
    try {
      const { draft, nameMatch } = await api.analyzeProduct(
        imgs.map((i) => ({ data: i.data, mediaType: i.mediaType }))
      );
      setExistingMatch(nameMatch ? nameMatch.name : null);
      setForm((prev) => ({
        ...prev,
        name: prev.name || draft.name,
        brand: prev.brand || draft.brand,
        category: prev.category || draft.category,
        description: prev.description || draft.description,
        sellingPoints: prev.sellingPoints || draft.sellingPoints.join("\n"),
        price: prev.price || String(draft.suggestedPrice || ""),
        cost: prev.cost || String(draft.cost || ""),
        stock: prev.stock || String(draft.stock || ""),
        sku: prev.sku || draft.sku,
        unit: prev.unit || draft.unit || "pcs",
      }));
      if (nameMatch) {
        toast({
          title: "Nama sudah ada di katalog",
          description: `Dipakai ulang: ${nameMatch.name} (SKU ${nameMatch.sku}). Sesuaikan sebelum simpan.`,
        });
      } else if (draft.ocrText) {
        toast({
          title: "AI selesai menganalisa foto",
          description: "OCR teks label juga terbaca. Silakan koreksi sebelum simpan.",
        });
      } else {
        toast({ title: "AI selesai menganalisa foto — silakan koreksi sebelum simpan" });
      }
    } catch (e) {
      const msg = (e as Error).message || "Gagal menganalisa foto";
      toast({ title: "Gagal menganalisa foto", description: msg, variant: "error" });
    } finally {
      setAnalyzing(false);
    }
  };

  const suggest = async () => {
    if (!form.name.trim()) {
      toast({ title: "Isi nama produk terlebih dahulu", variant: "error" });
      return;
    }
    setSuggesting(true);
    try {
      const { suggestion } = await api.suggestProduct({
        name: form.name.trim(),
        category: form.category,
      });
      setForm((prev) => ({
        ...prev,
        category: prev.category || suggestion.category,
        description: prev.description || suggestion.description,
        sellingPoints: prev.sellingPoints || suggestion.sellingPoints.join("\n"),
        price: prev.price || String(suggestion.suggestedPrice || ""),
      }));
      toast({ title: "Deskripsi & keunggulan dibuat oleh AI" });
    } catch (e) {
      toast({
        title: "Gagal generate konten",
        description: (e as Error).message,
        variant: "error",
      });
    } finally {
      setSuggesting(false);
    }
  };

  const buildDraftPayload = (): Partial<Product> => ({
    name: form.name,
    sku: form.sku,
    price: Number(form.price) || 0,
    cost: Number(form.cost) || 0,
    brand: form.brand,
    stock: Number(form.stock) || 0,
    category: form.category || "Umum",
    description: form.description,
    sellingPoints: form.sellingPoints,
    unit: form.unit || "pcs",
    active: form.active,
  });

  // ── 03 Sep 2026: Pilih foto dari Galeri (menu paling bawah) ──
  const openGalleryPicker = async () => {
    setGalleryOpen(true);
    setGalleryLoading(true);
    try {
      const { photos } = await api.galleryList();
      // Hanya foto — video/audio/dokumen tidak relevan sebagai foto produk.
      setGalleryPhotos(photos.filter((p) => p.mediaType.startsWith("image/")));
    } catch {
      toast({ title: "Gagal memuat galeri", variant: "error" });
    } finally {
      setGalleryLoading(false);
    }
  };

  const applyGalleryPhoto = async (photo: GalleryPhoto) => {
    // Ambil foto penuh dari galeri (raw WebP) lalu kompres di browser seperti upload —
    // supaya foto produk tetap kualitas penuh (thumb galeri hanya 240px, terlalu kecil).
    try {
      const res = await fetch(`/api/gallery/${photo.id}`);
      if (!res.ok) throw new Error("Gagal mengambil foto galeri");
      const blob = await res.blob();
      const file = new File([blob], photo.name || "galeri.webp", {
        type: photo.mediaType || "image/webp",
      });
      const picked = await fileToPicked(file);
      setImages([picked]);
      setPickedGalleryId(photo.id);
      setGalleryOpen(false);
      toast({ title: "Foto dipilih dari galeri", description: photo.name || "Galeri" });
    } catch {
      toast({ title: "Gagal memakai foto galeri", variant: "error" });
    }
  };

  const save = async () => {
    if (!form.name.trim()) {
      toast({ title: "Nama produk wajib diisi", variant: "error" });
      return;
    }
    setSaving(true);
    try {
      const payload = buildDraftPayload();
      // 02 Sep 2026: simpan foto pilihan sebagai foto produk (JPEG kompatibel halaman).
      if (images.length > 0) {
        try {
          payload.image = await previewToJpegBase64(images[0].preview);
        } catch {
          /* abai bila konversi gagal */
        }
      }
      let savedId: string | null = null;
      if (editing) {
        await api.updateProduct(editing.id, payload);
        savedId = editing.id;
        toast({ title: "Produk diperbarui" });
      } else {
        const res = await api.createProduct(payload);
        savedId = res.product?.id ?? null;
        toast({ title: "Produk ditambahkan" });
      }
      // 03 Sep 2026: tautkan dua arah produk ↔ galeri bila foto diambil dari galeri.
      if (pickedGalleryId && images.length > 0 && savedId) {
        try {
          await api.gallerySetAsProduct(pickedGalleryId, savedId);
        } catch {
          /* tautan tidak wajib berhasil — foto tetap tersimpan */
        }
      }
      setModalOpen(false);
      await load();
    } catch {
      toast({ title: "Gagal menyimpan produk", variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (p: Product) => {
    if (!confirm(`Hapus produk "${p.name}"?`)) return;
    setDeleting(true);
    try {
      await api.deleteProduct(p.id);
      toast({ title: "Produk dihapus" });
      await load();
    } catch {
      toast({ title: "Gagal menghapus produk", variant: "error" });
    } finally {
      setDeleting(false);
    }
  };

  const openScanSearch = (p: Product) => {
    setSearchTarget(p);
    setSearchQ(p.name);
    setSearchResults([]);
  };

  const runScanSearch = async () => {
    if (!searchTarget) return;
    setSearching(true);
    try {
      const { images } = await api.searchProductImages({ name: searchQ.trim() || searchTarget.name, category: searchTarget.category });
      setSearchResults(images);
      if (images.length === 0) {
        toast({ title: "Tidak ada gambar", description: "Coba kata kunci lain / deskripsi lebih spesifik.", variant: "error" });
      }
    } catch (e) {
      const msg = (e as Error).message || "Gagal mencari gambar";
      toast({ title: "Cari gambar gagal", description: msg, variant: "error" });
    } finally {
      setSearching(false);
    }
  };

  const applySearchImage = async (hit: { url: string; title: string }) => {
    if (!searchTarget) return;
    try {
      await api.setProductImageFromUrl({ productId: searchTarget.id, url: hit.url, addToGallery: true });
      setSearchTarget(null);
      setSearchResults([]);
      await load();
      toast({ title: "Foto produk diperbarui", description: "Gambar diunduh, diberi watermark logo iKARAL, & ditautkan ke produk." });
    } catch (e) {
      toast({ title: "Gagal set foto", description: (e as Error).message, variant: "error" });
    }
  };

  const brands = Array.from(new Set(products.map((p) => p.brand).filter(Boolean))).sort();

  const openPriceModal = () => {
    setPriceScope("all");
    setPriceScopeVal("");
    setPriceMargin("");
    setPriceBranch("Palu");
    setPriceOpen(true);
  };

  const applyBulkPrice = async () => {
    const margin = Number(priceMargin);
    if (!Number.isFinite(margin)) {
      toast({ title: "Masukkan nilai margin yang valid", variant: "error" });
      return;
    }
    if (!["all", "category", "brand"].includes(priceScope)) {
      toast({ title: "Pilih scope yang valid", variant: "error" });
      return;
    }
    if (priceScope !== "all" && !priceScopeVal) {
      toast({ title: `Pilih ${priceScope === "category" ? "kategori" : "merk"}`, variant: "error" });
      return;
    }
    setSavingPrice(true);
    try {
      const res = await api.bulkPriceUpdate({ margin, scope: { type: priceScope, value: priceScopeVal || undefined }, branch: priceBranch });
      setPriceOpen(false);
      await load();
      const contoh = Math.round(100000 * (1 + margin / 100)).toLocaleString("id-ID");
      toast({
        title: "Harga jual diperbarui",
        description: `${res.updated} barang diubah (${res.branch || "semua cabang"}). Contoh: modal 100.000, margin ${margin}% → harga jual ${contoh}.`,
      });
    } catch (e) {
      toast({ title: "Gagal ubah harga", description: (e as Error).message, variant: "error" });
    } finally {
      setSavingPrice(false);
    }
  };

  const marginPct = (p: Product): number | null => {
    const cost = costOf(p);
    const price = Number(p.price ?? 0);
    if (!cost || !price || price <= 0) return null;
    return ((price - cost) / price) * 100;
  };

  return (
    <div className="w-full min-w-0 space-y-6">
      <PageHeader
        title="Produk / Katalog"
        description="Kelola katalog produk, harga, dan stok kamu."
        actions={
          <>
            <Button variant="secondary" onClick={openPriceModal}>
              <Percent className="h-4 w-4" /> Ubah Harga Jual
            </Button>
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Tambah Produk
            </Button>
          </>
        }
      />

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={async (e) => {
          e.target.value = "";
          setEditing(null);
          resetForm();
          setModalOpen(true);
          await handleFiles(e.target.files, true);
        }}
      />

      <div className="flex w-full min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama atau SKU…" className="pl-9" />
        </div>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full sm:w-56 sm:shrink-0">
          <option value="">Semua Kategori</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      </div>

      <div className="w-full min-w-0">
        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {[...Array(8)].map((_, i) => <Skeleton key={i} className="h-40" />)}
          </div>
        ) : products.length === 0 ? (
          <EmptyState
            icon={<Package className="h-6 w-6" />}
            title="Belum ada produk"
            description="Tambahkan produk pertama kamu untuk mulai berjualan."
            action={
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" /> Tambah Produk
              </Button>
            }
          />
        ) : (
          <div className="w-full min-w-0 overflow-x-auto rounded-[8px] border border-border">
            <table className="w-full min-w-[1120px] table-fixed text-sm">
              <colgroup>
                <col className="w-[72px]" />
                <col className="w-[23%]" />
                <col className="w-[11%]" />
                <col className="w-[14%]" />
                <col className="w-[12%]" />
                <col className="w-[9%]" />
                <col className="w-[12%]" />
                <col className="w-[8%]" />
                <col className="w-[10%]" />
                <col className="w-[120px]" />
              </colgroup>
              <thead>
                <tr className="border-b border-border bg-surface-2 text-left text-xs uppercase tracking-wide text-text-muted">
                  <th className="w-[72px] px-3 py-2.5">Foto</th>
                  <th className="px-3 py-2.5">Nama Barang</th>
                  <th className="px-3 py-2.5">Merk</th>
                  <th className="px-3 py-2.5">Kategori</th>
                  <th className="px-3 py-2.5 text-right">
                    <span className="inline-flex items-center gap-1">
                      Harga Modal
                      {canSeeCost && (
                        <button
                          type="button"
                          title={showCost ? "Sembunyikan harga modal" : "Tampilkan harga modal"}
                          onClick={() => setShowCost((v) => !v)}
                          className="rounded p-0.5 text-text-muted hover:text-text"
                        >
                          {showCost ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        </button>
                      )}
                    </span>
                  </th>
                  <th className="px-3 py-2.5 text-right">Margin %</th>
                  <th className="px-3 py-2.5 text-right">Harga Jual</th>
                  <th className="px-3 py-2.5 text-center">Stok</th>
                  <th className="px-3 py-2.5 text-center">Deskripsi</th>
                  <th className="px-3 py-2.5 w-24"></th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => {
                  const m = marginPct(p);
                  return (
                    <tr key={p.id} className="border-b border-border last:border-0 hover:bg-surface-2/60">
                      <td className="px-3 py-2">
                        {p.image ? (
                          <img
                            src={p.image.startsWith("/") || p.image.startsWith("http") ? p.image : `data:image/jpeg;base64,${p.image}`}
                            alt={p.name}
                            className="h-11 w-11 rounded-[6px] border border-border object-cover"
                          />
                        ) : (
                          <div className="flex h-11 w-11 items-center justify-center rounded-[6px] bg-surface-2 text-text-muted">
                            <Boxes className="h-5 w-5" />
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <p className="font-medium text-text">{p.name}</p>
                        <p className="text-xs text-text-muted">{p.sku}</p>
                      </td>
                      <td className="px-3 py-2 text-text-muted">{p.brand || "-"}</td>
                      <td className="px-3 py-2 text-text-muted">{p.category}</td>
                      <td className="px-3 py-2 text-right text-text-muted">
                        {!canSeeCost ? "-" : !showCost ? "•••" : costOf(p) > 0 ? formatRupiah(costOf(p)) : "-"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {m !== null ? (
                          <span className={"font-semibold " + (m >= 30 ? "text-success" : m >= 15 ? "text-warning" : "text-danger")}>
                            {m.toFixed(0)}%
                          </span>
                        ) : (
                          <span className="text-text-muted">-</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-text">{formatRupiah(p.price)}</td>
                      <td className="px-3 py-2 text-center">
                        {p.stock === 0 ? (
                          <Badge variant="warning">Habis</Badge>
                        ) : (
                          <span className="text-text">{formatNumber(p.stock)}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <Button
                          variant="ghost"
                          size="sm"
                          title="Lihat deskripsi & detail"
                          onClick={() => setDetail(p)}
                        >
                          <FileText className="h-4 w-4" />
                        </Button>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="sm" title="Modal, harga cabang & histori (icon mata)" onClick={() => setDetail(p)}>
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="sm" title="Cari gambar dari AI (nama → gambar)" onClick={() => openScanSearch(p)}>
                            <ScanSearch className="h-4 w-4" />
                          </Button>
                          <Button variant="secondary" size="sm" onClick={() => openEdit(p)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="danger" size="sm" onClick={() => remove(p)} disabled={deleting}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Produk" : "Tambah Produk"}
        description={editing ? "Perbarui detail produk." : "Isi detail produk baru."}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button onClick={save} loading={saving}>
              {editing ? "Simpan Perubahan" : "Tambahkan"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {/* Photo upload / camera */}
          <div className="rounded-[8px] border border-border p-3">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-medium text-text">Foto Produk (opsional)</p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => cameraRef.current?.click()}>
                  <Camera className="h-3.5 w-3.5" /> Kamera
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fileRef.current?.click()}
                >
                  <ImagePlus className="h-3.5 w-3.5" /> Upload
                </Button>
                <Button variant="outline" size="sm" onClick={openGalleryPicker}>
                  <Images className="h-3.5 w-3.5" /> Galeri
                </Button>
              </div>
            </div>

            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={async (e) => {
                await handleFiles(e.target.files);
                e.target.value = "";
              }}
            />

            {images.length > 0 ? (
              <div className="flex flex-wrap gap-3">
                {images.map((img, i) => (
                  <div key={i} className="relative">
                    <img
                      src={img.preview}
                      alt={`Foto ${i + 1}`}
                      className="h-20 w-20 rounded-[8px] border border-border object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                      aria-label={`Hapus foto ${i + 1}`}
                      className="icon-button absolute -right-1.5 -top-1.5 rounded-full p-0.5"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="flex h-20 w-20 items-center justify-center rounded-[8px] border border-dashed border-border text-text-muted hover:bg-surface-2"
                >
                  <Plus className="h-5 w-5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => cameraRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-1 rounded-[8px] border border-dashed border-border py-6 text-text-muted hover:bg-surface-2"
              >
                <Camera className="h-6 w-6" />
                <span className="text-xs">Ambil foto atau upload untuk dianalisa AI</span>
              </button>
            )}

            {images.length > 0 && (
              <div className="mt-3">
                <Button onClick={() => analyze()} loading={analyzing} className="w-full" variant="secondary">
                  {analyzing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  Analisa Foto dengan AI (isi otomatis form)
                </Button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              {existingMatch && !editing && (
              <div className="rounded-[8px] border border-info/30 bg-info/10 p-3 text-sm">
                <div className="flex items-start gap-2">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" />
                  <div>
                    <p className="font-medium text-text">
                      Nama sudah ada di katalog: <b>{existingMatch}</b>
                    </p>
                    <p className="text-xs text-text-muted">
                      AI memakai ulang nama ini agar tidak duplikat. Cek/cocokkan sebelum menyimpan.
                    </p>
                  </div>
                </div>
              </div>
            )}
            <Label>Nama Produk *</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="cth. Vitamin C Serum" />
            </div>
            <div>
              <Label>SKU</Label>
              <Input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="SKU-1234" />
            </div>
            <div>
              <Label>Kategori</Label>
              <Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="cth. Serum" list="cat-list" />
              <datalist id="cat-list">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div>
              <Label>Merk</Label>
              <Input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="cth. Samsung / Apple / Xiaomi" />
            </div>
            <div>
              <Label>Harga Modal (IDR) — internal, tidak terlihat AI</Label>
              <Input type="number" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} placeholder="0" />
            </div>
            <div>
              <Label>Harga Jual (IDR)</Label>
              <Input type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="0" />
            </div>
            <div>
              <Label>Stok</Label>
              <Input type="number" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} placeholder="0" />
            </div>
            <div>
              <Label>Satuan</Label>
              <Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="pcs / box / ml / gr" />
            </div>
            <div className="sm:col-span-2">
              <div className="mb-1.5 flex items-center justify-between">
                <Label className="mb-0">Deskripsi</Label>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={suggest}
                  loading={suggesting}
                  disabled={!form.name.trim()}
                >
                  <Sparkles className="h-3.5 w-3.5 text-primary" /> AI
                </Button>
              </div>
              <Textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Deskripsi singkat produk…" />
            </div>
            <div className="sm:col-span-2">
              <Label>Keunggulan / Selling Points</Label>
              <Textarea
                rows={3}
                value={form.sellingPoints}
                onChange={(e) => setForm({ ...form, sellingPoints: e.target.value })}
                placeholder={"Satu keunggulan per baris, contoh:\nMencerahkan kulit\nMengandung Vitamin C 10%"}
              />
            </div>
            <div className="sm:col-span-2 flex items-center justify-between rounded-[8px] border border-border p-3">
              <div>
                <p className="text-sm font-medium text-text">Produk Aktif</p>
                <p className="text-xs text-text-muted">Tampilkan produk ini di katalog penjualan.</p>
              </div>
              <Switch checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} />
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        open={galleryOpen}
        onClose={() => setGalleryOpen(false)}
        title="Pilih dari Galeri"
        description="Foto dari media galeri — terhubung otomatis ke produk."
        size="lg"
        footer={
          <Button variant="ghost" onClick={() => setGalleryOpen(false)}>
            Tutup
          </Button>
        }
      >
        {galleryLoading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="aspect-square w-full rounded-[8px]" />
            ))}
          </div>
        ) : galleryPhotos.length === 0 ? (
          <EmptyState
            icon={<Images className="h-8 w-8" />}
            title="Galeri kosong"
            description="Belum ada foto di galeri. Upload dulu di menu Galeri Foto, atau pakai kamera/upload di form ini."
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {galleryPhotos.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyGalleryPhoto(p)}
                className="group relative overflow-hidden rounded-[8px] border border-border bg-surface-2"
                title={`Pakai: ${p.name || "Galeri"}`}
              >
                <div className="aspect-square">
                  <img
                    src={`data:${p.mediaType};base64,${p.thumb}`}
                    alt={p.name || "foto galeri"}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                </div>
                <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/60 to-transparent p-2 opacity-0 transition group-hover:opacity-100">
                  <span className="line-clamp-2 text-left text-[11px] text-white">
                    {p.name || "Galeri"}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </Modal>

      <Modal
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={detail?.name ?? "Identitas Barang"}
        description="Detail identitas & data internal barang."
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDetail(null)}>
              Tutup
            </Button>
            <Button
              onClick={() => {
                if (detail) openEdit(detail);
                setDetail(null);
              }}
            >
              <Pencil className="h-4 w-4" /> Edit
            </Button>
          </>
        }
      >
        {detail && (
          <div className="space-y-4">
            {detail.image && (
              <img
                src={`data:image/jpeg;base64,${detail.image}`}
                alt={detail.name}
                className="max-h-64 w-full rounded-[8px] border border-border object-contain"
              />
            )}
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-[8px] bg-surface-2 p-3">
                <p className="text-xs text-text-muted">SKU</p>
                <p className="font-medium text-text">{detail.sku}</p>
              </div>
              <div className="rounded-[8px] bg-surface-2 p-3">
                <p className="text-xs text-text-muted">Kategori</p>
                <p className="font-medium text-text">{detail.category}</p>
              </div>
              <div className="rounded-[8px] bg-surface-2 p-3">
                <p className="text-xs text-text-muted">Merk</p>
                <p className="font-medium text-text">{detail.brand || "-"}</p>
              </div>
              <div className="rounded-[8px] bg-surface-2 p-3">
                <p className="text-xs text-text-muted">Satuan</p>
                <p className="font-medium text-text">{detail.unit || "pcs"}</p>
              </div>
              <div className="rounded-[8px] bg-surface-2 p-3">
                <p className="text-xs text-text-muted">Harga Modal</p>
                <p className="font-medium text-text">{Number(detail.cost ?? 0) > 0 ? formatRupiah(Number(detail.cost)) : "-"}</p>
              </div>
              <div className="rounded-[8px] bg-surface-2 p-3">
                <p className="text-xs text-text-muted">Margin</p>
                <p className={"font-medium " + (marginPct(detail) !== null && (marginPct(detail) ?? 0) >= 30 ? "text-success" : "text-text")}>
                  {marginPct(detail) !== null ? `${(marginPct(detail) ?? 0).toFixed(0)}%` : "-"}
                </p>
              </div>
              <div className="rounded-[8px] bg-surface-2 p-3">
                <p className="text-xs text-text-muted">Harga Jual</p>
                <p className="font-semibold text-text">{formatRupiah(detail.price)}</p>
              </div>
              <div className="rounded-[8px] bg-surface-2 p-3">
                <p className="text-xs text-text-muted">Stok</p>
                <p className="font-medium text-text">{formatNumber(detail.stock)}</p>
              </div>
              <div className="rounded-[8px] bg-surface-2 p-3">
                <p className="text-xs text-text-muted">Terjual</p>
                <p className="font-medium text-text">{formatNumber(detail.sold)}</p>
              </div>
              <div className="rounded-[8px] bg-surface-2 p-3">
                <p className="text-xs text-text-muted">Status</p>
                <p className="font-medium text-text">{detail.active ? "Aktif" : "Nonaktif"}</p>
              </div>
            </div>
            {detail.description && (
              <div className="rounded-[8px] border border-border p-3">
                <p className="mb-1 text-xs text-text-muted">Deskripsi</p>
                <p className="text-sm text-text">{detail.description}</p>
              </div>
            )}
            {detail.sellingPoints && (
              <div className="rounded-[8px] border border-border p-3">
                <p className="mb-1 text-xs text-text-muted">Keunggulan</p>
                <p className="whitespace-pre-line text-sm text-text">{detail.sellingPoints}</p>
              </div>
            )}

            {/* 28 Okt 2026 — icon mata: harga per cabang + supplier */}
            <div className="rounded-[8px] border border-border p-3">
              <p className="mb-2 text-xs text-text-muted">Harga per Cabang</p>
              <div className="grid grid-cols-2 gap-2 text-sm">
                {["Palu", "Tondano"].map((b) => {
                  const bp = detailExtra?.branchPrices?.[b];
                  return (
                    <div key={b} className="rounded-[6px] bg-surface-2 p-2">
                      <p className="text-xs text-text-muted">{b}</p>
                      <p className="font-medium text-text">{bp ? formatRupiah(bp.price) : "-"}</p>
                      <p className="text-xs text-text-muted">
                        stok {bp ? formatNumber(bp.stock) : "-"}
                        {canSeeCost && bp && typeof bp.cost === "number" && bp.cost > 0
                          ? ` · modal ${formatRupiah(bp.cost)}`
                          : ""}
                      </p>
                    </div>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-text-muted">
                Supplier: <span className="text-text">{detailExtra?.supplier || "-"}</span>
              </p>
            </div>

            {/* 28 Okt 2026 — icon mata: histori perubahan */}
            <div className="rounded-[8px] border border-border p-3">
              <p className="mb-2 text-xs text-text-muted">Histori Perubahan</p>
              <div className="max-h-56 space-y-1.5 overflow-auto">
                {(detailExtra?.history ?? []).length === 0 && (
                  <p className="text-xs text-text-muted">Belum ada perubahan tercatat.</p>
                )}
                {(detailExtra?.history ?? []).map((h) => (
                  <div
                    key={h.id}
                    className="flex items-start justify-between gap-2 rounded-[6px] bg-surface-2 px-2 py-1.5 text-xs"
                  >
                    <div>
                      <span className="font-medium text-text">{fieldLabel(h.field)}</span>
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

      <Modal
        open={searchTarget !== null}
        onClose={() => setSearchTarget(null)}
        title="Cari Gambar Produk (AI)"
        description="Masukkan nama produk untuk mencari gambarnya. Pilih salah satu, lalu dipasang sebagai foto produk (auto watermark)."
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setSearchTarget(null)}>
              Batal
            </Button>
          </>
        }
      >
        {searchTarget && (
          <div className="space-y-4">
            <div className="flex gap-2">
              <Input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Nama produk / kata kunci"
                onKeyDown={(e) => { if (e.key === "Enter") runScanSearch(); }}
              />
              <Button onClick={runScanSearch} loading={searching}>
                {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanSearch className="h-4 w-4" />}
                Cari
              </Button>
            </div>
            <p className="text-xs text-text-muted">
              Produk: <b>{searchTarget.name}</b> · {searchTarget.sku} · {searchTarget.category}
            </p>
            {searchResults.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {searchResults.map((r, i) => (
                  <button
                    key={i}
                    onClick={() => applySearchImage(r)}
                    className="group relative overflow-hidden rounded-[8px] border border-border bg-surface-2"
                    title={`Pakai: ${r.title}`}
                  >
                    <div className="aspect-square">
                      <img
                        src={r.thumbnail || r.url}
                        alt={r.title || "gambar"}
                        className="h-full w-full object-cover"
                        loading="lazy"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                    <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/60 to-transparent p-2 opacity-0 transition group-hover:opacity-100">
                      <span className="line-clamp-2 text-left text-[11px] text-white">{r.title || "Gambar"}</span>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              !searching && (
                <div className="rounded-[8px] border border-dashed border-border p-6 text-center text-sm text-text-muted">
                  {searchResults.length === 0
                    ? "Belum ada hasil. Klik Cari untuk mencari gambar dari nama produk."
                    : "Tidak ada hasil."}
                </div>
              )
            )}
            <p className="text-xs text-text-muted">
              Butuh <b>SERPAPI_KEY</b> di .env agar pencarian gambar aktif. Kalau belum diisi, akan muncul pesan konfigurasi.
            </p>
          </div>
        )}
      </Modal>

      <Modal
        open={priceOpen}
        onClose={() => setPriceOpen(false)}
        title="Ubah Harga Jual Massal (Margin %)"
        description="Ubah harga jual banyak barang sekaligus dengan nilai margin. Hanya barang dengan harga modal (cost > 0) yang diubah."
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPriceOpen(false)}>
              Batal
            </Button>
            <Button onClick={applyBulkPrice} loading={savingPrice}>
              <Percent className="h-4 w-4" /> Ubah Harga
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <Label>Cabang Harga</Label>
            <Select value={priceBranch} onChange={(e) => setPriceBranch(e.target.value)}>
              <option value="Palu">Palu</option>
              <option value="Tondano">Tondano</option>
            </Select>
            <p className="mt-1 text-xs text-text-muted">
              Modal & harga jual yang diubah adalah milik cabang ini. Harga cabang lain tidak tersentuh.
            </p>
          </div>
          <div>
            <Label>Berdasarkan</Label>
            <Select value={priceScope} onChange={(e) => { setPriceScope(e.target.value); setPriceScopeVal(""); }}>
              <option value="all">Semua Barang</option>
              <option value="category">Kategori</option>
              <option value="brand">Merek</option>
            </Select>
          </div>
          {priceScope === "category" && (
            <div>
              <Label>Kategori</Label>
              <Select value={priceScopeVal} onChange={(e) => setPriceScopeVal(e.target.value)}>
                <option value="">— Pilih kategori —</option>
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </Select>
            </div>
          )}
          {priceScope === "brand" && (
            <div>
              <Label>Merek</Label>
              <Select value={priceScopeVal} onChange={(e) => setPriceScopeVal(e.target.value)}>
                <option value="">— Pilih merek —</option>
                {brands.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </Select>
            </div>
          )}
          <div>
            <Label>Nilai Margin (%)</Label>
            <Input
              type="number"
              value={priceMargin}
              onChange={(e) => setPriceMargin(e.target.value)}
              placeholder="cth. 20 untuk margin 20%"
            />
          </div>
          <div className="rounded-[8px] bg-surface-2 p-3 text-sm">
            <p className="text-xs text-text-muted">Contoh</p>
            <p className="font-medium text-text">
              Modal 100.000 + margin {priceMargin || 0}% → harga jual{" "}
              {Number.isFinite(Number(priceMargin))
                ? Math.round(100000 * (1 + Number(priceMargin) / 100)).toLocaleString("id-ID")
                : 100000}
            </p>
          </div>
          <p className="text-xs text-text-muted">
            Rumus: <b>harga jual = modal × (1 + margin/100)</b>. Perubahan tidak memengaruhi harga modal.
          </p>
        </div>
      </Modal>
    </div>
  );
}