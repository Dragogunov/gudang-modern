import { api } from "@/convex/_generated/api";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRupiah, formatRupiahShort } from "@/lib/warehouse";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  ChevronRight,
  Layers,
  Loader2,
  Plus,
  Search,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";

export default function Stok() {
  const [search, setSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);

  const products = useQuery(api.warehouse.listProducts, {});

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products ?? [];
    return (products ?? []).filter((p) =>
      [p.name, p.code, p.color, p.size].join(" ").toLowerCase().includes(q),
    );
  }, [products, search]);

  const totalValue = (products ?? []).reduce((s, p) => s + p.stockValue, 0);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Stok
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Katalog produk dengan sisa stok dan HPP rata-rata (FIFO).
          </p>
        </div>
        <Button onClick={() => setAddOpen(true)} className="gap-2 self-start">
          <Plus className="size-4" />
          Tambah Produk
        </Button>
      </div>

      {/* Summary strip */}
      {products !== undefined && products.length > 0 && (
        <div className="flex items-center gap-2 rounded-2xl border border-border/70 bg-card px-4 py-3 card-soft">
          <Layers className="size-4 shrink-0 text-primary" />
          <p className="text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">
              {products.length}
            </span>{" "}
            varian ·{" "}
            <span className="font-semibold text-foreground">
              {products.reduce((s, p) => s + p.stock, 0)}
            </span>{" "}
            unit · nilai persediaan{" "}
            <span className="font-semibold text-foreground">
              {formatRupiahShort(totalValue)}
            </span>
          </p>
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama, kode, warna, atau size…"
          className="h-11 pl-9"
        />
      </div>

      {/* Product list */}
      {products === undefined ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="rounded-2xl border-dashed border-border/70 card-soft">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <Boxes className="size-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm font-semibold">
                {search ? "Tidak ada produk yang cocok" : "Katalog masih kosong"}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {search
                  ? "Coba kata kunci lain."
                  : "Tambah produk dulu, lalu input barang masuk."}
              </p>
            </div>
            {!search && (
              <Button onClick={() => setAddOpen(true)} className="gap-1.5">
                <Plus className="size-4" />
                Tambah Produk
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {filtered.map((p) => (
            <Card key={p._id} className="rounded-2xl border-border/70 card-soft">
              <CardContent className="p-0">
                <Link
                  to={`/dashboard/stok/${p._id}`}
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left"
                >
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Boxes className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">
                      {p.name}
                      {p.color !== "-" && (
                        <span className="font-normal text-muted-foreground">
                          {" "}
                          · {p.color}
                        </span>
                      )}
                      {p.size !== "-" && (
                        <span className="font-normal text-muted-foreground">
                          {" "}
                          · {p.size}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-mono">{p.code}</span> ·{" "}
                      {p.batchCount > 0
                        ? `${p.batchCount} batch aktif · HPP ${formatRupiahShort(p.avgHpp)}`
                        : "Belum ada stok"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p
                      className={
                        "text-lg font-bold leading-none tabular-nums " +
                        (p.stock <= 10
                          ? "text-amber-600 dark:text-amber-400"
                          : "")
                      }
                    >
                      {p.stock}
                    </p>
                    <p className="text-[11px] text-muted-foreground">{p.unit}</p>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
                <div className="flex gap-2 border-t border-border/60 px-4 py-2.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 text-xs"
                    asChild
                  >
                    <Link to={`/dashboard/stok/${p._id}?action=in`}>
                      <ArrowDownLeft className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                      Masuk
                    </Link>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 text-xs"
                    asChild
                  >
                    <Link
                      to={`/dashboard/stok/${p._id}?action=out`}
                      aria-disabled={p.stock <= 0}
                      className={p.stock <= 0 ? "pointer-events-none opacity-50" : ""}
                    >
                      <ArrowUpRight className="size-3.5 text-rose-600 dark:text-rose-400" />
                      Keluar
                    </Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <AddProductDialog open={addOpen} onClose={() => setAddOpen(false)} />
    </div>
  );
}

/* ------------------------- Add product dialog ------------------------- */

function AddProductDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [color, setColor] = useState("");
  const [size, setSize] = useState("");
  const [unit, setUnit] = useState("pcs");
  const [defaultCost, setDefaultCost] = useState("");
  const [sellingPrice, setSellingPrice] = useState("");
  const [saving, setSaving] = useState(false);

  const upsertProduct = useMutation(api.warehouse.upsertProduct);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await upsertProduct({
        code,
        name,
        color,
        size,
        unit,
        defaultCost: defaultCost ? Number(defaultCost) : undefined,
        sellingPrice: sellingPrice ? Number(sellingPrice) : undefined,
      });
      toast.success("Produk tersimpan. Lanjutkan dengan barang masuk.");
      onClose();
      return { id: res.id };
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan.");
      return undefined;
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Tambah Produk</DialogTitle>
          <DialogDescription>
            Kode produk dipakai sebagai isi barcode/QR saat scan di menu Scan.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="flex flex-col gap-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="p-code">Kode produk *</Label>
              <Input
                id="p-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="mis. AZN-001"
                required
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="p-name">Nama produk *</Label>
              <Input
                id="p-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="mis. Kemeja Flanel"
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="p-color">Warna</Label>
              <Input
                id="p-color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="Biru Navy"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="p-size">Size</Label>
              <Input
                id="p-size"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                placeholder="M"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="p-unit">Satuan</Label>
              <Input
                id="p-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="pcs"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="p-cost">HPP default (Rp/unit)</Label>
              <Input
                id="p-cost"
                type="number"
                inputMode="numeric"
                min={0}
                value={defaultCost}
                onChange={(e) => setDefaultCost(e.target.value)}
                placeholder="mis. 85000"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="p-price">Harga jual (Rp/unit)</Label>
              <Input
                id="p-price"
                type="number"
                inputMode="numeric"
                min={0}
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="mis. 129000"
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            HPP default dipakai saat barang masuk (tetap bisa diubah per
            batch); harga jual untuk perhitungan margin.
          </p>
          <DialogFooter className="mt-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" disabled={saving} className="gap-2">
              {saving && <Loader2 className="size-4 animate-spin" />}
              Simpan
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
