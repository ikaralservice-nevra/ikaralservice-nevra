"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

interface QueueItem {
  id: string;
  code: string;
  status: string;
  codState: string;
  printKind?: string;
  total: number;
  customerName: string;
  createdAt: string;
  stikerUrl: string;
}

/**
 * PRINT CENTER — stiker thermal otomatis (17 Okt 2026, perintah Kapten).
 * Dibuka di PC yang terhubung printer thermal 80mm. Saat aktif, halaman
 * mem-poll antrian stiker belum dicetak (kupon order share-location) dan
 * mencetak otomatis via iframe → window.print() — SEBELUM kurir OJOL datang.
 */
export default function PrintCenterPage() {
  const router = useRouter();
  // 26 Okt 2026 (perintah Kapten): auto-print WAJIB nyala sendiri setelah PC
  // kasir dibuka/restart — status disimpan di localStorage, bukan toggle manual.
  const [running, setRunning] = useState(false);
  const [items, setItems] = useState<QueueItem[]>([]);
  const [log, setLog] = useState<string[]>([]);
  const [error, setError] = useState("");
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const busyRef = useRef(false);

  const addLog = useCallback((msg: string) => {
    setLog((prev) => [`${new Date().toLocaleTimeString("id-ID")} — ${msg}`, ...prev].slice(0, 40));
  }, []);

  const poll = useCallback(async () => {
    try {
      const res = await fetch("/api/print/queue", { cache: "no-store" });
      if (res.status === 401) {
        setRunning(false);
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const list: QueueItem[] = Array.isArray(json.data) ? json.data : [];
      setItems(list);
      if (list.length && !busyRef.current && iframeRef.current) {
        const first = list[0];
        busyRef.current = true;
        addLog(
          `🖨️ Print stiker ${first.code} (${first.printKind === "lunas" ? "LUNAS" : "BELUM DIBAYAR"}) — ${first.customerName}`
        );
        iframeRef.current.src = first.stikerUrl;
        // Halaman stiker menandai printed_at & memanggil window.print() otomatis.
        // Beri jeda sebelum lanjut ke antrian berikutnya.
        setTimeout(() => {
          busyRef.current = false;
        }, 12000);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
    }
  }, [addLog, router]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("ikaral-print-autoprint");
      // Default AUTO-PRINT NYALA saat halaman pertama kali dibuka.
      setRunning(saved === null ? true : saved === "1");
    } catch {
      setRunning(true);
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("ikaral-print-autoprint", running ? "1" : "0");
    } catch {
      /* localStorage opsional */
    }
    if (!running) return;
    void poll();
    const t = setInterval(() => void poll(), 3000);
    return () => clearInterval(t);
  }, [running, poll]);

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold">🖨️ Print Center — Stiker Thermal Otomatis</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Buka halaman ini di PC yang terhubung printer thermal 80mm. Set printer default
            browser ke printer thermal. Stiker kupon order baru (share-location) tercetak
            otomatis — sebelum kurir OJOL datang.
          </p>
        </div>
        <button
          onClick={() => {
            setRunning((r) => !r);
            addLog(running ? "⏸️ Auto-print berhenti" : "▶️ Auto-print aktif");
          }}
          className={`px-4 py-2 rounded-md text-sm font-medium text-white whitespace-nowrap ${
            running ? "bg-red-600 hover:bg-red-700" : "bg-green-600 hover:bg-green-700"
          }`}
        >
          {running ? "⏸️ Stop Auto-Print" : "▶️ Mulai Auto-Print"}
        </button>
      </div>

      {error && <div className="text-sm text-red-600">⚠️ {error}</div>}

      <div className="rounded-lg border p-4">
        <div className="font-medium mb-2">Antrian stiker belum dicetak ({items.length})</div>
        {items.length === 0 ? (
          <div className="text-sm text-muted-foreground">
            Tidak ada antrian. Stiker baru muncul otomatis saat kupon order dibuat.
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-1">Kode</th>
                <th className="py-1">Customer</th>
                <th className="py-1">Total</th>
                <th className="py-1">Status COD</th>
                <th className="py-1"></th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.id} className="border-t">
                  <td className="py-2 font-mono">
                    {it.code}
                    <span
                      className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        it.printKind === "lunas"
                          ? "bg-green-100 text-green-700"
                          : "bg-red-100 text-red-700"
                      }`}
                    >
                      {it.printKind === "lunas" ? "LUNAS" : "BELUM BAYAR"}
                    </span>
                  </td>
                  <td className="py-2">{it.customerName}</td>
                  <td className="py-2">Rp{Number(it.total).toLocaleString("id-ID")}</td>
                  <td className="py-2">{it.codState}</td>
                  <td className="py-2">
                    <a
                      href={`/api/orders/${encodeURIComponent(it.id)}/stiker?format=html`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-600 underline"
                    >
                      Cetak Manual
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="rounded-lg border p-4 text-xs text-muted-foreground">
        <div className="font-medium mb-1 text-foreground">Log</div>
        {log.length === 0 ? <div>—</div> : log.map((l, i) => <div key={i}>{l}</div>)}
      </div>

      <iframe
        ref={iframeRef}
        title="print-frame"
        className="hidden"
        style={{ width: 0, height: 0, border: 0 }}
      />
    </div>
  );
}
