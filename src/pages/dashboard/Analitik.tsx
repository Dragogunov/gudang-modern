import { api } from "@/convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PeriodFilter } from "@/components/PeriodFilter";
import { SeriesSelect } from "@/components/SeriesSelect";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { computeAnalytics, exportCsv } from "@/lib/analytics";
import type { AnalyticsParams, SkuRow } from "@/lib/analytics";
import {
  formatRupiah,
  formatRupiahShort,
  periodLabelFromKey,
  periodRangeFromKey,
} from "@/lib/warehouse";
import { useQuery } from "convex/react";
import {
  AlertTriangle,
  BadgeCheck,
  Boxes,
  CalendarClock,
  ChartPie,
  ClipboardList,
  Download,
  Gauge,
  Info,
  LineChart as LineChartIcon,
  Package,
  PackageSearch,
  RotateCcw,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";

/* tema kecil */
const chipCls = (active: boolean) =>
  "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors " +
  (active
    ? "border-primary bg-primary text-primary-foreground"
    : "border-border bg-card text-muted-foreground hover:text-foreground");

const PIE_COLORS = [
  "#6366f1", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#06b6d4",
  "#ec4899", "#84cc16", "#f97316", "#14b8a6", "#a855f7", "#64748b",
];

const fmtInt = (x: number | null | undefined) =>
  x === null || x === undefined ? "–" : Math.round(x).toLocaleString("id-ID");
const fmtNum = (x: number | null | undefined) =>
  x === null || x === undefined ? "–" : x.toLocaleString("id-ID");
const fmtPct = (x: number | null | undefined) =>
  x === null || x === undefined ? "–" : `${x.toLocaleString("id-ID")}%`;
const fmtRp = (x: number | null | undefined, short = false) =>
  x === null || x === undefined
    ? "–"
    : short
      ? formatRupiahShort(x)
      : formatRupiah(x);

function SkuLabel(r: Pick<SkuRow, "name" | "color" | "size" | "code">) {
  const variant = [r.color !== "-" ? r.color : "", r.size !== "-" ? r.size : ""]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="min-w-0">
      <p className="truncate text-sm font-medium leading-tight">{r.name}</p>
      <p className="truncate text-[11px] text-muted-foreground">
        {[variant || "All Size", r.code].filter(Boolean).join(" · ")}
      </p>
    </div>
  );
}

/** Baris velocity/ABC/XYZ jadi teks pendek */
const statusLabel: Record<string, string> = {
  semua: "Semua",
  fast: "Fast moving",
  medium: "Medium",
  slow: "Slow moving",
  dead: "Dead stock",
  habis: "Habis",
  restock: "Perlu restock",
  overstock: "Overstock",
};

const velocityLabel: Record<string, string> = {
  fast: "Fast",
  medium: "Medium",
  slow: "Slow",
  dead: "Dead",
  new: "Baru",
};

const velocityCls: Record<string, string> = {
  fast: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  medium: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  slow: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  dead: "bg-red-500/10 text-red-700 dark:text-red-400",
  new: "bg-violet-500/10 text-violet-700 dark:text-violet-400",
};

/* ================= Halaman ================= */

type TabKey =
  | "ringkasan" | "stok" | "deadstock" | "restock" | "abc" | "flow"
  | "gudang" | "retur";

export default function AnalitikPage() {
  const [tab, setTab] = useState<TabKey>("ringkasan");
  const [rangeKey, setRangeKey] = useState("30");

  const range = useMemo(() => periodRangeFromKey(rangeKey), [rangeKey]);
  const bundle = useQuery(api.analytics.getAnalyticsBundle, {
    start: range.start,
    end: range.end,
  });
  const paramsQ = useQuery(api.settings.getAnalyticsParams, {});

  const params: AnalyticsParams | undefined = paramsQ;
  const analytics = useMemo(() => {
    if (!bundle || !params) return null;
    return computeAnalytics(bundle, params);
  }, [bundle, params]);

  const seriesOptions = useMemo(
    () => Array.from(new Set(analytics ? analytics.rows.map((r) => r.name) : [])).sort(
      (a, b) => a.localeCompare(b),
    ),
    [analytics],
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
            Analitik Inventori
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            KPI berbasis riwayat transaksi (ledger) — masuk, keluar, batch &amp;
            opname.
            <span className="ml-1 font-medium text-foreground/70">
              {periodLabelFromKey(rangeKey)}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm" className="gap-1.5">
            <Link to="/dashboard/admin#param-analitik">
              <Gauge className="size-4" /> Parameter
            </Link>
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-2xl border border-border/70 bg-card p-2 card-soft sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {(
            [
              ["ringkasan", "Ringkasan", ClipboardList],
              ["stok", "Stok per SKU", Boxes],
              ["deadstock", "Dead Stock", TrendingDown],
              ["restock", "Restock", PackageSearch],
              ["abc", "ABC-XYZ", ChartPie],
              ["flow", "Flow", LineChartIcon],
              ["gudang", "Gudang", Package],
              ["retur", "Retur", RotateCcw],
            ] as Array<[TabKey, string, typeof Package]>
          ).map(([key, label, Icon]) => (
            <Button
              key={key}
              size="sm"
              variant={tab === key ? "default" : "ghost"}
              className={`h-8 gap-1.5 px-3 text-xs font-semibold ${tab === key ? "" : "text-muted-foreground"}`}
              onClick={() => setTab(key)}
            >
              <Icon className="size-3.5" />
              {label}
            </Button>
          ))}
        </div>
        <PeriodFilter value={rangeKey} onChange={(k) => setRangeKey(k || "30")} compact />
      </div>

      {!analytics ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-24 w-full rounded-2xl" />
          <div className="grid gap-3 sm:grid-cols-3">
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-20 rounded-2xl" />
            <Skeleton className="h-20 rounded-2xl" />
          </div>
        </div>
      ) : (
        <>
          {tab === "ringkasan" && <RingkasanTab analytics={analytics} />}
          {tab === "stok" && (
            <StokTab analytics={analytics} seriesOptions={seriesOptions} />
          )}
          {tab === "deadstock" && <DeadStockTab analytics={analytics} />}
          {tab === "restock" && <RestockTab analytics={analytics} />}
          {tab === "abc" && <AbcTab analytics={analytics} />}
          {tab === "flow" && <FlowTab analytics={analytics} />}
          {tab === "gudang" && <GudangTab analytics={analytics} />}
          {tab === "retur" && <ReturTab analytics={analytics} />}
        </>
      )}
    </div>
  );
}

/* ---------------- Sub komponen ringan ---------------- */

function StatCard({
  label,
  value,
  sub,
  icon,
  tone = "bg-primary/10 text-primary",
}: {
  label: string;
  value: string;
  sub?: string;
  icon: React.ReactNode;
  tone?: string;
}) {
  return (
    <Card className="rounded-2xl border-border/70 card-soft">
      <CardContent className="flex items-center gap-3 p-4">
        <div className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${tone}`}>
          {icon}
        </div>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="truncate text-lg font-bold tabular-nums">{value}</p>
          {sub ? (
            <p className="truncate text-[11px] text-muted-foreground">{sub}</p>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

function notifTone(level: string) {
  switch (level) {
  case "danger":
    return "border-red-500/30 bg-red-500/5 text-red-700 dark:text-red-400";
  case "warn":
    return "border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-400";
  default:
    return "border-sky-500/30 bg-sky-500/5 text-sky-700 dark:text-sky-400";
  }
}

/* ================= 1. Ringkasan ================= */

function RingkasanTab({ analytics }: { analytics: NonNullable<ReturnType<typeof computeAnalytics>> }) {
  const c = analytics.cards;
  return (
    <div className="flex flex-col gap-5">
      {/* Notifikasi */}
      {analytics.notifications.length > 0 && (
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <AlertTriangle className="size-4 text-amber-500" />
              Notifikasi Gudang
              <Badge variant="secondary" className="ml-auto">
                {analytics.notifications.length}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 pt-0">
            {analytics.notifications.slice(0, 12).map((n, i) => (
              <div
                key={i}
                className={`flex items-start gap-2 rounded-xl border p-2.5 text-xs ${notifTone(n.level)}`}
              >
                {n.level === "info" ? (
                  <Info className="mt-0.5 size-3.5 shrink-0" />
                ) : (
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                )}
                <p className="leading-snug">{n.message}</p>
                <Badge variant="outline" className="ml-auto shrink-0 text-[10px]">
                  {n.type}
                </Badge>
              </div>
            ))}
            {analytics.notifications.length > 12 && (
              <p className="text-[11px] text-muted-foreground">
                +{analytics.notifications.length - 12} peringatan lainnya…
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Kartu KPI utama (C) */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total stok (pcs) · SKU aktif" value={fmtInt(c.totalStock)} sub={`${fmtInt(c.skuActive)} SKU`} icon={<Boxes className="size-5" />} />
        <StatCard label="Nilai persediaan" value={fmtRp(c.stockValue, true)} sub={`HPP rata-rata · ${fmtRp(c.avgHpp, true)}`} icon={<Package className="size-5" />} tone="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" />
        <StatCard label="Barang masuk" value={`${fmtInt(c.inToday)} / ${fmtInt(c.inWeek)} / ${fmtInt(c.inMonth)}`} sub="Hari ini / Minggu / Bulan" icon={<TrendingUp className="size-5" />} tone="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" />
        <StatCard label="Barang keluar" value={`${fmtInt(c.outToday)} / ${fmtInt(c.outWeek)} / ${fmtInt(c.outMonth)}`} sub="Hari ini / Minggu / Bulan" icon={<TrendingDown className="size-5" />} tone="bg-red-500/10 text-red-600 dark:text-red-400" />
        <StatCard label="Rata-rata masuk / hari" value={fmtNum(c.avgInPerDay)} sub={`Periode ${analytics.periodDays} hari`} icon={<TrendingUp className="size-5" />} tone="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" />
        <StatCard label="Rata-rata keluar / hari" value={fmtNum(c.avgOutPerDay)} sub={c.avgOutPerWorkingDay !== null ? `${fmtNum(c.avgOutPerWorkingDay)} per hari kerja` : undefined} icon={<TrendingDown className="size-5" />} tone="bg-red-500/10 text-red-600 dark:text-red-400" />
        <StatCard label="Net flow periode" value={`+${fmtInt(c.netFlow)} pcs`} sub={`Masuk − Keluar (${analytics.periodDays} hr)`} icon={<Gauge className="size-5" />} tone={c.netFlow >= 0 ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-amber-500/10 text-amber-600 dark:text-amber-400"} />
        <StatCard label="Dead stock" value={fmtRp(c.deadValue, true)} sub={`${fmtPct(c.deadValuePct)} dari nilai · ${fmtInt(c.deadQty)} pcs / ${c.deadSkuCount} SKU`} icon={<TrendingDown className="size-5" />} tone="bg-red-500/10 text-red-600 dark:text-red-400" />
        <StatCard label="SKU perlu restock" value={fmtInt(c.restockCount)} sub="stok ≤ ROP" icon={<PackageSearch className="size-5" />} tone="bg-amber-500/10 text-amber-600 dark:text-amber-400" />
        <StatCard label="SKU stok habis" value={fmtInt(c.emptyCount)} sub="stok = 0" icon={<Boxes className="size-5" />} tone="bg-red-500/10 text-red-600 dark:text-red-400" />
        <StatCard label="Akurasi stok (opname)" value={fmtPct(c.stockAccuracySku)} sub={c.stockAccuracyTotal !== null ? `Total: ${fmtPct(c.stockAccuracyTotal)}` : undefined} icon={<BadgeCheck className="size-5" />} tone="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" />
        <StatCard label="Rasio retur" value={fmtPct(c.returRatio)} sub="qty retur pelanggan / qty keluar" icon={<RotateCcw className="size-5" />} tone="bg-violet-500/10 text-violet-600 dark:text-violet-400" />
      </div>

      {/* Kartu pendukung (D4/D7/D2) */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Pertumbuhan keluar vs periode lalu" value={c.prevGrowthPct === null ? "–" : `${c.prevGrowthPct > 0 ? "+" : ""}${fmtNum(c.prevGrowthPct)}%`} icon={<TrendingUp className="size-5" />} tone="bg-sky-500/10 text-sky-600 dark:text-sky-400" />
        <StatCard label="Hari puncak keluar" value={c.peakDay ? `${c.peakDay.qty} pcs` : "–"} sub={c.peakDay?.label} icon={<CalendarClock className="size-5" />} tone="bg-amber-500/10 text-amber-600 dark:text-amber-400" />
        <StatCard label="Item rata-rata / pesanan" value={fmtNum(c.avgItemsPerOrder)} sub={`${fmtInt(c.uniqueOrders)} no. pesanan unik`} icon={<ClipboardList className="size-5" />} tone="bg-sky-500/10 text-sky-600 dark:text-sky-400" />
        <StatCard label="Kepatuhan FIFO" value={fmtPct(c.fifoCompliance)} sub="% qty keluar dari batch tertua" icon={<BadgeCheck className="size-5" />} tone="bg-violet-500/10 text-violet-600 dark:text-violet-400" />
        <StatCard label="Gross margin periode" value={fmtRp(c.grossMargin, true)} sub={c.avgMarginPct !== null ? `Margin ${fmtPct(c.avgMarginPct)}` : undefined} icon={<TrendingUp className="size-5" />} tone="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" />
        <StatCard label="GMROI" value={fmtPct(c.gmroiPct)} sub="margin / nilai persediaan rata-rata" icon={<Gauge className="size-5" />} tone="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" />
        <StatCard label="Biaya penyimpanan (periode)" value={fmtRp(c.carryingCost, true)} sub={`${analytics.params.biayaSimpanPct}% / tahun × ${analytics.periodDays} hari`} icon={<Info className="size-5" />} tone="bg-amber-500/10 text-amber-600 dark:text-amber-400" />
        <StatCard label="Rata-rata keluar per hari kerja" value={fmtNum(c.avgOutPerWorkingDay)} sub="total keluar ÷ hari bertanda transaksi keluar" icon={<TrendingDown className="size-5" />} tone="bg-sky-500/10 text-sky-600 dark:text-sky-400" />
      </div>

      <p className="text-xs text-muted-foreground">
        Rumus mengikuti modul analitik: Stok = Σ batch (masuk − keluar + retur
        layak jual ± opname). Semua pembagian kosong ditampilkan “–”. Ubah
        threshold di Parameter (Pengaturan).
      </p>
    </div>
  );
}

/* ================= 2. Stok per SKU ================= */

function StokTab({
  analytics,
  seriesOptions,
}: {
  analytics: NonNullable<ReturnType<typeof computeAnalytics>>;
  seriesOptions: string[];
}) {
  type StatusKey = "semua" | "fast" | "medium" | "slow" | "dead" | "habis" | "restock" | "overstock";
  const [status, setStatus] = useState<StatusKey>("semua");
  const [series, setSeries] = useState("");
  const [search, setSearch] = useState("");

  const filtered = analytics.rows
    .filter((r) => {
      if (series && r.name !== series) return false;
      const q = search.trim().toLowerCase();
      if (q && !(`${r.name} ${r.color} ${r.size} ${r.code}`.toLowerCase().includes(q))) {
        return false;
      }
      switch (status) {
      case "semua":
        return true;
      case "fast":
        return r.velocity === "fast";
      case "medium":
        return r.velocity === "medium";
      case "slow":
        return r.velocity === "slow";
      case "dead":
        return r.velocity === "dead";
      case "habis":
        return r.stock === 0;
      case "restock":
        return r.stock <= r.rop && r.rop > 0;
      case "overstock":
        return r.overstock;
      }
    })
    .sort((a, b) => b.outQty - a.outQty || b.stockValue - a.stockValue);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-end">
        <div className="flex flex-wrap gap-1.5">
          {(["semua", "fast", "medium", "slow", "dead", "habis", "restock", "overstock"] as StatusKey[]).map((k) => (
            <button key={k} type="button" onClick={() => setStatus(k)} className={chipCls(status === k)}>
              {statusLabel[k]}
            </button>
          ))}
        </div>
        <div className="flex flex-1 flex-col gap-2 sm:flex-row">
          <SeriesSelect
            options={seriesOptions}
            value={series}
            onChange={setSeries}
            showAllItem
            allLabel="Semua series"
            placeholder="Semua series"
          />
          <Input
            placeholder="Cari nama / warna / size / kode…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="sm:max-w-xs"
          />
        </div>
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5"
          onClick={() =>
            exportCsv(
              `stok-per-sku-${analytics.periodDays}h.csv`,
              [
                { key: "code", label: "Kode" },
                { key: "name", label: "Series" },
                { key: "color", label: "Warna" },
                { key: "size", label: "Size" },
                { key: "stock", label: "Stok" },
                { key: "hppTxt", label: "HPP" },
                { key: "valueTxt", label: "Nilai" },
                { key: "dosTxt", label: "DaysOfStock" },
                { key: "status", label: "Status" },
              ],
              filtered.map((r) => ({
                ...r,
                hppTxt: Math.round(r.avgHpp),
                valueTxt: Math.round(r.stockValue),
                dosTxt: r.daysOfStock ?? "tak terhingga",
                status: velocityLabel[r.velocity],
              })),
            )
          }
        >
          <Download className="size-4" /> Ekspor CSV
        </Button>
      </div>

      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Produk</TableHead>
                  <TableHead className="text-right">Stok</TableHead>
                  <TableHead className="text-right">HPP</TableHead>
                  <TableHead className="text-right">Nilai</TableHead>
                  <TableHead className="text-right">D.O.S hr</TableHead>
                  <TableHead className="text-right">ROP</TableHead>
                  <TableHead className="text-right">Idle</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.slice(0, 300).map((r) => (
                  <TableRow key={r.productId}>
                    <TableCell className="max-w-56"><SkuLabel {...r} /></TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{fmtInt(r.stock)}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{fmtRp(Math.round(r.avgHpp), true)}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmtRp(Math.round(r.stockValue), true)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.daysOfStock ?? "∞"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {r.rop > 0 ? fmtInt(r.rop) : "–"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {r.daysIdle ?? "–"}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`text-[10px] ${velocityCls[r.velocity]}`}>
                        {velocityLabel[r.velocity]}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
                {filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} className="h-20 text-center text-sm text-muted-foreground">
                      Tidak ada SKU pada filter ini.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {filtered.length > 300 && (
            <p className="border-t border-border/50 px-4 py-2 text-[11px] text-muted-foreground">
              Menampilkan 300 SKU pertama dari {filtered.length} — gunakan filter.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* ================= 3. Dead stock & aging ================= */

function DeadStockTab({ analytics }: { analytics: NonNullable<ReturnType<typeof computeAnalytics>> }) {
  const buckets = useMemo(() => {
    const acc = [
      { label: "0–30", qty: 0, value: 0 },
      { label: "31–60", qty: 0, value: 0 },
      { label: "61–90", qty: 0, value: 0 },
      { label: ">90", qty: 0, value: 0 },
    ];
    for (const r of analytics.rows)
      r.aging.forEach((b, i) => {
        acc[i].qty += b.qty;
        acc[i].value += b.value;
      });
    return acc;
  }, [analytics]);
  const chartData = buckets.map((b) => ({
    label: b.label,
    qty: b.qty,
    value: Math.round(b.value),
  }));
  const config = {
    qty: { label: "Qty stok", color: "#f97316" },
    value: { label: "Nilai (Rp)", color: "#6366f1" },
  } satisfies ChartConfig;

  const old90PctOverall = analytics.rows.length
    ? Math.round(
        (analytics.rows
          .reduce((s, r) => s + (r.aging[3].qty ?? 0), 0) /
          Math.max(
            1,
            analytics.rows.reduce((s, r) => s + r.aging.reduce((a, b) => a + b.qty, 0), 0),
          )) *
          1000,
      ) / 10
    : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Dead stock (SKU)" value={fmtInt(analytics.cards.deadSkuCount)} sub={`≥ ${analytics.params.ambangDeadStock} hari tidak bergerak`} icon={<TrendingDown className="size-5" />} tone="bg-red-500/10 text-red-600 dark:text-red-400" />
        <StatCard label="Qty & nilai dead stock" value={`${fmtInt(analytics.cards.deadQty)} · ${fmtRp(analytics.cards.deadValue, true)}`} sub={`${fmtPct(analytics.cards.deadValuePct)} dari nilai persediaan`} icon={<Boxes className="size-5" />} tone="bg-red-500/10 text-red-600 dark:text-red-400" />
        <StatCard label="Stok umur > 90 hari" value={fmtPct(old90PctOverall)} sub="dari total stok" icon={<CalendarClock className="size-5" />} tone="bg-amber-500/10 text-amber-600 dark:text-amber-400" />
      </div>

      <Card className="rounded-2xl border-border/70 card-soft">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Bucket umur batch (aging)</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <ChartContainer config={config} className="h-56 w-full">
            <BarChart data={chartData}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} />
              <YAxis tickLine={false} axisLine={false} width={36} allowDecimals={false} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Legend />
              <Bar dataKey="qty" fill="var(--color-qty)" radius={6} />
            </BarChart>
          </ChartContainer>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            {buckets.map((b) => (
              <div key={b.label} className="rounded-xl border border-border/60 p-2">
                <p className="font-semibold">{b.label} hari</p>
                <p className="tabular-nums">{fmtInt(b.qty)} pcs</p>
                <p className="text-muted-foreground tabular-nums">{fmtRp(Math.round(b.value), true)}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl border-border/70 card-soft">
        <CardHeader className="flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-semibold">Daftar dead stock &amp; slow moving</CardTitle>
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            onClick={() =>
              exportCsv(
                "dead-stock.csv",
                [
                  { key: "code", label: "Kode" },
                  { key: "name", label: "Series" },
                  { key: "color", label: "Warna" },
                  { key: "size", label: "Size" },
                  { key: "stock", label: "Stok" },
                  { key: "valueTxt", label: "Nilai" },
                  { key: "idleTxt", label: "Hari tidak bergerak" },
                  { key: "status", label: "Status" },
                ],
                analytics.slowRows.map((r) => ({
                  ...r,
                  valueTxt: Math.round(r.stockValue),
                  idleTxt: r.daysIdle ?? "-",
                  status: velocityLabel[r.velocity],
                })),
              )
            }
          >
            <Download className="size-4" /> Ekspor CSV
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Produk</TableHead>
                  <TableHead className="text-right">Stok</TableHead>
                  <TableHead className="text-right">Nilai</TableHead>
                  <TableHead className="text-right">Idle (hr)</TableHead>
                  <TableHead className="text-right">Batch tertua</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {analytics.slowRows.slice(0, 150).map((r) => (
                  <TableRow key={r.productId}>
                    <TableCell className="max-w-56"><SkuLabel {...r} /></TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{fmtInt(r.stock)}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmtRp(Math.round(r.stockValue), true)}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmtInt(r.daysIdle)}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {r.oldestBatchAt
                        ? new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short" }).format(r.oldestBatchAt)
                        : "–"}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`text-[10px] ${velocityCls[r.velocity]}`}>
                        {velocityLabel[r.velocity]}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
                {analytics.slowRows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="h-20 text-center text-sm text-muted-foreground">
                      Tidak ada dead/slow moving — sehat! 🎉
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/* ================= 4. Rekomendasi restock ================= */

function RestockTab({ analytics }: { analytics: NonNullable<ReturnType<typeof computeAnalytics>> }) {
  const rows = analytics.restockRows;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-muted-foreground">
        ROP = (rata² keluar/hari × lead time {analytics.params.leadTimeDays} hr) +
        safety stock. Saran order pakai periode review {analytics.params.reviewPeriodDays} hari.
        EOQ dihitung bila biaya order &gt; 0 dan HPP tersedia.
      </p>
      <Card className="rounded-2xl border-border/70 card-soft">
        <CardHeader className="flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-semibold">SKU perlu restock ({rows.length})</CardTitle>
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            onClick={() =>
              exportCsv(
                "rekomendasi-restock.csv",
                [
                  { key: "code", label: "Kode" },
                  { key: "name", label: "Series" },
                  { key: "color", label: "Warna" },
                  { key: "size", label: "Size" },
                  { key: "stock", label: "Stok" },
                  { key: "dosTxt", label: "DaysOfStock" },
                  { key: "rop", label: "ROP" },
                  { key: "suggestQty", label: "Saran Order" },
                  { key: "safetyStock", label: "Safety" },
                  { key: "eoqTxt", label: "EOQ" },
                  { key: "risk", label: "Risiko Stockout" },
                ],
                rows.map((r) => ({
                  ...r,
                  dosTxt: r.daysOfStock ?? "tak terhingga",
                  eoqTxt: r.eoq ?? "-",
                  risk: r.stockoutRisk ? "YA" : "tidak",
                })),
              )
            }
          >
            <Download className="size-4" /> Ekspor CSV
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Produk</TableHead>
                  <TableHead className="text-right">Stok</TableHead>
                  <TableHead className="text-right">D.O.S</TableHead>
                  <TableHead className="text-right">ROP</TableHead>
                  <TableHead className="text-right">Saran</TableHead>
                  <TableHead className="text-right">Safety</TableHead>
                  <TableHead className="text-right">EOQ</TableHead>
                  <TableHead>Keluar/hari</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.slice(0, 200).map((r) => (
                  <TableRow key={r.productId} className={r.stockoutRisk ? "bg-red-500/5" : undefined}>
                    <TableCell className="max-w-56"><SkuLabel {...r} /></TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{fmtInt(r.stock)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.daysOfStock === null ? "∞" : fmtNum(r.daysOfStock)}
                      {r.stockoutRisk && (
                        <span className="ml-1 text-[10px] font-semibold text-red-600 dark:text-red-400">
                          RISK
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{fmtInt(r.rop)}</TableCell>
                    <TableCell className="text-right tabular-nums font-bold text-primary">
                      {fmtInt(r.suggestQty)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{fmtInt(r.safetyStock)}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{r.eoq ? fmtInt(r.eoq) : "–"}</TableCell>
                    <TableCell className="text-[11px] text-muted-foreground">
                      {fmtNum(r.dailyRateOut)} / hari · {r.outDays} hari aktif
                    </TableCell>
                  </TableRow>
                ))}
                {rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8} className="h-20 text-center text-sm text-muted-foreground">
                      Tidak ada SKU di bawah ROP. 👍
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/* ================= 5. ABC-XYZ ================= */

function AbcTab({ analytics }: { analytics: NonNullable<ReturnType<typeof computeAnalytics>> }) {
  const notes: Record<string, string> = {
    AX: "Prioritas utama — jaga stok & otomatisasi",
    AY: "Penting tapi fluktuatif — buffer ekstra",
    AZ: "Berjalan besar tapi tak menentu — hati-hati forecast",
    BX: "Reguler — review berkala",
    BY: "Reguler fluktuatif",
    BZ: "Low margin — pantau",
    CX: "Kontribusi kecil namun stabil",
    CY: "Kecil & fluktuatif",
    CZ: "Kandidat dihentikan / promo clearance",
  };
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-muted-foreground">
        ABC dihitung dari nilai keluar (qty × harga jual): A = 80% pertama, B =
        15% berikutnya, C = 5% terakhir. XYZ dari CV keluar harian: X = CV &lt; 0.5,
        Y = 0.5–1, Z = &gt; 1.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {(["A", "B", "C"] as const).map((a) => (
          <div key={a} className="flex flex-col gap-2">
            {(["X", "Y", "Z"] as const).map((z) => {
              const cell = analytics.abcMatrix[`${a}${z}`] ?? [];
              return (
                <Card key={`${a}${z}`} className="rounded-2xl border-border/70 card-soft">
                  <CardContent className="p-3">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-bold">{a}{z}</p>
                      <Badge variant="secondary" className="tabular-nums">{cell.length} SKU</Badge>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{notes[`${a}${z}`]}</p>
                    <ul className="mt-1.5 space-y-0.5">
                      {cell.slice(0, 4).map((r) => (
                        <li key={r.productId} className="truncate text-[11px]">
                          {r.name}
                          <span className="text-muted-foreground"> · {fmtInt(r.outQty)} pcs</span>
                        </li>
                      ))}
                      {cell.length > 4 && (
                        <li className="text-[11px] text-muted-foreground">+{cell.length - 4} lainnya</li>
                      )}
                    </ul>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ================= 6. Flow masuk vs keluar ================= */

const flowConfig = {
  inQty: { label: "Masuk", color: "#10b981" },
  outQty: { label: "Keluar", color: "#ef4444" },
} satisfies ChartConfig;

function FlowTab({ analytics }: { analytics: NonNullable<ReturnType<typeof computeAnalytics>> }) {
  const [mode, setMode] = useState<"daily" | "weekly" | "monthly">("daily");
  const data = mode === "daily" ? analytics.daily : mode === "weekly" ? analytics.weekly : analytics.monthly;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {(["daily", "weekly", "monthly"] as const).map((m) => (
          <button key={m} type="button" onClick={() => setMode(m)} className={chipCls(mode === m)}>
            {m === "daily" ? "Harian" : m === "weekly" ? "Mingguan" : "Bulanan"}
          </button>
        ))}
        <Badge variant="outline" className="ml-auto text-[10px]">
          Pertumbuhan keluar: {analytics.cards.prevGrowthPct === null ? "–" : `${analytics.cards.prevGrowthPct > 0 ? "+" : ""}${analytics.cards.prevGrowthPct}%`}
        </Badge>
      </div>

      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="p-4">
          <FlowChart data={data} />
          {data.length === 0 && (
            <p className="mt-4 text-center text-sm text-muted-foreground">
              Belum ada transaksi di periode ini.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Wrapper kecil agar chart hanya dirender dengan data. */
function FlowChart({ data }: { data: Array<{ key: string; label: string; inQty: number; outQty: number }> }) {
  if (data.length === 0) return null;
  return (
    <ChartContainer config={flowConfig} className="h-64 w-full">
      <LineChart data={data}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={20} />
        <YAxis tickLine={false} axisLine={false} width={34} allowDecimals={false} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Legend />
        <Line dataKey="inQty" type="monotone" stroke="var(--color-inQty)" strokeWidth={2} dot={false} />
        <Line dataKey="outQty" type="monotone" stroke="var(--color-outQty)" strokeWidth={2} dot={false} />
      </LineChart>
    </ChartContainer>
  );
}

/* ================= 7. Performa gudang ================= */

const hourConfig = {
  qty: { label: "Qty keluar", color: "#6366f1" },
} satisfies ChartConfig;

function GudangTab({ analytics }: { analytics: NonNullable<ReturnType<typeof computeAnalytics>> }) {
  const o = analytics.ops;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Throughput pesanan" value={`${fmtNum(o.txnsPerDay)} / hari`} sub={`${fmtNum(o.txnsPerActiveHour)} per jam aktif`} icon={<Gauge className="size-5" />} />
        <StatCard label="Waktu pemrosesan rata-rata" value={o.processing.avgHours === null ? "–" : `${fmtNum(o.processing.avgHours)} jam`} sub={o.processing.measured > 0 ? `${o.processing.measured} pesanan berlabel tanggal order · max ${fmtNum(o.processing.maxHours)} jam` : "perlu tanggal order dari resi"} icon={<CalendarClock className="size-5" />} tone="bg-violet-500/10 text-violet-600 dark:text-violet-400" />
        <StatCard label="Kirim tepat waktu (SLA)" value={fmtPct(o.processing.onTimePct)} sub={`SLA ${analytics.params.slaJam} jam sejak tanggal order`} icon={<BadgeCheck className="size-5" />} tone="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" />
        <StatCard label="Melewati SLA" value={fmtInt(o.processing.lateOrders.length)} sub={o.processing.measured > 0 ? "pesanan lambat diproses" : "scan resi untuk mengaktifkan"} icon={<AlertTriangle className="size-5" />} tone="bg-red-500/10 text-red-600 dark:text-red-400" />
      </div>

      <Card className="rounded-2xl border-border/70 card-soft">
        <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Aktivitas scan per jam (WIB)</CardTitle></CardHeader>
        <CardContent className="pt-0">
          <ChartContainer config={hourConfig} className="h-52 w-full">
            <BarChart data={o.perHour}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={14} />
              <YAxis tickLine={false} axisLine={false} width={32} allowDecimals={false} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="qty" fill="var(--color-qty)" radius={5} />
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>

      <div className="grid gap-3 lg:grid-cols-2">
        <BreakdownTable title="Pesanan menurut platform" rows={o.byPlatform.map((r) => ({ name: r.name, qty: r.qty, txns: r.txns, pct: r.pct }))} />
        <BreakdownTable title="Pesanan menurut ekspedisi" rows={o.byExpedition.map((r) => ({ name: r.name, qty: r.qty, txns: r.txns, pct: r.pct }))} />
      </div>

      <Card className="rounded-2xl border-border/70 card-soft">
        <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Produktivitas petugas</CardTitle></CardHeader>
        <CardContent className="pt-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Petugas</TableHead>
                  <TableHead className="text-right">Transaksi</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Hari aktif</TableHead>
                  <TableHead className="text-right">Transaksi/hari</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {o.perUserPerDay.map((u) => (
                  <TableRow key={u.name}>
                    <TableCell className="font-medium">{u.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmtInt(u.txns)}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmtInt(u.qty)}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{fmtInt(u.days)}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{fmtNum(u.perDay)}</TableCell>
                  </TableRow>
                ))}
                {o.perUserPerDay.length === 0 && (
                  <TableRow><TableCell colSpan={5} className="h-16 text-center text-sm text-muted-foreground">Belum ada aktivitas.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Pesanan melewati SLA (dari resi berlabel tanggal order) */}
      {o.processing.lateOrders.length > 0 && (
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Pesanan melewati SLA</CardTitle></CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>No. resi</TableHead>
                    <TableHead>Platform</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Waktu proses</TableHead>
                    <TableHead className="text-right">Scan</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {o.processing.lateOrders.map((row, i) => (
                    <TableRow key={`${row.reference}-${i}`}>
                      <TableCell className="max-w-44 truncate font-mono text-xs font-semibold">{row.reference}</TableCell>
                      <TableCell className="text-xs">{row.platform}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtInt(row.qty)}</TableCell>
                      <TableCell className="text-right tabular-nums font-semibold text-red-600 dark:text-red-400">{row.hours} jam</TableCell>
                      <TableCell className="text-right text-[11px] text-muted-foreground">
                        {new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(row.movedAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Supplier (D12) */}
      {o.suppliers.length > 0 && (
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Performa supplier</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Supplier</TableHead>
                    <TableHead className="text-right">Kirim</TableHead>
                    <TableHead className="text-right">Qty diterima</TableHead>
                    <TableHead className="text-right">Lead time rata²</TableHead>
                    <TableHead className="text-right">Lead max</TableHead>
                    <TableHead className="text-right">Tepat waktu</TableHead>
                    <TableHead className="text-right">Reject*</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {o.suppliers.map((s) => (
                    <TableRow key={s.supplierId}>
                      <TableCell className="font-medium">{s.name}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtInt(s.shipments)}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtInt(s.qtyReceived)}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtNum(s.avgLeadDays)} hari</TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">{fmtInt(s.maxLeadDays)} hari</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtPct(s.onTimePct)}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtPct(s.rejectPct)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <p className="border-t border-border/60 px-4 py-2 text-[11px] text-muted-foreground">
              Lead time = tanggal masuk − tanggal order (isi di form Barang
              Masuk). *Reject% aproksimasi: qty masuk defect manual atas produk
              supplier itu ÷ qty diterima.
            </p>
          </CardContent>
        </Card>
      )}

      {o.specNote && (
        <div className="flex items-start gap-2 rounded-xl border border-sky-500/30 bg-sky-500/5 p-3 text-xs text-sky-700 dark:text-sky-300">
          <Info className="mt-0.5 size-4 shrink-0" />
          <p>{o.specNote}</p>
        </div>
      )}
    </div>
  );
}

function BreakdownTable({
  title,
  rows,
}: {
  title: string;
  rows: Array<{ name: string; qty: number; txns: number; pct: number | null }>;
}) {
  return (
    <Card className="rounded-2xl border-border/70 card-soft">
      <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">{title}</CardTitle></CardHeader>
      <CardContent className="pt-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nama</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead className="text-right">Transaksi</TableHead>
                <TableHead className="text-right">%</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.slice(0, 12).map((r) => (
                <TableRow key={r.name}>
                  <TableCell className="max-w-40 truncate font-medium">{r.name}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtInt(r.qty)}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">{fmtInt(r.txns)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtPct(r.pct)}</TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow><TableCell colSpan={4} className="h-16 text-center text-sm text-muted-foreground">Belum ada data.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

/* ================= 8. Retur & opname ================= */

function ReturTab({ analytics }: { analytics: NonNullable<ReturnType<typeof computeAnalytics>> }) {
  const r = analytics.retur;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Rasio retur" value={fmtPct(analytics.cards.returRatio)} sub="per periode" icon={<RotateCcw className="size-5" />} tone="bg-violet-500/10 text-violet-600 dark:text-violet-400" />
        <StatCard label="Nilai retur" value={fmtRp(r.value, true)} sub="qty retur × HPP" icon={<TrendingUp className="size-5" />} tone="bg-violet-500/10 text-violet-600 dark:text-violet-400" />
        <StatCard label="Selisih / Shrinkage" value={fmtRp(analytics.opname.shrinkageValue, true)} sub={`${fmtPct(analytics.opname.shrinkagePct)} dari nilai persediaan`} icon={<AlertTriangle className="size-5" />} tone="bg-amber-500/10 text-amber-600 dark:text-amber-400" />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Distribusi alasan retur</CardTitle></CardHeader>
          <CardContent className="pt-0">
            <div className="flex flex-col gap-1.5">
              {r.byReason.map((x) => (
                <div key={x.reason} className="flex items-center gap-2 text-xs">
                  <span className="w-36 shrink-0 truncate">{x.reason}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-violet-500"
                      style={{ width: `${Math.max(4, x.pct ?? 0)}%` }}
                    />
                  </div>
                  <span className="w-16 text-right tabular-nums">{fmtPct(x.pct)}</span>
                  <span className="w-12 text-right tabular-nums text-muted-foreground">{fmtInt(x.qty)}</span>
                </div>
              ))}
              {r.byReason.length === 0 && <p className="text-xs text-muted-foreground">Belum ada retur di periode ini.</p>}
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border/70 card-soft">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Retur per series</CardTitle></CardHeader>
          <CardContent className="pt-0">
            <div className="flex flex-col gap-1.5">
              {r.bySeries.slice(0, 10).map((x) => (
                <div key={x.name} className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate">{x.name}</span>
                  <span className="tabular-nums">{fmtInt(x.qty)} pcs · {fmtPct(x.pct)}</span>
                </div>
              ))}
              {r.bySeries.length === 0 && <p className="text-xs text-muted-foreground">Belum ada retur.</p>}
            </div>
          </CardContent>
        </Card>
      </div>

      <OpnameCard analytics={analytics} />
    </div>
  );
}

function OpnameCard({ analytics }: { analytics: NonNullable<ReturnType<typeof computeAnalytics>> }) {
  return (
    <Card className="rounded-2xl border-border/70 card-soft">
      <CardHeader className="flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-semibold">Selisih &amp; akurasi opname</CardTitle>
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5"
          onClick={() =>
            exportCsv(
              "akurasi-opname.csv",
              [
                { key: "label", label: "Produk" },
                { key: "systemQty", label: "Stok Sistem" },
                { key: "countedQty", label: "Stok Fisik" },
                { key: "diff", label: "Selisih" },
                { key: "accTxt", label: "Akurasi %" },
              ],
              analytics.opname.latest.map((o) => ({
                ...o,
                accTxt: o.accuracy ?? "-",
              })),
            )
          }
        >
          <Download className="size-4" /> Ekspor CSV
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Produk</TableHead>
                <TableHead className="text-right">Sistem</TableHead>
                <TableHead className="text-right">Fisik</TableHead>
                <TableHead className="text-right">Selisih</TableHead>
                <TableHead className="text-right">Akurasi</TableHead>
                <TableHead className="text-right">Waktu hitung</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {analytics.opname.latest.slice(0, 50).map((o) => (
                <TableRow key={o.productId + o.countedAt}>
                  <TableCell className="max-w-52 truncate text-xs">{o.label}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtInt(o.systemQty)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtInt(o.countedQty)}</TableCell>
                  <TableCell className={`text-right tabular-nums font-semibold ${o.diff !== 0 ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                    {o.diff > 0 ? "+" : ""}{fmtInt(o.diff)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{fmtPct(o.accuracy)}</TableCell>
                  <TableCell className="text-right text-[11px] text-muted-foreground">
                    {new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(o.countedAt)}
                  </TableCell>
                </TableRow>
              ))}
              {analytics.opname.latest.length === 0 && (
                <TableRow><TableCell colSpan={6} className="h-16 text-center text-sm text-muted-foreground">Belum ada opname selesai.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        {analytics.opname.repeatOffenders.length > 0 && (
          <div className="border-t border-border/60 p-3">
            <p className="text-xs font-semibold">SKU selisih berulang (3 opname terakhir):</p>
            <ul className="mt-1 list-disc pl-4 text-xs text-muted-foreground">
              {analytics.opname.repeatOffenders.map((x) => (
                <li key={x.productId}>{x.label} — {x.diffs.map((d) => (d > 0 ? `+${d}` : d)).join(", ")}</li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
