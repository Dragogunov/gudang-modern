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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  formatDateTime,
  relativeDayLabel,
  formatRupiahShort,
  localDateKey,
} from "@/lib/warehouse";
import { Store, Truck } from "lucide-react";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ClipboardList,
  Loader2,
  Lock,
  Pencil,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";

type Movement = {
  _id: string;
  type: "in" | "out";
  quantity: number;
  movedAt: number;
  productName: string;
  productCode: string;
  productColor: string;
  productSize: string;
  unit: string;
  reference?: string;
  note?: string;
  createdByName?: string;
  source?: "manual" | "scan" | "opname";
  totalHpp?: number;
  platform?: string;
  expedition?: string;
  isReturn?: boolean;
  returnReason?: string;
  unitCost?: number;
  allocations?: Array<{ batchId: string; quantity: number }>;
};

export default function Riwayat() {
  const { user } = useAuth();
  const isSupervisor = user?.warehouseRole === "supervisor";
  const [type, setType] = useState<"all" | "in" | "out">("all");
  const movements = useQuery(api.warehouse.listMovements, {
    type: type === "all" ? undefined : type,
    limit: 150,
  });

  const [editing, setEditing] = useState<Movement | null>(null);
  const [deleting, setDeleting] = useState<Movement | null>(null);

  const grouped = useMemo(() => {
    const map = new Map<string, Movement[]>();
    for (const m of movements ?? []) {
      const key = relativeDayLabel(m.movedAt);
      const arr = map.get(key) ?? [];
      arr.push(m);
      map.set(key, arr);
    }
    return Array.from(map.entries());
  }, [movements]);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Riwayat
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Kartu stok: semua barang masuk &amp; keluar.
          {isSupervisor
            ? " Sebagai atasan, Anda dapat mengubah atau menghapus transaksi."
            : ""}
        </p>
      </div>

      <Tabs
        value={type}
        onValueChange={(v) => setType(v as "all" | "in" | "out")}
      >
        <TabsList className="h-10 w-full sm:w-auto">
          <TabsTrigger value="all" className="flex-1 sm:flex-none">
            Semua
          </TabsTrigger>
          <TabsTrigger value="in" className="flex-1 sm:flex-none">
            Masuk
          </TabsTrigger>
          <TabsTrigger value="out" className="flex-1 sm:flex-none">
            Keluar
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {movements === undefined ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-2xl" />
          ))}
        </div>
      ) : movements.length === 0 ? (
        <Card className="rounded-2xl border-dashed border-border/70 card-soft">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <ClipboardList className="size-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm font-semibold">Belum ada transaksi</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Riwayat akan muncul setelah ada barang masuk atau keluar.
              </p>
            </div>
            <Link to="/dashboard/stok">
              <Button size="sm">Ke menu Stok</Button>
            </Link>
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
                          {[
                            m.productName,
                            m.productColor !== "-" ? m.productColor : "",
                            m.productSize !== "-" ? m.productSize : "",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                        <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                          {formatDateTime(m.movedAt)}
                          {m.isReturn && (
                            <Badge
                              variant="outline"
                              className="border-amber-500/40 px-1.5 py-0 text-[10px] font-semibold text-amber-700 dark:text-amber-400"
                            >
                              RETUR{m.returnReason ? ` · ${m.returnReason}` : ""}
                            </Badge>
                          )}
                          {m.reference && <span>· {m.reference}</span>}
                          {m.source === "scan" && <span>· via scan</span>}
                          {m.platform && (
                            <span className="inline-flex items-center gap-0.5">
                              <Store className="size-3" />
                              {m.platform}
                            </span>
                          )}
                          {m.expedition && (
                            <span className="inline-flex items-center gap-0.5">
                              <Truck className="size-3" />
                              {m.expedition}
                            </span>
                          )}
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
                        {m.totalHpp !== undefined && m.totalHpp > 0 ? (
                          <p className="text-[11px] font-medium text-muted-foreground">
                            HPP {formatRupiahShort(m.totalHpp)}
                          </p>
                        ) : m.createdByName ? (
                          <p className="text-[11px] text-muted-foreground">
                            {m.createdByName}
                          </p>
                        ) : null}
                      </div>
                      {isSupervisor && (
                        <div className="flex shrink-0 items-center gap-0.5">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-8 text-muted-foreground hover:text-foreground"
                            aria-label="Ubah transaksi"
                            onClick={() => setEditing(m)}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-8 text-muted-foreground hover:text-destructive"
                            aria-label="Hapus transaksi"
                            onClick={() => setDeleting(m)}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          ))}
        </div>
      )}

      <EditMovementDialog
        movement={editing}
        onClose={() => setEditing(null)}
      />
      <DeleteMovementDialog
        movement={deleting}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}

/* ======================= Dialog Ubah Transaksi ======================= */

function EditMovementDialog({
  movement,
  onClose,
}: {
  movement: Movement | null;
  onClose: () => void;
}) {
  const updateMovement = useMutation(api.warehouse.updateMovement);
  const [qty, setQty] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [platform, setPlatform] = useState("");
  const [expedition, setExpedition] = useState("");
  const [date, setDate] = useState("");
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);

  // Isi ulang form setiap kali dialog dibuka untuk transaksi berbeda.
  const [lastId, setLastId] = useState<string | null>(null);
  if (movement && movement._id !== lastId) {
    setLastId(movement._id);
    setQty(String(movement.quantity));
    setUnitCost(
      movement.type === "in" && movement.unitCost !== undefined
        ? String(movement.unitCost)
        : "",
    );
    setReference(movement.reference ?? "");
    setNote(movement.note ?? "");
    setPlatform(movement.platform ?? "");
    setExpedition(movement.expedition ?? "");
    setDate(localDateKey(movement.movedAt));
    setPin("");
  }
  if (!movement && lastId !== null) {
    setLastId(null);
  }

  const handleSubmit = async () => {
    if (!movement) return;
    const n = parseInt(qty, 10);
    if (!Number.isFinite(n) || n <= 0) {
      toast.error("Jumlah harus lebih dari 0.");
      return;
    }
    if (!pin.trim()) {
      toast.error("Masukkan PIN atasan untuk konfirmasi.");
      return;
    }
    const costNum =
      movement.type === "in" && unitCost.trim() !== ""
        ? Number(unitCost)
        : undefined;
    if (costNum !== undefined && (!Number.isFinite(costNum) || costNum < 0)) {
      toast.error("HPP tidak valid.");
      return;
    }
    setSaving(true);
    try {
      await updateMovement({
        id: movement._id as never,
        quantity: n,
        ...(costNum !== undefined ? { unitCost: costNum } : {}),
        reference: reference.trim() || undefined,
        note: note.trim() || undefined,
        ...(movement.type === "out"
          ? { platform: platform.trim() || undefined, expedition: expedition.trim() || undefined }
          : {}),
        movedAt: date
          ? new Date(`${date}T12:00:00+07:00`).getTime()
          : undefined,
        pin: pin.trim(),
      });
      toast.success(
        "Transaksi diperbarui — stok, alokasi FIFO & HPP ikut menyesuaikan.",
      );
      onClose();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal memperbarui transaksi.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={movement !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Pencil className="size-4" />
            Ubah Transaksi
          </DialogTitle>
          <DialogDescription>
            {movement
              ? `${movement.productName} · ${movement.type === "in" ? "barang masuk" : "barang keluar"} · ${formatDateTime(movement.movedAt)}`
              : ""}
          </DialogDescription>
        </DialogHeader>

        {movement && (
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="ed-qty">Jumlah ({movement.unit})</Label>
                <Input
                  id="ed-qty"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                />
              </div>
              {movement.type === "in" && (
                <div className="grid gap-1.5">
                  <Label htmlFor="ed-cost">HPP / unit (Rp)</Label>
                  <Input
                    id="ed-cost"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    placeholder="HPP per unit"
                  />
                </div>
              )}
              <div className="grid gap-1.5">
                <Label htmlFor="ed-date">Tanggal</Label>
                <Input
                  id="ed-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="ed-ref">Referensi / No. resi</Label>
              <Input
                id="ed-ref"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="mis. INV-1234 / JNE-8899"
              />
            </div>

            {movement.type === "out" && (
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="ed-platform">Kanal</Label>
                  <Input
                    id="ed-platform"
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value)}
                    placeholder="mis. Shopee"
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="ed-exp">Ekspedisi</Label>
                  <Input
                    id="ed-exp"
                    value={expedition}
                    onChange={(e) => setExpedition(e.target.value)}
                    placeholder="mis. JNE"
                  />
                </div>
              </div>
            )}

            <div className="grid gap-1.5">
              <Label htmlFor="ed-note">Catatan</Label>
              <Input
                id="ed-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Catatan tambahan"
              />
            </div>

            <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
              {movement.type === "in"
                ? "Mengubah jumlah/HPP barang masuk akan menyesuaikan batch FIFO terkait."
                : "Mengubah jumlah barang keluar akan mengembalikan alokasi lama lalu mengalokasikan ulang FIFO — HPP dihitung ulang otomatis."}
            </p>

            <div className="grid gap-1.5">
              <Label htmlFor="ed-pin" className="flex items-center gap-1.5">
                <Lock className="size-3.5" />
                PIN atasan
              </Label>
              <Input
                id="ed-pin"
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
          <Button onClick={handleSubmit} disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            Simpan Perubahan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ====================== Dialog Hapus Transaksi ====================== */

function DeleteMovementDialog({
  movement,
  onClose,
}: {
  movement: Movement | null;
  onClose: () => void;
}) {
  const deleteMovement = useMutation(api.warehouse.deleteMovement);
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    if (!movement) return;
    if (!pin.trim()) {
      toast.error("Masukkan PIN atasan untuk konfirmasi.");
      return;
    }
    setSaving(true);
    try {
      await deleteMovement({
        id: movement._id as never,
        pin: pin.trim(),
      });
      toast.success(
        "Transaksi dihapus — stok dikembalikan sesuai alokasi FIFO.",
      );
      onClose();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menghapus transaksi.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={movement !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="size-4" />
            Hapus Transaksi?
          </DialogTitle>
          <DialogDescription>
            {movement
              ? `${movement.productName} · ${movement.type === "in" ? "+" : "−"}${movement.quantity} ${movement.unit} · ${formatDateTime(movement.movedAt)}`
              : ""}
          </DialogDescription>
        </DialogHeader>

        {movement && (
          <div className="grid gap-3">
            <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
              {movement.type === "in"
                ? "Stok akan DIKURANGI kembali sesuai jumlah barang masuk ini."
                : "Stok akan DIKEMBALIKAN ke batch FIFO sesuai alokasi barang keluar ini."}
              {" "}
              Tindakan ini tidak bisa dibatalkan.
            </p>
            <div className="grid gap-1.5">
              <Label htmlFor="del-pin" className="flex items-center gap-1.5">
                <Lock className="size-3.5" />
                PIN atasan
              </Label>
              <Input
                id="del-pin"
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
          <Button variant="destructive" onClick={handleSubmit} disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            Hapus Permanen
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
