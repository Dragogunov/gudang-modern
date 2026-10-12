import { api } from "@/convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import {
  analyticsArgsFromKey,
  formatRupiah,
  formatRupiahShort,
} from "@/lib/warehouse";
import { useQuery } from "convex/react";
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Boxes,
  LineChart as LineChartIcon,
  Megaphone,
  PieChart as PieChartIcon,
  ShoppingCart,
  Star,
  TrendingUp,
} from "lucide-react";
import { useState } from "react";
import {
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  ChartBar,
  Coins,
  Palette,
  Ruler,
  Table2,
} from "lucide-react";
import { cn } from "@/lib/utils";

const chipCls = (active: boolean) =>
  "rounded-full border px-3 py-1 text-xs font-medium transition-colors " +
  (active
    ? "border-primary bg-primary text-primary-foreground"
    : "border-border bg-card text-muted-foreground hover:text-foreground");

/* Warna palet pie yang kontras di light & dark mode. */
const PIE_COLORS = [
  "#6366f1",
  "#f59e0b",
  "#10b981",
  "#ef4444",
  "#8b5cf6",
  "#06b6d4",
  "#ec4899",
  "#84cc16",
  "#f97316",
  "#14b8a6",
  "#a855f7",
  "#64748b",
];

const trendConfig = {
  outQty: { label: "Keluar", color: "#ef4444" },
  inQty: { label: "Masuk", color: "#10b981" },
} satisfies ChartConfig;

type TopProduct = {
  productId: string | null;
  name: string;
  color: string;
  qty: number;
  txns: number;
  revenue: number;
  hasPrice: boolean;
};

type SeriesRow = {
  color: string;
  qty: number;
  cells: number[];
};

type SeriesData = {
  name: string;
  totalQty: number;
  sizes: string[];
  colTotals: number[];
  rows: SeriesRow[];
  bestColor: { name: string; qty: number; pct: number } | null;
  worstColor: { name: string; qty: number; pct: number } | null;
  bestSize: { name: string; qty: number; pct: number } | null;
  worstSize: { name: string; qty: number; pct: number } | null;
};

export default function Tren() {
  const [rangeKey, setRangeKey] = useState("30");
  const [topMode, setTopMode] = useState<"qty" | "revenue">("qty");
  const [usageMode, setUsageMode] = useState<"colors" | "sizes">("colors");
  // Series yang dipilih di panel "Rekap Per Series" — default = yang
  // paling banyak keluar pada periode ini.
  const [seriesName, setSeriesName] = useState<string>("");

  const args = analyticsArgsFromKey(rangeKey);
  const data = useQuery(api.warehouse.getTrendAnalytics, args);

  if (data === undefined) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-72 w-full rounded-2xl" />
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-64 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
        </div>
      </div>
    );
  }

  const daysLabel: Record<string, string> = {
    "1": "Hari ini",
    "7": "7 hari terakhir",
    "30": "30 hari terakhir",
    month: "Bulan ini",
  };

  const top = [...data.topProducts].sort((a, b) =>
    topMode === "qty" ? b.qty - a.qty : b.revenue - a.revenue,
  );
  const maxTop = top[0]
    ? topMode === "qty"
      ? top[0].qty
      : top[0].revenue
    : 1;
  const usage = usageMode === "colors" ? data.topColors : data.topSizes;

  const perSeries = data.perSeries as SeriesData[];
  const selectedSeries =
    perSeries.find((s) => s.name === seriesName) ?? perSeries[0];

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
            <TrendingUp className="size-6 text-primary sm:size-7" />
            Laporan Tren
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Grafik barang keluar &amp; masuk, komposisi warna/size, top
            produk, rekap per series, dan kebutuhan khusus non-penjualan.
          </p>
        </div>
        <select
          value={rangeKey}
          onChange={(e) => setRangeKey(e.target.value)}
          className="h-9 rounded-lg border border-border bg-card px-3 text-sm font-medium shadow-sm"
        >
          <option value="1">Hari ini</option>
          <option value="7">7 hari terakhir</option>
          <option value="30">30 hari terakhir</option>
          <option value="month">Bulan ini</option>
        </select>
      </div>

      {/* Ringkasan periode */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex size-10 items-center justify-center rounded-xl bg-red-500/10 text-red-600 dark:text-red-400">
              <ArrowUpFromLine className="size-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Barang keluar</p>
              <p className="text-lg font-bold tabular-nums">
                {data.outQty} unit
              </p>
              <p className="text-[11px] text-muted-foreground">
                {data.outCount} transaksi
              </p>
            </div>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <ArrowDownToLine className="size-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Barang masuk</p>
              <p className="text-lg font-bold tabular-nums">
                {data.inQty} unit
              </p>
              <p className="text-[11px] text-muted-foreground">
                {data.inCount} transaksi
              </p>
            </div>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex size-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <Megaphone className="size-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">
                Kebutuhan khusus (non-jual)
              </p>
              <p className="text-lg font-bold tabular-nums">
                {data.special.totalQty} unit
              </p>
              <p className="text-[11px] text-muted-foreground">
                {data.special.totalCount} transaksi
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Grafik tren harian */}
      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="p-4 sm:p-5">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <LineChartIcon className="size-4 text-primary" />
            Tren Barang Keluar &amp; Masuk Harian
            <Badge variant="outline" className="ml-auto text-[10px]">
              {daysLabel[rangeKey] ?? rangeKey}
            </Badge>
          </p>
          {data.daily.length === 0 ? (
            <p className="mt-6 text-center text-sm text-muted-foreground">
              Belum ada transaksi pada periode ini.
            </p>
          ) : (
            <ChartContainer
              config={trendConfig}
              className="mt-4 h-64 w-full sm:h-72"
            >
              <ComposedChart data={data.daily}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis
                  dataKey="day"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  interval="preserveStartEnd"
                  minTickGap={24}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={32}
                  allowDecimals={false}
                />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Legend />
                <Line
                  dataKey="outQty"
                  type="monotone"
                  stroke="var(--color-outQty)"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  dataKey="inQty"
                  type="monotone"
                  stroke="var(--color-inQty)"
                  strokeWidth={2}
                  dot={false}
                />
              </ComposedChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>

      {/* Pie warna & size series teratas */}
      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="p-4 sm:p-5">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <PieChartIcon className="size-4 text-primary" />
            Komposisi Warna &amp; Size — {data.pieSeries.seriesName}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Series paling banyak keluar pada periode ini
            {data.pieSeries.totalQty > 0
              ? ` · ${data.pieSeries.totalQty} unit`
              : ""}
          </p>
          {data.pieSeries.totalQty === 0 ? (
            <p className="mt-6 text-center text-sm text-muted-foreground">
              Belum ada barang keluar untuk series ini.
            </p>
          ) : (
            <div className="mt-4 grid gap-6 md:grid-cols-2">
              {(
                [
                  ["Warna", data.pieSeries.colors],
                  ["Size", data.pieSeries.sizes],
                ] as const
              ).map(([label, slices]) => (
                <div key={label}>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {label}
                  </p>
                  <div className="flex items-center gap-4">
                    <ChartContainer
                      config={{}}
                      className="h-40 w-40 shrink-0"
                    >
                      <PieChart>
                        <ChartTooltip
                          content={<ChartTooltipContent hideLabel />}
                        />
                        <Pie
                          data={slices}
                          dataKey="qty"
                          nameKey="name"
                          innerRadius={36}
                          outerRadius={72}
                          strokeWidth={1}
                        >
                          {slices.map((_, i) => (
                            <Cell
                              key={i}
                              fill={PIE_COLORS[i % PIE_COLORS.length]}
                            />
                          ))}
                        </Pie>
                      </PieChart>
                    </ChartContainer>
                    <ul className="min-w-0 flex-1 space-y-1.5">
                      {slices.map((s, i) => (
                        <li
                          key={s.name}
                          className="flex items-center gap-2 text-xs"
                        >
                          <span
                            className="size-2.5 shrink-0 rounded-sm"
                            style={{
                              background: PIE_COLORS[i % PIE_COLORS.length],
                            }}
                          />
                          <span className="min-w-0 flex-1 truncate font-medium">
                            {s.name}
                          </span>
                          <span className="tabular-nums text-muted-foreground">
                            {s.pct}%
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Rekap per series: warna × size + analisis + grafik bar */}
      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="p-4 sm:p-5">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Table2 className="size-4 text-primary" />
            Rekap Per Series
          </p>
          {perSeries.length === 0 || !selectedSeries ? (
            <p className="mt-6 text-center text-sm text-muted-foreground">
              Belum ada penjualan pada periode ini — rekap per series muncul
              setelah ada barang keluar.
            </p>
          ) : (
            <>
              {/* Pemilih series */}
              <div className="mt-3 flex flex-wrap gap-1.5">
                {perSeries.map((s) => (
                  <button
                    key={s.name}
                    type="button"
                    onClick={() => setSeriesName(s.name)}
                    className={chipCls(seriesName === s.name)}
                  >
                    {s.name} ({s.totalQty})
                  </button>
                ))}
              </div>

              {/* 1. Tabel rekap warna × ukuran */}
              <p className="mt-5 mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                1. Rekap penjualan berdasarkan warna dan ukuran
              </p>
              <div className="overflow-x-auto rounded-xl border border-border/70">
                <table className="w-full text-xs">
                  <thead className="bg-muted/60">
                    <tr>
                      <th className="px-3 py-2 text-left font-semibold text-muted-foreground">
                        Warna
                      </th>
                      {selectedSeries.sizes.map((sz) => (
                        <th
                          key={sz}
                          className="px-3 py-2 text-center font-semibold text-muted-foreground"
                        >
                          {sz}
                        </th>
                      ))}
                      <th className="px-3 py-2 text-right font-semibold text-muted-foreground">
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedSeries.rows.map((row) => (
                      <tr
                        key={row.color}
                        className="border-t border-border/50"
                      >
                        <td className="px-3 py-1.5 font-medium">
                          {row.color}
                        </td>
                        {row.cells.map((q, i) => (
                          <td
                            key={i}
                            className={cn(
                              "px-3 py-1.5 text-center tabular-nums",
                              q === 0 && "text-muted-foreground/50",
                            )}
                          >
                            {q}
                          </td>
                        ))}
                        <td className="px-3 py-1.5 text-right font-bold tabular-nums">
                          {row.qty}
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t border-border bg-muted/40">
                      <td className="px-3 py-2 font-bold">Total</td>
                      {selectedSeries.colTotals.map((t, i) => (
                        <td
                          key={i}
                          className="px-3 py-2 text-center font-bold tabular-nums"
                        >
                          {t}
                        </td>
                      ))}
                      <td className="px-3 py-2 text-right font-bold tabular-nums">
                        {selectedSeries.totalQty}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* 2. Analisis penjualan */}
              <p className="mt-6 mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                2. Analisis penjualan
              </p>
              <div className="grid gap-3 rounded-xl border border-border/70 bg-muted/20 p-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-muted-foreground">
                    Total penjualan
                  </p>
                  <p className="text-xl font-bold tabular-nums">
                    {selectedSeries.totalQty} pcs
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">
                    Warna terlaris
                  </p>
                  <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                    {selectedSeries.bestColor?.name ?? "-"}
                  </p>
                  {selectedSeries.bestColor && (
                    <p className="text-[11px] tabular-nums text-muted-foreground">
                      {selectedSeries.bestColor.qty} pcs ·{" "}
                      {selectedSeries.bestColor.pct}%
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Ukuran terlaris</p>
                  <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                    {selectedSeries.bestSize?.name ?? "-"}
                  </p>
                  {selectedSeries.bestSize && (
                    <p className="text-[11px] tabular-nums text-muted-foreground">
                      {selectedSeries.bestSize.qty} pcs ·{" "}
                      {selectedSeries.bestSize.pct}%
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">
                    Ukuran tersendat
                  </p>
                  <p className="text-sm font-bold text-red-600 dark:text-red-400">
                    {selectedSeries.worstSize?.name ?? "-"}
                  </p>
                  {selectedSeries.worstSize && (
                    <p className="text-[11px] tabular-nums text-muted-foreground">
                      {selectedSeries.worstSize.qty} pcs ·{" "}
                      {selectedSeries.worstSize.pct}%
                    </p>
                  )}
                </div>
                {selectedSeries.worstColor && selectedSeries.rows.length > 1 && (
                  <div className="sm:col-span-2">
                    <p className="text-xs text-muted-foreground">
                      Warna paling rendah
                    </p>
                    <p className="text-sm font-bold text-red-600 dark:text-red-400">
                      {selectedSeries.worstColor.name}
                    </p>
                    <p className="text-[11px] tabular-nums text-muted-foreground">
                      {selectedSeries.worstColor.qty} pcs ·{" "}
                      {selectedSeries.worstColor.pct}%
                    </p>
                  </div>
                )}
              </div>

              {/* 3. Grafik penjualan per warna */}
              <p className="mt-6 mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                3. Grafik penjualan per warna
              </p>
              <div className="space-y-2">
                {selectedSeries.rows.map((row, i) => {
                  const maxQty = selectedSeries.rows[0]?.qty || 1;
                  return (
                    <div key={row.color} className="flex items-center gap-2">
                      <span className="w-24 shrink-0 truncate text-xs font-medium">
                        {row.color}
                      </span>
                      <div className="h-4 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max((row.qty / maxQty) * 100, 2)}%`,
                            background: PIE_COLORS[
                              i % PIE_COLORS.length
                            ],
                          }}
                        />
                      </div>
                      <span className="w-14 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                        {row.qty} pcs
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Top produk */}
      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <Star className="size-4 text-primary" />
              Top Produk Terbanyak Keluar
            </p>
            <div className="ml-auto flex gap-1.5">
              <Button
                size="sm"
                variant={topMode === "qty" ? "secondary" : "ghost"}
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => setTopMode("qty")}
              >
                <Boxes className="size-3.5" /> Qty
              </Button>
              <Button
                size="sm"
                variant={topMode === "revenue" ? "secondary" : "ghost"}
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => setTopMode("revenue")}
              >
                <Coins className="size-3.5" /> Harga Jual
              </Button>
            </div>
          </div>
          {top.length === 0 ? (
            <p className="mt-6 text-center text-sm text-muted-foreground">
              Belum ada barang terjual pada periode ini.
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {top.slice(0, 10).map((p: TopProduct, i) => {
                const value = topMode === "qty" ? p.qty : p.revenue;
                const pct = maxTop > 0 ? (value / maxTop) * 100 : 0;
                return (
                  <li key={p.name} className="flex items-center gap-3">
                    <span className="w-5 text-right text-xs font-semibold tabular-nums text-muted-foreground">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-medium">
                          {p.name}
                        </p>
                        <span className="shrink-0 text-xs font-semibold tabular-nums">
                          {topMode === "qty"
                            ? `${p.qty} unit`
                            : p.revenue > 0
                              ? formatRupiahShort(p.revenue)
                              : "—"}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary/80"
                          style={{ width: `${Math.max(pct, 3)}%` }}
                        />
                      </div>
                      {topMode === "revenue" && !p.hasPrice && (
                        <p className="mt-0.5 text-[10px] text-amber-600 dark:text-amber-400">
                          Harga jual belum diisi — nilai dihitung 0
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Warna / size yang sering keluar */}
      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <ChartBar className="size-4 text-primary" />
              Yang Sering Keluar
            </p>
            <div className="ml-auto flex gap-1.5">
              <Button
                size="sm"
                variant={usageMode === "colors" ? "secondary" : "ghost"}
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => setUsageMode("colors")}
              >
                <Palette className="size-3.5" /> Warna
              </Button>
              <Button
                size="sm"
                variant={usageMode === "sizes" ? "secondary" : "ghost"}
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => setUsageMode("sizes")}
              >
                <Ruler className="size-3.5" /> Size
              </Button>
            </div>
          </div>
          {usage.length === 0 ? (
            <p className="mt-6 text-center text-sm text-muted-foreground">
              Belum ada data pada periode ini.
            </p>
          ) : (
            <div className="mt-4 flex flex-wrap gap-2">
              {usage.map((c, i) => (
                <span
                  key={c.name}
                  className="flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs shadow-sm"
                >
                  <span
                    className="size-2.5 rounded-full"
                    style={{ background: PIE_COLORS[i % PIE_COLORS.length] }}
                  />
                  <span className="font-semibold">{c.name}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {c.qty} unit · {c.pct}%
                  </span>
                </span>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Rekap kebutuhan khusus (KOL/Sample/Konten/Lainnya) */}
      <Card className="rounded-2xl border-amber-500/30 bg-amber-500/5 card-soft">
        <CardContent className="p-4 sm:p-5">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <Megaphone className="size-4 text-amber-600 dark:text-amber-400" />
            Kebutuhan Khusus — Non Penjualan
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Barang keluar untuk KOL, sample, konten, dll. Tetap mengurangi
            stok tetapi direkap terpisah dari penjualan normal.
          </p>
          {data.special.totalCount === 0 ? (
            <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
              <AlertTriangle className="size-3.5" />
              Belum ada barang keluar khusus pada periode ini — tandai di Scan
              saat mengambil barang untuk kebutuhan non-penjualan.
            </p>
          ) : (
            <>
              <div className="mt-4 flex flex-wrap gap-2">
                {data.special.categories.map((c) => (
                  <Badge
                    key={c.category}
                    className="bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  >
                    {c.label}: {c.qty} unit · {c.count} transaksi
                  </Badge>
                ))}
              </div>
              <ul className="mt-4 space-y-1.5">
                {data.special.products.map((p) => (
                  <li
                    key={p.productId}
                    className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/20 bg-card px-3 py-2 text-sm"
                  >
                    <span className="min-w-0 flex-1 truncate font-medium">
                      {p.name}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {p.categories.join(", ")}
                    </span>
                    <span className="shrink-0 text-xs font-semibold tabular-nums">
                      {p.qty} unit
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <ShoppingCart className="size-3" />
                Kebutuhan ini diinput lewat Scan → card "Kebutuhan Barang
                Keluar".
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
