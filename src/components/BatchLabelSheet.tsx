import { useEffect, useMemo, useState } from "react";
import type { Id } from "@/convex/_generated/dataModel";
import { Printer, X } from "lucide-react";
import { toast } from "sonner";
import {
  batchLabelPayload,
  makeBatchQrDataUrl,
  shortLabelDate,
} from "@/lib/warehouse";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/* ------------------------------------------------------------------ */
/* Label QR per batch barang masuk                                     */
/* Isi QR: `KODE|YYYY-MM-DD` (kode produk + tanggal masuk WIB).        */
/* Satu barcode sama untuk seluruh pcs dalam batch tsb.                */
/* ------------------------------------------------------------------ */

export type BatchLabelData = {
  batchId?: Id<"stockBatches">;
  code: string;
  name: string;
  color?: string;
  size?: string;
  unit: string;
  receivedAt: number;
  initialQuantity: number;
  unitCost?: number;
};

const MAX_COPIES = 500;

export function BatchLabelSheet({
  batch,
  onClose,
}: {
  batch: BatchLabelData;
  onClose: () => void;
}) {
  const [copies, setCopies] = useState(Math.min(batch.initialQuantity, MAX_COPIES));
  const [qr, setQr] = useState<string>("");

  const payload = useMemo(
    () => batchLabelPayload(batch.code, batch.receivedAt),
    [batch.code, batch.receivedAt],
  );

  useEffect(() => {
    let alive = true;
    makeBatchQrDataUrl(payload)
      .then((url) => {
        if (alive) setQr(url);
      })
      .catch(() => {
        toast.error("Gagal menghasilkan gambar QR.");
      });
    return () => {
      alive = false;
    };
  }, [payload]);

  const list = useMemo(
    () => Array.from({ length: Math.max(0, copies) }),
    [copies],
  );

  const handlePrint = () => {
    if (copies <= 0) return;
    window.print();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl sm:max-w-2xl print-sheet-host">
        <DialogHeader className="print:hidden">
          <DialogTitle>Cetak Label QR Batch</DialogTitle>
        </DialogHeader>

        <div className="print:hidden flex flex-wrap items-end gap-3 rounded-xl border border-border/60 bg-card p-3">
          <div className="grid gap-1.5">
            <Label htmlFor="lbl-copies" className="text-xs">
              Jumlah label (= jumlah pcs)
            </Label>
            <Input
              id="lbl-copies"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_COPIES}
              value={copies}
              onChange={(e) =>
                setCopies(
                  Math.max(1, Math.min(MAX_COPIES, parseInt(e.target.value, 10) || 1)),
                )
              }
              className="w-28"
            />
          </div>
          <div className="flex-1 min-w-40 text-xs text-muted-foreground">
            <p>
              Isi QR:{" "}
              <span className="font-mono font-semibold">{payload}</span>
            </p>
            <p className="mt-0.5">
              Tempel 1 label per pcs. Saat scan keluar, sistem otomatis tahu
              batch (tanggal masuk) produk ini.
            </p>
          </div>
          <Button onClick={handlePrint} className="gap-2" disabled={copies <= 0}>
            <Printer className="size-4" />
            Cetak {copies} Label
          </Button>
        </div>

        {/* Preview kecil di dialog */}
        {qr && (
          <div
            className="print:hidden flex items-center gap-3 rounded-xl border border-dashed border-border/60 p-3"
          >
            <img src={qr} alt="QR batch" className="size-16 rounded bg-white p-1" />
            <div className="text-xs">
              <p className="text-sm font-bold">{batch.name}</p>
              {(batch.color && batch.color !== "-") ||
              (batch.size && batch.size !== "-") ? (
                <p className="font-medium">
                  {[batch.color, batch.size]
                    .filter((v) => v && v !== "-")
                    .join(" · ")}
                </p>
              ) : null}
              <p className="font-mono text-muted-foreground">
                {batch.code} · Masuk {shortLabelDate(batch.receivedAt)}
              </p>
              <p className="text-muted-foreground">
                {batch.initialQuantity} {batch.unit}
                {batch.unitCost !== undefined
                  ? ` · HPP ${batch.unitCost.toLocaleString("id-ID")}`
                  : ""}
              </p>
            </div>
          </div>
        )}

        {/* Area label untuk dicetak — tampil hanya saat print */}
        <div className="hidden print:block" aria-hidden={false}>
          {list.map((_, i) => (
            <div
              key={i}
              className="lbl flex items-center gap-2"
              style={{ pageBreakInside: "avoid" }}
            >
              {qr && (
                <img src={qr} alt="" className="lbl-qr" referrerPolicy="no-referrer" />
              )}
              <div className="lbl-text">
                <p className="lbl-name">{batch.name}</p>
                <p className="lbl-variant">
                  {[
                    batch.color && batch.color !== "-" ? batch.color : "",
                    batch.size && batch.size !== "-" ? batch.size : "",
                  ]
                    .filter(Boolean)
                    .join(" · ") || " "}
                </p>
                <p className="lbl-code">
                  {batch.code} · Masuk {shortLabelDate(batch.receivedAt)}
                </p>
              </div>
            </div>
          ))}
        </div>

        <Button
          variant="ghost"
          onClick={onClose}
          className="print:hidden self-end"
        >
          <X className="size-4" /> Tutup
        </Button>
      </DialogContent>
    </Dialog>
  );
}
