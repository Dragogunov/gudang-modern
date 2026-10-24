import { api } from "@/convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Search, Search as SearchIcon } from "lucide-react";
import { useQuery } from "convex/react";
import { useMemo, useState } from "react";

/* ------------------------------------------------------------------ */
/* Stock List — tampilan worksheet: per series (nama produk) satu       */
/* blok kolom; tiap kolom = satu warna; baris "All Size" atau           */
/* S/M/L/XL (sesuai data seri). Angka = sisa stok REAL-TIME.           */
/* ------------------------------------------------------------------ */

const SIZE_ORDER = [
  "ALL SIZE",
  "FREE SIZE",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "XXXL",
  "4XL",
  "5XL",
];

function sizeRank(size: string): number {
  const t = size.trim().toUpperCase();
  const idx = SIZE_ORDER.indexOf(t);
  return idx === -1 ? SIZE_ORDER.indexOf("XXXL") + 1 : idx;
}

type Variant = {
  code: string;
  color: string;
  size: string;
  stock: number;
  unit: string;
  category?: string;
};

type ColorColumn = {
  color: string;
  cells: Array<{ size: string; stock: number; code: string }>;
  total: number;
};

type SeriesBlock = {
  name: string;
  category: string; // label kategori ("" = tanpa kategori)
  columns: ColorColumn[];
  sizes: string[]; // label baris ("All Size" / "S","M",…)
  total: number;
  hasSmallStock: boolean;
};

function normColor(c: string) {
  const t = c.trim();
  return !t || t === "-" ? "STD" : t;
}

function normSize(s: string) {
  const t = s.trim();
  return !t || t === "-" ? "All Size" : t;
}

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
        p.size.toLowerCase().includes(q) ||
        (p.category ?? "").toLowerCase().includes(q),
    );
  }, [products, search]);

  const blocks = useMemo(() => {
    const map = new Map<string, Map<string, Variant>>();
    for (const p of filtered) {
      const series = map.get(p.name) ?? new Map<string, Variant>();
      // Kunci kolom = warna (tampilkan gabungan size di bawah warna).
      series.set(p.code, {
        code: p.code,
        color: normColor(p.color),
        size: normSize(p.size),
        stock: p.stock,
        unit: p.unit,
        category: p.category?.trim() || undefined,
      });
      map.set(p.name, series);
    }

    const out: SeriesBlock[] = [];
    for (const [name, cols] of map) {
      const byColor = new Map<string, Map<string, Variant>>();
      for (const v of cols.values()) {
        const cm = byColor.get(v.color) ?? new Map<string, Variant>();
        cm.set(`${v.code}|${v.size}`, v);
        byColor.set(v.color, cm);
      }
      // Urutkan warna alfabetis, tanpa duplikat warna-mate.
      const colorNames = Array.from(byColor.keys()).sort((a, b) =>
        a.localeCompare(b),
      );
      // Kumpulkan semua label baris di seri ini (All Size / S M L …)
      const sizeLabels = new Set<string>();
      for (const cm of byColor.values()) {
        for (const v of cm.values()) sizeLabels.add(normSize(v.size));
      }
      const sizes = Array.from(sizeLabels).sort(
        (a, b) => sizeRank(a) - sizeRank(b) || a.localeCompare(b),
      );

      const columns: ColorColumn[] = colorNames.map((color) => {
        const cm = byColor.get(color)!;
        // Samakan label size di berbagai varian: warna sama tapi size
        // berbeda tetap satu kolom; baris per size.
        const cells: ColorColumn["cells"] = [];
        let total = 0;
        for (const size of sizes) {
          const matches = Array.from(cm.values()).filter(
            (v) => normSize(v.size) === size,
          );
          for (const v of matches) {
            cells.push({
              size,
              stock: v.stock,
              code: v.code,
            });
            total += v.stock;
          }
          if (matches.length === 0) {
            // Kolom tidak punya varian size ini → tampilkan kosong.
            cells.push({ size, stock: NaN, code: "" });
          }
        }
        return { color, cells, total };
      });

      out.push({
        name,
        category: Array.from(cols.values())[0]?.category?.trim() || "",
        columns,
        sizes,
        total: columns.reduce((s, c) => s + (c.total || 0), 0),
        hasSmallStock: columns.some((c) =>
          c.cells.some((x) => x.stock > 0 && x.stock < 5),
        ),
      });
    }
    // Urutkan series alfabetis
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }, [filtered]);

  const totalUnits = blocks.reduce((s, b) => s + b.total, 0);

  // Kelompokkan series sesuai kategori produk (alfabetis; "Tanpa Kategori"
  // paling akhir). Kunci huruf kecil supaya "Dress" dan "dress" satu grup.
  const categoryGroups = useMemo(() => {
    const map = new Map<string, { label: string; blocks: SeriesBlock[] }>();
    for (const b of blocks) {
      const key =
        b.category.trim().toLowerCase() || "tanpa-kategori";
      const g = map.get(key) ?? {
        label: b.category.trim() || "Tanpa Kategori",
        blocks: [],
      };
      g.blocks.push(b);
      map.set(key, g);
    }
    return Array.from(map.entries())
      .map(([key, g]) => ({ key, ...g }))
      .sort(
        (a, b) =>
          (a.key === "tanpa-kategori" ? 1 : 0) -
            (b.key === "tanpa-kategori" ? 1 : 0) ||
          a.label.localeCompare(b.label),
      );
  }, [blocks]);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Stock List
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Sisa stok per series, warna &amp; ukuran diperbarui realtime — gampang
          dipamerkan atau dibaca manual.
        </p>
      </div>

      {products !== undefined && products.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border/70 bg-card px-4 py-3 card-soft">
          <Badge className="bg-emerald-500 text-white">REALTIME</Badge>
          <p className="text-sm text-muted-foreground">
            {blocks.length} series ·{" "}
            <span className="font-semibold text-foreground">{totalUnits}</span>{" "}
            unit
          </p>
        </div>
      )}

      {blocks.length > 0 && (
        <div className="relative max-w-sm">
          <SearchIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari series, warna, ukuran…"
            className="h-11 pl-9"
          />
        </div>
      )}

      {products === undefined ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl border border-border/40 bg-muted/40"
            />
          ))}
        </div>
      ) : blocks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border/70 bg-card p-10 text-center card-soft">
          <p className="text-sm font-semibold">
            {search ? "Tidak ada series yang cocok." : "Stock List masih kosong."}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {search
              ? "Coba kata kunci lain."
              : "Tambah produk & input barang masuk dulu."}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {categoryGroups.map((group) => (
            <section key={group.key} className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <h2 className="text-sm font-bold uppercase tracking-widest text-foreground">
                  {group.label}
                </h2>
                <span className="text-xs text-muted-foreground">
                  {group.blocks.length} series ·{" "}
                  {group.blocks.reduce((s, b) => s + b.total, 0)} unit
                </span>
              </div>
              <div className="flex flex-wrap items-start gap-6">
                {group.blocks.map((block) => (
            <div
              key={block.name}
              className="flex flex-col items-start gap-1"
            >
              {/* Judul series (header hitam) + badge realtime + total */}
              <div className="flex items-stretch gap-0">
                <div className="flex items-center bg-foreground px-3 py-1.5 text-sm font-bold uppercase tracking-wide text-background">
                  {block.name}
                </div>
                <div className="flex items-center gap-1.5 pl-2">
                  {block.total > 0 && (
                    <>
                      <span className="rounded bg-emerald-500 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                        Realtime
                      </span>
                      <span className="rounded bg-amber-300 px-2 py-0.5 text-xs font-bold text-foreground tabular-nums">
                        {block.total}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Tabel stok per warna × size */}
              <div className="overflow-x-auto rounded-b-lg border border-border/60 shadow-sm">
                <table className="border-collapse text-center text-xs">
                  <thead>
                    <tr>
                      {block.columns.map((col) => (
                        <th
                          key={col.color}
                          colSpan={1}
                          className="border border-border/60 bg-muted px-3 py-1 font-semibold uppercase tracking-wide"
                        >
                          {col.color}
                        </th>
                      ))}
                    </tr>
                    <tr>
                      {block.columns.map((col) => (
                        <td
                          key={`lbl-${col.color}`}
                          className="border border-t-0 border-border/60 bg-muted/80 px-3 py-0.5 font-medium text-muted-foreground"
                        >
                          {block.sizes.length > 1
                            ? block.sizes.join(" / ")
                            : normSize(block.sizes[0] ?? "All Size")}
                        </td>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      {block.columns.map((col) => (
                        <td
                          key={`val-${col.color}`}
                          className="border border-border/60 bg-card px-3 py-1.5 tabular-nums"
                        >
                          {block.sizes.length > 1 ? (
                            <div className="grid grid-cols-1 divide-y divide-border/40">
                              {block.sizes.map((size) => {
                                const cell = col.cells.find(
                                  (c) => c.size === size,
                                );
                                const stock = cell?.stock;
                                return (
                                  <div
                                    key={size}
                                    className="py-0.5 text-[11px]"
                                  >
                                    <span className="mr-1 text-muted-foreground">
                                      {size}
                                    </span>
                                    <span
                                      className={
                                        stock === undefined || Number.isNaN(stock)
                                          ? "text-muted-foreground/40"
                                          : stock === 0
                                            ? "font-bold text-rose-600"
                                            : "font-semibold"
                                      }
                                    >
                                      {stock === undefined || Number.isNaN(stock)
                                        ? "–"
                                        : stock}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            (() => {
                              const cell = col.cells[0];
                              const stock = cell?.stock;
                              return stock === undefined ||
                                Number.isNaN(stock) ? (
                                <span className="text-muted-foreground/40">
                                  –
                                </span>
                              ) : stock === 0 ? (
                                <span className="font-bold text-rose-600">
                                  0
                                </span>
                              ) : (
                                <span className="font-semibold">{stock}</span>
                              );
                            })()
                          )}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>

              {block.hasSmallStock && (
                <p className="text-[10px] text-muted-foreground">
                  * Ada varian dengan stok di bawah 5 unit.
                </p>
              )}
            </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

// Keep import of Search non-dead for potential future use.
void Search;
