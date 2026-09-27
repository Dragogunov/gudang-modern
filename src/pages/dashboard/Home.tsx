import { api } from "@/convex/_generated/api";
import { formatDate, relativeDayLabel } from "@/lib/warehouse";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useQuery } from "convex/react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  Link2,
  PackageOpen,
  Plus,
  ScanLine,
  TrendingUp,
} from "lucide-react";
import { Link } from "react-router";

export default function Home() {
  const products = useQuery(api.warehouse.listProducts, {});
  const todayRange = useQuery(api.warehouse.todayRange, {});
  const recent = useQuery(api.warehouse.listMovements, { limit: 8 });

  const loading =
    products === undefined || todayRange === undefined || recent === undefined;

  const totalStock = products?.reduce((s, p) => s + p.stock, 0) ?? 0;
  const lowStock = products?.filter((p) => p.stock <= 10) ?? [];

  return (
    <div className="flex flex-col gap-6">
      {/* Greeting */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Beranda Gudang
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Rekap cepat stok dan aktivitas hari ini.
        </p>
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-2 gap-3">
        <Link to="/dashboard/scan">
          <Button
            size="lg"
            className="h-20 w-full flex-col gap-1.5 rounded-2xl text-sm font-semibold shadow-lg shadow-primary/20"
          >
            <ScanLine className="size-6" />
            Scan Barang Keluar
          </Button>
        </Link>
        <Link to="/dashboard/stok">
          <Button
            size="lg"
            variant="outline"
            className="h-20 w-full flex-col gap-1.5 rounded-2xl border-border bg-card text-sm font-semibold card-soft"
          >
            <Boxes className="size-6 text-primary" />
            Kelola Stok
          </Button>
        </Link>
      </div>

      {/* Stats */}
      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Boxes className="size-5" />
              </div>
              <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
                {totalStock}
              </p>
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                Total stok gudang
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <ArrowDownLeft className="size-5" />
              </div>
              <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
                {todayRange?.inQty ?? 0}
              </p>
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                Masuk hari ini
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <div className="flex size-9 items-center justify-center rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400">
                <ArrowUpRight className="size-5" />
              </div>
              <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
                {todayRange?.outQty ?? 0}
              </p>
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                Keluar hari ini
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <div className="flex size-9 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <TrendingUp className="size-5" />
              </div>
              <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
                {products?.length ?? 0}
              </p>
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                Varian produk
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Low stock alert */}
      {!loading && lowStock.length > 0 && (
        <Card className="rounded-2xl border-amber-500/30 bg-amber-500/5 card-soft">
          <CardContent className="p-4">
            <p className="text-sm font-semibold text-amber-700 dark:text-amber-400">
              Stok menipis ({lowStock.length} varian ≤ 10)
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {lowStock.slice(0, 6).map((p) => (
                <Badge
                  key={p._id}
                  variant="outline"
                  className="border-amber-500/40 text-amber-700 dark:text-amber-400"
                >
                  {p.name} {p.size !== "-" ? `· ${p.size}` : ""} ({p.stock})
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Recent activity */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold tracking-tight">
            Aktivitas terakhir
          </h2>
          <Link
            to="/dashboard/riwayat"
            className="text-sm font-medium text-primary hover:underline"
          >
            Lihat semua
          </Link>
        </div>
        {recent && recent.length === 0 ? (
          <Card className="rounded-2xl border-dashed border-border/70 card-soft">
            <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
              <div className="flex size-12 items-center justify-center rounded-full bg-muted">
                <PackageOpen className="size-5 text-muted-foreground" />
              </div>
              <div>
                <p className="text-sm font-semibold">Belum ada transaksi</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Mulai dengan input barang masuk atau scan barang keluar.
                </p>
              </div>
              <Link to="/dashboard/stok">
                <Button size="sm" className="gap-1.5">
                  <Plus className="size-4" />
                  Input Barang Masuk
                </Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="divide-y divide-border/60 p-0">
              {(recent ?? []).map((m) => (
                <div
                  key={m._id}
                  className="flex items-center gap-3 px-4 py-3"
                >
                  <div
                    className={
                      "flex size-9 shrink-0 items-center justify-center rounded-lg " +
                      (m.type === "in"
                        ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                        : "bg-rose-500/10 text-rose-600 dark:text-rose-400")
                    }
                  >
                    {m.type === "in" ? (
                      <ArrowDownLeft className="size-5" />
                    ) : (
                      <ArrowUpRight className="size-5" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {[m.productName, m.productColor, m.productSize]
                        .filter((x) => x && x !== "-")
                        .join(" · ")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {relativeDayLabel(m.movedAt)} ·{" "}
                      {m.type === "in" ? "Barang masuk" : "Barang keluar"}
                      {m.source === "scan" ? " · via scan" : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p
                      className={
                        "text-sm font-bold tabular-nums " +
                        (m.type === "in"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400")
                      }
                    >
                      {m.type === "in" ? "+" : "−"}
                      {m.quantity}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatDate(m.movedAt)}
                    </p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Barcode hint */}
      <Card className="rounded-2xl border-border/70 bg-muted/40 card-soft">
        <CardContent className="flex items-start gap-3 p-4">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Link2 className="size-5" />
          </div>
          <div className="text-sm">
            <p className="font-semibold">Integrasi barcode</p>
            <p className="mt-0.5 text-muted-foreground">
              Cetak barcode/QR dari dashboard cetak resi Anda dengan isi kode
              produk (contoh: <span className="font-mono">KBL-001</span>). Scan
              di sini akan otomatis mengenali produk, warna, dan size-nya.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
