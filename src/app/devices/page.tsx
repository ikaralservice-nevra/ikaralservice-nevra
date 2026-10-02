"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Smartphone,
  Plus,
  QrCode,
  Trash2,
  Plug,
  ScrollText,
  CheckCircle2,
  XCircle,
  RefreshCw,
  PauseCircle,
  PlayCircle,
} from "lucide-react";
import { api } from "@/lib/api";
import { cn, initials } from "@/lib/utils";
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
import type { Agent, Device } from "@/lib/types";

interface ModalState {
  mode: "add" | "cloud" | "bind" | "qr" | "logs";
  device?: Device;
}

export default function DevicesPage() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pausingId, setPausingId] = useState<string | null>(null);

  const [modal, setModal] = useState<ModalState | null>(null);

  // add form
  const [addForm, setAddForm] = useState({ name: "", number: "" });

  // cloud form
  const [cloudForm, setCloudForm] = useState({
    wabaId: "",
    phoneNumberId: "",
    token: "",
    verifyToken: "",
  });

  // QR polling
  const [qr, setQr] = useState<string | null>(null);
  const [qrStatus, setQrStatus] = useState("");
  const qrTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  // logs
  const [logs, setLogs] = useState<{ id: string; event: string; detail: string; createdAt: string }[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  const { toast } = useToast();

  const load = useCallback(async () => {
    const [d, a] = await Promise.all([api.devices(), api.agents()]);
    setDevices(d.devices);
    setAgents(a.agents);
  }, []);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  useEffect(() => {
    return () => {
      if (qrTimer.current) clearInterval(qrTimer.current);
    };
  }, []);

  const startQr = async (device: Device) => {
    setModal({ mode: "qr", device });
    setQr(null);
    setQrStatus("Memulai…");
    if (qrTimer.current) clearInterval(qrTimer.current);

    const poll = async () => {
      try {
        const res = await api.deviceQr(device.id);
        setQr(res.qr);
        setQrStatus(res.status);
        if (res.status === "connected") {
          if (qrTimer.current) clearInterval(qrTimer.current);
          toast({ title: "Nomor WA terhubung" });
          await load();
          setModal(null);
        }
      } catch {
        /* keep polling */
      }
    };
    await poll();
    qrTimer.current = setInterval(poll, 2500);
  };

  const stopQr = async (device: Device) => {
    try {
      await api.stopDeviceQr(device.id);
      toast({ title: "Sesi QR dihentikan" });
      await load();
      if (modal?.mode === "qr") setModal(null);
    } catch {
      toast({ title: "Gagal menghentikan sesi", variant: "error" });
    }
  };

  const openCloud = (device: Device) => {
    setCloudForm({
      wabaId: device.wabaId ?? "",
      phoneNumberId: device.phoneNumberId ?? "",
      token: "",
      verifyToken: device.verifyToken ?? "",
    });
    setModal({ mode: "cloud", device });
  };

  const saveCloud = async () => {
    if (!modal?.device) return;
    if (!cloudForm.phoneNumberId.trim()) {
      toast({ title: "Phone Number ID wajib diisi", variant: "error" });
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        connectionType: "cloud",
        wabaId: cloudForm.wabaId,
        phoneNumberId: cloudForm.phoneNumberId,
        verifyToken: cloudForm.verifyToken,
      };
      if (cloudForm.token.trim()) payload.token = cloudForm.token.trim();
      await api.updateDevice(modal.device.id, payload);
      toast({ title: "Konfigurasi Cloud API disimpan" });
      setModal(null);
      await load();
    } catch (e) {
      toast({ title: "Gagal menyimpan", description: (e as Error).message, variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const addDevice = async () => {
    if (!addForm.name.trim() || !addForm.number.trim()) {
      toast({ title: "Nama dan nomor wajib diisi", variant: "error" });
      return;
    }
    setSaving(true);
    try {
      await api.createDevice(addForm);
      toast({ title: "Perangkat ditambahkan" });
      setModal(null);
      setAddForm({ name: "", number: "" });
      await load();
    } catch {
      toast({ title: "Gagal menambahkan perangkat", variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (device: Device) => {
    if (!confirm(`Hapus perangkat "${device.name}"?`)) return;
    try {
      await api.deleteDevice(device.id);
      toast({ title: "Perangkat dihapus" });
      await load();
    } catch {
      toast({ title: "Gagal menghapus", variant: "error" });
    }
  };

  // Tombol pause AI per nomor (21 Agu 2026): saat pause, AI agent berhenti
  // merespon nomor ini — pesan masuk tetap tersimpan di inbox.
  const togglePause = async (device: Device) => {
    setPausingId(device.id);
    try {
      await api.updateDevice(device.id, { aiPaused: !device.aiPaused });
      toast({
        title: device.aiPaused ? "AI aktif kembali" : "AI di-pause — auto-reply mati",
        variant: device.aiPaused ? "success" : "info",
      });
      await load();
    } catch {
      toast({ title: "Gagal ubah status AI", variant: "error" });
    } finally {
      setPausingId(null);
    }
  };

  const openBind = (device: Device) => {
    setModal({ mode: "bind", device });
  };

  const toggleAgent = async (device: Device, agentId: string) => {
    const current = device.agentIds ?? [];
    const next = current.includes(agentId)
      ? current.filter((x) => x !== agentId)
      : [...current, agentId];
    try {
      await api.updateDevice(device.id, { agentIds: next });
      setDevices((prev) => prev.map((d) => (d.id === device.id ? { ...d, agentIds: next } : d)));
      setModal((m) =>
        m?.device ? { ...m, device: { ...m.device, agentIds: next } } : m
      );
    } catch {
      toast({ title: "Gagal memperbarui binding", variant: "error" });
    }
  };

  const openLogs = async (device: Device) => {
    setModal({ mode: "logs", device });
    setLogs([]);
    setLogsLoading(true);
    try {
      const res = await api.deviceLogs(device.id);
      setLogs(res.logs);
    } catch {
      toast({ title: "Gagal memuat log", variant: "error" });
    } finally {
      setLogsLoading(false);
    }
  };

  const statusMeta = (d: Device) => {
    if (d.connectionType === "cloud") {
      return d.hasToken
        ? { label: "Terhubung (Cloud)", variant: "success" as const }
        : { label: "Belum dikonfigurasi", variant: "warning" as const };
    }
    if (d.status === "connected") return { label: "Terhubung", variant: "success" as const };
    if (d.status === "connecting") return { label: "Menunggu scan", variant: "warning" as const };
    return { label: "Terputus", variant: "danger" as const };
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Perangkat / Nomor WA"
        description="Kelola koneksi WhatsApp via QR (Baileys) atau Cloud API resmi."
        actions={
          <Button onClick={() => { setAddForm({ name: "", number: "" }); setModal({ mode: "add" }); }}>
            <Plus className="h-4 w-4" /> Tambah Nomor
          </Button>
        }
      />

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[...Array(2)].map((_, i) => <Skeleton key={i} className="h-32" />)}
        </div>
      ) : devices.length === 0 ? (
        <EmptyState
          icon={<Smartphone className="h-6 w-6" />}
          title="Belum ada nomor WA"
          description="Tambahkan nomor untuk mulai terhubung dengan pelanggan."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {devices.map((d) => {
            const s = statusMeta(d);
            return (
              <Card key={d.id} className="p-5">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft text-primary">
                      <Smartphone className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-text">{d.name}</p>
                      <p className="text-xs text-text-muted">{d.number}</p>
                    </div>
                  </div>
                  <Badge variant={s.variant}>{s.label}</Badge>
                </div>

                <div className="mt-2 flex items-center gap-2 text-xs text-text-muted">
                  <span>Jenis: {d.connectionType === "qr" ? "QR (Baileys)" : "Cloud API"}</span>
                  {d.connectionType === "cloud" && (
                    d.webhookVerified ? (
                      <span className="flex items-center gap-1 text-success"><CheckCircle2 className="h-3 w-3" /> Webhook OK</span>
                    ) : (
                      <span className="flex items-center gap-1 text-warning"><XCircle className="h-3 w-3" /> Webhook belum diverifikasi</span>
                    )
                  )}
                  {d.aiPaused ? (
                    <span className="flex items-center gap-1 font-semibold text-warning"><PauseCircle className="h-3 w-3" /> AI di-pause</span>
                  ) : (
                    <span className="flex items-center gap-1 text-success"><PlayCircle className="h-3 w-3" /> AI aktif</span>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  {d.connectionType === "qr" && d.status !== "connected" && (
                    <Button variant="primary" size="sm" onClick={() => startQr(d)}>
                      <QrCode className="h-3.5 w-3.5" /> Hubungkan (QR)
                    </Button>
                  )}
                  {d.connectionType === "qr" && d.status !== "connected" && (
                    <Button variant="outline" size="sm" onClick={async () => {
                      await api.updateDevice(d.id, { connectionType: "cloud" });
                      openCloud(d);
                    }}>
                      Pakai Cloud API
                    </Button>
                  )}
                  <Button variant="outline" size="sm" onClick={() => openBind(d)}>
                    <Plug className="h-3.5 w-3.5" /> Binding Agent
                  </Button>
                  <Button
                    variant={d.aiPaused ? "primary" : "outline"}
                    size="sm"
                    loading={pausingId === d.id}
                    onClick={() => togglePause(d)}
                  >
                    {d.aiPaused ? <PlayCircle className="h-3.5 w-3.5" /> : <PauseCircle className="h-3.5 w-3.5" />}
                    {d.aiPaused ? "Aktifkan AI" : "Pause AI"}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => openLogs(d)}>
                    <ScrollText className="h-3.5 w-3.5" /> Log
                  </Button>
                  <Button variant="danger" size="sm" onClick={() => remove(d)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add modal */}
      <Modal
        open={modal?.mode === "add"}
        onClose={() => setModal(null)}
        title="Tambah Nomor WA"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModal(null)}>Batal</Button>
            <Button onClick={addDevice} loading={saving}>Tambahkan</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <Label>Nama Perangkat *</Label>
            <Input value={addForm.name} onChange={(e) => setAddForm({ ...addForm, name: e.target.value })} placeholder="cth. WA CS 3" />
          </div>
          <div>
            <Label>Nomor WA *</Label>
            <Input value={addForm.number} onChange={(e) => setAddForm({ ...addForm, number: e.target.value })} placeholder="628xxxxxxxxxx" />
          </div>
        </div>
      </Modal>

      {/* Cloud API modal */}
      <Modal
        open={modal?.mode === "cloud"}
        onClose={() => setModal(null)}
        title="WhatsApp Cloud API"
        description="Isi kredensial dari Meta Business. Callback URL & Verify Token dipakai di dashboard Meta."
        footer={
          <>
            <Button variant="ghost" onClick={() => setModal(null)}>Batal</Button>
            <Button onClick={saveCloud} loading={saving}>Simpan</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-[8px] border border-border bg-surface-2 p-3 text-xs">
            <p className="font-semibold text-text">Callback URL:</p>
            <code className="text-primary">{typeof window !== "undefined" ? window.location.origin : ""}/api/wa/webhook</code>
            <p className="mt-2 font-semibold text-text">Verify Token:</p>
            <code className="text-primary">{cloudForm.verifyToken || "(isi di bawah)"}</code>
          </div>
          <div>
            <Label>WABA ID</Label>
            <Input value={cloudForm.wabaId} onChange={(e) => setCloudForm({ ...cloudForm, wabaId: e.target.value })} />
          </div>
          <div>
            <Label>Phone Number ID</Label>
            <Input value={cloudForm.phoneNumberId} onChange={(e) => setCloudForm({ ...cloudForm, phoneNumberId: e.target.value })} />
          </div>
          <div>
            <Label>Token Akses</Label>
            <Input type="password" value={cloudForm.token} onChange={(e) => setCloudForm({ ...cloudForm, token: e.target.value })} placeholder="EAAG..." />
          </div>
          <div>
            <Label>Token Verifikasi</Label>
            <Input value={cloudForm.verifyToken} onChange={(e) => setCloudForm({ ...cloudForm, verifyToken: e.target.value })} />
          </div>
        </div>
      </Modal>

      {/* Bind modal */}
      <Modal
        open={modal?.mode === "bind"}
        onClose={() => setModal(null)}
        title={`Binding Agent — ${modal?.device?.name ?? ""}`}
        description="Pilih agent yang menangani pesan dari nomor ini."
      >
        <div className="space-y-2">
          {agents.map((a) => {
            const on = modal?.device?.agentIds?.includes(a.id) ?? false;
            return (
              <label key={a.id} className="flex items-center justify-between rounded-[8px] border border-border p-3 text-sm">
                <span className="text-text">{a.name}</span>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => modal?.device && toggleAgent(modal.device, a.id)}
                />
              </label>
            );
          })}
        </div>
      </Modal>

      {/* QR modal */}
      <Modal
        open={modal?.mode === "qr"}
        onClose={() => {
          if (qrTimer.current) clearInterval(qrTimer.current);
          if (modal?.device) stopQr(modal.device);
          setModal(null);
        }}
        title={`Scan QR — ${modal?.device?.name ?? ""}`}
        description="Buka WhatsApp di HP lalu scan kode ini (Perangkat Tertaut)."
      >
        <div className="flex flex-col items-center gap-3">
          {qr ? (
            <img src={qr} alt="QR Code" className="h-64 w-64 rounded-[12px] border border-border" />
          ) : qrStatus === "connected" ? (
            <p className="text-sm text-success">Terhubung!</p>
          ) : (
            <div className="flex items-center gap-2 py-10 text-sm text-text-muted">
              <RefreshCw className="h-4 w-4 animate-spin" /> {qrStatus || "Menunggu QR…"}
            </div>
          )}
          {qr && (
            <Button variant="outline" onClick={() => modal?.device && stopQr(modal.device)}>
              Batalkan
            </Button>
          )}
        </div>
      </Modal>

      {/* Logs modal */}
      <Modal
        open={modal?.mode === "logs"}
        onClose={() => setModal(null)}
        title={`Log Koneksi — ${modal?.device?.name ?? ""}`}
      >
        {logsLoading ? (
          <Skeleton className="h-40" />
        ) : logs.length === 0 ? (
          <p className="text-sm text-text-muted">Belum ada log koneksi.</p>
        ) : (
          <div className="space-y-2">
            {logs.map((l) => (
              <div key={l.id} className="rounded-[8px] border border-border p-3">
                <div className="flex items-center justify-between">
                  <Badge variant={l.event === "connect" ? "success" : "default"}>{l.event}</Badge>
                  <span className="text-xs text-text-muted">{l.createdAt}</span>
                </div>
                {l.detail && <p className="mt-1 text-xs text-text-soft">{l.detail}</p>}
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}