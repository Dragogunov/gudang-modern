import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  formatDate,
  formatRupiah,
  formatRupiahShort,
  buildWhatsAppStockReport,
  periodRangeFromKey,
  analyticsArgsFromKey,
  periodLabelFromKey,
} from "@/lib/warehouse";
import { useQuery } from "convex/react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  Check,
  CircleOff,
  Coins,
  Copy,
  Crown,
  Download,
  FileBarChart2,
  Layers,
  Lock,
  MessageCircle,
  Percent,
  RotateCcw,
  Store,
  Tag,
  TrendingUp,
  Truck,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { PeriodFilter } from "@/components/PeriodFilter";
import TrenTab from "./Tren";
import { Link } from "react-router";
import { toast } from "sonner";

type Movement = {
  _id: string;
  type: "in" | "out";
  quantity: number;
  movedAt: number;
  productId: string;
  productName: string;
  productCode: string;
  productColor: string;
  productSize: string;
  unit: string;
  platform?: string;
  expedition?: string;
  totalHpp?: number;
};

export default function Laporan() {
  const { user, isLoading } = useAuth();
  const isSupervisor = user?.warehouseRole === "supervisor";
  const [rangeKey, setRangeKey] = useState<string>("7");
  const [tab, setTab] = useState<
    "laporan" | "analitik" | "harga" | "defect" | "tren"
  >("laporan");

  // Rentang dari key filter (preset hari / bulan ini / bulan tertentu /
  // rentang kustom / semua periode) — WIB.
  const range = useMemo(() => {
    if (rangeKey === "month") {
      const [y, m] = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
      })
        .format(Date.now())
        .split("-")
        .map(Number);
      // Tanggal 1 pukul 00:00 WIB bulan berjalan → 17:00 UTC hari sebelumnya.
      return { start: Date.UTC(y, m - 1, 1) - 7 * 60 * 60 * 1000, end: Date.now() + 60_000 };
    }
    return periodRangeFromKey(rangeKey);
  }, [rangeKey]);

  const movements = useQuery(
    api.warehouse.listMovements,
    isSupervisor
      ? { startDate: range.start, endDate: range.end, limit: 1000 }
      : "skip",
  );
  const products = useQuery(
    api.warehouse.listProducts,
    isSupervisor ? {} : "skip",
  );

  const settings = useQuery(api.settings.getAppSettings, {});
  const threshold = settings?.lowStockThreshold ?? 5;

  const lowStockList = useMemo(() => {
    return (products ?? [])
      .filter((p) => p.stock <= threshold)
      .sort((a, b) => a.stock - b.stock)
      .map((p) => ({
        productId: p._id,
        name: [p.name, p.color, p.size]
          .filter((x) => x && x !== "-")
          .join(" · "),
        code: p.code,
        unit: p.unit,
        stock: p.stock,
        avgHpp: p.avgHpp,
        stockValue: p.stockValue,
      }));
  }, [products, threshold]);

  const summary = useMemo(() => {
    const inQty = (movements ?? [])
      .filter((m) => m.type === "in")
      .reduce((s, m) => s + m.quantity, 0);
    const outQty = (movements ?? [])
      .filter((m) => m.type === "out")
      .reduce((s, m) => s + m.quantity, 0);
    const outHpp = (movements ?? [])
      .filter((m) => m.type === "out")
      .reduce((s, m) => s + (m.totalHpp ?? 0), 0);
    const outCount = (movements ?? []).filter((m) => m.type === "out").length;
    const perProduct = new Map<
      string,
      { name: string; inQty: number; outQty: number; unit: string }
    >();
    for (const m of movements ?? []) {
      const key = m.productId;
      const entry =
        perProduct.get(key) ??
        {
          name: [m.productName, m.productColor, m.productSize]
            .filter((x) => x && x !== "-")
            .join(" · "),
          inQty: 0,
          outQty: 0,
          unit: m.unit,
        };
      if (m.type === "in") entry.inQty += m.quantity;
      else entry.outQty += m.quantity;
      perProduct.set(key, entry);
    }
    const topOut = Array.from(perProduct.entries())
      .sort((a, b) => b[1].outQty - a[1].outQty)
      .slice(0, 8);
    return { inQty, outQty, outHpp, outCount, perProduct, topOut };
  }, [movements]);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-48 rounded-xl" />
        <Skeleton className="h-40 rounded-2xl" />
      </div>
    );
  }

  if (!isSupervisor) {
    // Pegawai melihat halaman Laporan versi terbatas: hanya tab Tren
    // (rekap tren & per-series). Tab laporan/analitik/harga/defect tetap
    // khusus atasan.
    return <TrenTab rangeKey={"7"} />;
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
            Laporan
            <Badge className="bg-primary/10 text-primary hover:bg-primary/10">
              <Crown className="size-3" />
              Atasan
            </Badge>
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Rekap aktivitas gudang dan KPI operasional.
          </p>
        </div>
      {/* Tab: scroll horizontal di HP (tidak dipaksa kecil), rapi di desktop */}
      <Tabs
        value={tab}
        onValueChange={(v) =>
          setTab(
            v as "laporan" | "analitik" | "harga" | "defect" | "tren",
          )
        }
      >
        <TabsList className="h-10 w-full max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:w-auto sm:overflow-visible">
          <TabsTrigger value="laporan" className="flex-none gap-1.5 px-3">
            <FileBarChart2 className="size-4" />
            Laporan
          </TabsTrigger>
          <TabsTrigger value="analitik" className="flex-none gap-1.5 px-3">
            <Layers className="size-4" />
            Analitik
          </TabsTrigger>
          <TabsTrigger value="harga" className="flex-none gap-1.5 px-3">
            <Coins className="size-4" />
            <span className="sm:hidden">Harga</span>
            <span className="hidden sm:inline">Harga Jual</span>
          </TabsTrigger>
          <TabsTrigger value="defect" className="flex-none gap-1.5 px-3">
            <CircleOff className="size-4" />
            Defect
          </TabsTrigger>
          <TabsTrigger value="tren" className="flex-none gap-1.5 px-3">
            <TrendingUp className="size-4" />
            Tren
          </TabsTrigger>
        </TabsList>
      </Tabs>
      </div>

      {/* Filter periode + ekspor */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PeriodFilter value={rangeKey} onChange={setRangeKey} />
          <DailyExportButton products={products ?? []} />
        </div>
        <p className="text-xs text-muted-foreground">
          Periode aktif: <span className="font-medium text-foreground">{periodLabelFromKey(rangeKey)}</span>
        </p>
      </div>

      {tab === "tren" ? (
        <TrenTab rangeKey={rangeKey} />
      ) : tab === "harga" ? (
        <PricingView />
      ) : tab === "defect" ? (
        <DefectView rangeKey={rangeKey} onRangeChange={setRangeKey} />
      ) : tab === "laporan" ? (
        /* ------------------- TAB LAPORAN ------------------- */
        movements === undefined || products === undefined ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-28 rounded-2xl" />
            ))}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Card className="rounded-2xl border-border/70 card-soft">
                <CardContent className="p-4">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    <ArrowDownLeft className="size-5" />
                  </div>
                  <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
                    {summary.inQty}
                  </p>
                  <p className="mt-1 text-xs font-medium text-muted-foreground">
                    Total masuk
                  </p>
                </CardContent>
              </Card>
              <Card className="rounded-2xl border-border/70 card-soft">
                <CardContent className="p-4">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400">
                    <ArrowUpRight className="size-5" />
                  </div>
                  <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
                    {summary.outQty}
                  </p>
                  <p className="mt-1 text-xs font-medium text-muted-foreground">
                    Total keluar ({summary.outCount} transaksi)
                  </p>
                </CardContent>
              </Card>
              <Card className="rounded-2xl border-border/70 card-soft">
                <CardContent className="p-4">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                    <Coins className="size-5" />
                  </div>
                  <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
                    {formatRupiahShort(summary.outHpp)}
                  </p>
                  <p className="mt-1 text-xs font-medium text-muted-foreground">
                    HPP barang keluar
                  </p>
                </CardContent>
              </Card>
              <Card className="rounded-2xl border-border/70 card-soft">
                <CardContent className="p-4">
                  <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Layers className="size-5" />
                  </div>
                  <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
                    {products.reduce((s, p) => s + p.stock, 0)}
                  </p>
                  <p className="mt-1 text-xs font-medium text-muted-foreground">
                    Stok sekarang
                  </p>
                </CardContent>
              </Card>
            </div>

            <div>
              <h2 className="mb-2 text-base font-semibold tracking-tight">
                Produk paling sering keluar
              </h2>
              {summary.topOut.length === 0 ? (
                <Card className="rounded-2xl border-dashed border-border/70 card-soft">
                  <CardContent className="flex flex-col items-center gap-2 p-8 text-center">
                    <FileBarChart2 className="size-6 text-muted-foreground" />
                    <p className="text-sm text-muted-foreground">
                      Belum ada barang keluar pada periode ini.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <Card className="rounded-2xl border-border/70 card-soft">
                  <CardContent className="p-0">
                    {summary.topOut.map(([id, e], i) => {
                      const max = summary.topOut[0][1].outQty || 1;
                      return (
                        <div
                          key={id}
                          className="px-4 py-3 not-last:border-b not-last:border-border/60"
                        >
                          <div className="flex items-center justify-between gap-3 text-sm">
                            <span className="min-w-0 truncate font-medium">
                              {i + 1}. {e.name}
                            </span>
                            <span className="shrink-0 font-bold tabular-nums">
                              {e.outQty} {e.unit}
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-primary/70"
                              style={{ width: `${(e.outQty / max) * 100}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              )}
            </div>

            <LowStockSection
              items={lowStockList}
              threshold={threshold}
            />

            <p className="text-center text-xs text-muted-foreground">
              Periode: {periodLabelFromKey(rangeKey)} (WIB)
            </p>
          </>
        )
      ) : (
        /* ------------------- TAB ANALITIK ------------------- */
        <AnalyticsView rangeKey={rangeKey} />
      )}
    </div>
  );
}

/* ======================= Low Stock + Export ======================= */

function LowStockSection({
  items,
  threshold,
}: {
  items: Array<{
    productId: string;
    name: string;
    code: string;
    unit: string;
    stock: number;
    avgHpp: number;
    stockValue: number;
  }>;
  threshold: number;
}) {
  const [topN, setTopN] = useState<10 | 25 | 50>(10);
  const shown = items.slice(0, topN);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
          <AlertTriangle className="size-4.5 text-amber-500" />
          Stok menipis (≤ {threshold} unit)
          <Badge
            variant="outline"
            className="border-amber-500/40 text-amber-700 dark:text-amber-400"
          >
            {items.length} varian
          </Badge>
        </h2>
        <select
          value={topN}
          onChange={(e) => setTopN(Number(e.target.value) as 10 | 25 | 50)}
          className="h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          aria-label="Jumlah baris ditampilkan"
        >
          <option value={10}>Tampilkan Top 10</option>
          <option value={25}>Tampilkan Top 25</option>
          <option value={50}>Tampilkan Top 50</option>
        </select>
      </div>

      {items.length === 0 ? (
        <Card className="rounded-2xl border-dashed border-border/70 card-soft">
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            Semua stok aman — tidak ada varian di bawah batas minimum.
          </CardContent>
        </Card>
      ) : (
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="p-0">
            {shown.map((x, i) => (
              <Link
                key={x.productId}
                to={`/dashboard/stok/${x.productId}`}
                className="flex items-center gap-3 px-4 py-3 transition-colors not-last:border-b not-last:border-border/60 hover:bg-muted/40"
              >
                <span className="w-6 shrink-0 text-xs font-bold tabular-nums text-muted-foreground">
                  {i + 1}.
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{x.name}</p>
                  <p className="text-xs text-muted-foreground">
                    <span className="font-mono">{x.code}</span>
                    {x.stock === 0
                      ? " · HABIS"
                      : x.avgHpp > 0
                        ? ` · HPP ${formatRupiah(Math.round(x.avgHpp))}`
                        : ""}
                  </p>
                </div>
                <Badge
                  variant="outline"
                  className={
                    x.stock === 0
                      ? "border-destructive/40 text-destructive"
                      : "border-amber-500/40 text-amber-700 dark:text-amber-400"
                  }
                >
                  {x.stock} {x.unit}
                </Badge>
              </Link>
            ))}
            {items.length > shown.length && (
              <p className="px-4 py-2.5 text-center text-xs text-muted-foreground">
                +{items.length - shown.length} varian lain — perbesar dropdown
                di atas untuk melihat lebih banyak.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/* ========================== Harga Jual ========================== */

type PricingKpi = {
  productId: string;
  name: string;
  code: string;
  unit: string;
  stock: number;
  stockValue: number;
  sellingPrice?: number;
  avgHpp: number;
  marginUnit: number;
  marginPct: number;
  potentialRevenue: number;
  potentialMargin: number;
};

type PricingAnalytics = {
  pricingKpis: PricingKpi[];
  pricingSummary: {
    potentialRevenue: number;
    potentialMargin: number;
    withPrice: number;
    withoutPrice: number;
  };
};

function PricingView() {
  const analytics = useQuery(api.warehouse.getAnalytics, { days: 1 });

  if (analytics === undefined) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  const a = analytics as unknown as PricingAnalytics;
  const kpis = a.pricingKpis ?? [];
  const s = a.pricingSummary;
  const noPrice = kpis.filter((x) => !(x.sellingPrice ?? 0));
  const negativeMargin = kpis.filter(
    (x) => (x.sellingPrice ?? 0) > 0 && x.marginUnit < 0,
  );
  const maxMargin = Math.max(...kpis.map((x) => x.potentialMargin), 1);

  return (
    <div className="flex flex-col gap-5">
      {/* Ringkasan potensi */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat
          icon={<Coins className="size-4.5" />}
          label="Potensi omzet (stok × harga jual)"
          value={formatRupiahShort(s?.potentialRevenue ?? 0)}
        />
        <MiniStat
          icon={<TrendingUp className="size-4.5" />}
          label="Potensi laba kotor"
          value={formatRupiahShort(s?.potentialMargin ?? 0)}
          tone="ok"
        />
        <MiniStat
          icon={<Tag className="size-4.5" />}
          label="Sudah isi harga jual"
          value={`${s?.withPrice ?? 0} produk`}
        />
        <MiniStat
          icon={<AlertTriangle className="size-4.5" />}
          label="Belum isi / margin minus"
          value={`${(s?.withoutPrice ?? 0) + negativeMargin.length} produk`}
          tone={
            (s?.withoutPrice ?? 0) + negativeMargin.length > 0 ? "warn" : "ok"
          }
        />
      </div>

      {/* Peringatan margin minus / belum isi harga */}
      {(noPrice.length > 0 || negativeMargin.length > 0) && (
        <Card className="rounded-2xl border-amber-500/30 bg-amber-500/5 card-soft">
          <CardContent className="p-4">
            <p className="text-sm font-semibold text-amber-700 dark:text-amber-400">
              Perlu tindakan: {noPrice.length} produk belum berharga jual ·{" "}
              {negativeMargin.length} produk jual di bawah HPP
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[...negativeMargin, ...noPrice].slice(0, 8).map((x) => (
                <Link key={x.productId} to={`/dashboard/stok/${x.productId}`}>
                  <Badge
                    variant="outline"
                    className="border-amber-500/40 text-amber-700 dark:text-amber-400"
                  >
                    {x.name} (
                    {x.sellingPrice
                      ? `margin ${formatRupiahShort(x.marginUnit)}/unit`
                      : "tanpa harga"}
                    )
                  </Badge>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Tabel KPI per produk */}
      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/60 text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2.5 font-medium">Produk</th>
                  <th className="px-3 py-2.5 text-right font-medium">HPP</th>
                  <th className="px-3 py-2.5 text-right font-medium">Harga jual</th>
                  <th className="px-3 py-2.5 text-right font-medium">Margin/unit</th>
                  <th className="px-3 py-2.5 text-right font-medium">Stok</th>
                  <th className="px-3 py-2.5 text-right font-medium">Potensi laba</th>
                </tr>
              </thead>
              <tbody>
                {kpis.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                      Belum ada produk aktif.
                    </td>
                  </tr>
                ) : (
                  kpis.map((x) => {
                    const hasPrice = (x.sellingPrice ?? 0) > 0;
                    return (
                      <tr
                        key={x.productId}
                        className="border-b border-border/40 last:border-0"
                      >
                        <td className="max-w-0 px-4 py-2.5">
                          <Link
                            to={`/dashboard/stok/${x.productId}`}
                            className="block truncate font-medium hover:underline"
                          >
                            {x.name}
                          </Link>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {x.code}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                          {x.avgHpp > 0 ? formatRupiah(Math.round(x.avgHpp)) : "—"}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                          {hasPrice ? formatRupiah(x.sellingPrice!) : (
                            <span className="text-amber-600 dark:text-amber-400">
                              belum diisi
                            </span>
                          )}
                        </td>
                        <td
                          className={
                            "whitespace-nowrap px-3 py-2.5 text-right tabular-nums " +
                            (!hasPrice
                              ? "text-muted-foreground"
                              : x.marginUnit < 0
                                ? "font-semibold text-destructive"
                                : "font-semibold text-emerald-600 dark:text-emerald-400")
                          }
                        >
                          {hasPrice
                            ? `${formatRupiah(Math.round(x.marginUnit))} (${x.marginPct.toFixed(0)}%)`
                            : "—"}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                          {x.stock} {x.unit}
                        </td>
                        <td className="px-3 py-2.5">
                          {hasPrice && x.potentialMargin > 0 ? (
                            <div>
                              <p className="text-right font-semibold tabular-nums">
                                {formatRupiahShort(x.potentialMargin)}
                              </p>
                              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                                <div
                                  className="h-full rounded-full bg-emerald-500/70"
                                  style={{
                                    width: `${(x.potentialMargin / maxMargin) * 100}%`,
                                  }}
                                />
                              </div>
                            </div>
                          ) : (
                            <p className="text-right text-muted-foreground">—</p>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <p className="text-center text-xs text-muted-foreground">
        Potensi laba dihitung dari sisa stok saat ini × margin per unit.
        Produk mati tidak termasuk.
      </p>
    </div>
  );
}

/* ============================ Analitik ============================ */

type Analytics = {
  periodDays: number;
  prevPeriodDays?: number;
  periodMode?: "days" | "month" | "custom";
  stockHealth: Array<{
    productId: string;
    name: string;
    code: string;
    unit: string;
    stock: number;
    stockValue: number;
    sellingPrice?: number;
    agingDays: number;
    slowMovingDays: number | null;
    dailyRate: number;
    daysLeft: number | null;
  }>;
  totalValue: number;
  lowStock: Analytics["stockHealth"];
  outOfStock: Analytics["stockHealth"];
  outQty: number;
  outCount: number;
  prevOutQty: number;
  avgQtyPerTxn: number;
  outHpp: number;
  aov: {
    stock: { qty: number; hppTotal: number; avgHpp: number; avgPrice: number };
    out: { qty: number; hppTotal: number; avgHpp: number; avgPrice: number };
    in: { qty: number; hppTotal: number; avgHpp: number; avgPrice: number };
  };
  returnCount?: number;
  returnQty?: number;
  returnInCount?: number;
  returnInQty?: number;
  returnOutCount?: number;
  returnOutQty?: number;
  returnOutHpp?: number;
  returnRate?: number;
  prevReturnQty?: number;
  returnReasons?: Array<{
    reason: string;
    count: number;
    qty: number;
    inQty: number;
    outQty: number;
  }>;
  returnProducts?: Array<{
    productId: string;
    name: string;
    code: string;
    unit: string;
    count: number;
    returnInQty: number;
    returnOutQty: number;
    returnHpp: number;
  }>;
  daily: Array<{ day: string; outQty: number; txns: number; returnQty: number }>;
  platforms: Array<{ name: string; qty: number; txns: number }>;
  expeditions: Array<{ name: string; qty: number; txns: number }>;
  staffBreakdown: Array<{ name: string; scans: number; qty: number }>;
  peakHours: Array<{ hour: number; count: number }>;
};

function AnalyticsView({ rangeKey }: { rangeKey: string }) {
  // Preset hari memakai days/months (dihitung WIB di server); bulan
  // tertentu, rentang kustom & "semua" memakai startDate/endDate.
  const analytics = useQuery(
    api.warehouse.getAnalytics,
    analyticsArgsFromKey(rangeKey),
  );

  if (analytics === undefined) {
    return (
      <div className="flex flex-col gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-32 rounded-2xl" />
        ))}
      </div>
    );
  }

  const a = analytics as Analytics;
  const isMonth = a.periodMode === "month";
  const isCustom = a.periodMode === "custom";
  const keluarLabel = isMonth
    ? "bulan ini"
    : isCustom
      ? periodLabelFromKey(rangeKey).toLowerCase()
      : `${a.periodDays} hari`;
  const delta =
    a.prevOutQty > 0
      ? ((a.outQty - a.prevOutQty) / a.prevOutQty) * 100
      : a.outQty > 0
        ? 100
        : 0;
  const maxDaily = Math.max(...a.daily.map((d) => d.outQty), 1);
  const totalPlatformQty = a.platforms.reduce((s, p) => s + p.qty, 0) || 1;
  const totalExpeditionQty =
    a.expeditions.reduce((s, e) => s + e.qty, 0) || 1;
  const slowMoving = a.stockHealth
    .filter((x) => x.slowMovingDays === null || x.slowMovingDays >= 14)
    .sort((x, y) => (y.slowMovingDays ?? 999) - (x.slowMovingDays ?? 999))
    .slice(0, 6);
  const oldestStock = [...a.stockHealth]
    .filter((x) => x.stock > 0)
    .sort((x, y) => y.agingDays - x.agingDays)
    .slice(0, 5);
  const restockSoon = a.stockHealth
    .filter((x) => x.daysLeft !== null && x.daysLeft <= 7)
    .sort((x, y) => (x.daysLeft ?? 999) - (y.daysLeft ?? 999))
    .slice(0, 6);

  return (
    <div className="flex flex-col gap-6">
      {/* ===== 1. Kesehatan Stok ===== */}
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
          Kesehatan Stok
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <MiniStat
            icon={<Boxes className="size-4.5" />}
            label="Nilai persediaan"
            value={formatRupiahShort(a.totalValue)}
          />
          <MiniStat
            icon={<AlertTriangle className="size-4.5" />}
            label={`Stok < 5 unit`}
            value={String(a.lowStock.length)}
            tone={a.lowStock.length > 0 ? "warn" : "ok"}
          />
          <MiniStat
            icon={<AlertTriangle className="size-4.5" />}
            label="Stok habis"
            value={String(a.outOfStock.length)}
            tone={a.outOfStock.length > 0 ? "warn" : "ok"}
          />
          <MiniStat
            icon={<Layers className="size-4.5" />}
            label="Batch tertua mengendap"
            value={
              oldestStock[0] ? `${oldestStock[0].agingDays} hari` : "—"
            }
          />
        </div>

        {(a.lowStock.length > 0 || a.outOfStock.length > 0) && (
          <Card className="rounded-2xl border-amber-500/30 bg-amber-500/5 card-soft">
            <CardContent className="p-4">
              <p className="text-sm font-semibold text-amber-700 dark:text-amber-400">
                Perlu restock: {a.lowStock.length} varian menipis ·{" "}
                {a.outOfStock.length} habis
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[...a.outOfStock, ...a.lowStock].slice(0, 8).map((x) => (
                  <Link key={x.productId} to={`/dashboard/stok/${x.productId}`}>
                    <Badge
                      variant="outline"
                      className="border-amber-500/40 text-amber-700 dark:text-amber-400"
                    >
                      {x.name} ({x.stock})
                    </Badge>
                  </Link>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Aging & slow moving */}
        <div className="grid gap-3 sm:grid-cols-2">
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <p className="text-sm font-semibold">Umur stok tertua (aging)</p>
              <div className="mt-2 flex flex-col gap-2">
                {oldestStock.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Belum ada stok.
                  </p>
                ) : (
                  oldestStock.map((x) => (
                    <div
                      key={x.productId}
                      className="flex items-center justify-between text-sm"
                    >
                      <span className="min-w-0 truncate">{x.name}</span>
                      <span className="ml-2 shrink-0 font-semibold tabular-nums">
                        {x.agingDays} hari
                      </span>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <p className="text-sm font-semibold">
                Stok lambat bergerak (≥ 14 hari tanpa keluar)
              </p>
              <div className="mt-2 flex flex-col gap-2">
                {slowMoving.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Semua produk bergerak normal. 👍
                  </p>
                ) : (
                  slowMoving.map((x) => (
                    <div
                      key={x.productId}
                      className="flex items-center justify-between text-sm"
                    >
                      <span className="min-w-0 truncate">{x.name}</span>
                      <span className="ml-2 shrink-0 font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                        {x.slowMovingDays === null
                          ? "Belum pernah"
                          : `${x.slowMovingDays} hari`}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* ===== 1b. KPI AOV (rata-rata nilai per unit) ===== */}
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
          AOV — Rata-rata Nilai per Unit
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <MiniStat
            icon={<Coins className="size-4.5" />}
            label="AOV HPP · Stok Gudang"
            value={formatRupiahShort(
              a.aov.stock.hppTotal === 0
                ? 0
                : a.aov.stock.hppTotal / Math.max(a.aov.stock.qty, 1),
            )}
            sub={`${a.aov.stock.qty} unit tersedia`}
          />
          <MiniStat
            icon={<Tag className="size-4.5" />}
            label="AOV Harga Jual · Stok Gudang"
            value={formatRupiahShort(a.aov.stock.avgPrice)}
            sub="harga katalog / unit"
          />
          <MiniStat
            icon={<Percent className="size-4.5" />}
            label="Margin · Stok Gudang"
            value={
              a.aov.stock.avgPrice > 0
                ? `${(((a.aov.stock.avgPrice - a.aov.stock.avgHpp) / a.aov.stock.avgPrice) * 100).toFixed(1)}%`
                : "—"
            }
            sub={(a.aov.stock.avgPrice ?? 0) - (a.aov.stock.avgHpp ?? 0) > 0 ? "proyeksi margin/unit" : "isi HPP & harga jual"}
          />
          <MiniStat
            icon={<ArrowUpRight className="size-4.5" />}
            label={`AOV HPP · Barang Keluar ${keluarLabel}`}
            value={formatRupiahShort(a.aov.out.avgHpp)}
            sub={`${a.aov.out.qty} unit keluar · total ${formatRupiahShort(a.aov.out.hppTotal)}`}
          />
          <MiniStat
            icon={<ArrowUpRight className="size-4.5" />}
            label={`AOV Harga Jual · Barang Keluar ${keluarLabel}`}
            value={formatRupiahShort(a.aov.out.avgPrice)}
            sub="harga katalog / unit keluar"
          />
          <MiniStat
            icon={<ArrowDownLeft className="size-4.5" />}
            label={`AOV HPP · Barang Masuk ${keluarLabel}`}
            value={formatRupiahShort(a.aov.in.avgHpp)}
            sub={`${a.aov.in.qty} unit masuk · total ${formatRupiahShort(a.aov.in.hppTotal)}`}
          />
        </div>
      </section>

      {/* ===== 2. Aktivitas Barang Keluar ===== */}
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
          Aktivitas Barang Keluar
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <MiniStat
            icon={<ArrowUpRight className="size-4.5" />}
            label={`Keluar ${keluarLabel}`}
            value={`${a.outQty} unit`}
          />
          <MiniStat
            icon={<FileBarChart2 className="size-4.5" />}
            label="Jumlah transaksi"
            value={String(a.outCount)}
          />
          <MiniStat
            icon={<Coins className="size-4.5" />}
            label="HPP barang keluar"
            value={formatRupiahShort(a.outHpp)}
          />
          <MiniStat
            icon={<Boxes className="size-4.5" />}
            label="Rata-rata / transaksi"
            value={a.avgQtyPerTxn.toFixed(1)}
          />
        </div>

        {/* Perbandingan periode */}
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-sm font-semibold">Perbandingan periode</p>
              <p className="text-xs text-muted-foreground">
                {isMonth
                  ? `Bulan ini vs bulan lalu: ${a.outQty} vs ${a.prevOutQty} unit`
                  : `${a.periodDays} hari ini vs ${a.periodDays} hari sebelumnya: ${a.outQty} vs ${a.prevOutQty} unit`}
              </p>
            </div>
            <Badge
              className={
                delta >= 0
                  ? "bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
                  : "bg-rose-500/10 text-rose-700 hover:bg-rose-500/10 dark:text-rose-400"
              }
            >
              {delta >= 0 ? "▲" : "▼"} {Math.abs(delta).toFixed(0)}%
            </Badge>
          </CardContent>
        </Card>

        {/* Platform & ekspedisi */}
        <div className="grid gap-3 sm:grid-cols-2">
          <BreakdownCard
            title="Rekap per platform"
            icon={<Store className="size-4 text-primary" />}
            rows={a.platforms.map((p) => ({
              name: p.name,
              qty: p.qty,
              pct: (p.qty / totalPlatformQty) * 100,
            }))}
          />
          <BreakdownCard
            title="Rekap per ekspedisi"
            icon={<Truck className="size-4 text-primary" />}
            rows={a.expeditions.map((e) => ({
              name: e.name,
              qty: e.qty,
              pct: (e.qty / totalExpeditionQty) * 100,
            }))}
          />
        </div>
      </section>

      {/* ===== 2b. Analisis Retur ===== */}
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
          Analisis Retur
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <MiniStat
            icon={<RotateCcw className="size-4.5" />}
            label={`Retur ${keluarLabel}`}
            value={`${a.returnQty ?? 0} unit`}
          />
          <MiniStat
            icon={<ArrowDownLeft className="size-4.5" />}
            label="Dari pelanggan"
            value={`${a.returnInQty ?? 0} unit`}
            tone="ok"
          />
          <MiniStat
            icon={<ArrowUpRight className="size-4.5" />}
            label="Ke supplier"
            value={`${a.returnOutQty ?? 0} unit`}
            tone="warn"
          />
          <MiniStat
            icon={<Percent className="size-4.5" />}
            label="Tingkat retur"
            value={`${(a.returnRate ?? 0).toFixed(1)}%`}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          HPP retur ke supplier {keluarLabel}: {formatRupiahShort(a.returnOutHpp ?? 0)} · total {a.returnCount ?? 0}{" "}
          transaksi retur.
        </p>

        {(a.returnReasons?.length ?? 0) > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Card className="rounded-2xl border-border/70 card-soft">
              <CardContent className="p-4">
                <p className="flex items-center gap-1.5 text-sm font-semibold">
                  <RotateCcw className="size-4 text-amber-500" />
                  Alasan retur terbanyak
                </p>
                <div className="mt-3 flex flex-col gap-2.5">
                  {a.returnReasons!.slice(0, 5).map((r) => (
                    <div key={r.reason}>
                      <div className="flex items-center justify-between text-sm">
                        <span className="min-w-0 truncate">{r.reason}</span>
                        <span className="ml-2 shrink-0 font-semibold tabular-nums">
                          {r.qty} unit · {r.count}x
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-amber-500/70"
                          style={{
                            width: `${(r.qty / Math.max(...a.returnReasons!.map((x) => x.qty), 1)) * 100}%`,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
            <Card className="rounded-2xl border-border/70 card-soft">
              <CardContent className="p-4">
                <p className="text-sm font-semibold">Produk sering diretur</p>
                <div className="mt-2 flex flex-col gap-2">
                  {a.returnProducts!.slice(0, 5).map((p) => (
                    <Link
                      key={p.productId}
                      to={`/dashboard/stok/${p.productId}`}
                      className="flex items-center justify-between text-sm hover:underline"
                    >
                      <span className="min-w-0 truncate">{p.name}</span>
                      <span className="ml-2 shrink-0 text-muted-foreground">
                        {p.returnInQty + p.returnOutQty} {p.unit} · {p.count}x
                      </span>
                    </Link>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </section>

      {/* ===== 3. Operasional ===== */}
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
          Operasional & Produktivitas
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <Users className="size-4 text-primary" />
                Aktivitas per staff
              </p>
              <div className="mt-2 flex flex-col gap-2">
                {a.staffBreakdown.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Belum ada transaksi pada periode ini.
                  </p>
                ) : (
                  a.staffBreakdown.slice(0, 6).map((s) => (
                    <div key={s.name} className="flex items-center justify-between text-sm">
                      <span className="min-w-0 truncate">{s.name}</span>
                      <span className="ml-2 shrink-0 text-muted-foreground">
                        {s.scans} transaksi · {s.qty} unit
                      </span>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <p className="text-sm font-semibold">Jam tersibuk</p>
              <div className="mt-2 flex flex-col gap-2">
                {a.peakHours.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Belum cukup data.
                  </p>
                ) : (
                  a.peakHours.map((h) => (
                    <div
                      key={h.hour}
                      className="flex items-center justify-between text-sm"
                    >
                      <span>Pukul {String(h.hour).padStart(2, "0")}.00</span>
                      <span className="font-semibold tabular-nums">
                        {h.count} transaksi
                      </span>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* ===== 4. Tren & Forecast ===== */}
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
          Tren & Perbandingan
        </h2>
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="p-4">
            <p className="text-sm font-semibold">
              Tren barang keluar harian ({keluarLabel})
            </p>
            <div className="mt-4 flex h-32 items-end gap-1.5">
              {a.daily.map((d) => (
                <div
                  key={d.day}
                  className="group relative flex flex-1 flex-col items-center gap-1"
                >
                  <span className="absolute -top-5 hidden text-[10px] font-semibold tabular-nums group-hover:block">
                    {d.outQty}
                    {d.returnQty > 0
                      ? ` · retur ${d.returnQty}`
                      : ""}
                  </span>
                  <div
                    className="w-full rounded-t-md bg-primary/70 transition-colors group-hover:bg-primary"
                    style={{
                      height: `${Math.max(4, (d.outQty / maxDaily) * 100)}%`,
                    }}
                  />
                  {d.returnQty > 0 && (
                    <div
                      className="absolute right-0.5 top-0 h-1.5 w-1.5 rounded-full bg-amber-500"
                      aria-label={`Retur ${d.returnQty} unit`}
                    />
                  )}
                  <span className="text-[9px] text-muted-foreground">
                    {d.day.split(" ")[0]}
                  </span>
                </div>
              ))}
            </div>
            {a.daily.some((d) => d.returnQty > 0) && (
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <span className="inline-block size-1.5 rounded-full bg-amber-500" />
                titik kuning = ada retur masuk hari itu (arahkan kursor ke batang untuk detail)
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="p-4">
            <p className="text-sm font-semibold">
              Estimasi restock (berdasarkan kecepatan keluar)
            </p>
            <div className="mt-2 flex flex-col gap-2">
              {restockSoon.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Semua produk aman untuk ≥ 7 hari ke depan.
                </p>
              ) : (
                restockSoon.map((x) => (
                  <Link
                    key={x.productId}
                    to={`/dashboard/stok/${x.productId}`}
                    className="flex items-center justify-between text-sm hover:underline"
                  >
                    <span className="min-w-0 truncate">{x.name}</span>
                    <span className="ml-2 shrink-0 font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                      ± {x.daysLeft} hari lagi ({x.stock} {x.unit})
                    </span>
                  </Link>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </section>

      <p className="text-center text-xs text-muted-foreground">
        {isMonth
          ? `Analitik dihitung dari tanggal 1 bulan ini (${a.periodDays} hari), diperbarui langsung dari data transaksi.`
          : `Analitik dihitung dari ${a.periodDays} hari terakhir (WIB), diperbarui langsung dari data transaksi.`}
      </p>
    </div>
  );
}

/* --------------------------- Sub-komponen --------------------------- */

function MiniStat({
  icon,
  label,
  value,
  sub,
  tone = "default",
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  tone?: "default" | "ok" | "warn";
}) {
  return (
    <Card className="rounded-2xl border-border/70 card-soft">
      <CardContent className="p-4">
        <div
          className={
            "flex size-8 items-center justify-center rounded-lg " +
            (tone === "warn"
              ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
              : tone === "ok"
                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                : "bg-primary/10 text-primary")
          }
        >
          {icon}
        </div>
        <p className="mt-2.5 text-xl font-bold leading-none tabular-nums">
          {value}
        </p>
        <p className="mt-1 text-[11px] font-medium text-muted-foreground">
          {label}
        </p>
        {sub && (
          <p className="mt-0.5 text-[10px] text-muted-foreground/80">{sub}</p>
        )}
      </CardContent>
    </Card>
  );
}

function DailyExportButton({
  products,
}: {
  products: Array<{
    _id: Id<"products">;
    code: string;
    name: string;
    color: string;
    size: string;
    unit: string;
    stock: number;
    batchCount: number;
    avgHpp: number;
    stockValue: number;
  }>;
}) {
  const [exporting, setExporting] = useState(false);
  const [waOpen, setWaOpen] = useState(false);
  const [waText, setWaText] = useState("");
  const [copied, setCopied] = useState(false);

  const handleWhatsApp = () => {
    const text = buildWhatsAppStockReport(products);
    setWaText(text);
    setCopied(false);
    setWaOpen(true);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(waText);
      setCopied(true);
      toast.success("Laporan WhatsApp tersalin — tempel di chat Anda.");
    } catch {
      // Fallback untuk browser tanpa Clipboard API (mis. HTTP non-localhost).
      const ta = document.createElement("textarea");
      ta.value = waText;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      if (ok) {
        setCopied(true);
        toast.success("Laporan WhatsApp tersalin — tempel di chat Anda.");
      } else {
        toast.error("Gagal menyalin — salin manual dari kotak teks.");
      }
    }
  };

  const handleExport = () => {
    setExporting(true);
    try {
      const today = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
      }).format(Date.now());
      const header = [
        "Kode",
        "Nama Produk",
        "Warna",
        "Size",
        "Satuan",
        "Stok Sistem",
        "Jumlah Batch Aktif",
        "HPP Rata-rata (Rp)",
        "Nilai Persediaan (Rp)",
        "Status",
      ];
      const rows = products.map((p) => [
        p.code,
        p.name,
        p.color,
        p.size,
        p.unit,
        String(p.stock),
        String(p.batchCount),
        String(Math.round(p.avgHpp)),
        String(Math.round(p.stockValue)),
        p.stock === 0 ? "Habis" : p.stock <= 5 ? "Menipis" : "Aman",
      ]);
      const csv = [header, ...rows]
        .map((r) =>
          r
            .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
            .join(";"),
        )
        .join("\r\n");
      // BOM supaya Excel mengenali UTF-8
      const blob = new Blob(["\uFEFF" + csv], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `stok-harian-azane-${today}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`Laporan stok harian ${today} diekspor (${products.length} varian).`);
    } catch {
      toast.error("Gagal mengekspor laporan.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={handleExport}
          disabled={exporting || products.length === 0}
          className="gap-2"
        >
          <Download className="size-4" />
          Ekspor Stok Harian
        </Button>
        <Button
          onClick={handleWhatsApp}
          disabled={products.length === 0}
          className="gap-2 bg-[#25D366] text-white hover:bg-[#1eb855]"
        >
          <MessageCircle className="size-4" />
          Chat WhatsApp
        </Button>
      </div>

      <Dialog open={waOpen} onOpenChange={setWaOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageCircle className="size-4 text-[#25D366]" />
              Laporan Stok — Format WhatsApp
            </DialogTitle>
            <DialogDescription>
              Salin teks di bawah, lalu tempel ke grup/status WhatsApp Anda.
            </DialogDescription>
          </DialogHeader>
          <textarea
            readOnly
            value={waText}
            rows={12}
            onFocus={(e) => e.currentTarget.select()}
            className="max-h-[45vh] w-full resize-none rounded-xl border border-border bg-muted/40 p-3 font-mono text-xs leading-relaxed outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setWaOpen(false)}>
              Tutup
            </Button>
            <Button
              onClick={handleCopy}
              className="gap-2 bg-[#25D366] text-white hover:bg-[#1eb855]"
            >
              {copied ? (
                <Check className="size-4" />
              ) : (
                <Copy className="size-4" />
              )}
              {copied ? "Tersalin" : "Salin Laporan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function BreakdownCard({
  title,
  icon,
  rows,
}: {
  title: string;
  icon: React.ReactNode;
  rows: Array<{ name: string; qty: number; pct: number }>;
}) {
  return (
    <Card className="rounded-2xl border-border/70 card-soft">
      <CardContent className="p-4">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          {icon}
          {title}
        </p>
        <div className="mt-3 flex flex-col gap-2.5">
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Belum ada data — isi kanal/ekspedisi saat barang keluar.
            </p>
          ) : (
            rows
              .sort((x, y) => y.qty - x.qty)
              .map((r) => (
                <div key={r.name}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="min-w-0 truncate">{r.name}</span>
                    <span className="ml-2 shrink-0 font-semibold tabular-nums">
                      {r.qty} · {r.pct.toFixed(0)}%
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary/70"
                      style={{ width: `${r.pct}%` }}
                    />
                  </div>
                </div>
              ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/* ========================== KPI Defect ========================== */

type DefectAnalytics = {
  periodDays: number;
  periodMode?: "days" | "month" | "custom";
  defect: {
    stockQty: number;
    stockValue: number;
    inQty: number;
    inCount: number;
    inHpp: number;
    outQty: number;
    outCount: number;
    outHpp: number;
    revenue: number;
    fromReturnQty: number;
    fromManualQty: number;
    inRatio: number;
    prevInQty: number;
    products: Array<{
      productId: string;
      name: string;
      code: string;
      unit: string;
      inQty: number;
      outQty: number;
      outHpp: number;
      revenue: number;
      fromReturnQty: number;
      stock: number;
      stockValue: number;
      defectSellingPrice?: number;
    }>;
    daily: Array<{ day: string; inQty: number; outQty: number }>;
  };
};

function DefectView({
  rangeKey,
  onRangeChange,
}: {
  rangeKey: string;
  onRangeChange: (k: string) => void;
}) {
  const analytics = useQuery(
    api.warehouse.getAnalytics,
    analyticsArgsFromKey(rangeKey),
  );

  if (analytics === undefined) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-10 w-64 rounded-xl" />
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-28 rounded-2xl" />
        ))}
      </div>
    );
  }

  const a = analytics as unknown as DefectAnalytics;
  const d = a.defect;
  const isMonth = a.periodMode === "month";
  const label = isMonth ? "bulan ini" : `${a.periodDays} hari`;
  const delta =
    d.prevInQty > 0
      ? ((d.inQty - d.prevInQty) / d.prevInQty) * 100
      : d.inQty > 0
        ? 100
        : 0;
  const defectMargin = d.revenue - d.outHpp;
  const maxDaily = Math.max(...d.daily.map((x) => x.inQty + x.outQty), 1);

  return (
    <div className="flex flex-col gap-5">
      <PeriodFilter value={rangeKey} onChange={onRangeChange} />

      {/* KPI utama */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat
          icon={<CircleOff className="size-4.5" />}
          label="Stok defect tersimpan"
          value={`${d.stockQty} unit`}
          sub={`nilai ${formatRupiahShort(d.stockValue)} (HPP terpisah)`}
          tone="warn"
        />
        <MiniStat
          icon={<ArrowDownLeft className="size-4.5" />}
          label={`Defect masuk ${label}`}
          value={`${d.inQty} unit`}
          sub={`${d.inCount} transaksi · HPP ${formatRupiahShort(d.inHpp)}`}
        />
        <MiniStat
          icon={<ArrowUpRight className="size-4.5" />}
          label={`Defect keluar ${label}`}
          value={`${d.outQty} unit`}
          sub={`${d.outCount} transaksi · HPP ${formatRupiahShort(d.outHpp)}`}
        />
        <MiniStat
          icon={<Coins className="size-4.5" />}
          label="Omzet penjualan defect"
          value={formatRupiahShort(d.revenue)}
          sub={`margin ± ${formatRupiahShort(defectMargin)}`}
          tone="ok"
        />
      </div>

      {/* Rasio & perbandingan */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="p-4">
            <p className="text-sm font-semibold">Rasio defect</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">
              {d.inRatio.toFixed(1)}%
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-amber-500/80"
                style={{ width: `${Math.min(100, d.inRatio)}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {d.inQty} unit defect masuk dibanding total barang masuk
              (normal + defect) sepanjang {label}.
            </p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-sm font-semibold">Perbandingan periode</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Defect masuk {label}: {d.inQty} unit vs periode sebelumnya:{" "}
                {d.prevInQty} unit
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Asal: {d.fromReturnQty} dari retur · {d.fromManualQty} manual
              </p>
            </div>
            <Badge
              className={
                delta > 0
                  ? "bg-rose-500/10 text-rose-700 hover:bg-rose-500/10 dark:text-rose-400"
                  : "bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400"
              }
            >
              {delta > 0 ? "▲" : "▼"} {Math.abs(delta).toFixed(0)}%
            </Badge>
          </CardContent>
        </Card>
      </div>

      {/* Tren harian defect */}
      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="p-4">
          <p className="text-sm font-semibold">Tren defect harian ({label})</p>
          <div className="mt-4 flex h-28 items-end gap-1.5">
            {d.daily.map((x) => (
              <div
                key={x.day}
                className="group relative flex flex-1 flex-col items-center gap-1"
              >
                <span className="absolute -top-5 hidden text-[10px] font-semibold tabular-nums group-hover:block">
                  +{x.inQty} / −{x.outQty}
                </span>
                <div
                  className="w-full rounded-t-md bg-amber-500/70 transition-colors group-hover:bg-amber-500"
                  style={{
                    height: `${Math.max(
                      4,
                      ((x.inQty + x.outQty) / maxDaily) * 100,
                    )}%`,
                  }}
                />
                <span className="text-[9px] text-muted-foreground">
                  {x.day.split(" ")[0]}
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Breakdown per produk */}
      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="p-4">
          <p className="text-sm font-semibold">Breakdown defect per produk</p>
          {d.products.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Tidak ada barang defect pada periode ini. 👍
            </p>
          ) : (
            <div className="mt-3 flex flex-col divide-y divide-border/60">
              {d.products.slice(0, 10).map((p) => (
                <Link
                  key={p.productId}
                  to={`/dashboard/stok/${p.productId}`}
                  className="flex items-center justify-between gap-3 py-2.5 text-sm hover:underline"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-mono">{p.code}</span> · masuk{" "}
                      {p.inQty} · keluar {p.outQty}
                      {p.fromReturnQty > 0
                        ? ` · ${p.fromReturnQty} dari retur`
                        : ""}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-semibold tabular-nums">
                      {p.stock} {p.unit} tersisa
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatRupiahShort(p.stockValue)}
                      {p.defectSellingPrice
                        ? ` · jual ${formatRupiahShort(p.defectSellingPrice)}/unit`
                        : ""}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
