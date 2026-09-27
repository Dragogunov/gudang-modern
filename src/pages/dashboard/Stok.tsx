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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime, relativeDayLabel } from "@/lib/warehouse";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  ChevronLeft,
  ChevronRight,
  Layers,
  Loader2,
  Plus,
  Search,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

type ProductRow = {
  _id: Id<"products">;
  code: string;
  name: string;
  color: string;
  size: string;
  unit: string;
  stock: number;
  batchCount: number;
  oldestBatchAt?: number;
};

export default function Stok() {
  const [search, setSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [stockInFor, setStockInFor] = useState<ProductRow | null>(null);
  const [stockOutFor, setStockOutFor] = useState<ProductRow | null>(null);
  const [detailId, setDetailId] = useState<Id<"products"> | null>(null);

  const products = useQuery(api.warehouse.listProducts, {});
  const detail = useQuery(
    api.warehouse.getProduct,
    detailId ? { id: detailId } : "skip",
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products ?? [];
    return (products ?? []).filter((p) =>
      [p.name, p.code, p.color, p.size].join(" ").toLowerCase().includes(q),
    );
  }, [products, search]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Stok</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Katalog produk, stok per batch FIFO, dan kartu stok.
          </p>
        </div>
        <Button onClick={() => setAddOpen(true)} className="gap-2 self-start">
          <Plus className="size-4" />
          Tambah Produk
        </Button>
      </div>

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
            <Card
              key={p._id}
              className="rounded-2xl border-border/70 card-soft"
            >
              <CardContent className="p-0">
                <button
                  type="button"
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left"
                  onClick={() => setDetailId(p._id)}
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
                      <span className="font-mono">{p.code}</span>
                      {p.batchCount > 0 && ` · ${p.batchCount} batch aktif`}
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
                    <p className="text-[11px] text-muted-foreground">
                      {p.unit}
                    </p>
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </button>
                <div className="flex gap-2 border-t border-border/60 px-4 py-2.5">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 text-xs"
                    onClick={() => setStockInFor(p)}
                  >
                    <ArrowDownLeft className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                    Masuk
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 text-xs"
                    onClick={() => setStockOutFor(p)}
                    disabled={p.stock <= 0}
                  >
                    <ArrowUpRight className="size-3.5 text-rose-600 dark:text-rose-400" />
                    Keluar
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <AddProductDialog open={addOpen} onClose={() => setAddOpen(false)} />
      {stockInFor && (
        <StockInDialog
          product={stockInFor}
          onClose={() => setStockInFor(null)}
        />
      )}
      {stockOutFor && (
        <StockOutDialog
          product={stockOutFor}
          onClose={() => setStockOutFor(null)}
        />
      )}
      {detailId && detail && (
        <ProductDetailDialog
          detail={detail}
          onClose={() => setDetailId(null)}
        />
      )}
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
  const [saving, setSaving] = useState(false);

  const upsertProduct = useMutation(api.warehouse.upsertProduct);

  const reset = () => {
    setCode("");
    setName("");
    setColor("");
    setSize("");
    setUnit("pcs");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await upsertProduct({ code, name, color, size, unit });
      toast.success("Produk tersimpan. Lanjut input barang masuk.");
      reset();
      onClose();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyimpan produk.",
      );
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
            Kode produk dipakai sebagai isi barcode/QR saat scan.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="p-code">Kode produk *</Label>
            <Input
              id="p-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="mis. KBL-001"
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
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="p-color">Warna</Label>
              <Input
                id="p-color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="mis. Biru Navy"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="p-size">Size</Label>
              <Input
                id="p-size"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                placeholder="mis. M"
              />
            </div>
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

/* --------------------------- Stock-in dialog --------------------------- */

function StockInDialog({
  product,
  onClose,
}: {
  product: ProductRow;
  onClose: () => void;
}) {
  const [qty, setQty] = useState("10");
  const [date, setDate] = useState(() => {
    const key = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" })
      .format(Date.now());
    return key; // YYYY-MM-DD
  });
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const stockIn = useMutation(api.warehouse.stockIn);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = parseInt(qty, 10);
    if (!Number.isFinite(n) || n <= 0) {
      toast.error("Jumlah harus lebih dari 0.");
      return;
    }
    setSaving(true);
    try {
      const receivedAt = new Date(`${date}T00:00:00+07:00`).getTime();
      await stockIn({
        productId: product._id,
        quantity: n,
        receivedAt,
        note: note || undefined,
      });
      toast.success(
        `${n} ${product.unit} masuk — batch baru siap FIFO.`,
      );
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Barang Masuk</DialogTitle>
          <DialogDescription>
            {product.name} · <span className="font-mono">{product.code}</span>
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="in-qty">Jumlah</Label>
            <div className="flex items-center gap-2">
              <Input
                id="in-qty"
                type="number"
                inputMode="numeric"
                min={1}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                required
              />
              <span className="text-sm text-muted-foreground">
                {product.unit}
              </span>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="in-date">Tanggal masuk</Label>
            <Input
              id="in-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Backdate boleh — batch tetap diurutkan FIFO dari yang terlama.
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="in-note">Catatan (opsional)</Label>
            <Input
              id="in-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="mis. PO-2026 / supplier A"
            />
          </div>
          <DialogFooter className="mt-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" disabled={saving} className="gap-2">
              {saving && <Loader2 className="size-4 animate-spin" />}
              Simpan Masuk
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* -------------------------- Stock-out dialog -------------------------- */

function StockOutDialog({
  product,
  onClose,
}: {
  product: ProductRow;
  onClose: () => void;
}) {
  const [qty, setQty] = useState("1");
  const [reference, setReference] = useState("");
  const [saving, setSaving] = useState(false);

  const stockOut = useMutation(api.warehouse.stockOut);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = parseInt(qty, 10);
    if (!Number.isFinite(n) || n <= 0) {
      toast.error("Jumlah harus lebih dari 0.");
      return;
    }
    if (n > product.stock) {
      toast.error(`Stok tidak cukup. Sisa: ${product.stock} ${product.unit}.`);
      return;
    }
    setSaving(true);
    try {
      await stockOut({
        productId: product._id,
        quantity: n,
        reference: reference || undefined,
        source: "manual",
      });
      toast.success(`${n} ${product.unit} keluar — FIFO otomatis.`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Barang Keluar (FIFO)</DialogTitle>
          <DialogDescription>
            {product.name} · <span className="font-mono">{product.code}</span> ·
            sisa {product.stock} {product.unit}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="out-qty">Jumlah</Label>
            <div className="flex items-center gap-2">
              <Input
                id="out-qty"
                type="number"
                inputMode="numeric"
                min={1}
                max={product.stock}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                required
              />
              <span className="text-sm text-muted-foreground">
                {product.unit}
              </span>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="out-ref">Referensi / no. resi (opsional)</Label>
            <Input
              id="out-ref"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="mis. RC-2026-00123"
            />
          </div>
          <div className="flex items-start gap-2.5 rounded-xl bg-muted/60 p-3">
            <Layers className="mt-0.5 size-4 shrink-0 text-primary" />
            <p className="text-xs text-muted-foreground">
              Sistem otomatis mengambil dari batch dengan tanggal masuk paling
              lama terlebih dahulu.
            </p>
          </div>
          <DialogFooter className="mt-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" disabled={saving} className="gap-2">
              {saving && <Loader2 className="size-4 animate-spin" />}
              Simpan Keluar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------- Product detail dialog ------------------------- */

type DetailData = {
  product: {
    _id: Id<"products">;
    code: string;
    name: string;
    color: string;
    size: string;
    unit: string;
  };
  batches: Array<{
    _id: string;
    quantity: number;
    initialQuantity: number;
    receivedAt: number;
    note?: string;
  }>;
  stock: number;
};

function ProductDetailDialog({
  detail,
  onClose,
}: {
  detail: DetailData;
  onClose: () => void;
}) {
  const movements = useQuery(api.warehouse.listMovements, {
    productId: detail.product._id,
  });
  const archiveProduct = useMutation(api.warehouse.archiveProduct);
  const [archiving, setArchiving] = useState(false);

  const p = detail.product;

  const handleArchive = async () => {
    setArchiving(true);
    try {
      await archiveProduct({ id: p._id });
      toast.success("Produk diarsipkan.");
      onClose();
    } catch {
      toast.error("Gagal mengarsipkan produk.");
    } finally {
      setArchiving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto rounded-2xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Button
              size="icon"
              variant="ghost"
              className="size-7"
              aria-label="Kembali"
              onClick={onClose}
            >
              <ChevronLeft className="size-4" />
            </Button>
            Detail Produk
          </DialogTitle>
          <DialogDescription>
            {p.name} · {p.color} · {p.size} ·{" "}
            <span className="font-mono">{p.code}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-xl bg-muted/50 px-4 py-3">
          <p className="text-3xl font-bold leading-none tabular-nums">
            {detail.stock}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Total stok {p.unit}
          </p>
        </div>

        <div>
          <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <Layers className="size-4 text-primary" />
            Batch FIFO (tertua dulu)
          </p>
          {detail.batches.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border/70 p-4 text-center text-sm text-muted-foreground">
              Belum ada barang masuk.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {detail.batches.map((b, i) => (
                <div
                  key={b._id}
                  className={
                    "flex items-center gap-3 rounded-xl border px-3 py-2.5 " +
                    (b.quantity > 0
                      ? "border-border/70"
                      : "border-border/40 opacity-55")
                  }
                >
                  <Badge
                    variant="outline"
                    className="shrink-0 font-mono text-[11px]"
                  >
                    #{i + 1}
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium">
                      Masuk {relativeDayLabel(b.receivedAt)}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatDateTime(b.receivedAt)}
                      {b.note ? ` · ${b.note}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold tabular-nums">
                      {b.quantity}
                      <span className="text-xs font-normal text-muted-foreground">
                        {" "}
                        / {b.initialQuantity}
                      </span>
                    </p>
                    <p className="text-[11px] text-muted-foreground">sisa</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold">Kartu stok</p>
          {movements === undefined ? (
            <p className="text-sm text-muted-foreground">Memuat…</p>
          ) : movements.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border/70 p-4 text-center text-sm text-muted-foreground">
              Belum ada pergerakan.
            </p>
          ) : (
            <div className="divide-y divide-border/60 rounded-xl border border-border/60">
              {movements.slice(0, 15).map((m) => (
                <div
                  key={m._id}
                  className="flex items-center gap-3 px-3 py-2"
                >
                  {m.type === "in" ? (
                    <ArrowDownLeft className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <ArrowUpRight className="size-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium">
                      {m.type === "in" ? "Masuk" : "Keluar"}
                      {m.source === "scan" && (
                        <span className="text-muted-foreground"> · scan</span>
                      )}
                      {m.reference && (
                        <span className="text-muted-foreground">
                          {" "}
                          · {m.reference}
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {formatDateTime(m.movedAt)}
                    </p>
                  </div>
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
                </div>
              ))}
            </div>
          )}
        </div>

        <DialogFooter className="mt-1">
          <Button
            type="button"
            variant="ghost"
            className="text-muted-foreground"
            onClick={handleArchive}
            disabled={archiving}
          >
            {archiving ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              "Arsipkan produk"
            )}
          </Button>
          <Button type="button" onClick={onClose}>
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
