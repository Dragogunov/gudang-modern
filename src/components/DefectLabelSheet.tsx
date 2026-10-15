import { useEffect, useMemo, useState } from "react";
import type { Id } from "@/convex/_generated/dataModel";
import { api } from "@/convex/_generated/api";
import { Printer, Save, X } from "lucide-react";
import { toast } from "sonner";
import { useMutation } from "convex/react";
import { defectLabelPayload, makeBatchQrDataUrl, shortLabelDate } from "@/lib/warehouse";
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
/* Stiker QR khusus batch barang DEFECT                                */
/* Isi QR: `DEF:KODE|YYYY-MM-DD` — saat discan, halaman Scan langsung  */
/* membuka alur keluar stok defect. Keterangan defect tampil di stiker */
/* dan bisa diedit di sini lalu disimpan ke batch.                     */
/* ------------------------------------------------------------------ */

export type DefectLabelData = {
  batchId: Id<"defectBatches">;
  code: string;
  name: string;
  color?: string;
  size?: string;
  unit: string;
  receivedAt: number;
  quantity: number;
  keterangan?: string;
  severity?: "minor" | "major";
  photoUrls?: string[];
};

const MAX_COPIES = 100;

export function DefectLabelSheet({
  batch,
  onClose,
}: {
  batch: DefectLabelData;
  onClose: () => void;
}) {
  const updateInfo = useMutation(api.warehouse.updateDefectBatchInfo);
  const [keterangan, setKeterangan] = useState(batch.keterangan ?? "");
  const [severity, setSeverity] = useState<"minor" | "major" | "">(
    batch.severity ?? "",
  );
  const [saving, setSaving] = useState(false);
  const [copies, setCopies] = useState(1);
  const [qr, setQr] = useState("");

  const payload = useMemo(
    () => defectLabelPayload(batch.code, batch.receivedAt),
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

  // Yang tercetak selalu nilai state terkini — tombol "Simpan ke Batch"
  // membuatnya permanen (ikut tampil di detail batch & halaman Scan).
  const effKeterangan = keterangan;
  const sev = severity;

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateInfo({
        batchId: batch.batchId,
        keterangan,
        ...(sev ? { severity: sev } : { clearSeverity: true }),
      });
      toast.success("Keterangan defect tersimpan.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  };

  const list = useMemo(
    () => Array.from({ length: Math.max(0, copies) }),
    [copies],
  );

  const handlePrint = () => {
    if (copies <= 0) return;
    window.print();
  };

  const defText = `DEFECT${sev ? ` — ${sev.toUpperCase()}` : ""}`;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl sm:max-w-2xl print-sheet-host">
        <DialogHeader className="print:hidden">
          <DialogTitle>Cetak Stiker QR Defect</DialogTitle>
        </DialogHeader>

        {/* Editor keterangan + severity — hasil ikut tercetak di stiker */}
        <div className="print:hidden grid gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
          <div className="grid gap-1.5">
            <Label htmlFor="dsw-note" className="text-xs">
              Keterangan defect (tampil di stiker)
            </Label>
            <Input
              id="dsw-note"
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
              placeholder="mis. jahitan lengan robek, kemasan penyok"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="dsw-sev" className="text-xs">
              Tingkat kerusakan
            </Label>
            <select
              id="dsw-sev"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as "minor" | "major" | "")}
              className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none sm:w-48"
            >
              <option value="">— tidak diset —</option>
              <option value="minor">Minor</option>
              <option value="major">Major</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={handleSave} disabled={saving} className="gap-1.5">
              {saving ? <Save className="size-3.5 animate-pulse" /> : <Save className="size-3.5" />}
              Simpan ke Batch
            </Button>
            <p className="text-[11px] text-muted-foreground">
              Simpan agar keterangan tercetak & tampil detail batch.
            </p>
          </div>
        </div>

        <div className="print:hidden flex flex-wrap items-end gap-3 rounded-xl border border-border/60 bg-card p-3">
          <div className="grid gap-1.5">
            <Label htmlFor="dsw-copies" className="text-xs">
              Jumlah stiker
            </Label>
            <Input
              id="dsw-copies"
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
          <div className="min-w-40 flex-1 text-xs text-muted-foreground">
            <p>
              Isi QR:{" "}
              <span className="font-mono font-semibold">{payload}</span>
            </p>
            <p className="mt-0.5">
              Discan di halaman Scan → langsung membuka alur{" "}
              <span className="font-medium text-foreground">keluar stok defect</span>.
            </p>
          </div>
          <Button onClick={handlePrint} className="gap-2" disabled={copies <= 0}>
            <Printer className="size-4" />
            Cetak {copies} Stiker
          </Button>
        </div>

        {/* Preview kecil di dialog */}
        {qr && (
          <div className="print:hidden flex items-start gap-3 rounded-xl border border-dashed border-border/60 p-3">
            <img src={qr} alt="QR defect" className="size-16 rounded bg-white p-1" />
            <div className="min-w-0 text-xs">
              <p className="text-sm font-bold">{batch.name}</p>
              <p className="font-mono text-muted-foreground">
                {batch.code} · Masuk {shortLabelDate(batch.receivedAt)} · {batch.quantity} {batch.unit}
              </p>
              <p className="mt-0.5 text-[10px] font-extrabold uppercase tracking-wide text-rose-600 dark:text-rose-400">
                {defText}
              </p>
              {effKeterangan && (
                <p className="text-[11px] text-muted-foreground">{effKeterangan}</p>
              )}
              {(batch.photoUrls?.length ?? 0) > 0 && (
                <div className="mt-1 flex gap-1">
                  {batch.photoUrls!.slice(0, 3).map((u) => (
                    <img
                      key={u}
                      src={u}
                      alt="Foto defect"
                      className="size-8 rounded border border-border/70 object-cover"
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Area stiker untuk dicetak — tampil hanya saat print */}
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
                  {batch.code} · Masuk {shortLabelDate(batch.receivedAt)} · {batch.quantity} {batch.unit}
                </p>
                <p className="lbl-def">{defText}</p>
                {effKeterangan && (
                  <p className="lbl-note">{effKeterangan}</p>
                )}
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
