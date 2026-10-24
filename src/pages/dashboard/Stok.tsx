import { api } from "@/convex/_generated/api";
import { KategoriSelect } from "@/components/KategoriSelect";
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
import {
  formatRupiah,
  formatRupiahShort,
  friendlyErrorMessage,
} from "@/lib/warehouse";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  ChevronRight,
  CircleOff,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";

export default function Stok() {
  const [search, setSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [deadTarget, setDeadTarget] = useState<
    { _id: string; name: string } | null
  >(null);
  const [deleteTarget, setDeleteTarget] = useState<
    { _id: string; name: string } | null
  >(null);

  const { user } = useAuth();
  const isSupervisor = user?.warehouseRole === "supervisor";

  const products = useQuery(api.warehouse.listProducts, {});
  const deadProducts = useQuery(api.warehouse.listDeadProducts, {});
  const reviveProduct = useMutation(api.warehouse.reviveProduct);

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
                  {p.imageUrl ? (
                    <img
                      src={p.imageUrl}
                      alt={p.name}
                      className="size-14 shrink-0 rounded-xl object-cover"
                    />
                  ) : (
                    <div className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Boxes className="size-6" />
                    </div>
                  )}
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
                  {isSupervisor && (
                    <div className="ml-auto flex items-center gap-0.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-amber-600 dark:hover:text-amber-400"
                        aria-label="Tandai produk mati"
                        onClick={() =>
                          setDeadTarget({ _id: p._id, name: p.name })
                        }
                      >
                        <CircleOff className="size-3.5" />
                        Mati
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-destructive"
                        aria-label="Hapus produk"
                        onClick={() =>
                          setDeleteTarget({ _id: p._id, name: p.name })
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Produk mati (dikecualikan dari stok & nilai persediaan) */}
      {isSupervisor && deadProducts !== undefined && deadProducts.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
            <CircleOff className="size-4" />
            Produk mati ({deadProducts.length})
            <span className="font-normal normal-case tracking-normal">
              — tidak terhitung di stok & nilai persediaan
            </span>
          </h2>
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="divide-y divide-border/60 p-0">
              {deadProducts.map((p) => (
                <div key={p._id} className="flex items-center gap-3 px-4 py-3">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <CircleOff className="size-4.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {p.name}
                      {p.color !== "-" && ` · ${p.color}`}
                      {p.size !== "-" && ` · ${p.size}`}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-mono">{p.code}</span> · stok
                      diarsipkan: {p.stock} {p.unit}
                      {p.deadNote ? ` · ${p.deadNote}` : ""}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 text-xs"
                    onClick={async () => {
                      try {
                        await reviveProduct({ id: p._id as never });
                        toast.success(
                          `"${p.name}" diaktifkan kembali — stok & nilai ikut dihitung lagi.`,
                        );
                      } catch (err) {
                        toast.error(
                          err instanceof Error
                            ? err.message
                            : "Gagal mengaktifkan produk.",
                        );
                      }
                    }}
                  >
                    <RotateCcw className="size-3.5" />
                    Aktifkan
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-destructive"
                    aria-label="Hapus produk mati"
                    onClick={() =>
                      setDeleteTarget({ _id: p._id, name: p.name })
                    }
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      <AddProductDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        products={products}
      />

      <MarkDeadDialog
        target={deadTarget}
        onClose={() => setDeadTarget(null)}
      />
      <DeleteProductDialog
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

/* --------------------- Mark dead / delete dialogs --------------------- */

function MarkDeadDialog({
  target,
  onClose,
}: {
  target: { _id: string; name: string } | null;
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const markProductDead = useMutation(api.warehouse.markProductDead);

  const handleConfirm = async () => {
    if (!target) return;
    setSaving(true);
    try {
      await markProductDead({
        id: target._id as never,
        note: note.trim() || undefined,
      });
      toast.success(
        `"${target.name}" ditandai mati — dikecualikan dari stok, nilai & KPI.`,
      );
      setNote("");
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={target !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CircleOff className="size-4 text-amber-600" />
            Tandai Produk Mati?
          </DialogTitle>
          <DialogDescription>
            {target
              ? `"${target.name}" akan dikecualikan dari seluruh stok, nilai persediaan, KPI & pemindaian — tapi tidak dihapus dan bisa diaktifkan kembali kapan saja.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="dead-note">Catatan (opsional)</Label>
            <Input
              id="dead-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="mis. tidak diproduksi lagi"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button onClick={handleConfirm} disabled={saving} className="gap-2">
            {saving && <Loader2 className="size-4 animate-spin" />}
            Tandai Mati
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteProductDialog({
  target,
  onClose,
}: {
  target: { _id: string; name: string } | null;
  onClose: () => void;
}) {
  const [confirmText, setConfirmText] = useState("");
  const [saving, setSaving] = useState(false);
  const deleteProduct = useMutation(api.warehouse.deleteProduct);

  const handleConfirm = async () => {
    if (!target) return;
    setSaving(true);
    try {
      await deleteProduct({ id: target._id as never });
      toast.success(`"${target.name}" beserta seluruh riwayatnya dihapus.`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(o) => {
        if (!o) {
          setConfirmText("");
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="size-4" />
            Hapus Produk Permanen?
          </DialogTitle>
          <DialogDescription>
            {target
              ? `"${target.name}" beserta SEMUA batch & riwayat transaksinya akan dihapus permanen. Stok & nilai persediaan langsung berkurang. Tindakan ini tidak bisa dibatalkan.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="del-confirm">
              Ketik <span className="font-mono font-semibold">HAPUS</span> untuk
              konfirmasi
            </Label>
            <Input
              id="del-confirm"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="HAPUS"
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              setConfirmText("");
              onClose();
            }}
            disabled={saving}
          >
            Batal
          </Button>
          <Button
            variant="destructive"
            onClick={handleConfirm}
            disabled={saving || confirmText !== "HAPUS"}
            className="gap-2"
          >
            {saving && <Loader2 className="size-4 animate-spin" />}
            Hapus Permanen
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------- Add product dialog ------------------------- */

function AddProductDialog({
  open,
  onClose,
  products,
}: {
  open: boolean;
  onClose: () => void;
  products?: Array<{ code: string; name: string; color: string; size: string }>;
}) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [color, setColor] = useState("");
  const [size, setSize] = useState("");
  const [unit, setUnit] = useState("pcs");
  const [category, setCategory] = useState("");
  const [defaultCost, setDefaultCost] = useState("");
  const [sellingPrice, setSellingPrice] = useState("");
  const [pendingStorageId, setPendingStorageId] = useState<
    import("@/convex/_generated/dataModel").Id<"_storage"> | null
  >(null);
  const [saving, setSaving] = useState(false);

  const upsertProduct = useMutation(api.warehouse.upsertProduct);
  const setProductImage = useMutation(api.warehouse.setProductImage);

  // Cegah duplikat kode produk langsung di form (server juga memvalidasi).
  const duplicate = useMemo(() => {
    const q = code.trim().toLowerCase();
    if (!q) return undefined;
    return products?.find((p) => p.code.trim().toLowerCase() === q);
  }, [products, code]);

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
        category: category.trim() || undefined,
        defaultCost: defaultCost ? Number(defaultCost) : undefined,
        sellingPrice: sellingPrice ? Number(sellingPrice) : undefined,
      });
      if (pendingStorageId) {
        await setProductImage({ id: res.id, storageId: pendingStorageId });
      }
      toast.success("Produk tersimpan. Lanjutkan dengan barang masuk.");
      onClose();
      return { id: res.id };
    } catch (err) {
      toast.error(friendlyErrorMessage(err, "Gagal menyimpan produk."));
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
          <div className="grid gap-1.5">
            <Label>Foto produk (opsional)</Label>
            <ImageUpload
              label="foto produk"
              onUploaded={(storageId) => setPendingStorageId(storageId)}
              onCleared={() => setPendingStorageId(null)}
            />
          </div>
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
              {duplicate && (
                <p className="text-xs leading-snug text-destructive">
                  Kode{" "}
                  <span className="font-mono font-semibold">
                    {duplicate.code}
                  </span>{" "}
                  sudah dipakai produk "{duplicate.name}". Untuk menambah
                  stok produk ini, gunakan tombol Masuk di kartu produknya.
                </p>
              )}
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
          <div className="grid gap-1.5">
            <Label htmlFor="p-category">Kategori (dipakai Stock List & laporan WA)</Label>
            <KategoriSelect value={category} onChange={setCategory} />
            <p className="text-[10px] text-muted-foreground">
              Daftar kategori dikelola lewat Pengaturan → Katalog.
            </p>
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
            <Button
              type="submit"
              disabled={saving || !!duplicate}
              className="gap-2"
            >
              {saving && <Loader2 className="size-4 animate-spin" />}
              Simpan
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
