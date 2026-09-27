import { api } from "@/convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate, formatRupiahShort, lastNDaysRange } from "@/lib/warehouse";
import { useQuery } from "convex/react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Coins,
  Crown,
  FileBarChart2,
  Layers,
  Lock,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { Link } from "react-router";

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
  source?: "manual" | "scan";
  totalHpp?: number;
};

const RANGES = [
  { key: "1", label: "Hari ini", days: 1 },
  { key: "7", label: "7 hari", days: 7 },
  { key: "30", label: "30 hari", days: 30 },
] as const;

export default function Laporan() {
  const { user, isLoading } = useAuth();
  const isSupervisor = user?.warehouseRole === "supervisor";
  const [rangeKey, setRangeKey] = useState<string>("7");

  const range = useMemo(() => {
    const days = RANGES.find((r) => r.key === rangeKey)?.days ?? 7;
    return lastNDaysRange(days);
  }, [rangeKey]);

  const movements = useQuery(
    api.warehouse.listMovements,
    isSupervisor ? { startDate: range.start, endDate: range.end, limit: 500 } : "skip",
  );
  const products = useQuery(
    api.warehouse.listProducts,
    isSupervisor ? {} : "skip",
  );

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
    return { inQty, outQty, outHpp, perProduct, topOut };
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
    return (
      <div className="flex flex-col gap-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Laporan
          </h1>
        </div>
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <Lock className="size-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm font-semibold">
                Khusus atasan (supervisor)
              </p>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                Laporan rekap stok hanya untuk atasan. Buka menu profil di
                kanan atas, lalu pilih “Atasan (Laporan)”.
              </p>
            </div>
            <Link to="/dashboard">
              <Button size="sm" variant="outline">
                Kembali ke Beranda
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
            Laporan
            <Badge className="bg-primary/10 text-primary hover:bg-primary/10">
              <Crown className="size-3" />
              Atasan
            </Badge>
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Rekap barang masuk &amp; keluar periode terpilih.
          </p>
        </div>
      </div>

      <Tabs value={rangeKey} onValueChange={setRangeKey}>
        <TabsList className="h-10 w-full sm:w-auto">
          {RANGES.map((r) => (
            <TabsTrigger
              key={r.key}
              value={r.key}
              className="flex-1 sm:flex-none"
            >
              {r.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {movements === undefined || products === undefined ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
      ) : (
        <>
          {/* Summary cards */}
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
                  Total keluar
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

          {/* Top out per product */}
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

          {/* In vs out per product table (desktop) */}
          <div className="hidden sm:block">
            <h2 className="mb-2 text-base font-semibold tracking-tight">
              Rincian per produk
            </h2>
            <Card className="rounded-2xl border-border/70 card-soft">
              <CardContent className="p-0">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/60 text-left text-xs uppercase tracking-wide text-muted-foreground">
                      <th className="px-4 py-2.5 font-semibold">Produk</th>
                      <th className="px-4 py-2.5 text-right font-semibold">
                        Masuk
                      </th>
                      <th className="px-4 py-2.5 text-right font-semibold">
                        Keluar
                      </th>
                      <th className="px-4 py-2.5 text-right font-semibold">
                        Stok kini
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {Array.from(summary.perProduct.entries()).map(
                      ([id, e]) => {
                        const stock =
                          products.find((p) => p._id === id)?.stock ?? 0;
                        return (
                          <tr key={id}>
                            <td className="px-4 py-2.5 font-medium">
                              {e.name}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                              +{e.inQty}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-rose-600 dark:text-rose-400">
                              −{e.outQty}
                            </td>
                            <td className="px-4 py-2.5 text-right font-bold tabular-nums">
                              {stock}
                            </td>
                          </tr>
                        );
                      },
                    )}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </div>

          {/* Mobile simplified list */}
          <div className="sm:hidden">
            <h2 className="mb-2 text-base font-semibold tracking-tight">
              Rincian per produk
            </h2>
            <Card className="rounded-2xl border-border/70 card-soft">
              <CardContent className="divide-y divide-border/60 p-0">
                {Array.from(summary.perProduct.entries()).map(([id, e]) => {
                  const stock = products.find((p) => p._id === id)?.stock ?? 0;
                  return (
                    <div key={id} className="flex items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{e.name}</p>
                        <p className="text-xs text-muted-foreground">
                          +{e.inQty} masuk · −{e.outQty} keluar
                        </p>
                      </div>
                      <p className="text-sm font-bold tabular-nums">
                        {stock} {e.unit}
                      </p>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>

          <p className="text-center text-xs text-muted-foreground">
            Periode: {formatDate(range.start)} — {formatDate(Date.now())} (WIB)
          </p>
        </>
      )}
    </div>
  );
}
