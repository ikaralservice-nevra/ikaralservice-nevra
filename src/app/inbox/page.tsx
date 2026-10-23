"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  MessageSquare,
  Search,
  Send,
  Bot,
  UserRound,
  ShoppingCart,
  CheckCheck,
  CheckCircle2,
  Phone,
  AtSign,
  SlidersHorizontal,
  Image as ImageIcon,
  FileText,
} from "lucide-react";
import { api } from "@/lib/api";
import { ChannelMark } from "@/components/channel-mark";
import { cn, initials, phoneFromWa, timeAgo, formatDateTime } from "@/lib/utils";
import { Badge, Button, EmptyState, Input, Select, Tabs } from "@/components/ui";
import type { ChatMessage, ChatStatus, Conversation, DeviceFilter } from "@/lib/types";

const statusBadge: Record<ChatStatus, { label: string; variant: "default" | "info" | "success" | "purple" }> = {
  unread: { label: "Baru", variant: "default" },
  read: { label: "Dibaca", variant: "info" },
  replied: { label: "Dibalas", variant: "success" },
  resolved: { label: "Selesai", variant: "purple" },
};

// 29 Sep 2026: kanal percakapan — IG ditampilkan sebagai handle, bukan nomor telepon.
const isIG = (x: { channel?: string | null }) => (x.channel ?? "") === "instagram";
const channelLabel = (x: { channel?: string | null }) =>
  isIG(x) ? "Instagram" : x.channel === "whatsapp" || !x.channel ? "WhatsApp" : String(x.channel);

export default function InboxPage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeConvo, setActiveConvo] = useState<Conversation | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [deviceFilter, setDeviceFilter] = useState("all");
  const [deviceFilters, setDeviceFilters] = useState<DeviceFilter[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(async () => {
    const params: { q?: string; status?: string; device?: string } = {};
    if (q) params.q = q;
    if (filter !== "all") params.status = filter;
    if (deviceFilter !== "all") params.device = deviceFilter;
    const res = await api.conversations(params);
    setConversations(res.conversations);
    if (res.deviceFilters) setDeviceFilters(res.deviceFilters);
  }, [q, filter, deviceFilter]);

  useEffect(() => {
    loadConversations().finally(() => setLoading(false));
  }, [loadConversations]);

  useEffect(() => {
    if (!activeId) return;
    api.conversation(activeId).then((res) => {
      setMessages(res.messages);
      setActiveConvo(res.conversation);
      api.markRead(activeId).then(() => loadConversations());
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  const openConvo = (id: string) => {
    setActiveId(id);
  };

  const send = async () => {
    if (!activeId || !draft.trim() || sending) return;
    setSending(true);
    try {
      const msg = await api.sendMessage(activeId, draft.trim());
      setMessages((prev) => [...prev, msg.message]);
      setDraft("");
      await loadConversations();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Pesan gagal dikirim";
      window.alert(message.replace(/^API \d+:\s*/, ""));
    } finally {
      setSending(false);
    }
  };

  const resolve = async () => {
    if (!activeId) return;
    try {
      await api.updateConversationStatus(activeId, "resolved");
      setActiveConvo((prev) => (prev ? { ...prev, status: "resolved" } : prev));
      await loadConversations();
    } catch {
      /* ignore */
    }
  };

  // 15 Okt 2026 (perintah Kapten): batalkan / aktifkan handoff ke manusia dari UI.
  const toggleHandoff = async () => {
    if (!activeId || !activeConvo || handoffBusy) return;
    const next = !activeConvo.handoff;
    setHandoffBusy(true);
    try {
      await api.updateConversationHandoff(activeId, next);
      setActiveConvo((prev) => (prev ? { ...prev, handoff: next } : prev));
      await loadConversations();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Gagal mengubah status handoff";
      window.alert(message.replace(/^API \d+:\s*/, ""));
    } finally {
      setHandoffBusy(false);
    }
  };

  const countByStatus = (s: string) =>
    s === "all"
      ? conversations.length
      : conversations.filter((c) => c.status === s).length;

  return (
    <div className="flex h-[calc(100dvh-8.5rem)] flex-col overflow-hidden rounded-[12px] border border-border bg-surface">
      <div className="flex min-h-0 flex-1">
        {/* Conversation list */}
        <div className={cn("flex w-full flex-col border-r border-border sm:w-80", activeId && "hidden sm:flex")}>
          <div className="space-y-3 border-b border-border p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Cari percakapan…"
                className="pl-9"
              />
            </div>
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-text-muted" />
              <Select
                value={deviceFilter}
                onChange={(e) => setDeviceFilter(e.target.value)}
                className="h-8 min-w-0 flex-1 text-xs"
                aria-label="Filter kanal / nomor"
              >
                {deviceFilters.length === 0 ? (
                  <option value="all">Semua kanal</option>
                ) : (
                  deviceFilters.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                      {d.number && d.channel !== "instagram" ? ` (${phoneFromWa(d.number)})` : ""}{" "}
                      — {d.count}
                    </option>
                  ))
                )}
              </Select>
            </div>
            <Tabs
              value={filter}
              onChange={setFilter}
              tabs={[
                { value: "all", label: "Semua", count: countByStatus("all") },
                { value: "unread", label: "Baru", count: countByStatus("unread") },
                { value: "replied", label: "Dibalas", count: countByStatus("replied") },
                { value: "resolved", label: "Selesai", count: countByStatus("resolved") },
              ]}
            />
          </div>

          <div className="flex-1 overflow-y-auto">
            {loading ? (
              [...Array(6)].map((_, i) => (
                <div key={i} className="flex gap-3 border-b border-border p-3">
                  <div className="h-10 w-10 animate-pulse rounded-full bg-surface-2" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-2/3 animate-pulse rounded bg-surface-2" />
                    <div className="h-3 w-full animate-pulse rounded bg-surface-2" />
                  </div>
                </div>
              ))
            ) : conversations.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={<MessageSquare className="h-5 w-5" />}
                  title="Tidak ada percakapan"
                  description="Percakapan masuk akan muncul di sini."
                />
              </div>
            ) : (
              conversations.map((c) => (
                <button
                  key={c.id}
                  onClick={() => openConvo(c.id)}
                  className={cn(
                    "flex w-full gap-3 border-b border-border p-3 text-left transition-colors hover:bg-surface-2/50",
                    activeId === c.id && "bg-primary-soft/40"
                  )}
                >
                  <div className="relative shrink-0">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-surface-2 text-xs font-bold text-text-soft">
                      {initials(c.customerName)}
                    </div>
                    {c.unread > 0 && (
                      <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-white">
                        {c.unread}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-text">{c.customerName}</p>
                        {(c.leadScore ?? 0) >= 70 && (
                          <span
                            title={`Lead panas (skor ${c.leadScore})`}
                            className="shrink-0 rounded-full bg-orange-500/15 px-1.5 py-0.5 text-[10px] font-bold text-orange-500"
                          >
                            🔥 Hot
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 text-[10px] text-text-muted">
                        {timeAgo(c.lastMessageAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-text-muted">{c.lastMessage}</p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <Badge variant={statusBadge[c.status].variant}>
                        {statusBadge[c.status].label}
                      </Badge>
                      {isIG(c) ? (
                        <span className="inline-flex min-w-0 items-center gap-1 text-[10px] text-text-muted">
                          <ChannelMark channel="instagram" size={14} />
                          <span className="truncate">
                            {c.deviceStore ? `${c.deviceStore} · ` : ""}Instagram
                          </span>
                        </span>
                      ) : c.deviceNumber ? (
                        <span className="inline-flex min-w-0 items-center gap-1 text-[10px] text-text-muted">
                          <ChannelMark channel="whatsapp" size={14} />
                          <span className="truncate">
                            {c.deviceStore ? `${c.deviceStore} · ` : ""}
                            {phoneFromWa(c.deviceNumber)}
                          </span>
                        </span>
                      ) : null}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Chat panel */}
        <div className={cn("flex min-w-0 flex-1 flex-col", !activeId && "hidden sm:flex")}>
          {!activeConvo ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState
                icon={<MessageSquare className="h-6 w-6" />}
                title="Pilih percakapan"
                description="Pilih salah satu percakapan di sebelah kiri untuk mulai membalas chat."
              />
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 border-b border-border p-4">
                {activeId && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="sm:hidden"
                    onClick={() => setActiveId(null)}
                  >
                    ←
                  </Button>
                )}
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary">
                  {initials(activeConvo.customerName)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-text">{activeConvo.customerName}</p>
                  <p className="flex items-center gap-1 text-xs text-text-muted">
                    {isIG(activeConvo) ? (
                      <>
                        <ChannelMark channel="instagram" size={14} />
                        <span className="truncate">{activeConvo.customerName}</span>
                      </>
                    ) : (
                      <span className="truncate">{phoneFromWa(activeConvo.wa)}</span>
                    )}
                  </p>
                  {activeConvo.deviceNumber || isIG(activeConvo) ? (
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-text-muted">
                      {isIG(activeConvo) ? (
                        <ChannelMark channel="instagram" size={14} />
                      ) : (
                        <ChannelMark channel="whatsapp" size={14} />
                      )}
                      <span className="truncate">
                        {isIG(activeConvo) && activeConvo.deviceName
                          ? `Dibalas dari ${activeConvo.deviceName}`
                          : `Dibalas dari ${activeConvo.deviceStore ? `${activeConvo.deviceStore} · ` : ""}${phoneFromWa(activeConvo.deviceNumber ?? "")}`}
                      </span>
                    </p>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="purple">
                    <ChannelMark channel={isIG(activeConvo) ? "instagram" : "whatsapp"} size={14} />
                    {channelLabel(activeConvo)}
                  </Badge>
                  {activeConvo.assignedAgentId || activeConvo.handoff ? (
                    <Badge variant="info">
                      <UserRound className="h-3 w-3" /> Human
                    </Badge>
                  ) : (
                    <Badge variant="purple">
                      <Bot className="h-3 w-3" /> AI Agent
                    </Badge>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={handoffBusy}
                    onClick={toggleHandoff}
                    title={
                      activeConvo.handoff
                        ? "Kembalikan percakapan ini ke AI agent (AI balas lagi)"
                        : "Alihkan percakapan ini ke manusia (AI diam sampai dibatalkan)"
                    }
                  >
                    {activeConvo.handoff ? (
                      <>
                        <Bot className="h-3.5 w-3.5" /> Aktifkan AI
                      </>
                    ) : (
                      <>
                        <UserRound className="h-3.5 w-3.5" /> Alihkan ke Manusia
                      </>
                    )}
                  </Button>
                  {activeConvo.status !== "resolved" && (
                    <Button variant="outline" size="sm" onClick={resolve}>
                      <CheckCircle2 className="h-3.5 w-3.5 text-success" /> Selesai
                    </Button>
                  )}
                </div>
              </div>

              <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4">
                {messages.length === 0 ? (
                  <EmptyState title="Mulai percakapan" />
                ) : (
                  messages.map((m) => (
                    <div key={m.id} className={cn("flex", m.direction === "out" ? "justify-end" : "justify-start")}>
                      <div
                        className={cn(
                          "max-w-[80%] rounded-[12px] px-3.5 py-2.5 text-sm",
                          m.direction === "out"
                            ? "rounded-br-[4px] bg-primary text-white"
                            : "rounded-bl-[4px] border border-border bg-surface-2 text-text"
                        )}
                      >
                        {m.kind === "order" && (
                          <div className="mb-1 flex items-center gap-1 text-xs font-semibold opacity-80">
                            <ShoppingCart className="h-3.5 w-3.5" /> Link Pembayaran
                          </div>
                        )}
                        {m.mediaUrl && (m.kind === "image" || m.kind === "sticker") && (
                          <a href={m.mediaUrl} target="_blank" rel="noreferrer" className="mb-2 block overflow-hidden rounded-[8px] border border-white/20">
                            <img src={m.mediaUrl} alt={m.mediaName || "Gambar dari customer"} className="max-h-72 w-full object-contain" loading="lazy" />
                          </a>
                        )}
                        {m.mediaUrl && m.kind === "video" && (
                          <video src={m.mediaUrl} controls className="mb-2 max-h-72 w-full rounded-[8px] border border-white/20" />
                        )}
                        {m.mediaUrl && m.kind === "audio" && (
                          <audio src={m.mediaUrl} controls className="mb-2 w-full" />
                        )}
                        {m.mediaUrl && m.kind === "document" && (
                          <a href={m.mediaUrl} target="_blank" rel="noreferrer" className="mb-2 flex items-center gap-2 rounded-[8px] border border-white/20 bg-white/10 px-3 py-2 text-xs font-medium">
                            <FileText className="h-4 w-4 shrink-0" />
                            <span className="truncate">{m.mediaName || "Dokumen"}</span>
                          </a>
                        )}
                        {!m.mediaUrl && (m.kind === "image" || m.kind === "video" || m.kind === "audio" || m.kind === "document" || m.kind === "sticker") && (
                          <div className="mb-1 flex items-center gap-1 text-xs opacity-75">
                            <ImageIcon className="h-3.5 w-3.5" />
                            {m.mediaError ? `Media gagal diunduh: ${m.mediaError}` : "Media belum tersedia"}
                          </div>
                        )}
                        <p className="whitespace-pre-wrap">{m.body}</p>
                        <p
                          className={cn(
                            "mt-1 flex items-center gap-1 text-[10px]",
                            m.direction === "out" ? "text-white/70" : "text-text-muted"
                          )}
                        >
                          {formatDateTime(m.createdAt)}
                          {m.direction === "out" && <CheckCheck className="h-3 w-3" />}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="border-t border-border p-3">
                <div className="flex items-end gap-2">
                  <textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        send();
                      }
                    }}
                    rows={1}
                    placeholder="Tulis balasan… (Enter untuk kirim)"
                    className="max-h-32 min-h-11 flex-1 resize-none rounded-[8px] border border-border bg-surface px-3 py-2.5 text-sm text-text placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                  <Button onClick={send} loading={sending} disabled={!draft.trim()}>
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}