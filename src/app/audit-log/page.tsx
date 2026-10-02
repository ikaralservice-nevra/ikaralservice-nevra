"use client";

import { useEffect, useState } from "react";
import { ScrollText, LogIn, Pencil, Bot, CreditCard, Settings } from "lucide-react";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";
import {
  Badge,
  EmptyState,
  PageHeader,
  Skeleton,
  Table,
  THead,
  TH,
  TD,
  TR,
} from "@/components/ui";
import type { AuditLog } from "@/lib/types";

const actionMeta: Record<string, { label: string; variant: "default" | "info" | "success" | "warning" | "purple" | "danger" }> = {
  login: { label: "Login", variant: "info" },
  logout: { label: "Logout", variant: "danger" },
  auto_reply: { label: "Auto-reply", variant: "purple" },
  update: { label: "Update", variant: "warning" },
  create: { label: "Create", variant: "success" },
  payment: { label: "Payment", variant: "default" },
};

function ActionIcon({ action }: { action: string }) {
  const cls = "h-4 w-4";
  switch (action) {
    case "login":
    case "logout":
      return <LogIn className={cls} />;
    case "auto_reply":
      return <Bot className={cls} />;
    case "update":
    case "create":
      return <Pencil className={cls} />;
    case "payment":
      return <CreditCard className={cls} />;
    default:
      return <Settings className={cls} />;
  }
}

export default function AuditLogPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.auditLogs()
      .then((res) => setLogs(res.logs))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Log"
        description="Riwayat aktivitas sistem dan agen secara lengkap."
      />

      {loading ? (
        <div className="space-y-2">
          {[...Array(8)].map((_, i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : logs.length === 0 ? (
        <EmptyState
          icon={<ScrollText className="h-6 w-6" />}
          title="Belum ada aktivitas"
          description="Aktivitas sistem akan tercatat di sini."
        />
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Aksi</TH>
              <TH>Aktor</TH>
              <TH>Target</TH>
              <TH>Detail</TH>
              <TH>IP</TH>
              <TH>Waktu</TH>
            </tr>
          </THead>
          <tbody>
            {logs.map((log) => {
              const meta = actionMeta[log.action] ?? { label: log.action, variant: "default" as const };
              return (
                <TR key={log.id}>
                  <TD>
                    <div className="flex items-center gap-2">
                      <Badge variant={meta.variant}>
                        <ActionIcon action={log.action} />
                        {meta.label}
                      </Badge>
                    </div>
                  </TD>
                  <TD>
                    <p className="font-medium text-text">{log.actor}</p>
                  </TD>
                  <TD className="text-text-soft">{log.target}</TD>
                  <TD className="max-w-xs truncate text-text-soft">{log.detail}</TD>
                  <TD className="font-mono text-xs text-text-muted">{log.ip}</TD>
                  <TD className="text-xs text-text-muted">{formatDateTime(log.createdAt)}</TD>
                </TR>
              );
            })}
          </tbody>
        </Table>
      )}
    </div>
  );
}