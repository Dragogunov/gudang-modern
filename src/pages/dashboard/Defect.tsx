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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PeriodFilter } from "@/components/PeriodFilter";
import { ImageUpload } from "@/components/ImageUpload";
import {
  DefectLabelSheet,
  type DefectLabelData,
} from "@/components/DefectLabelSheet";
import {
  formatDateTime,
  formatRupiah,
  formatRupiahShort,
  periodLabelFromKey,
  periodRangeFromKey,
  relativeDayLabel,
} from "@/lib/warehouse";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Camera,
  ChevronRight,
  CircleOff,
  Layers,
  Loader2,
  Plus,
  QrCode,
  Save,
  Search,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

type DefectProduct = {
  productId: string;
  code: string;
  name: string;
  unit: string;
  defectStock: number;
  defectValue: number;
  avgDefectHpp: number;
  batchCount: number;
  sellingPrice?: number;
  defectSellingPrice?: number;
};

type DefectMovement = {
  _id: string;
  type: "in" | "out";
  quantity: number;
  movedAt: number;
  productName: string;
  productCode: string;
  unit: string;
  totalHpp?: number;
  sellingPrice?: number;
  origin?: "return" | "manual" | "opname";
  reference?: string;
  note?: string;
  createdByName?: string;
};

const ORIGIN_LABEL: Record<string, string> = {
  return: "dari retur",
  manual: "input manual",
  opname: "opname",
};

export default function Defect() {
  const [tab, setTab] = useState<"stok" | "riwayat">("stok");
  const [search, setSearch] = useState("");
  const [inTarget, setInTarget] = useState<DefectProduct | null>(null);
  const [outTarget, setOutTarget] = useState<DefectProduct | null>(null);
  const [priceTarget, setPriceTarget] = useState<DefectProduct | null>(null);
  // Detail batch defect per produk (foto, severity, keterangan, QR).
  const [detailProductId, setDetailProductId] = useState<Id<"products"> | null>(null);

  const products = useQuery(api.warehouse.listProducts, {});
  const defectStock = useQuery(api.warehouse.listDefectStock, {});

  const filtered = useMemo(() => {
    const list = defectStock ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) =>
      [p.name, p.code].join(" ").toLowerCase().includes(q),
    );
  }, [defectStock, search]);

  const totalQty = (defectStock ?? []).reduce((s, p) => s + p.defectStock, 0);
  const totalValue = (defectStock ?? []).reduce(
    (s, p) => s + p.defectValue,
    0,
  );

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
          <CircleOff className="size-6 text-amber-600" />
          Stok Defect
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Barang cacat/rusak — stok, HPP &amp; harga jual dipisah total dari
          stok normal. Alur: masuk (retur/input) → keluar (FIFO defect) →
          KPI.
        </p>
      </div>

      {/* Ringkasan */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="p-4">
            <div className="flex size-8 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <CircleOff className="size-4.5" />
            </div>
            <p className="mt-2.5 text-xl font-bold leading-none tabular-nums">
              {totalQty}
            </p>
            <p className="mt-1 text-[11px] font-medium text-muted-foreground">
              Unit defect tersimpan
            </p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="p-4">
            <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Layers className="size-4.5" />
            </div>
            <p className="mt-2.5 text-xl font-bold leading-none tabular-nums">
              {formatRupiahShort(totalValue)}
            </p>
            <p className="mt-1 text-[11px] font-medium text-muted-foreground">
              Nilai stok defect (HPP terpisah)
            </p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="p-4">
            <div className="flex size-8 items-center justify-center rounded-lg bg-accent text-accent-foreground">
              <Tag className="size-4.5" />
            </div>
            <p className="mt-2.5 text-xl font-bold leading-none tabular-nums">
              {(defectStock ?? []).filter((p) => p.defectSellingPrice).length}
            </p>
            <p className="mt-1 text-[11px] font-medium text-muted-foreground">
              Produk berharga jual defect
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Input defect cepat */}
      <Card className="rounded-2xl border-amber-500/30 bg-amber-500/5 card-soft">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm text-amber-700 dark:text-amber-400">
            <span className="font-semibold">Barang defect masuk?</span>{" "}
            Pilih produk untuk mencatat barang cacat ke stok defect — atau
            alihkan lewat menu Retur (opsi "masuk ke stok defect").
          </p>
          <Button
            variant="outline"
            className="gap-2 border-amber-500/40"
            onClick={() => {
              const first = (products ?? [])[0];
              if (first) {
                setInTarget({
                  productId: first._id,
                  code: first.code,
                  name: [first.name, first.color, first.size]
                    .filter((x) => x && x !== "-")
                    .join(" · "),
                  unit: first.unit,
                  defectStock: 0,
                  defectValue: 0,
                  avgDefectHpp: 0,
                  batchCount: 0,
                });
              } else {
                toast.error("Belum ada produk di katalog.");
              }
            }}
          >
            <Plus className="size-4" />
            Input Defect Masuk
          </Button>
        </CardContent>
      </Card>

      <Tabs value={tab} onValueChange={(v) => setTab(v as "stok" | "riwayat")}>
        <TabsList className="h-10 w-full sm:w-auto">
          <TabsTrigger value="stok" className="flex-1 sm:flex-none">
            Stok Defect
            {(defectStock ?? []).length > 0 && (
              <Badge variant="secondary" className="ml-1">
                {(defectStock ?? []).length}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="riwayat" className="flex-1 sm:flex-none">
            Kartu Stok
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === "stok" ? (
        <>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari produk defect…"
              className="h-11 pl-9"
            />
          </div>

          {defectStock === undefined ? (
            <div className="flex flex-col gap-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-24 rounded-2xl" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <Card className="rounded-2xl border-dashed border-border/70 card-soft">
              <CardContent className="flex flex-col items-center gap-2 p-10 text-center">
                <CircleOff className="size-6 text-muted-foreground" />
                <p className="text-sm font-semibold">
                  {search ? "Tidak cocok." : "Belum ada stok defect"}
                </p>
                <p className="text-sm text-muted-foreground">
                  Barang defect masuk lewat tombol di atas atau retur dengan
                  opsi defect.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="flex flex-col gap-3">
              {filtered.map((p) => (
                <Card
                  key={p.productId}
                  className="rounded-2xl border-border/70 card-soft"
                >
                  <CardContent className="p-4">
                    <div className="flex items-start gap-3">
                      <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                        <CircleOff className="size-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">
                          {p.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          <span className="font-mono">{p.code}</span> ·{" "}
                          {p.batchCount} batch · HPP defect{" "}
                          {formatRupiahShort(p.avgDefectHpp)}
                          {p.sellingPrice
                            ? ` (normal ${formatRupiahShort(p.sellingPrice)})`
                            : ""}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Harga jual defect:{" "}
                          {p.defectSellingPrice ? (
                            <span className="font-semibold text-foreground">
                              {formatRupiah(p.defectSellingPrice)}
                            </span>
                          ) : (
                            <span className="text-amber-600 dark:text-amber-400">
                              belum diatur
                            </span>
                          )}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-lg font-bold leading-none tabular-nums">
                          {p.defectStock}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {p.unit} · {formatRupiahShort(p.defectValue)}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-border/60 pt-2.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1.5 text-xs"
                        onClick={() => setInTarget(p)}
                      >
                        <ArrowDownLeft className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                        Masuk
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1.5 text-xs"
                        onClick={() => setOutTarget(p)}
                      >
                        <ArrowUpRight className="size-3.5 text-rose-600 dark:text-rose-400" />
                        Keluar
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 gap-1.5 px-2 text-xs text-muted-foreground"
                        onClick={() => setDetailProductId(p.productId as Id<"products">)}
                      >
                        <QrCode className="size-3.5" />
                        Detail Defect
                        <ChevronRight className="size-3" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 gap-1.5 px-2 text-xs text-muted-foreground"
                        onClick={() => setPriceTarget(p)}
                      >
                        <Tag className="size-3.5" />
                        Atur Harga Jual
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </>
      ) : (
        <DefectMovementList />
      )}

      <DefectInDialog
        target={inTarget}
        onClose={() => setInTarget(null)}
      />
      <DefectOutDialog
        target={outTarget}
        onClose={() => setOutTarget(null)}
      />
      <DefectPriceDialog
        target={priceTarget}
        onClose={() => setPriceTarget(null)}
      />
      <DefectBatchDetailDialog
        productId={detailProductId}
        onClose={() => setDetailProductId(null)}
      />
    </div>
  );
}

/* ----------------------- Kartu stok defect ----------------------- */

function DefectMovementList() {
  const [rangeKey, setRangeKey] = useState<string>("month");
  const range = useMemo(() => periodRangeFromKey(rangeKey), [rangeKey]);
  const movements = useQuery(api.warehouse.listDefectMovements, {
    startDate: range.start,
    endDate: range.end,
    limit: 300,
  });
  const deleteDefectMovement = useMutation(api.warehouse.deleteDefectMovement);
  const [deleteTarget, setDeleteTarget] = useState<DefectMovement | null>(
    null,
  );
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);

  const grouped = useMemo(() => {
    const map = new Map<string, DefectMovement[]>();
    for (const m of movements ?? []) {
      const key = relativeDayLabel(m.movedAt);
      const arr = map.get(key) ?? [];
      arr.push(m);
      map.set(key, arr);
    }
    return Array.from(map.entries());
  }, [movements]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    if (!pin.trim()) {
      toast.error("Masukkan PIN atasan.");
      return;
    }
    setSaving(true);
    try {
      await deleteDefectMovement({
        id: deleteTarget._id as never,
        pin: pin.trim(),
      });
      toast.success("Transaksi defect dihapus — stok defect dikembalikan.");
      setDeleteTarget(null);
      setPin("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="flex flex-col gap-2">
        <PeriodFilter value={rangeKey} onChange={setRangeKey} showAll />
        <p className="text-xs text-muted-foreground">
          Periode aktif:{" "}
          <span className="font-medium text-foreground">
            {periodLabelFromKey(rangeKey)}
          </span>
        </p>
      </div>
      {movements === undefined ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-2xl" />
          ))}
        </div>
      ) : movements.length === 0 ? (
        <Card className="rounded-2xl border-dashed border-border/70 card-soft">
          <CardContent className="p-10 text-center text-sm text-muted-foreground">
            Belum ada pergerakan defect pada periode ini.
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-5">
          {grouped.map(([label, items]) => (
            <div key={label}>
              <div className="mb-2 flex items-center gap-3">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  {label}
                </span>
                <span className="h-px flex-1 bg-border/70" />
                <span className="text-xs text-muted-foreground">
                  {items.length} transaksi
                </span>
              </div>
              <Card className="rounded-2xl border-border/70 card-soft">
                <CardContent className="divide-y divide-border/60 p-0">
                  {items.map((m) => (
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
                          {m.productName}
                        </p>
                        <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                          {formatDateTime(m.movedAt)}
                          {m.origin && (
                            <Badge
                              variant="outline"
                              className="border-amber-500/40 px-1.5 py-0 text-[10px] text-amber-700 dark:text-amber-400"
                            >
                              {ORIGIN_LABEL[m.origin] ?? m.origin}
                            </Badge>
                          )}
                          {m.reference && <span>· {m.reference}</span>}
                          {m.note && <span>· {m.note}</span>}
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
                        <p className="text-[11px] text-muted-foreground">
                          {m.type === "out" && m.sellingPrice
                            ? `jual ${formatRupiahShort(m.sellingPrice * m.quantity)}`
                            : m.totalHpp
                              ? `HPP ${formatRupiahShort(m.totalHpp)}`
                              : m.createdByName ?? ""}
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
                        aria-label="Hapus transaksi defect"
                        onClick={() => setDeleteTarget(m)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          ))}
        </div>
      )}

      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="size-4" />
              Hapus Transaksi Defect?
            </DialogTitle>
            <DialogDescription>
              {deleteTarget
                ? `${deleteTarget.productName} · ${deleteTarget.type === "in" ? "+" : "−"}${deleteTarget.quantity} ${deleteTarget.unit} · ${formatDateTime(deleteTarget.movedAt)}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
              {deleteTarget?.type === "in"
                ? "Batch defect terkait akan dikurangi/dihapus."
                : "Stok defect akan dikembalikan sesuai alokasi FIFO."}
            </p>
            <div className="grid gap-1.5">
              <Label htmlFor="def-del-pin">PIN atasan</Label>
              <Input
                id="def-del-pin"
                type="password"
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleDelete()}
                placeholder="Konfirmasi dengan PIN"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Batal
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={saving}>
              {saving && <Loader2 className="size-4 animate-spin" />}
              Hapus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* --------------------- Dialog defect masuk --------------------- */

function DefectInDialog({
  target,
  onClose,
}: {
  target: DefectProduct | null;
  onClose: () => void;
}) {
  const products = useQuery(api.warehouse.listProducts, {});
  const defectStockIn = useMutation(api.warehouse.defectStockIn);
  const [productId, setProductId] = useState("");
  const [qty, setQty] = useState("1");
  const [unitCost, setUnitCost] = useState("");
  const [origin, setOrigin] = useState<"manual" | "opname">("manual");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [keterangan, setKeterangan] = useState("");
  const [severity, setSeverity] = useState<"minor" | "major" | "">("");
  // Maks 3 slot foto bagian yang terkena defect (upload ke Convex storage).
  const [photoIds, setPhotoIds] = useState<Array<Id<"_storage"> | null>>([
    null,
    null,
    null,
  ]);
  const [saving, setSaving] = useState(false);

  const [lastKey, setLastKey] = useState<string | null>(null);
  if (target && target.productId !== lastKey) {
    setLastKey(target.productId);
    setProductId(target.productId);
    setQty("1");
    setUnitCost("");
    setReference("");
    setNote("");
    setKeterangan("");
    setSeverity("");
    setPhotoIds([null, null, null]);
  }
  if (!target && lastKey !== null) setLastKey(null);

  const handleSubmit = async () => {
    const pid = productId || target?.productId;
    if (!pid) {
      toast.error("Pilih produk dulu.");
      return;
    }
    const n = parseInt(qty, 10);
    if (!Number.isFinite(n) || n <= 0) {
      toast.error("Jumlah harus lebih dari 0.");
      return;
    }
    setSaving(true);
    try {
      await defectStockIn({
        productId: pid as Id<"products">,
        quantity: n,
        unitCost: unitCost ? Number(unitCost) : undefined,
        origin,
        reference: reference || undefined,
        note: note || undefined,
        keterangan: keterangan || undefined,
        ...(severity ? { severity } : {}),
        photos:
          photoIds.some(Boolean)
            ? (photoIds.filter(Boolean) as Id<"_storage">[])
            : undefined,
      });
      toast.success(`${n} unit masuk ke stok defect.`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={target !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Defect Masuk</DialogTitle>
          <DialogDescription>
            Batch defect baru dibuat di gudang defect (terpisah dari stok
            normal).
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="def-in-prod">Produk</Label>
            <select
              id="def-in-prod"
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none"
            >
              <option value="">— pilih produk —</option>
              {(products ?? []).map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name} · {p.color} · {p.size} ({p.code})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="def-in-qty">Jumlah</Label>
              <Input
                id="def-in-qty"
                type="number"
                inputMode="numeric"
                min={1}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="def-in-cost">HPP defect/unit (Rp)</Label>
              <Input
                id="def-in-cost"
                type="number"
                inputMode="numeric"
                min={0}
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                placeholder="default HPP produk"
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="def-in-origin">Asal barang</Label>
            <select
              id="def-in-origin"
              value={origin}
              onChange={(e) => setOrigin(e.target.value as "manual" | "opname")}
              className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none"
            >
              <option value="manual">Input manual</option>
              <option value="opname">Hasil stock opname</option>
            </select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="def-in-ref">Referensi (opsional)</Label>
            <Input
              id="def-in-ref"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="mis. no. PO / no. retur"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="def-in-note">Catatan kerusakan (opsional)</Label>
            <Input
              id="def-in-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="mis. jahitan robek, kemasan penyok"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="def-in-severity">Tingkat kerusakan</Label>
            <select
              id="def-in-severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as "minor" | "major" | "")}
              className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none"
            >
              <option value="">— belum diset —</option>
              <option value="minor">Minor (cacat ringan)</option>
              <option value="major">Major (cacat berat)</option>
            </select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="def-in-ket">Keterangan defect</Label>
            <Input
              id="def-in-ket"
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
              placeholder="mis. retakan di bagian samping baju"
            />
            <p className="text-[11px] text-muted-foreground">
              Tampil di stiker QR & detail batch — masih bisa diubah kapan
              saja.
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label>Foto bagian yang defect (maks 3)</Label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-1">
              {photoIds.map((slotId, i) => (
                <ImageUpload
                  key={`${lastKey}-slot-${i}`}
                  label={`Foto ${i + 1}`}
                  onUploaded={(storageId) =>
                    setPhotoIds((prev) =>
                      prev.map((v, j) => (j === i ? storageId : v)),
                    )
                  }
                  onCleared={() =>
                    setPhotoIds((prev) => prev.map((v, j) => (j === i ? null : v)))
                  }
                  className="size-20"
                />
              ))}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button onClick={handleSubmit} disabled={saving} className="gap-2">
            {saving && <Loader2 className="size-4 animate-spin" />}
            Simpan Masuk
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* --------------------- Dialog defect keluar --------------------- */

function DefectOutDialog({
  target,
  onClose,
}: {
  target: DefectProduct | null;
  onClose: () => void;
}) {
  const defectStockOut = useMutation(api.warehouse.defectStockOut);
  const [qty, setQty] = useState("1");
  const [price, setPrice] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const [lastKey, setLastKey] = useState<string | null>(null);
  if (target && target.productId !== lastKey) {
    setLastKey(target.productId);
    setQty("1");
    setPrice(target.defectSellingPrice ? String(target.defectSellingPrice) : "");
    setReference("");
    setNote("");
  }
  if (!target && lastKey !== null) setLastKey(null);

  const handleSubmit = async () => {
    if (!target) return;
    const n = parseInt(qty, 10);
    if (!Number.isFinite(n) || n <= 0) {
      toast.error("Jumlah harus lebih dari 0.");
      return;
    }
    if (n > target.defectStock) {
      toast.error(`Stok defect tidak cukup. Sisa: ${target.defectStock}.`);
      return;
    }
    setSaving(true);
    try {
      const res = await defectStockOut({
        productId: target.productId as Id<"products">,
        quantity: n,
        sellingPrice: price ? Number(price) : undefined,
        reference: reference || undefined,
        note: note || undefined,
      });
      toast.success(
        `${n} ${target.unit} keluar dari stok defect · HPP ${formatRupiah(Math.round(res.avgHppOut))}/unit` +
          (res.revenue > 0 ? ` · omzet ${formatRupiahShort(res.revenue)}` : ""),
      );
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
          <DialogTitle>Defect Keluar (FIFO defect)</DialogTitle>
          <DialogDescription>
            {target
              ? `${target.name} · stok defect ${target.defectStock} ${target.unit}`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="def-out-qty">Jumlah</Label>
              <Input
                id="def-out-qty"
                type="number"
                inputMode="numeric"
                min={1}
                max={target?.defectStock}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="def-out-price">Harga jual defect/unit</Label>
              <Input
                id="def-out-price"
                type="number"
                inputMode="numeric"
                min={0}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder={target?.defectSellingPrice
                  ? `default ${target.defectSellingPrice}`
                  : "opsional"}
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="def-out-ref">Referensi (opsional)</Label>
            <Input
              id="def-out-ref"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="mis. no. nota / pembeli"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="def-out-note">Catatan (opsional)</Label>
            <Input
              id="def-out-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="mis. dijual murah / disumbangkan"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button onClick={handleSubmit} disabled={saving} className="gap-2">
            {saving && <Loader2 className="size-4 animate-spin" />}
            Simpan Keluar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------- Dialog harga jual defect ------------------- */

function DefectPriceDialog({
  target,
  onClose,
}: {
  target: DefectProduct | null;
  onClose: () => void;
}) {
  const setDefectPrice = useMutation(api.warehouse.setDefectPrice);
  const [price, setPrice] = useState("");
  const [saving, setSaving] = useState(false);

  const [lastKey, setLastKey] = useState<string | null>(null);
  if (target && target.productId !== lastKey) {
    setLastKey(target.productId);
    setPrice(
      target.defectSellingPrice ? String(target.defectSellingPrice) : "",
    );
  }
  if (!target && lastKey !== null) setLastKey(null);

  const handleSubmit = async () => {
    if (!target) return;
    setSaving(true);
    try {
      await setDefectPrice({
        productId: target.productId as Id<"products">,
        defectSellingPrice: price ? Number(price) : undefined,
      });
      toast.success("Harga jual defect tersimpan.");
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
          <DialogTitle>Harga Jual Defect</DialogTitle>
          <DialogDescription>
            {target
              ? `${target.name} — terpisah dari harga jual normal${target.sellingPrice ? ` (${formatRupiah(target.sellingPrice)})` : ""}.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="def-price">Harga jual defect (Rp/unit)</Label>
            <Input
              id="def-price"
              type="number"
              inputMode="numeric"
              min={0}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="mis. 50000"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Kosongkan lalu simpan untuk menghapus harga jual defect. Harga ini
            otomatis terpakai saat barang defect keluar.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button onClick={handleSubmit} disabled={saving} className="gap-2">
            {saving && <Loader2 className="size-4 animate-spin" />}
            Simpan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------- Dialog detail batch defect ------------------- */

type DefectBatchRowData = {
  batchId: Id<"defectBatches">;
  quantity: number;
  initialQuantity: number;
  unitCost?: number;
  receivedAt: number;
  dayKey: string;
  source?: string;
  note?: string;
  keterangan?: string;
  severity?: "minor" | "major";
  photoUrls: string[];
};

type DefectBatchInfo = {
  productId: Id<"products">;
  code: string;
  name: string;
  unit: string;
  defectStock: number;
  batches: DefectBatchRowData[];
};

/**
 * Detail batch defect satu produk: foto bagian defect + tingkat (minor/
 * major) + keterangan (bisa diubah) + tombol cetak stiker QR defect.
 */
function DefectBatchDetailDialog({
  productId,
  onClose,
}: {
  productId: Id<"products"> | null;
  onClose: () => void;
}) {
  const data = useQuery(
    api.warehouse.getDefectBatches,
    productId ? { productId } : "skip",
  ) as DefectBatchInfo | null | undefined;
  const updateInfo = useMutation(api.warehouse.updateDefectBatchInfo);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [keterangan, setKeterangan] = useState("");
  const [severity, setSeverity] = useState<"minor" | "major" | "">("");
  const [saving, setSaving] = useState(false);
  const [labelBatch, setLabelBatch] = useState<DefectBatchRowData | null>(null);

  const startEdit = (b: DefectBatchRowData) => {
    setEditingId(b.batchId);
    setKeterangan(b.keterangan ?? "");
    setSeverity(b.severity ?? "");
  };

  const saveEdit = async (b: DefectBatchRowData) => {
    setSaving(true);
    try {
      await updateInfo({
        batchId: b.batchId,
        keterangan,
        ...(severity ? { severity } : { clearSeverity: true }),
      });
      toast.success("Keterangan defect tersimpan.");
      setEditingId(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  };

  // Data untuk sheet stiker: kode & nama produk dari query.
  const labelData: DefectLabelData | null =
    labelBatch && data
      ? {
          batchId: labelBatch.batchId,
          code: data.code,
          name: data.name,
          unit: data.unit,
          receivedAt: labelBatch.receivedAt,
          quantity: labelBatch.quantity,
          keterangan: labelBatch.keterangan,
          severity: labelBatch.severity,
          photoUrls: labelBatch.photoUrls,
        }
      : null;

  return (
    <>
      <Dialog
        open={productId !== null}
        onOpenChange={(o) => !o && onClose()}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CircleOff className="size-4 text-amber-600" />
              Detail Batch Defect
            </DialogTitle>
            <DialogDescription>
              {data
                ? `${data.name} · stok defect ${data.defectStock} ${data.unit}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          {data === undefined ? (
            <div className="flex flex-col gap-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-16 rounded-xl" />
              ))}
            </div>
          ) : !data || data.batches.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Belum ada batch defect.
            </p>
          ) : (
            <div className="flex flex-col divide-y divide-border/60">
              {data.batches.map((b) => {
                // Narrowing TS hilang di dalam closure — aman: cabang ini
                // dijalankan hanya saat data sudah DefectBatchInfo.
                const dr = data as DefectBatchInfo;
                const selesai = b.quantity <= 0;
                return (
                  <div key={b.batchId} className="py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold">
                        {b.quantity > 0
                          ? `${b.quantity} ${dr.unit} sisa`
                          : "habis"}
                        <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                          dari {b.initialQuantity} · masuk {b.dayKey}
                          {b.unitCost
                            ? ` · HPP ${formatRupiah(b.unitCost)}`
                            : ""}
                          {b.source
                            ? ` · ${ORIGIN_LABEL[b.source] ?? b.source}`
                            : ""}
                        </span>
                      </p>
                      {b.severity === "major" && (
                        <Badge className="bg-rose-500/10 text-rose-700 hover:bg-rose-500/10 dark:text-rose-400">
                          MAJOR
                        </Badge>
                      )}
                      {b.severity === "minor" && (
                        <Badge className="bg-amber-500/10 text-amber-700 hover:bg-amber-500/10 dark:text-amber-400">
                          MINOR
                        </Badge>
                      )}
                      {!selesai && (
                        <div className="ml-auto flex gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 gap-1 px-2 text-xs text-muted-foreground"
                            onClick={() => startEdit(b)}
                          >
                            <Tag className="size-3" />
                            Atur
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-xs"
                            onClick={() => setLabelBatch(b)}
                          >
                            <QrCode className="size-3" />
                            QR Defect
                          </Button>
                        </div>
                      )}
                    </div>
                    {editingId === b.batchId ? (
                      <div className="mt-2 grid gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-2.5">
                        <Input
                          value={keterangan}
                          onChange={(e) => setKeterangan(e.target.value)}
                          placeholder="Keterangan defect, mis. robek di sisi kanan"
                          className="h-9 text-sm"
                        />
                        <div className="flex items-center gap-2">
                          <select
                            value={severity}
                            onChange={(e) =>
                              setSeverity(
                                e.target.value as "minor" | "major" | "",
                              )
                            }
                            className="h-9 flex-1 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none"
                          >
                            <option value="">— tidak diset —</option>
                            <option value="minor">Minor</option>
                            <option value="major">Major</option>
                          </select>
                          <Button
                            size="sm"
                            onClick={() => saveEdit(b)}
                            disabled={saving}
                            className="gap-1.5"
                          >
                            {saving ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Save className="size-3.5" />
                            )}
                            Simpan
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setEditingId(null)}
                          >
                            Batal
                          </Button>
                        </div>
                      </div>
                    ) : (
                      b.keterangan && (
                        <p className="mt-1 text-xs text-foreground/80">
                          {b.keterangan}
                        </p>
                      )
                    )}
                    {b.photoUrls.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {b.photoUrls.map((u) => (
                          <a
                            key={u}
                            href={u}
                            target="_blank"
                            rel="noreferrer"
                            className="shrink-0"
                          >
                            <img
                              src={u}
                              alt="Foto bagian defect"
                              className="size-16 rounded-lg border border-border/70 object-cover transition-transform hover:scale-105"
                            />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </DialogContent>
      </Dialog>
      {labelData && (
        <DefectLabelSheet
          batch={labelData}
          onClose={() => setLabelBatch(null)}
        />
      )}
    </>
  );
}
