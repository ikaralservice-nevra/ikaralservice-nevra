"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { formatRupiahCompact } from "@/lib/utils";
import type { RevenuePoint } from "@/lib/types";

export function BarChart({
  data,
  height = 220,
  className,
}: {
  data: RevenuePoint[];
  height?: number;
  className?: string;
}) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const max = useMemo(
    () => Math.max(1, ...data.map((d) => d.revenue)),
    [data]
  );

  return (
    <div className={cn("w-full", className)}>
      <div
        className="flex items-end gap-1.5"
        style={{ height }}
        onMouseLeave={() => setActiveIndex(null)}
      >
        {data.map((d, i) => {
          const h = Math.max(4, Math.round((d.revenue / max) * (height - 30)));
          const active = activeIndex === i;
          return (
            <div
              key={i}
              className="group relative flex flex-1 flex-col items-center justify-end"
              onMouseEnter={() => setActiveIndex(i)}
            >
              {active && (
                <div className="pointer-events-none absolute -top-1 z-10 -translate-y-full whitespace-nowrap rounded-[6px] border border-border bg-surface px-2 py-1 text-[10px] font-semibold text-text shadow-pop">
                  {formatRupiahCompact(d.revenue)}
                  <span className="ml-1 font-normal text-text-muted">
                    · {d.orders} order
                  </span>
                </div>
              )}
              <div
                className={cn(
                  "w-full max-w-[36px] rounded-t-[5px] transition-all duration-200",
                  active
                    ? "bg-primary"
                    : d.revenue > 0
                      ? "bg-primary/55 group-hover:bg-primary/75"
                      : "bg-surface-2"
                )}
                style={{ height: h }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-1.5">
        {data.map((d, i) => (
          <div
            key={i}
            className="flex-1 truncate text-center text-[10px] text-text-muted"
            title={d.label}
          >
            {d.label}
          </div>
        ))}
      </div>
    </div>
  );
}