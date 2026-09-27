import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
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
  Plus,
  ScanLine,
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { formatRupiah, productLabel } from "@/lib/warehouse";

const REGION_ID = "warehouse-scanner-region";

type CartItem = {
  productId: Id<"products">;
  code: string;
  label: string;
  unit: string;
  stock: number;
  qty: number;
};

export default function Scan() {
  const [scanning, setScanning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [pendingCode, setPendingCode] = useState<string | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [lastOut, setLastOut] = useState<{
    items: number;
    qty: number;
    hpp: number;
  } | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const cartRef = useRef<CartItem[]>([]);
  cartRef.current = cart;

  const stockOut = useMutation(api.warehouse.stockOut);
  const foundProduct = useQuery(
    api.warehouse.getProductByCode,
    pendingCode ? { code: pendingCode } : "skip",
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

  const addCodeToCart = useCallback(
    (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) return;
      const existing = cartRef.current.find((i) => i.code === code);
      if (existing) {
        setCart((c) =>
          c.map((i) =>
            i.productId === existing.productId
              ? { ...i, qty: Math.min(i.stock, i.qty + 1) || i.qty + 1 }
              : i,
          ),
        );
        toast.info(`${code} sudah di keranjang — jumlah +1`);
        return;
      }
      setPendingCode(code);
    },
    [],
  );

  // Saat produk dari hasil scan selesai dimuat, masukkan ke keranjang.
  useEffect(() => {
    if (!pendingCode) return;
    if (foundProduct === undefined) return; // masih memuat
    if (foundProduct === null) {
      toast.error(`Kode "${pendingCode}" tidak ditemukan di katalog.`);
      setPendingCode(null);
      return;
    }
    const p = foundProduct;
    setCart((c) => {
      if (c.some((i) => i.productId === p._id)) return c;
      return [
        ...c,
        {
          productId: p._id,
          code: p.code,
          label: productLabel({ name: p.name, color: p.color, size: p.size }),
          unit: p.unit,
          stock: p.stock,
          qty: 1,
        },
      ];
    });
    setPendingCode(null);
  }, [pendingCode, foundProduct]);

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
          if (last.code === decoded && now - last.at < 2000) return;
          lastScanRef.current = { code: decoded, at: now };
          // QR berisi beberapa kode produk, dipisah baris/koma/titik-koma/spasi
          const codes = decoded
            .split(/[\n,;]+|\s{2,}/)
            .map((c) => c.trim())
            .filter(Boolean);
          if (codes.length > 1) {
            toast.success(`${codes.length} kode terbaca dari QR`);
            codes.forEach((c) => addCodeToCart(c));
          } else {
            addCodeToCart(decoded);
          }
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
    const raw = manualCode.trim();
    if (!raw) return;
    raw
      .split(/[\n,;]+/)
      .map((c) => c.trim())
      .filter(Boolean)
      .forEach((c) => addCodeToCart(c));
    setManualCode("");
  };

  const updateQty = (productId: Id<"products">, qty: number) => {
    setCart((c) =>
      c.map((i) =>
        i.productId === productId
          ? { ...i, qty: Math.max(1, Math.min(i.stock || 1, qty)) }
          : i,
      ),
    );
  };

  const removeItem = (productId: Id<"products">) => {
    setCart((c) => c.filter((i) => i.productId !== productId));
  };

  const handleConfirmAll = async () => {
    if (cart.length === 0) return;
    setConfirming(true);
    try {
      let totalHpp = 0;
      let totalQty = 0;
      for (const item of cart) {
        const res = await stockOut({
          productId: item.productId,
          quantity: item.qty,
          source: "scan",
        });
        totalHpp += res.totalHpp;
        totalQty += item.qty;
      }
      setLastOut({ items: cart.length, qty: totalQty, hpp: totalHpp });
      setCart([]);
      toast.success(
        `${cart.length} produk (${totalQty} unit) tercatat keluar · HPP ${formatRupiah(totalHpp)}`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyimpan transaksi.",
      );
    } finally {
      setConfirming(false);
    }
  };

  const totalQty = cart.reduce((s, i) => s + i.qty, 0);
  const outOfStockItems = cart.filter((i) => i.stock <= 0);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Scan Barang Keluar
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Pindai beberapa produk sekaligus — cocok untuk pesanan lebih dari
          satu varian. QR berisi banyak kode juga didukung.
        </p>
        {today && (
          <p className="mt-2 text-xs font-medium text-muted-foreground">
            Keluar hari ini:{" "}
            <span className="font-bold text-foreground">{today.outQty}</span>{" "}
            unit · {today.outCount} transaksi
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
              <p className="max-w-xs text-xs text-white/60">
                Setiap scan langsung masuk keranjang — QR multi-produk
                dipisah baris, koma, atau titik-koma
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
              placeholder="…atau ketik beberapa kode (mis. AZN-001, AZN-002)"
              className="h-10"
            />
            <Button type="submit" variant="secondary" className="gap-1.5">
              <Keyboard className="size-4" />
              <span className="hidden sm:inline">Tambah</span>
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Success card */}
      {lastOut && (
        <Card className="rounded-2xl border-emerald-500/30 bg-emerald-500/5 card-soft">
          <CardContent className="flex items-start gap-3 p-4">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div className="flex-1">
              <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                {lastOut.items} produk · {lastOut.qty} unit tercatat keluar
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Total HPP FIFO {formatRupiah(lastOut.hpp)} · terinput ke rekap
                hari ini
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

      {/* Cart */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
            <ShoppingCart className="size-4.5 text-primary" />
            Keranjang Keluar
            {cart.length > 0 && (
              <Badge className="bg-primary/10 text-primary hover:bg-primary/10">
                {cart.length} produk · {totalQty} unit
              </Badge>
            )}
          </h2>
          {cart.length > 0 && (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs text-muted-foreground"
              onClick={() => setCart([])}
            >
              Kosongkan
            </Button>
          )}
        </div>

        {cart.length === 0 ? (
          <Card className="rounded-2xl border-dashed border-border/70 card-soft">
            <CardContent className="flex flex-col items-center gap-2 p-8 text-center">
              <Layers className="size-6 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                Keranjang masih kosong. Scan atau ketik kode produk untuk
                mulai menambahkan.
              </p>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              {cart.map((item) => (
                <Card
                  key={item.productId}
                  className="rounded-2xl border-border/70 card-soft"
                >
                  <CardContent className="flex flex-wrap items-center gap-3 p-3.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {item.label}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        <span className="font-mono">{item.code}</span> · stok{" "}
                        {item.stock} {item.unit}
                        {item.qty > item.stock && (
                          <span className="ml-1 font-semibold text-destructive">
                            (melebihi stok!)
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="icon"
                        variant="outline"
                        className="size-8"
                        aria-label="Kurangi"
                        onClick={() => updateQty(item.productId, item.qty - 1)}
                      >
                        −
                      </Button>
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={item.qty}
                        onChange={(e) =>
                          updateQty(item.productId, parseInt(e.target.value, 10) || 1)
                        }
                        className="h-8 w-16 text-center text-sm font-semibold"
                      />
                      <Button
                        size="icon"
                        variant="outline"
                        className="size-8"
                        aria-label="Tambah"
                        onClick={() => updateQty(item.productId, item.qty + 1)}
                      >
                        <Plus className="size-3.5" />
                      </Button>
                      <span className="w-10 text-xs text-muted-foreground">
                        {item.unit}
                      </span>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-8 text-muted-foreground"
                        aria-label="Hapus dari keranjang"
                        onClick={() => removeItem(item.productId)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>

            {outOfStockItems.length > 0 && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-destructive">
                <AlertTriangle className="size-3.5" />
                {outOfStockItems.length} produk stoknya habis — hapus dari
                keranjang atau kurangi jumlahnya.
              </p>
            )}

            <Button
              className="mt-4 h-12 w-full gap-2 text-base font-semibold"
              onClick={handleConfirmAll}
              disabled={
                confirming ||
                cart.length === 0 ||
                cart.some((i) => i.qty > i.stock || i.stock <= 0)
              }
            >
              {confirming ? (
                <>
                  <Loader2 className="size-5 animate-spin" />
                  Menyimpan…
                </>
              ) : (
                <>
                  <CheckCircle2 className="size-5" />
                  Konfirmasi Semua ({cart.length} produk · {totalQty} unit)
                </>
              )}
            </Button>
          </>
        )}
      </div>

      {/* Produk tidak ditemukan (dari pending) ditangani via toast */}
      {scanning && (
        <Button
          variant="outline"
          onClick={() => void stopScanner()}
          className="gap-2"
        >
          <X className="size-4" />
          Hentikan Kamera
        </Button>
      )}
      {!scanning && cart.length === 0 && (
        <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
          <PackageX className="size-3.5" />
          Kode yang tidak terdaftar akan ditolak dengan pesan — pastikan produk
          sudah dibuat di Pengaturan → Katalog.
        </p>
      )}
    </div>
  );
}
