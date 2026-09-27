import { useEffect, useState } from "react";

/** Ambil bagian tanggal & waktu terformat untuk zona Asia/Jakarta (WIB). */
function getWibParts() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    date: `${get("weekday")}, ${get("day")} ${get("month")} ${get("year")}`,
    time: `${get("hour")}:${get("minute")}`,
  };
}

/**
 * Jam digital real-time zona WIB (Asia/Jakarta), update tiap detik.
 * `variant="full"` → tanggal + jam (desktop), `variant="time"` → jam saja.
 */
export function LiveClock({ variant = "full" }: { variant?: "full" | "time" }) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const { date, time } = getWibParts();
  void now; // now hanya pemicu render per detik

  if (variant === "time") {
    return (
      <span className="flex items-center gap-1.5 text-xs font-medium tabular-nums text-muted-foreground">
        <span className="relative flex size-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
        </span>
        {time} <span className="font-semibold">WIB</span>
      </span>
    );
  }

  return (
    <span className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground">
      <span className="font-medium">{date}</span>
      <span className="h-3 w-px bg-border" />
      <span className="relative flex size-1.5">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
      </span>
      <span className="font-bold text-foreground">{time}</span>
      <span className="font-semibold text-primary">WIB</span>
    </span>
  );
}
