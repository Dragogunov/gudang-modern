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
import {
  formatDateTime,
  formatRupiahShort,
  productLabel,
} from "@/lib/warehouse";
import { useAuth } from "@/hooks/use-auth";
import { useMutation, useQuery } from "convex/react";
import { PeriodFilter } from "@/components/PeriodFilter";
import {
  analyticsArgsFromKey,
  periodLabelFromKey,
  periodRangeFromKey,
} from "@/lib/warehouse";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  CircleOff,
  Coins,
  Loader2,
  Lock,
  PackageCheck,
  PackageX,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";

type ProductOption = {
  _id: Id<"products">;
  code: string;
  name: string;
  color: string;
  size: string;
  unit: string;
  stock: number;
};

type ReturnRow = {
  _id: string;
  type: "in" | "out";
  quantity: number;
  movedAt: number;
  productName: string;
  productCode: string;
  unit: string;
  returnReason?: string;
  reference?: string;
  note?: string;
  createdByName?: string;
  toDefect?: boolean;
};

const REASONS = [
  "Barang rusak",
  "Salah kirim / salah varian",
  "Batal pesanan",
  "Kualitas tidak sesuai",
  "Lainnya",
];

export default function Retur() {
  const [tab, setTab] = useState<"catat" | "riwayat" | "ringkasan">("catat");
  const [rangeKey, setRangeKey] = useState<string>("month");
  const range = useMemo(() => periodRangeFromKey(rangeKey), [rangeKey]);

  const products = useQuery(api.warehouse.listProducts, {});
  const returns = useQuery(api.warehouse.listMovements, {
    startDate: range.start,
    endDate: range.end,
    limit: 500,
  });
  const recordReturn = useMutation(api.warehouse.recordReturn);

  const analyticsArgs = analyticsArgsFromKey(rangeKey);
  const analytics = useQuery(
    api.warehouse.getAnalytics,
    tab === "ringkasan" ? analyticsArgs : "skip",
  );

  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<ProductOption | null>(null);
  const [direction, setDirection] = useState<"customer" | "supplier">(
    "customer",
  );
  const [qty, setQty] = useState("1");
  const [reason, setReason] = useState(REASONS[0]);
  const [reference, setReference] = useState("");
  const [toDefect, setToDefect] = useState(false);
  const [saving, setSaving] = useState(false);
  const divertReturnToDefect = useMutation(api.warehouse.divertReturnToDefect);

  const { user } = useAuth();
  const isSupervisor = user?.warehouseRole === "supervisor";
  const [editingReturn, setEditingReturn] = useState<ReturnRow | null>(null);
  const [deletingReturn, setDeletingReturn] = useState<ReturnRow | null>(null);

  const returnRows = useMemo(
    () => (returns ?? []).filter((m) => m.isReturn),
    [returns],
  );

  const filtered = useMemo(() => {
    const list = products ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list.slice(0, 8);
    return list
      .filter((p) =>
        [p.name, p.code, p.color, p.size].join(" ").toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [products, search]);

  const handleSubmit = async () => {
    if (!selected) {
      toast.error("Pilih produk yang diretur dulu.");
      return;
    }
    const n = parseInt(qty, 10);
    if (!Number.isFinite(n) || n <= 0) {
      toast.error("Jumlah harus lebih dari 0.");
      return;
    }
    if (direction === "supplier" && n > selected.stock) {
      toast.error(
        `Stok tidak cukup untuk retur ke supplier. Sisa: ${selected.stock}.`,
      );
      return;
    }
    setSaving(true);
    try {
      await recordReturn({
        productId: selected._id,
        quantity: n,
        direction,
        reason,
        reference: reference || undefined,
        toDefect: direction === "customer" && toDefect ? true : undefined,
      });
      toast.success(
        direction === "customer"
          ? toDefect
            ? `Retur tercatat: ${n} ${selected.unit} langsung masuk ke STOK DEFECT.`
            : `Retur pelanggan tercatat: ${n} ${selected.unit} masuk kembali ke stok.`
          : `Retur ke supplier tercatat: ${n} ${selected.unit} dikeluarkan dari stok.`,
      );
      setSelected(null);
      setQty("1");
      setReference("");
      setToDefect(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal mencatat retur.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Retur Barang
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Rekap barang yang kembali dari pelanggan atau dikembalikan ke
          supplier — stok dan HPP ikut menyesuaikan otomatis.
        </p>
      </div>

      <Tabs
        value={tab}
        onValueChange={(v) => setTab(v as "catat" | "riwayat" | "ringkasan")}
      >
        <TabsList className="h-10 w-full sm:w-auto">
          <TabsTrigger value="catat" className="flex-1 gap-1.5 sm:flex-none">
            <RotateCcw className="size-4" />
            <span className="sm:hidden">Catat</span>
            <span className="hidden sm:inline">Catat Retur</span>
          </TabsTrigger>
          <TabsTrigger value="riwayat" className="flex-1 gap-1.5 sm:flex-none">
            <span className="sm:hidden">Riwayat</span>
            <span className="hidden sm:inline">Riwayat Retur</span>
            {returnRows.length > 0 && (
              <Badge variant="secondary" className="ml-1">
                {returnRows.length}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="ringkasan" className="flex-1 gap-1.5 sm:flex-none">
            <BarChart3 className="size-4" />
            Ringkasan
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === "ringkasan" ? (
        <SummaryReturn
          analytics={analytics as ReturnAnalytics | undefined}
          rangeKey={rangeKey}
          onRangeChange={setRangeKey}
        />
      ) : tab === "catat" ? (
        <div className="flex flex-col gap-4">
          {/* Step 1: arah retur */}
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <p className="text-sm font-semibold">
                1. Arah retur — barang masuk atau keluar?
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setDirection("customer")}
                  className={
                    "flex items-start gap-3 rounded-xl border p-3 text-left transition-colors " +
                    (direction === "customer"
                      ? "border-primary bg-primary/5"
                      : "border-border hover:bg-muted/40")
                  }
                >
                  <ArrowDownLeft className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    <span className="block text-sm font-semibold">
                      Dari pelanggan
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Barang kembali ke gudang — stok bertambah, dikembalikan
                      ke batch asal (FIFO).
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setDirection("supplier")}
                  className={
                    "flex items-start gap-3 rounded-xl border p-3 text-left transition-colors " +
                    (direction === "supplier"
                      ? "border-primary bg-primary/5"
                      : "border-border hover:bg-muted/40")
                  }
                >
                  <ArrowUpRight className="mt-0.5 size-5 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span>
                    <span className="block text-sm font-semibold">
                      Ke supplier
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Barang rusak/cacat dikembalikan — stok berkurang, HPP
                      ikut batch yang ditarik.
                    </span>
                  </span>
                </button>
              </div>
            </CardContent>
          </Card>

          {/* Step 2: pilih produk */}
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <p className="text-sm font-semibold">2. Pilih produk</p>
              <div className="relative mt-3">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama atau kode produk…"
                  className="h-11 pl-9"
                />
              </div>
              {products === undefined ? (
                <Skeleton className="mt-3 h-20 rounded-xl" />
              ) : (
                <div className="mt-3 flex flex-col gap-1.5">
                  {filtered.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                      Tidak ada produk yang cocok.
                    </p>
                  )}
                  {filtered.map((p) => (
                    <button
                      key={p._id}
                      type="button"
                      onClick={() => setSelected(p)}
                      className={
                        "flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors " +
                        (selected?._id === p._id
                          ? "border-primary bg-primary/5"
                          : "border-border/70 hover:bg-muted/40")
                      }
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {productLabel({
                            name: p.name,
                            color: p.color,
                            size: p.size,
                          })}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          <span className="font-mono">{p.code}</span> · stok{" "}
                          {p.stock} {p.unit}
                        </p>
                      </div>
                      {selected?._id === p._id && (
                        <Badge className="bg-primary text-primary-foreground">
                          dipilih
                        </Badge>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Step 3: detail */}
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <p className="text-sm font-semibold">3. Detail retur</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="ret-qty">Jumlah</Label>
                  <Input
                    id="ret-qty"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="ret-reason">Alasan</Label>
                  <select
                    id="ret-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  >
                    {REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="ret-ref">Referensi (opsional)</Label>
                  <Input
                    id="ret-ref"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="No. pesanan / resi"
                  />
                </div>
              </div>
              {direction === "customer" && (
                <button
                  type="button"
                  onClick={() => setToDefect((v) => !v)}
                  className={
                    "mt-3 flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors " +
                    (toDefect
                      ? "border-amber-500 bg-amber-500/10"
                      : "border-border hover:bg-muted/40")
                  }
                >
                  <CircleOff className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    <span className="block text-sm font-semibold">
                      Barang ternyata defect? Masukkan ke stok defect
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Stok normal tidak berubah — barang langsung masuk ke
                      gudang defect dengan HPP terpisah.
                    </span>
                  </span>
                </button>
              )}
              <Button
                className="mt-4 gap-2"
                onClick={handleSubmit}
                disabled={saving || !selected}
              >
                {saving && <Loader2 className="size-4 animate-spin" />}
                {direction === "customer"
                  ? "Catat Retur Masuk"
                  : "Catat Retur ke Supplier"}
              </Button>
            </CardContent>
          </Card>
        </div>
      ) : (
        <>
          <PeriodFilter value={rangeKey} onChange={setRangeKey} showAll />
          <p className="text-xs text-muted-foreground">
            Menampilkan retur pada:{" "}
            <span className="font-medium text-foreground">
              {periodLabelFromKey(rangeKey)}
            </span>
          </p>
          {returns === undefined ? (
            <Skeleton className="h-40 rounded-2xl" />
          ) : returnRows.length === 0 ? (
            <Card className="rounded-2xl border-dashed border-border/70 card-soft">
              <CardContent className="flex flex-col items-center gap-2 p-10 text-center">
                <RotateCcw className="size-6 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  Belum ada retur pada periode ini.
                </p>
              </CardContent>
            </Card>
          ) : (
            <Card className="rounded-2xl border-border/70 card-soft">
              <CardContent className="divide-y divide-border/60 p-0">
                {returnRows.map((m) => (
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
                      <p className="truncate text-sm font-medium">
                        {m.productName}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(m.movedAt)}
                        {m.returnReason && ` · ${m.returnReason}`}
                        {m.reference && ` · ${m.reference}`}
                        {m.createdByName && ` · oleh ${m.createdByName}`}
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
                        {m.type === "in"
                          ? m.toDefect
                            ? "→ stok defect"
                            : "dari pelanggan"
                          : "ke supplier"}
                      </p>
                    </div>
                    {isSupervisor && m.type === "in" && !m.toDefect && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 shrink-0 gap-1.5 px-2 text-xs text-amber-700 hover:text-amber-700 dark:text-amber-400"
                        aria-label="Alihkan ke stok defect"
                        onClick={async () => {
                          try {
                            await divertReturnToDefect({
                              movementId: m._id as never,
                            });
                            toast.success(
                              `Retur dialihkan ke stok defect (${m.quantity} ${m.unit}).`,
                            );
                          } catch (err) {
                            toast.error(
                              err instanceof Error
                                ? err.message
                                : "Gagal mengalihkan retur.",
                            );
                          }
                        }}
                      >
                        <CircleOff className="size-3.5" />
                        Alih ke Defect
                      </Button>
                    )}
                    {isSupervisor && (
                      <div className="flex shrink-0 items-center gap-0.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 text-muted-foreground hover:text-foreground"
                          aria-label="Ubah retur"
                          onClick={() => setEditingReturn(m)}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-8 text-muted-foreground hover:text-destructive"
                          aria-label="Hapus retur"
                          onClick={() => setDeletingReturn(m)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </>
      )}

      <ReturnEditDialog
        ret={editingReturn}
        onClose={() => setEditingReturn(null)}
      />
      <ReturnDeleteDialog
        ret={deletingReturn}
        onClose={() => setDeletingReturn(null)}
      />
    </div>
  );
}

/* ==================== Edit / hapus riwayat retur ==================== */

function ReturnEditDialog({
  ret,
  onClose,
}: {
  ret: ReturnRow | null;
  onClose: () => void;
}) {
  const updateReturn = useMutation(api.warehouse.updateReturn);
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState(REASONS[0]);
  const [customReason, setCustomReason] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);

  const [lastId, setLastId] = useState<string | null>(null);
  if (ret && ret._id !== lastId) {
    setLastId(ret._id);
    setQty(String(ret.quantity));
    const known = REASONS.includes(ret.returnReason ?? "");
    setReason(known ? (ret.returnReason as string) : "Lainnya");
    setCustomReason(!known && ret.returnReason ? ret.returnReason : "");
    setReference(ret.reference ?? "");
    setNote(ret.note ?? "");
    setPin("");
  }
  if (!ret && lastId !== null) {
    setLastId(null);
  }

  const finalReason =
    reason === "Lainnya" ? customReason.trim() || "Lainnya" : reason;

  const handleSubmit = async () => {
    if (!ret) return;
    const n = parseInt(qty, 10);
    if (!Number.isFinite(n) || n <= 0) {
      toast.error("Jumlah harus lebih dari 0.");
      return;
    }
    if (!pin.trim()) {
      toast.error("Masukkan PIN atasan untuk konfirmasi.");
      return;
    }
    setSaving(true);
    try {
      await updateReturn({
        id: ret._id as never,
        quantity: n,
        returnReason: finalReason,
        reference: reference.trim() || undefined,
        note: note.trim() || undefined,
        pin: pin.trim(),
      });
      toast.success("Retur diperbarui — stok menyesuaikan otomatis.");
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal memperbarui.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={ret !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="size-4" />
            Ubah Retur
          </DialogTitle>
          <DialogDescription>
            {ret
              ? `${ret.productName} · ${ret.type === "in" ? "dari pelanggan" : "ke supplier"} · ${formatDateTime(ret.movedAt)}`
              : ""}
          </DialogDescription>
        </DialogHeader>
        {ret && (
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="ret-e-qty">Jumlah ({ret.unit})</Label>
                <Input
                  id="ret-e-qty"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="ret-e-reason">Alasan</Label>
                <select
                  id="ret-e-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {reason === "Lainnya" && (
              <div className="grid gap-1.5">
                <Label htmlFor="ret-e-custom">Tulis alasan</Label>
                <Input
                  id="ret-e-custom"
                  value={customReason}
                  onChange={(e) => setCustomReason(e.target.value)}
                  placeholder="mis. salah ukuran"
                />
              </div>
            )}
            <div className="grid gap-1.5">
              <Label htmlFor="ret-e-ref">Referensi</Label>
              <Input
                id="ret-e-ref"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="No. pesanan / resi"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ret-e-note">Catatan</Label>
              <Input
                id="ret-e-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Catatan tambahan"
              />
            </div>
            <div className="grid gap-1.5">
              <Label
                htmlFor="ret-e-pin"
                className="flex items-center gap-1.5"
              >
                <Lock className="size-3.5" />
                PIN atasan
              </Label>
              <Input
                id="ret-e-pin"
                type="password"
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Konfirmasi dengan PIN"
              />
            </div>
          </div>
        )}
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

function ReturnDeleteDialog({
  ret,
  onClose,
}: {
  ret: ReturnRow | null;
  onClose: () => void;
}) {
  const deleteReturn = useMutation(api.warehouse.deleteReturn);
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    if (!ret) return;
    if (!pin.trim()) {
      toast.error("Masukkan PIN atasan untuk konfirmasi.");
      return;
    }
    setSaving(true);
    try {
      await deleteReturn({ id: ret._id as never, pin: pin.trim() });
      toast.success("Retur dihapus — stok dikembalikan semula.");
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={ret !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="size-4" />
            Hapus Retur?
          </DialogTitle>
          <DialogDescription>
            {ret
              ? `${ret.productName} · ${ret.type === "in" ? "+" : "−"}${ret.quantity} ${ret.unit} · ${formatDateTime(ret.movedAt)}`
              : ""}
          </DialogDescription>
        </DialogHeader>
        {ret && (
          <div className="grid gap-3">
            <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
              {ret.type === "in"
                ? "Stok akan DIKURANGI kembali (barang tidak lagi dihitung kembali ke gudang)."
                : "Stok akan DIKEMBALIKAN ke batch FIFO (barang tidak lagi keluar)."}
              {" "}
              Tindakan ini tidak bisa dibatalkan.
            </p>
            <div className="grid gap-1.5">
              <Label htmlFor="ret-d-pin" className="flex items-center gap-1.5">
                <Lock className="size-3.5" />
                PIN atasan
              </Label>
              <Input
                id="ret-d-pin"
                type="password"
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
                placeholder="Konfirmasi dengan PIN"
              />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button
            variant="destructive"
            onClick={handleSubmit}
            disabled={saving}
            className="gap-2"
          >
            {saving && <Loader2 className="size-4 animate-spin" />}
            Hapus Retur
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ========================= Ringkasan / KPI Retur ========================= */

type ReturnAnalytics = {
  periodDays: number;
  periodMode?: "days" | "month" | "custom";
  outQty: number;
  prevOutQty: number;
  returnCount: number;
  returnQty: number;
  returnInCount: number;
  returnInQty: number;
  returnOutCount: number;
  returnOutQty: number;
  returnOutHpp: number;
  returnRate: number;
  prevReturnQty: number;
  returnReasons: Array<{
    reason: string;
    count: number;
    qty: number;
    inQty: number;
    outQty: number;
  }>;
  returnProducts: Array<{
    productId: string;
    name: string;
    code: string;
    unit: string;
    count: number;
    returnInQty: number;
    returnOutQty: number;
    returnHpp: number;
  }>;
};

function SummaryReturn({
  analytics,
  rangeKey,
  onRangeChange,
}: {
  analytics: ReturnAnalytics | undefined;
  rangeKey: string;
  onRangeChange: (k: string) => void;
}) {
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

  const isMonth = analytics.periodMode === "month";
  const isCustomMode = analytics.periodMode === "custom";
  const label = isMonth
    ? "bulan ini"
    : isCustomMode
      ? periodLabelFromKey(rangeKey).toLowerCase()
      : `${analytics.periodDays} hari`;
  const delta =
    analytics.prevReturnQty > 0
      ? ((analytics.returnQty - analytics.prevReturnQty) /
          analytics.prevReturnQty) *
        100
      : analytics.returnQty > 0
        ? 100
        : 0;
  const maxReasonQty = Math.max(
    ...analytics.returnReasons.map((r) => r.qty),
    1,
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Pilihan periode */}
      <PeriodFilter value={rangeKey} onChange={onRangeChange} />

      {/* KPI utama */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          icon={<RotateCcw className="size-4.5" />}
          label={`Total retur ${label}`}
          value={`${analytics.returnQty} unit`}
          sub={`${analytics.returnCount} transaksi`}
        />
        <KpiCard
          icon={<PackageCheck className="size-4.5" />}
          label="Dari pelanggan (masuk)"
          value={`${analytics.returnInQty} unit`}
          sub={`${analytics.returnInCount} transaksi kembali ke stok`}
          tone="in"
        />
        <KpiCard
          icon={<PackageX className="size-4.5" />}
          label="Ke supplier (keluar)"
          value={`${analytics.returnOutQty} unit`}
          sub={`${analytics.returnOutCount} transaksi keluar dari stok`}
          tone="out"
        />
        <KpiCard
          icon={<Coins className="size-4.5" />}
          label="Nilai HPP retur keluar"
          value={formatRupiahShort(analytics.returnOutHpp)}
          sub="nilai barang ditarik dari stok"
        />
      </div>

      {/* Tingkat retur + perbandingan periode */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="p-4">
            <p className="text-sm font-semibold">Tingkat retur pelanggan</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">
              {analytics.returnRate.toFixed(1)}%
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-amber-500/80"
                style={{ width: `${Math.min(100, analytics.returnRate)}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {analytics.returnInQty} unit kembali dari
              {" "}
              {analytics.outQty - analytics.returnOutQty} unit terjual
              (barang keluar non-retur) sepanjang {label}.
            </p>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-sm font-semibold">Perbandingan periode</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Retur {label}: {analytics.returnQty} unit vs periode
                sebelumnya: {analytics.prevReturnQty} unit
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

      {/* Breakdown per alasan */}
      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="p-4">
          <p className="text-sm font-semibold">Alasan retur terbanyak</p>
          {analytics.returnReasons.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Belum ada retur pada periode ini. 👍
            </p>
          ) : (
            <div className="mt-3 flex flex-col gap-2.5">
              {analytics.returnReasons.map((r) => (
                <div key={r.reason}>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate">{r.reason}</span>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {r.qty} unit · {r.count}x
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary/70"
                      style={{ width: `${(r.qty / maxReasonQty) * 100}%` }}
                    />
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {r.inQty} dari pelanggan · {r.outQty} ke supplier
                  </p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Produk paling sering diretur */}
      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="p-4">
          <p className="text-sm font-semibold">Produk paling sering diretur</p>
          {analytics.returnProducts.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Belum ada data produk retur pada periode ini.
            </p>
          ) : (
            <div className="mt-3 flex flex-col divide-y divide-border/60">
              {analytics.returnProducts.slice(0, 8).map((p) => (
                <Link
                  key={p.productId}
                  to={`/dashboard/stok/${p.productId}`}
                  className="flex items-center justify-between gap-3 py-2.5 text-sm hover:underline"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-mono">{p.code}</span> · {p.count}x
                      retur
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-semibold tabular-nums">
                      {p.returnInQty + p.returnOutQty} {p.unit}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {p.returnInQty} masuk · {p.returnOutQty} keluar
                      {p.returnHpp > 0
                        ? ` · HPP ${formatRupiahShort(p.returnHpp)}`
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

function KpiCard({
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
  tone?: "default" | "in" | "out";
}) {
  return (
    <Card className="rounded-2xl border-border/70 card-soft">
      <CardContent className="p-4">
        <div
          className={
            "flex size-8 items-center justify-center rounded-lg " +
            (tone === "in"
              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              : tone === "out"
                ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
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
