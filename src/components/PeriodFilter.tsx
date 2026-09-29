import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { MONTH_NAMES_ID, localDateKey } from "@/lib/warehouse";
import { CalendarDays, ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";

/**
 * Filter periode seragam untuk seluruh halaman riwayat/laporan.
 * Key format (lihat periodRangeFromKey di lib/warehouse):
 *   "1" | "7" | "30" | "month" | "m:YYYY-MM" | "c:START-END" | "all"
 */
export function PeriodFilter({
  value,
  onChange,
  showAll = false,
  compact = false,
}: {
  value: string;
  onChange: (key: string) => void;
  /** Tampilkan chip "Semua" (seluruh riwayat sejak data pertama). */
  showAll?: boolean;
  /** Versi ramping: hanya tombol pilih periode (untuk header sempit). */
  compact?: boolean;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selMonth, setSelMonth] = useState<string>("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const nowKey = localDateKey(Date.now());
  const [curY, curM] = nowKey.split("-").map(Number);

  const presets: Array<{ key: string; label: string }> = [
    { key: "1", label: "Hari ini" },
    { key: "7", label: "7 hari" },
    { key: "30", label: "30 hari" },
    { key: "month", label: "Bulan ini" },
  ];

  // 24 bulan terakhir (bulan berjalan paling atas).
  const months = useMemo(() => {
    const list: Array<{ y: number; m: number }> = [];
    let y = curY;
    let m = curM;
    for (let i = 0; i < 24; i++) {
      list.push({ y, m });
      m -= 1;
      if (m === 0) {
        m = 12;
        y -= 1;
      }
    }
    return list;
  }, [curY, curM]);

  const isPreset = presets.some((p) => p.key === value);
  const activeLabel = isPreset
    ? (presets.find((p) => p.key === value)?.label ?? "Periode")
    : value === "all"
      ? "Semua periode"
      : value.startsWith("m:")
        ? `${MONTH_NAMES_ID[Number(value.slice(5, 7)) - 1]} ${value.slice(0, 4)}`
        : "Rentang kustom";

  const openPicker = () => {
    // Reset pilihan setiap kali popover dibuka.
    setSelMonth(`${curY}-${String(curM).padStart(2, "0")}`);
    setFromDate("");
    setToDate("");
    setPickerOpen(true);
  };

  const apply = () => {
    // Prioritas: rentang tanggal > bulan terpilih.
    if (fromDate) {
      const start = new Date(`${fromDate}T00:00:00+07:00`).getTime();
      const end = toDate
        ? new Date(`${toDate}T00:00:00+07:00`).getTime() + 86_400_000
        : Date.now() + 60_000;
      if (end > start) onChange(`c:${start}-${end}`);
    } else if (selMonth) {
      onChange(`m:${selMonth}`);
    }
    setPickerOpen(false);
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {!compact && (
        <div className="flex flex-wrap gap-1.5">
          {presets.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => onChange(p.key)}
              className={
                "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors " +
                (value === p.key
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground")
              }
            >
              {p.label}
            </button>
          ))}
          {showAll && (
            <button
              type="button"
              onClick={() => onChange("all")}
              className={
                "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors " +
                (value === "all"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground")
              }
            >
              Semua
            </button>
          )}
        </div>
      )}

      <Popover open={pickerOpen} onOpenChange={(o) => (o ? openPicker() : setPickerOpen(false))}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className={
              "gap-1.5 " +
              (!isPreset && value !== "all"
                ? "border-primary/60 text-primary"
                : "")
            }
          >
            <CalendarDays className="size-3.5" />
            {compact ? activeLabel : "Bulan / Tanggal"}
            <ChevronDown className="size-3.5 opacity-60" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          sideOffset={8}
          collisionPadding={12}
          className="w-[min(20rem,calc(100vw-1.5rem))] rounded-2xl border-border/70 p-4 shadow-xl"
        >
          <p className="text-sm font-semibold">Pilih periode</p>
          <p className="mt-0.5 mb-3 text-xs text-muted-foreground">
            Rekap bulan tertentu atau rentang tanggal bebas (WIB).
          </p>
          <div className="grid gap-2">
            <Label htmlFor="pf-month" className="text-xs">
              Bulan
            </Label>
            <select
              id="pf-month"
              value={selMonth}
              onChange={(e) => setSelMonth(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-card px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {months.map(({ y, m }) => (
                <option key={`${y}-${m}`} value={`${y}-${String(m).padStart(2, "0")}`}>
                  {MONTH_NAMES_ID[m - 1]} {y}
                </option>
              ))}
            </select>

            <Label className="mt-1 text-xs">Rentang tanggal (opsional)</Label>
            <div className="flex items-center gap-1.5">
              <Input
                type="date"
                aria-label="Dari tanggal"
                className="min-w-0 flex-1 px-2"
                value={fromDate}
                max={nowKey}
                onChange={(e) => setFromDate(e.target.value)}
              />
              <span className="shrink-0 text-xs text-muted-foreground">s.d.</span>
              <Input
                type="date"
                aria-label="Sampai tanggal"
                className="min-w-0 flex-1 px-2"
                value={toDate}
                min={fromDate || undefined}
                max={nowKey}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              Isi rentang tanggal untuk mengganti pilihan bulan.
            </p>
          </div>

          <div className="mt-4 flex items-center justify-between gap-2">
            {value !== "all" ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                onClick={() => {
                  onChange("all");
                  setPickerOpen(false);
                }}
              >
                Semua periode
              </Button>
            ) : (
              <span />
            )}
            <Button
              size="sm"
              onClick={apply}
              disabled={!fromDate && !selMonth}
            >
              Terapkan
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
