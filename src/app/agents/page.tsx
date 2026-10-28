"use client";

import { useCallback, useEffect, useState } from "react";
import { UserRound, Plus, Phone, MessageSquare, Pencil, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { cn, formatRupiah, formatNumber, formatDate, initials } from "@/lib/utils";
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
  Table,
  THead,
  TH,
  TD,
  TR,
} from "@/components/ui";
import { useToast } from "@/components/toast";
import type { Agent, AgentRole, AgentStatus } from "@/lib/types";

const statusMeta: Record<AgentStatus, { label: string; variant: "success" | "danger" | "warning" }> = {
  online: { label: "Online", variant: "success" },
  offline: { label: "Offline", variant: "danger" },
  busy: { label: "Busy", variant: "warning" },
};

const roleMeta: Record<AgentRole, { label: string; variant: "default" | "info" | "purple" }> = {
  owner: { label: "Owner", variant: "default" },
  admin: { label: "Admin", variant: "info" },
  agent: { label: "Agent", variant: "purple" },
  kasir: { label: "Kasir", variant: "info" },
  teknisi: { label: "Teknisi", variant: "purple" },
};

export default function AgentsPage() {
  const [agents, setAgents] = useState<(Agent & { revenue?: number; unreadChats?: number })[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Agent | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [form, setForm] = useState<{ name: string; email: string; role: AgentRole; status: AgentStatus; password: string }>({
    name: "",
    email: "",
    role: "agent",
    status: "offline",
    password: "",
  });
  const { toast } = useToast();

  const load = useCallback(async () => {
    const res = await api.agents();
    setAgents(res.agents as (Agent & { revenue?: number; unreadChats?: number })[]);
  }, []);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: "", email: "", role: "agent", status: "offline", password: "" });
    setModalOpen(true);
  };

  const openEdit = (a: Agent) => {
    setEditing(a);
    setForm({ name: a.name, email: a.email, role: a.role, status: a.status, password: "" });
    setModalOpen(true);
  };

  const save = async () => {
    if (!form.name.trim() || !form.email.trim()) {
      toast({ title: "Nama dan email wajib diisi", variant: "error" });
      return;
    }
    // 08 Sep 2026 (login human agent): password WAJIB saat tambah agent baru,
    // opsional saat edit (kosong = password lama tidak diubah).
    if (!editing && form.password.length < 6) {
      toast({ title: "Password minimal 6 karakter — dipakai agent untuk login", variant: "error" });
      return;
    }
    if (editing && form.password && form.password.length < 6) {
      toast({ title: "Password minimal 6 karakter", variant: "error" });
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await api.updateAgent(editing.id, form);
        toast({ title: "Agent diperbarui" });
      } else {
        await api.createAgent(form);
        toast({ title: "Agent ditambahkan" });
      }
      setModalOpen(false);
      setEditing(null);
      setForm({ name: "", email: "", role: "agent", status: "offline", password: "" });
      await load();
    } catch {
      toast({ title: "Gagal menyimpan agent", variant: "error" });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (a: Agent) => {
    if (!confirm(`Hapus agent "${a.name}"?`)) return;
    setDeleting(true);
    try {
      await api.deleteAgent(a.id);
      toast({ title: "Agent dihapus" });
      await load();
    } catch {
      toast({ title: "Gagal menghapus agent", variant: "error" });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Human Agent"
        description="Kelola tim agen yang menangani chat manual."
        actions={
          agents.length === 0 ? undefined : (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Tambah Agent
            </Button>
          )
        }
      />

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      ) : agents.length === 0 ? (
        <EmptyState
          icon={<UserRound className="h-6 w-6" />}
          title="Belum ada agent"
          description="Tambahkan agent untuk menangani chat pelanggan."
          action={
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" /> Tambah Agent
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {agents.map((a) => (
            <Card key={a.id} className="p-5">
              <div className="flex items-start justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary">
                  {initials(a.name)}
                </div>
                <Badge variant={statusMeta[a.status].variant}>{statusMeta[a.status].label}</Badge>
              </div>
              <div className="mt-3">
                <p className="text-sm font-semibold text-text">{a.name}</p>
                <p className="text-xs text-text-muted">{a.email}</p>
              </div>
              <div className="mt-2">
                <Badge variant={roleMeta[a.role].variant}>{roleMeta[a.role].label}</Badge>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-border pt-4">
                <div>
                  <p className="text-sm font-bold text-text">{formatNumber(a.salesClosed)}</p>
                  <p className="text-[10px] text-text-muted">Closed</p>
                </div>
                <div>
                  <p className="text-sm font-bold text-text">{formatNumber(a.unreadChats ?? 0)}</p>
                  <p className="text-[10px] text-text-muted">Unread</p>
                </div>
                <div>
                  <p className="text-sm font-bold text-text">{formatNumber(a.conversationsHandled)}</p>
                  <p className="text-[10px] text-text-muted">Chat</p>
                </div>
              </div>
              {typeof a.revenue === "number" && (
                <p className="mt-3 rounded-[8px] bg-surface-2 px-3 py-2 text-xs text-text-soft">
                  Revenue: <span className="font-semibold text-text">{formatRupiah(a.revenue)}</span>
                </p>
              )}
              <div className="mt-3 flex gap-2 border-t border-border pt-3">
                <Button variant="secondary" size="sm" className="flex-1" onClick={() => openEdit(a)}>
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </Button>
                <Button variant="danger" size="sm" disabled={deleting} onClick={() => remove(a)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Agent" : "Tambah Agent"}
        description={editing ? "Perbarui data anggota tim." : "Tambahkan anggota tim baru."}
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
          <div>
            <Label>Nama Lengkap *</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="cth. Andi Saputra" />
          </div>
          <div>
            <Label>Email *</Label>
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="andi@ikaral.id" />
          </div>
          <div>
            <Label>{editing ? "Password" : "Password *"}</Label>
            <Input
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder={
                editing
                  ? (editing.hasPassword
                      ? "Sudah terpasang — kosongkan jika tidak diubah"
                      : "Belum ada password — isi untuk mengaktifkan login")
                  : "Minimal 6 karakter — untuk login agent"
              }
              autoComplete="new-password"
            />
            {editing?.hasPassword && !form.password ? (
              <p className="mt-1 text-[10px] text-text-muted">Password sudah terpasang. Kosongkan untuk mempertahankan.</p>
            ) : null}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label>Role</Label>
              <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as AgentRole })}>
                <option value="agent">Agent</option>
                <option value="kasir">Kasir (hanya lihat)</option>
                <option value="teknisi">Teknisi (hanya lihat)</option>
                <option value="admin">Admin</option>
                <option value="owner">Owner</option>
              </Select>
            </div>
            <div>
              <Label>Status</Label>
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as AgentStatus })}>
                <option value="online">Online</option>
                <option value="offline">Offline</option>
                <option value="busy">Busy</option>
              </Select>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}