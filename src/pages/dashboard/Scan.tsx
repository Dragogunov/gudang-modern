import { api } from "@/convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useMutation, useQuery } from "convex/react";
import { Html5Qrcode } from "html5-qrcode";
import {
  AlertTriangle,
  CheckCircle2,
  Keyboard,
  Layers,
  Loader2,
  PackageX,
  ScanLine,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { formatRupiah, productLabel } from "@/lib/warehouse";

const REGION_ID = "warehouse-scanner-region";

export default function Scan() {
  const [scanning, setScanning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [scannedCode, setScannedCode] = useState<string | null>(null);
  const [qty, setQty] = useState("1");
  const [platform, setPlatform] = useState("");
  const [expedition, setExpedition] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [lastOut, setLastOut] = useState<{
    label: string;
    qty: number;
    unit: string;
    hpp: number;
  } | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });

  const stockOut = useMutation(api.warehouse.stockOut);
  const product = useQuery(
    api.warehouse.getProductByCode,
    scannedCode ? { code: scannedCode } : "skip",
  );
  const today = useQuery(api.warehouse.todayRange, {});

  const stopScanner = useCallback(async () => {
    const s = scannerRef.current;
    scannerRef.current = null;
    if (s) {
      try {
        await s.stop();
        await s.clear();
      } catch {
        /* kamera mungkin sudah berhenti sendiri */
      }
    }
    setScanning(false);
    setStarting(false);
  }, []);

  useEffect(() => {
    return () => {
      const s = scannerRef.current;
      scannerRef.current = null;
      if (s) {
        void s.stop().catch(() => {});
      }
    };
  }, []);

  const startScanner = async () => {
    if (scanning || starting) return;
    setStarting(true);
    setLastOut(null);
    try {
      const scanner = new Html5Qrcode(REGION_ID, { verbose: false });
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 260, height: 170 } },
        (decoded) => {
          const now = Date.now();
          const last = lastScanRef.current;
          if (last.code === decoded && now - last.at < 2500) return;
          lastScanRef.current = { code: decoded, at: now };
          void stopScanner();
          setScannedCode(decoded);
          setQty("1");
          toast.success(`Barcode terbaca: ${decoded}`);
        },
        () => {
          /* frame tanpa barcode — abaikan */
        },
      );
      setScanning(true);
      setStarting(false);
    } catch (err) {
      console.error("Scanner error:", err);
      scannerRef.current = null;
      setScanning(false);
      setStarting(false);
      toast.error(
        "Tidak bisa membuka kamera. Berikan izin kamera dan coba lagi.",
      );
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = manualCode.trim();
    if (!code) return;
    setLastOut(null);
    setScannedCode(code);
    setQty("1");
  };

  const closeResult = () => {
    setScannedCode(null);
    setQty("1");
    setPlatform("");
    setExpedition("");
  };

  const platformSettings = useQuery(api.settings.getAppSettings, {});
  const PLATFORMS = platformSettings?.platforms ?? [];
  const EXPEDITIONS = platformSettings?.expeditions ?? [];

  const handleConfirm = async () => {
    if (!product) return;
    const n = parseInt(qty, 10);
    if (!Number.isFinite(n) || n <= 0) {
      toast.error("Jumlah harus lebih dari 0.");
      return;
    }
    if (n > product.stock) {
      toast.error(`Stok tidak cukup. Sisa: ${product.stock} ${product.unit}.`);
      return;
    }
    setConfirming(true);
    try {
      const res = await stockOut({
        productId: product._id,
        quantity: n,
        source: "scan",
        platform: platform || undefined,
        expedition: expedition || undefined,
      });
      setLastOut({
        label: productLabel({
          name: product.name,
          color: product.color,
          size: product.size,
        }),
        qty: n,
        unit: product.unit,
        hpp: res.totalHpp,
      });
      closeResult();
      toast.success(
        `${n} ${product.unit} dicatat keluar (FIFO) · HPP ${formatRupiah(res.totalHpp)}`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyimpan transaksi.",
      );
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Scan Barang Keluar
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Arahkan kamera ke barcode/QR produk — FIFO dipilih otomatis.
        </p>
        {today && (
          <p className="mt-2 text-xs font-medium text-muted-foreground">
            Keluar hari ini:{" "}
            <span className="font-bold text-foreground">{today.outQty}</span>{" "}
            unit
          </p>
        )}
      </div>

      {/* Camera area */}
      <Card className="overflow-hidden rounded-2xl border-border/70 card-soft">
        <div className="relative min-h-56 bg-zinc-900">
          <div
            id={REGION_ID}
            className="mx-auto w-full [&_video]:w-full [&_video]:rounded-none [&_img]:w-full"
          />
          {!scanning && !starting && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-8 text-center">
              <div className="flex size-14 items-center justify-center rounded-2xl bg-white/10 text-white">
                <ScanLine className="size-7" />
              </div>
              <p className="text-sm font-medium text-white/90">
                Kamera belum aktif
              </p>
              <Button
                onClick={startScanner}
                className="mt-1 gap-2 bg-white text-zinc-900 hover:bg-white/90"
              >
                <ScanLine className="size-4" />
                Mulai Scan
              </Button>
              <p className="text-xs text-white/60">
                Butuh izin kamera · cocok untuk barcode &amp; QR
              </p>
            </div>
          )}
          {starting && (
            <div className="absolute inset-0 flex items-center justify-center bg-zinc-900/70">
              <Loader2 className="size-6 animate-spin text-white" />
            </div>
          )}
        </div>
        <CardContent className="p-4">
          <form onSubmit={handleManualSubmit} className="flex gap-2">
            <Input
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="…atau ketik kode produk (mis. KBL-001)"
              className="h-10"
            />
            <Button type="submit" variant="secondary" className="gap-1.5">
              <Keyboard className="size-4" />
              <span className="hidden sm:inline">Cari</span>
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Success card after stock-out */}
      {lastOut && (
        <Card className="rounded-2xl border-emerald-500/30 bg-emerald-500/5 card-soft">
          <CardContent className="flex items-start gap-3 p-4">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div className="flex-1">
              <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                {lastOut.qty} {lastOut.unit} · {lastOut.label}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Terinput ke rekap hari ini · HPP FIFO{" "}
                {formatRupiah(lastOut.hpp)} · batch tertua dipakai dulu
              </p>
              <Button
                size="sm"
                variant="ghost"
                className="mt-1 h-7 px-2 text-xs text-muted-foreground"
                onClick={() => setLastOut(null)}
              >
                Tutup
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Product not found */}
      {scannedCode && product === null && (
        <Card className="rounded-2xl border-destructive/30 bg-destructive/5 card-soft">
          <CardContent className="flex items-start gap-3 p-4">
            <PackageX className="mt-0.5 size-5 shrink-0 text-destructive" />
            <div className="flex-1">
              <p className="text-sm font-semibold text-destructive">
                Produk tidak ditemukan
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Kode <span className="font-mono">{scannedCode}</span> belum
                terdaftar. Daftarkan dulu di menu Stok → Tambah Produk.
              </p>
              <div className="mt-3 flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    closeResult();
                    void startScanner();
                  }}
                >
                  Scan Lagi
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => closeResult()}
                >
                  Tutup
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Product found → qty + confirm */}
      {product && (
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className="bg-primary/10 text-primary hover:bg-primary/10">
                    {product.code}
                  </Badge>
                  <Badge variant="outline">FIFO</Badge>
                </div>
                <p className="mt-2 text-base font-semibold leading-snug">
                  {productLabel({
                    name: product.name,
                    color: product.color,
                    size: product.size,
                  })}
                </p>
                <p className="text-sm text-muted-foreground">
                  Stok: {product.stock} {product.unit}
                  {product.avgHpp > 0 &&
                    ` · HPP rata-rata ${formatRupiah(Math.round(product.avgHpp))}`}
                </p>
                {product.oldestBatchAt && (
                  <p className="text-xs text-muted-foreground">
                    Batch tertua masuk{" "}
                    {new Date(product.oldestBatchAt).toLocaleDateString("id-ID")}{" "}
                    — akan dipakai lebih dulu (FIFO).
                  </p>
                )}
              </div>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Tutup"
                onClick={closeResult}
              >
                <X className="size-4" />
              </Button>
            </div>

            <div className="mt-4 flex items-center gap-3 rounded-xl bg-muted/60 p-3">
              <Layers className="size-5 shrink-0 text-primary" />
              <div className="text-sm">
                <p className="font-medium">Alokasi FIFO otomatis</p>
                <p className="text-muted-foreground">
                  Diambil dari batch dengan tanggal masuk paling lama
                  {product.batchCount > 1
                    ? ` (${product.batchCount} batch aktif)`
                    : ""}
                  .
                </p>
              </div>
            </div>

            {/* Kanal & ekspedisi (opsional) */}
            <div className="mt-4 flex flex-col gap-2">
              <span className="text-sm font-medium">Kanal penjualan (opsional)</span>
              <div className="flex flex-wrap gap-1.5">
                {PLATFORMS.map((pl) => (
                  <button
                    key={pl}
                    type="button"
                    onClick={() =>
                      setPlatform((v) => (v === pl ? "" : pl))
                    }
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
              <span className="mt-1 text-sm font-medium">Ekspedisi (opsional)</span>
              <div className="flex flex-wrap gap-1.5">
                {EXPEDITIONS.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() =>
                      setExpedition((v) => (v === ex ? "" : ex))
                    }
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

            <div className="mt-4 flex items-center gap-3">
              <span className="w-16 text-sm font-medium">Jumlah</span>
              <div className="flex flex-1 items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Kurangi"
                  onClick={() =>
                    setQty((v) =>
                      String(Math.max(1, (parseInt(v, 10) || 1) - 1)),
                    )
                  }
                >
                  −
                </Button>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="text-center font-semibold"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Tambah"
                  onClick={() =>
                    setQty((v) => String((parseInt(v, 10) || 0) + 1))
                  }
                >
                  +
                </Button>
              </div>
              <span className="w-10 text-sm text-muted-foreground">
                {product.unit}
              </span>
            </div>

            <Button
              className="mt-4 h-12 w-full gap-2 text-base font-semibold"
              onClick={handleConfirm}
              disabled={confirming || product.stock <= 0}
            >
              {confirming ? (
                <>
                  <Loader2 className="size-5 animate-spin" />
                  Menyimpan…
                </>
              ) : (
                <>
                  <CheckCircle2 className="size-5" />
                  Konfirmasi Barang Keluar
                </>
              )}
            </Button>
            {product.stock <= 0 && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-destructive">
                <AlertTriangle className="size-3.5" />
                Stok habis — tidak bisa mencatat barang keluar.
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
