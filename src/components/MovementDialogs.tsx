import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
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
import { formatDateTime, localDateKey } from "@/lib/warehouse";
import { useMutation } from "convex/react";
import { Loader2, Lock, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

/** Baris movement minimum yang dibutuhkan dialog (dari listMovements). */
export type MovementRow = {
  _id: string;
  type: "in" | "out";
  quantity: number;
  movedAt: number;
  productName: string;
  unit: string;
  reference?: string;
  note?: string;
  platform?: string;
  expedition?: string;
  isReturn?: boolean;
  returnReason?: string;
  unitCost?: number;
};

/* ======================= Dialog Ubah Transaksi ======================= */

export function EditMovementDialog({
  movement,
  onClose,
}: {
  movement: MovementRow | null;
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
          ? {
              platform: platform.trim() || undefined,
              expedition: expedition.trim() || undefined,
            }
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

export function DeleteMovementDialog({
  movement,
  onClose,
}: {
  movement: MovementRow | null;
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

/* ================= Tombol aksi per baris transaksi ================= */

export function MovementRowActions({
  onEdit,
  onDelete,
}: {
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-0.5 pr-1.5">
      <Button
        variant="ghost"
        size="icon"
        className="size-8 text-muted-foreground hover:text-foreground"
        aria-label="Ubah transaksi"
        onClick={onEdit}
      >
        <Pencil className="size-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-8 text-muted-foreground hover:text-destructive"
        aria-label="Hapus transaksi"
        onClick={onDelete}
      >
        <Trash2 className="size-3.5" />
      </Button>
    </div>
  );
}
