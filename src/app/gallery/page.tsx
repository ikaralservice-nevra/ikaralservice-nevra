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
} from "lucide-react";
import { api } from "@/lib/api";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Label,
  Modal,
  PageHeader,
  Select,
  Skeleton,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import type { GalleryPhoto, Product } from "@/lib/types";

function formatBytes(bytes: number) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

type FilterKey = "all" | "image" | "video" | "audio" | "document";
const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "all", label: "Semua" },
  { key: "image", label: "Foto" },
  { key: "video", label: "Video" },
  { key: "audio", label: "Audio" },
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
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<GalleryPhoto | null>(null);
  const [linkTarget, setLinkTarget] = useState<GalleryPhoto | null>(null);
  const [linkProductId, setLinkProductId] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");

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

  const visible = useMemo(() => {
    if (filter === "all") return photos;
    if (filter === "image") return photos.filter(isImage);
    if (filter === "video") return photos.filter(isVideo);
    if (filter === "audio") return photos.filter(isAudio);
    return photos.filter((p) => !isImage(p) && !isVideo(p) && !isAudio(p));
  }, [photos, filter]);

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

      {loading ? (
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
                  <div className="absolute left-2 top-2 flex gap-1.5">
                    <Badge variant={p.productId ? "success" : "default"}>
                      {p.productId ? "Produk" : "Galeri"}
                    </Badge>
                    {p.source === "product" && <Badge variant="info">Auto</Badge>}
                  </div>
                </div>
                <div className="flex flex-col gap-2 p-3">
                  <div>
                    <p className="truncate text-sm font-semibold text-text">{p.productName || p.name}</p>
                    {p.caption && <p className="truncate text-xs text-text-muted">{p.caption}</p>}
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
                    <Button variant="danger" size="sm" title="Hapus" onClick={() => remove(p)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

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
    </div>
  );
}
