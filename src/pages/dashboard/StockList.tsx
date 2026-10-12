import { api } from "@/convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useQuery } from "convex/react";
import { Search, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { formatRupiahShort } from "@/lib/warehouse";

const SIZES = ["S", "M", "L", "XL"];

export default function StockList() {
  const [search, setSearch] = useState("");
  const products = useQuery(api.warehouse.listProducts, {});

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products ?? [];
    return (products ?? []).filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.color.toLowerCase().includes(q) ||
        p.size.toLowerCase().includes(q),
    );
  }, [products, search]);

  const grouped = useMemo(() => {
    const map = new Map<
      string,
      {
        productId: string;
        code: string;
        name: string;
        bySize: Record<string, { color: string; stock: number }>;
        total: number;
        avgHpp: number;
      }
    >();
    for (const p of filtered) {
      const key = p.name;
      const entry = map.get(key) ?? {
        productId: p._id,
        code: p.code,
        name: p.name,
        bySize: {},
        total: 0,
        avgHpp: p.avgHpp,
      };
      entry.bySize[p.size] = { color: p.color, stock: p.stock };
      entry.total += p.stock;
      map.set(key, entry);
    }
    return Array.from(map.values());
  }, [filtered]);

  const totalUnits = grouped.reduce((s, g) => s + g.total, 0);
  const totalValue = filtered.reduce((s, p) => s + p.stockValue, 0);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Stock List
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Tampilan grid sisa stok per seri &amp; ukuran (real-time dari
            sistem).
          </p>
        </div>
        <Button onClick={() => window.location.reload()} variant="outline" className="gap-2">
          <RefreshCw className="size-4" />
          Segarkan
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border/70 bg-card px-4 py-3 card-soft">
        <span className="text-sm text-muted-foreground">
          {grouped.length} seri · {totalUnits} unit ·
          nilai persediaan{" "}
          <span className="font-semibold text-foreground">
            {formatRupiahShort(totalValue)}
          </span>
        </span>
        {totalUnits === 0 && (
          <Badge variant="outline" className="text-xs">
            Stok kosong
          </Badge>
        )}
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari seri, warna, atau ukuran…"
          className="h-11 w-full rounded-xl border border-border/70 bg-card pl-9 pr-4 text-sm focus:border-ring focus:outline-none focus:ring-[3px] focus:ring-ring/50"
        />
      </div>

      {products === undefined ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-10 rounded-xl border border-border/40 bg-muted/40"
            />
          ))}
        </div>
      ) : grouped.length === 0 ? (
        <div className="rounded-2xl border border-border/70 bg-card p-8 text-center card-soft">
          <p className="text-sm font-semibold">
            {search ? "Tidak ada seri yang cocok" : "Stock list masih kosong"}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {search
              ? "Coba kata kunci lain."
              : "Tambah produk dulu lalu input barang masuk."}
          </p>
        </div>
      ) : (
        <Table className="rounded-2xl border border-border/70 bg-card shadow-sm">
          <TableHeader>
            <TableRow className="bg-muted/50">
              <TableHead className="w-[50%]">Seri / Varian</TableHead>
              {SIZES.map((size) => (
                <TableHead key={size} className="tabular-nums text-center">
                  {size}
                </TableHead>
              ))}
              <TableHead className="text-center">Total</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {grouped.map((group) => (
              <TableRow
                key={group.productId}
                className="border-border/60 last:border-0"
              >
                <TableCell className="font-medium">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="truncate text-foreground">
                      {group.name}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {group.code}
                    </span>
                  </div>
                  {group.bySize &&
                    Object.entries(group.bySize)
                      .filter(([, v]) => v.color && v.color !== "-")
                      .slice(0, 2)
                      .map(([size, { color }]) => (
                        <span key={size} className="text-xs text-muted-foreground">
                          · {color} {size}
                        </span>
                      ))}
                </TableCell>
                {SIZES.map((size) => {
                  const cell = group.bySize[size];
                  const stock = cell?.stock ?? 0;
                  const color = cell?.color ?? "-";
                  const showZero = stock === 0;
                  return (
                    <TableCell
                      key={size}
                      className="tabular-nums text-center"
                    >
                      {showZero ? (
                        <span className="inline-flex items-center justify-center rounded-md bg-muted/70 px-1.5 text-xs text-muted-foreground">
                          0
                        </span>
                      ) : stock > 0 ? (
                        <span className="font-semibold tabular-nums">
                          {stock}
                        </span>
                      ) : null}
                      {showZero && color && color !== "-" && (
                        <span className="ml-1 inline-block text-[10px] text-muted-foreground">
                          {color}
                        </span>
                      )}
                    </TableCell>
                  );
                })}
                <TableCell className="tabular-nums text-center">
                  <div className="flex flex-col items-center gap-0.5">
                    <span className="font-bold tabular-nums">{group.total}</span>
                    {group.total > 0 && (
                      <span className="text-[10px] text-muted-foreground">
                        HPP {formatRupiahShort(group.avgHpp)}
                      </span>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {grouped.length > 0 && (
        <div className="rounded-2xl border border-border/70 bg-muted/40 px-4 py-3 text-xs text-muted-foreground card-soft">
          Keterangan: angka di kolom ukuran adalah sisa stok varian tersebut.
          Total per seri memperhitungkan seluruh ukuran. Stok &amp; nilai
          persediaan diperbarui secara real-time dari sistem.
        </div>
      )}
    </div>
  );
}
