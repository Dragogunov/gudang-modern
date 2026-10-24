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
import { ImageUpload } from "@/components/ImageUpload";
import { KategoriSelect } from "@/components/KategoriSelect";
import {
  BatchLabelSheet,
  type BatchLabelData,
} from "@/components/BatchLabelSheet";
import { useAuth } from "@/hooks/use-auth";
import {
  formatDateTime,
  formatRupiah,
  formatRupiahShort,
  friendlyErrorMessage,
  productLabel,
  relativeDayLabel,
} from "@/lib/warehouse";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  ChevronLeft,
  Layers,
  Loader2,
  Lock,
  Pencil,
  QrCode,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";

export default function Detail() {
  const { productId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isSupervisor = user?.warehouseRole === "supervisor";
  const [editOpen, setEditOpen] = useState(false);
  const [inOpen, setInOpen] = useState(false);
  const [outOpen, setOutOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<BatchRow | null>(null);
  const [deletingBatch, setDeletingBatch] = useState<BatchRow | null>(null);
  const [labelBatch, setLabelBatch] = useState<BatchLabelData | null>(null);

  const data = useQuery(
    api.warehouse.getProduct,
    productId ? { id: productId as Id<"products"> } : "skip",
  );
  const movements = useQuery(
    api.warehouse.listMovements,
    productId ? { productId: productId as Id<"products">, limit: 30 } : "skip",
  );

  if (data === undefined) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-9 w-2/3 rounded-xl" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-48 rounded-2xl" />
      </div>
    );
  }

  if (data === null || !productId) {
    return (
      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
          <p className="text-sm font-semibold">Produk tidak ditemukan</p>
          <p className="text-sm text-muted-foreground">
            Produk mungkin sudah diarsipkan atau tautannya salah.
          </p>
          <Link to="/dashboard/stok">
            <Button size="sm" variant="outline">
              Kembali ke Stok
            </Button>
          </Link>
        </CardContent>
      </Card>
    );
  }

  const p = data.product;
  const openBatches = data.batches.filter((b) => b.quantity > 0);
  const marginPerUnit =
    p.sellingPrice && data.avgHpp > 0 ? p.sellingPrice - data.avgHpp : null;
  const marginPct =
    marginPerUnit !== null && p.sellingPrice
      ? (marginPerUnit / p.sellingPrice) * 100
      : null;

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <Link
            to="/dashboard/stok"
            className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="size-3.5" />
            Kembali ke Stok
          </Link>
          {p.imageUrl && (
            <img
              src={p.imageUrl}
              alt={productLabel(p)}
              className="mb-3 size-32 rounded-2xl border border-border/60 object-cover shadow-sm"
            />
          )}
          <h1 className="truncate text-2xl font-bold tracking-tight sm:text-3xl">
            {productLabel(p)}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge className="bg-primary/10 text-primary hover:bg-primary/10">
              <span className="font-mono">{p.code}</span>
            </Badge>
            <Badge variant="outline">FIFO</Badge>
            <Badge variant="outline">Satuan: {p.unit}</Badge>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="gap-1.5" onClick={() => setEditOpen(true)}>
            <Pencil className="size-4" />
            Ubah
          </Button>
          <Button className="gap-1.5" onClick={() => setInOpen(true)}>
            <ArrowDownLeft className="size-4" />
            Masuk
          </Button>
        </div>
      </div>

      {/* Harga jual & margin */}
      <Card className="rounded-2xl border-border/70 bg-muted/40 card-soft">
        <CardContent className="flex flex-wrap items-center gap-x-8 gap-y-3 p-4">
          <div>
            <p className="text-xs font-medium text-muted-foreground">Harga jual</p>
            <p className="text-lg font-bold tabular-nums">
              {p.sellingPrice ? formatRupiah(p.sellingPrice) : "Belum diisi"}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              HPP rata-rata (FIFO)
            </p>
            <p className="text-lg font-bold tabular-nums">
              {data.avgHpp > 0 ? formatRupiah(Math.round(data.avgHpp)) : "—"}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              Margin per unit
            </p>
            <p
              className={
                "text-lg font-bold tabular-nums " +
                (marginPerUnit !== null && marginPerUnit < 0
                  ? "text-destructive"
                  : "text-emerald-600 dark:text-emerald-400")
              }
            >
              {marginPerUnit !== null
                ? `${formatRupiah(Math.round(marginPerUnit))}${
                    marginPct !== null ? ` (${marginPct.toFixed(0)}%)` : ""
                  }`
                : "—"}
            </p>
          </div>
          {marginPerUnit !== null && marginPerUnit < 0 && (
            <Badge variant="destructive">Harga jual di bawah HPP</Badge>
          )}
        </CardContent>
      </Card>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="p-4">
            <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Boxes className="size-5" />
            </div>
            <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
              {data.stock}
            </p>
            <p className="mt-1 text-xs font-medium text-muted-foreground">
              Stok tersisa
            </p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="p-4">
            <div className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
              <Layers className="size-5" />
            </div>
            <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
              {formatRupiahShort(data.avgHpp)}
            </p>
            <p className="mt-1 text-xs font-medium text-muted-foreground">
              HPP rata-rata stok
            </p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="p-4">
            <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Boxes className="size-5" />
            </div>
            <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
              {formatRupiahShort(data.stockValue)}
            </p>
            <p className="mt-1 text-xs font-medium text-muted-foreground">
              Nilai persediaan
            </p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="p-4">
            <div className="flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <Layers className="size-5" />
            </div>
            <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
              {openBatches.length}
            </p>
            <p className="mt-1 text-xs font-medium text-muted-foreground">
              Batch aktif (FIFO)
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Batches */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-base font-semibold tracking-tight">
            Batch FIFO (tertua dulu)
          </h2>
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            onClick={() => setOutOpen(true)}
            disabled={data.stock <= 0}
          >
            <ArrowUpRight className="size-3.5" />
            Catat Keluar
          </Button>
        </div>
        {data.batches.length === 0 ? (
          <Card className="rounded-2xl border-dashed border-border/70 card-soft">
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              Belum ada barang masuk untuk produk ini.
            </CardContent>
          </Card>
        ) : (
          <div className="flex flex-col gap-2">
            {data.batches.map((b, i) => (
              <Card
                key={b._id}
                className={
                  "rounded-2xl border-border/70 card-soft " +
                  (b.quantity <= 0 ? "opacity-55" : "")
                }
              >
                <CardContent className="flex items-center gap-3 p-4">
                  <Badge
                    variant="outline"
                    className="shrink-0 font-mono text-[11px]"
                  >
                    #{i + 1}
                  </Badge>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">
                      {relativeDayLabel(b.receivedAt)}
                      {b.note && (
                        <span className="font-normal text-muted-foreground">
                          {" "}
                          · {b.note}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(b.receivedAt)} ·{" "}
                      {b.unitCost
                        ? `HPP ${formatRupiah(b.unitCost)}/unit`
                        : "HPP belum diisi"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8 text-muted-foreground hover:text-foreground"
                      aria-label="Cetak label QR batch"
                      title="Cetak label QR batch"
                      disabled={b.quantity <= 0}
                      onClick={() =>
                        setLabelBatch({
                          batchId: b._id,
                          code: p.code,
                          name: p.name,
                          color: p.color,
                          size: p.size,
                          unit: p.unit,
                          receivedAt: b.receivedAt,
                          initialQuantity: b.initialQuantity,
                          unitCost: b.unitCost,
                        })
                      }
                    >
                      <QrCode className="size-3.5" />
                    </Button>
                  </div>
                  {isSupervisor && (
                    <div className="flex shrink-0 items-center gap-0.5">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground hover:text-foreground"
                        aria-label="Ubah batch"
                        title="Ubah batch"
                        onClick={() => setEditingBatch(b)}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground hover:text-destructive"
                        aria-label="Hapus batch"
                        title="Hapus batch"
                        onClick={() => setDeletingBatch(b)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  )}
                  <div className="text-right">
                    <p className="text-lg font-bold leading-none tabular-nums">
                      {b.quantity}
                      <span className="text-xs font-normal text-muted-foreground">
                        {" "}
                        / {b.initialQuantity}
                      </span>
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      sisa / awal
                    </p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Movements */}
      <div>
        <h2 className="mb-2 text-base font-semibold tracking-tight">
          Riwayat produk ini
        </h2>
        {movements === undefined ? (
          <p className="text-sm text-muted-foreground">Memuat…</p>
        ) : movements.length === 0 ? (
          <Card className="rounded-2xl border-dashed border-border/70 card-soft">
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              Belum ada pergerakan.
            </CardContent>
          </Card>
        ) : (
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="divide-y divide-border/60 p-0">
              {movements.map((m) => (
                <div key={m._id} className="flex items-center gap-3 px-4 py-3">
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
                    <p className="text-sm font-medium">
                      {m.type === "in" ? "Barang masuk" : "Barang keluar"}
                      {m.source === "scan" && (
                        <span className="text-muted-foreground"> · via scan</span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(m.movedAt)}
                      {m.reference && ` · ${m.reference}`}
                      {m.createdByName && ` · ${m.createdByName}`}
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
                      {m.quantity} {m.unit}
                    </p>
                    {m.totalHpp !== undefined && m.totalHpp > 0 && (
                      <p className="text-[11px] text-muted-foreground">
                        HPP {formatRupiahShort(m.totalHpp)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>

      <ProductEditDialog
        open={editOpen}
        product={p}
        onClose={() => setEditOpen(false)}
      />
      {inOpen && (
        <StockInDialog
          productId={p._id}
          unit={p.unit}
          onClose={() => setInOpen(false)}
          onBatchCreated={(b) => {
            setInOpen(false);
            setLabelBatch(b);
          }}
        />
      )}
      {labelBatch && (
        <BatchLabelSheet batch={labelBatch} onClose={() => setLabelBatch(null)} />
      )}
      {outOpen && (
        <StockOutDialog
          productId={p._id}
          unit={p.unit}
          stock={data.stock}
          onClose={() => setOutOpen(false)}
        />
      )}
      {editingBatch && (
        <EditBatchDialog
          batch={editingBatch}
          unit={p.unit}
          onClose={() => setEditingBatch(null)}
        />
      )}
      {deletingBatch && (
        <DeleteBatchDialog
          batch={deletingBatch}
          unit={p.unit}
          onClose={() => setDeletingBatch(null)}
        />
      )}
    </div>
  );
}

/* --------------------------- Edit dialog --------------------------- */

function ProductEditDialog({
  open,
  product,
  onClose,
}: {
  open: boolean;
  product: {
    _id: Id<"products">;
    code: string;
    name: string;
    color: string;
    size: string;
    unit: string;
    category?: string;
    defaultCost?: number;
    sellingPrice?: number;
    imageUrl?: string;
  };
  onClose: () => void;
}) {
  const [code, setCode] = useState(product.code);
  const [name, setName] = useState(product.name);
  const [color, setColor] = useState(product.color);
  const [size, setSize] = useState(product.size);
  const [unit, setUnit] = useState(product.unit);
  const [category, setCategory] = useState(product.category ?? "");
  const [defaultCost, setDefaultCost] = useState(
    product.defaultCost ? String(product.defaultCost) : "",
  );
  const [sellingPrice, setSellingPrice] = useState(
    product.sellingPrice ? String(product.sellingPrice) : "",
  );
  const [pendingStorageId, setPendingStorageId] = useState<Id<"_storage"> | null>(
    null,
  );
  const [removeImage, setRemoveImage] = useState(false);
  const [saving, setSaving] = useState(false);

  const upsertProduct = useMutation(api.warehouse.upsertProduct);
  const setProductImage = useMutation(api.warehouse.setProductImage);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await upsertProduct({
        id: product._id,
        code,
        name,
        color,
        size,
        unit,
        category: category.trim() || undefined,
        defaultCost: defaultCost ? Number(defaultCost) : undefined,
        sellingPrice: sellingPrice ? Number(sellingPrice) : undefined,
      });
      if (pendingStorageId) {
        await setProductImage({ id: product._id, storageId: pendingStorageId });
      } else if (removeImage) {
        await setProductImage({ id: product._id, storageId: undefined });
      }
      toast.success("Perubahan tersimpan.");
      onClose();
    } catch (err) {
      toast.error(friendlyErrorMessage(err, "Gagal menyimpan."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ubah Produk</DialogTitle>
          <DialogDescription>
            Kode dipakai sebagai isi barcode/QR saat scan.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid gap-1.5">
            <Label>Foto produk</Label>
            <ImageUpload
              label="foto produk"
              initialUrl={removeImage ? undefined : product.imageUrl}
              onUploaded={(storageId) => {
                setPendingStorageId(storageId);
                setRemoveImage(false);
              }}
              onCleared={() => {
                setPendingStorageId(null);
                setRemoveImage(true);
              }}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="e-code">Kode produk *</Label>
              <Input
                id="e-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="e-name">Nama produk *</Label>
              <Input
                id="e-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="e-category">Kategori (dipakai Stock List & laporan WA)</Label>
            <KategoriSelect value={category} onChange={setCategory} />
            <p className="text-[10px] text-muted-foreground">
              Daftar kategori dikelola lewat Pengaturan → Katalog.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="e-color">Warna</Label>
              <Input
                id="e-color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="e-size">Size</Label>
              <Input
                id="e-size"
                value={size}
                onChange={(e) => setSize(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="e-unit">Satuan</Label>
              <Input
                id="e-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="e-cost">HPP default (Rp/unit)</Label>
              <Input
                id="e-cost"
                type="number"
                inputMode="numeric"
                min={0}
                value={defaultCost}
                onChange={(e) => setDefaultCost(e.target.value)}
                placeholder="mis. 85000"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="e-price">Harga jual (Rp/unit)</Label>
              <Input
                id="e-price"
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
            HPP default terisi otomatis saat barang masuk berikutnya (tetap bisa
            diubah per batch); harga jual dipakai untuk menghitung margin.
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

/* --------------------------- Stock-in dialog --------------------------- */

function StockInDialog({
  productId,
  unit,
  onClose,
  onBatchCreated,
}: {
  productId: Id<"products">;
  unit: string;
  onClose: () => void;
  onBatchCreated?: (b: {
    batchId: Id<"stockBatches">;
    code: string;
    name: string;
    color?: string;
    size?: string;
    unit: string;
    receivedAt: number;
    initialQuantity: number;
    unitCost?: number;
  }) => void;
}) {
  const [qty, setQty] = useState("10");
  const [cost, setCost] = useState("");
  const [date, setDate] = useState(() =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(
      Date.now(),
    ),
  );
  const [supplierId, setSupplierId] = useState<string>("");
  // Tanggal order ke supplier (opsional) — untuk lead time aktual di Analitik.
  const [orderedDate, setOrderedDate] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const stockIn = useMutation(api.warehouse.stockIn);
  const suppliers = useQuery(api.settings.listSuppliers, {});
  const product = useQuery(api.warehouse.getProduct, { id: productId });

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
      const res = await stockIn({
        productId,
        quantity: n,
        unitCost: cost ? Number(cost) : undefined,
        receivedAt,
        supplierId: supplierId ? (supplierId as Id<"suppliers">) : undefined,
        ...(orderedDate
          ? { orderedAt: new Date(`${orderedDate}T00:00:00+07:00`).getTime() }
          : {}),
        note: note || undefined,
      });
      toast.success(`${n} ${unit} masuk — batch ${date} dibuat.`);
      const p = product?.product;
      if (onBatchCreated && p) {
        onBatchCreated({
          batchId: res.batchId,
          code: p.code,
          name: p.name,
          color: p.color,
          size: p.size,
          unit: p.unit,
          receivedAt,
          initialQuantity: n,
          unitCost: cost ? Number(cost) : undefined,
        });
      } else {
        onClose();
      }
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
            Satu batch per tanggal masuk. Setelah tersimpan, label QR batch
            siap dicetak untuk ditempel ke tiap pcs.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="di-qty">Jumlah</Label>
              <Input
                id="di-qty"
                type="number"
                inputMode="numeric"
                min={1}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                required
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="di-date">Tanggal masuk</Label>
              <Input
                id="di-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="di-cost">HPP per unit (Rp)</Label>
              <Input
                id="di-cost"
                type="number"
                inputMode="numeric"
                min={0}
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                placeholder="mis. 85000"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="di-sup">Supplier</Label>
              <select
                id="di-sup"
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <option value="">— pilih (opsional) —</option>
                {(suppliers ?? []).map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="di-ordered">Tanggal order (opsional)</Label>
              <Input
                id="di-ordered"
                type="date"
                value={orderedDate}
                max={date}
                onChange={(e) => setOrderedDate(e.target.value)}
              />
              <p className="text-[11px] text-muted-foreground">
                Dengan tanggal order, lead time supplier bisa dihitung di
                Analitik → Gudang.
              </p>
            </div>
            <div className="grid gap-1.5 items-end pb-1">
              <Label htmlFor="di-note">Catatan (opsional)</Label>
            <Input
              id="di-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="mis. PO-2026 / supplier A"
            />
            </div>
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

/* --------------------------- Stock-out dialog --------------------------- */

function StockOutDialog({
  productId,
  unit,
  stock,
  onClose,
}: {
  productId: Id<"products">;
  unit: string;
  stock: number;
  onClose: () => void;
}) {
  const [qty, setQty] = useState("1");
  const [reference, setReference] = useState("");
  const [platform, setPlatform] = useState("");
  const [expedition, setExpedition] = useState("");
  const [saving, setSaving] = useState(false);

  const stockOut = useMutation(api.warehouse.stockOut);

  const platformSettings = useQuery(api.settings.getAppSettings, {});
  const PLATFORMS = platformSettings?.platforms ?? [];
  const EXPEDITIONS = platformSettings?.expeditions ?? [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = parseInt(qty, 10);
    if (!Number.isFinite(n) || n <= 0) {
      toast.error("Jumlah harus lebih dari 0.");
      return;
    }
    if (n > stock) {
      toast.error(`Stok tidak cukup. Sisa: ${stock} ${unit}.`);
      return;
    }
    setSaving(true);
    try {
      const res = await stockOut({
        productId,
        quantity: n,
        reference: reference || undefined,
        source: "manual",
        platform: platform || undefined,
        expedition: expedition || undefined,
      });
      toast.success(
        `${n} ${unit} keluar · HPP FIFO ${formatRupiah(res.totalHpp)}`,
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
          <DialogTitle>Barang Keluar (FIFO)</DialogTitle>
          <DialogDescription>
            Sistem mengambil dari batch tertua dulu; HPP mengikuti batch yang
            dipakai.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="do-qty">Jumlah</Label>
              <Input
                id="do-qty"
                type="number"
                inputMode="numeric"
                min={1}
                max={stock}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                required
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="do-ref">Referensi</Label>
              <Input
                id="do-ref"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="mis. RC-2026-00123"
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Kanal penjualan (opsional)</Label>
            <div className="flex flex-wrap gap-1.5">
              {PLATFORMS.map((pl) => (
                <button
                  key={pl}
                  type="button"
                  onClick={() => setPlatform((v) => (v === pl ? "" : pl))}
                  className={
                    "rounded-full border px-3 py-1 text-xs font-medium transition-colors " +
                    (platform === pl
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:text-foreground")
                  }
                >
                  {pl}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label>Ekspedisi (opsional)</Label>
            <div className="flex flex-wrap gap-1.5">
              {EXPEDITIONS.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setExpedition((v) => (v === ex ? "" : ex))}
                  className={
                    "rounded-full border px-3 py-1 text-xs font-medium transition-colors " +
                    (expedition === ex
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:text-foreground")
                  }
                >
                  {ex}
                </button>
              ))}
            </div>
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

/* ---------------- Ubah & hapus batch masuk (atasan + PIN) ---------------- */

type BatchRow = {
  _id: Id<"stockBatches">;
  quantity: number;
  initialQuantity: number;
  unitCost?: number;
  receivedAt: number;
  note?: string;
  supplierId?: Id<"suppliers">;
};

function EditBatchDialog({
  batch,
  unit,
  onClose,
}: {
  batch: BatchRow;
  unit: string;
  onClose: () => void;
}) {
  const updateStockBatch = useMutation(api.warehouse.updateStockBatch);
  const suppliers = useQuery(api.settings.listSuppliers, {});
  const [initialQuantity, setInitialQuantity] = useState(
    String(batch.initialQuantity),
  );
  const [unitCost, setUnitCost] = useState(
    batch.unitCost !== undefined ? String(batch.unitCost) : "",
  );
  const [date, setDate] = useState(() =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(
      batch.receivedAt,
    ),
  );
  const [note, setNote] = useState(batch.note ?? "");
  const [supplierId, setSupplierId] = useState<string>(batch.supplierId ?? "");
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const n = parseInt(initialQuantity, 10);
    if (!Number.isFinite(n) || n <= 0) {
      toast.error("Jumlah awal harus lebih dari 0.");
      return;
    }
    const costNum = unitCost.trim() !== "" ? Number(unitCost) : undefined;
    if (costNum !== undefined && (!Number.isFinite(costNum) || costNum < 0)) {
      toast.error("HPP tidak valid.");
      return;
    }
    if (!pin.trim()) {
      toast.error("Masukkan PIN atasan untuk konfirmasi.");
      return;
    }
    setSaving(true);
    try {
      await updateStockBatch({
        id: batch._id,
        initialQuantity: n,
        ...(costNum !== undefined ? { unitCost: costNum } : {}),
        receivedAt: date
          ? new Date(`${date}T00:00:00+07:00`).getTime()
          : undefined,
        note: note.trim() || undefined,
        supplierId: (supplierId || undefined) as Id<"suppliers"> | undefined,
        pin: pin.trim(),
      });
      toast.success(
        "Batch diperbarui — stok, urutan FIFO & riwayat masuk ikut menyesuaikan.",
      );
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal memperbarui batch.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="size-4" />
            Ubah Batch Masuk
          </DialogTitle>
          <DialogDescription>
            Masuk {formatDateTime(batch.receivedAt)} · sisa {batch.quantity} {unit}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="eb-qty">Jumlah awal ({unit})</Label>
              <Input
                id="eb-qty"
                type="number"
                inputMode="numeric"
                min={1}
                value={initialQuantity}
                onChange={(e) => setInitialQuantity(e.target.value)}
                required
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="eb-date">Tanggal masuk</Label>
              <Input
                id="eb-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="eb-cost">HPP per unit (Rp)</Label>
              <Input
                id="eb-cost"
                type="number"
                inputMode="numeric"
                min={0}
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                placeholder="mis. 85000"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="eb-sup">Supplier</Label>
              <select
                id="eb-sup"
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                <option value="">— tanpa supplier —</option>
                {(suppliers ?? [])
                  .filter((s) => !s.archived || s._id === batch.supplierId)
                  .map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="eb-note">Catatan</Label>
            <Input
              id="eb-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="mis. PO-2026 / supplier A"
            />
          </div>
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            Mengubah jumlah/tanggal akan menyesuaikan stok &amp; urutan FIFO;
            HPP rata-rata dan riwayat masuk ikut dihitung ulang.
          </p>
          <div className="grid gap-1.5">
            <Label htmlFor="eb-pin" className="flex items-center gap-1.5">
              <Lock className="size-3.5" />
              PIN atasan
            </Label>
            <Input
              id="eb-pin"
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Konfirmasi dengan PIN"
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

function DeleteBatchDialog({
  batch,
  unit,
  onClose,
}: {
  batch: BatchRow;
  unit: string;
  onClose: () => void;
}) {
  const deleteStockBatch = useMutation(api.warehouse.deleteStockBatch);
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    if (!pin.trim()) {
      toast.error("Masukkan PIN atasan untuk konfirmasi.");
      return;
    }
    setSaving(true);
    try {
      await deleteStockBatch({ id: batch._id, pin: pin.trim() });
      toast.success(
        `Batch dihapus — stok berkurang ${batch.quantity} ${unit}.`,
      );
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus batch.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="size-4" />
            Hapus Batch Masuk?
          </DialogTitle>
          <DialogDescription>
            Masuk {formatDateTime(batch.receivedAt)} · {batch.initialQuantity}{" "}
            {unit} · sisa {batch.quantity} {unit}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
            Stok akan BERKURANG {batch.quantity} {unit} dan riwayat barang masuk
            ini ikut dihapus. Tindakan ini tidak bisa dibatalkan.
          </p>
          <div className="grid gap-1.5">
            <Label htmlFor="db-pin" className="flex items-center gap-1.5">
              <Lock className="size-3.5" />
              PIN atasan
            </Label>
            <Input
              id="db-pin"
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
              placeholder="Konfirmasi dengan PIN"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button variant="destructive" onClick={handleSubmit} disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            Hapus Permanen
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
