import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMutation, useQuery } from "convex/react";
import { Html5Qrcode } from "html5-qrcode";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  CircleOff,
  Keyboard,
  Layers,
  Loader2,
  Maximize2,
  Megaphone,
  Minimize2,
  PackageSearch,
  PackageX,
  Plus,
  ScanLine,
  ShoppingCart,
  Store,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { parseResiInfo, isProbablyResiToken } from "@/lib/resi";
import { formatRupiah, formatRupiahShort, localDateKey, productLabel } from "@/lib/warehouse";

const REGION_ID = "warehouse-scanner-region";

// AudioContext dipakai ulang antar scan (iOS/Android butuh resume setelah
// lock screen; membuat baru tiap beep juga boros).
let scanAudioCtx: AudioContext | null = null;

/**
 * Bunyi "beep" pendek saat QR/barcode berhasil terbaca, memakai Web Audio API
 * (tanpa file audio, langsung tertiup speaker device). Diabaikan bila browser
 * tidak mendukung atau belum ada interaksi pengguna.
 */
function playScanBeep() {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return;
    if (!scanAudioCtx) scanAudioCtx = new Ctx();
    const ctx = scanAudioCtx;
    if (ctx.state === "suspended") void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1318, ctx.currentTime + 0.09);
    // Envelope cepat: naik lalu meluruh, supaya terdengar seperti beep scanner.
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
  } catch {
    /* audio tidak tersedia — scan tetap berjalan tanpa suara */
  }
}

/**
 * Parse satu baris hasil scan menjadi kode + qty opsional.
 * Format yang didukung:
 *   AZN-001|2026-10-11   (label batch barang masuk — kode|tanggal)
 *   AZN-001 x3   ·  AZN-001 *3  ·  AZN-001 :3  ·  AZN-001 ×3
 *   AZN-001 3    (dua token, token kedua angka)
 *   AZN-001      (tanpa qty → default 1)
 */
export function parseScanEntry(
  raw: string,
): { code: string; qty?: number; labelDate?: string } {
  const line = raw.trim();
  // 0) Label batch barang masuk: "KODE|2026-10-11" (opsional " x3" di belakang).
  const m0 = line.match(/^(.{1,64}?)\|(\d{4}-\d{2}-\d{2})(?:\s+[*x×:]\s*(\d+))?$/i);
  if (m0 && m0[1].trim()) {
    return {
      code: m0[1].trim(),
      ...(m0[3] ? { qty: parseInt(m0[3], 10) } : {}),
      labelDate: m0[2],
    };
  }
  // 1) Separator dengan spasi di depan: "KODE x3", "KODE *3", dst.
  const m1 = line.match(/^(.+?)\s+[*x×:]\s*(\d+)$/i);
  if (m1 && m1[1].trim()) {
    return { code: m1[1].trim(), qty: parseInt(m1[2], 10) };
  }
  // 2) Separator kuat tanpa spasi (bukan huruf x, agar kode spt "BOX2" aman).
  const m2 = line.match(/^(.+?)[*×:](\d+)$/);
  if (m2 && m2[1].trim()) {
    return { code: m2[1].trim(), qty: parseInt(m2[2], 10) };
  }
  // 3) Dua token: "KODE 3".
  const parts = line.split(/\s+/);
  if (parts.length === 2 && /^\d+$/.test(parts[1])) {
    return { code: parts[0], qty: parseInt(parts[1], 10) };
  }
  return { code: line };
}

/**
 * Kenali baris "Label: Nilai" / "Label = Nilai" / "Label - Nilai" untuk
 * Platform & Ekspedisi pada QR resi baru. Label boleh dipisah spasi.
 */
function parseLabelValue(
  line: string,
): { label: string; value: string } | null {
  const m = line.match(/^([A-Za-z][A-Za-z /_-]{1,31}?)\s*[:=\-]\s*(.+)$/);
  if (!m) return null;
  return { label: m[1].trim().toLowerCase(), value: m[2].trim() };
}

function labelKind(label: string): "platform" | "expedition" | null {
  if (
    /^(platform|kanal|channel|marketplace|sales\s*channel|saluran)/.test(label)
  ) {
    return "platform";
  }
  if (
    /^(ekspedisi|expedition|kurir|courier|pengiriman|shipping|jasa\s*kirim)/.test(
      label,
    )
  ) {
    return "expedition";
  }
  return null;
}

/**
 * Parse isi QR/barcode utuh (bisa multi-baris) menjadi daftar entri
 * {kode, qty} + info Platform & Ekspedisi bila ada di QR resi.
 * Baris angka saja menjadi qty untuk kode di atasnya:
 *   AZN-001
 *   3
 *   AZN-002 x2
 * Format resi baru (fleksibel — huruf besar/kecil & pemisah longgar):
 *   Platform: Shopee        ·  Ekspedisi = JNE
 *   Kanal - TikTok Shop     ·  Kurir: SiCepat
 *   Platform: Shopee | Ekspedisi: JNE | AZN-001 x3   (satu baris)
 */
/**
 * Payload stiker QR khusus produk DEFECT: "DEF:KODE|2026-10-11".
 * Mengembalikan null bila bukan payload defect (alur normal terus jalan).
 */
export function parseDefectPayload(
  decoded: string,
): { code: string; labelDate?: string } | null {
  const t = decoded.trim();
  const m = /^DEF:?([^|\n]+)\|?(\d{4}-\d{2}-\d{2})?$/i.exec(t);
  if (!m) return null;
  const code = m[1].trim().toUpperCase();
  if (!code) return null;
  return {
    code,
    ...(m[2] ? { labelDate: m[2] } : {}),
  };
}

export function parseScanPayload(decoded: string): {
  entries: Array<{ code: string; qty?: number; labelDate?: string }>;
  platform?: string;
  expedition?: string;
} {
  const lines = decoded
    .split(/[\n,;]+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const entries: Array<{ code: string; qty?: number; labelDate?: string }> = [];
  let platform: string | undefined;
  let expedition: string | undefined;

  for (const line of lines) {
    // Satu baris berisi beberapa bagian: "Platform: X | Ekspedisi: Y | KODE x3"
    if (line.includes("|")) {
      const parts = line.split("|").map((p) => p.trim()).filter(Boolean);
      const anyLabel = parts.some((p) => {
        const lv = parseLabelValue(p);
        return lv !== null && labelKind(lv.label) !== null;
      });
      if (anyLabel) {
        for (const p of parts) {
          const lv = parseLabelValue(p);
          if (!lv) continue;
          const kind = labelKind(lv.label);
          if (kind === "platform" && !platform) platform = lv.value;
          else if (kind === "expedition" && !expedition) expedition = lv.value;
        }
        continue;
      }
    }
    const lv = parseLabelValue(line);
    if (lv) {
      const kind = labelKind(lv.label);
      if (kind === "platform" && !platform) {
        platform = lv.value;
        continue;
      }
      if (kind === "expedition" && !expedition) {
        expedition = lv.value;
        continue;
      }
    }
    if (/^\d+$/.test(line) && entries.length > 0) {
      const last = entries[entries.length - 1];
      if (last.qty === undefined) last.qty = parseInt(line, 10);
      continue;
    }
    entries.push(parseScanEntry(line));
  }
  return { entries, platform, expedition };
}

type CartItem = {
  productId: Id<"products">;
  code: string;
  label: string;
  unit: string;
  stock: number;
  qty: number;
  /** Tanggal masuk dari label batch ("2026-10-11") — bila ada, hasil scan label. */
  labelDate?: string;
  /** Sumber batch hasil query (unalk mengikuti labelDate). */
  batchIds?: Id<"stockBatches">[];
};

export default function Scan() {
  const [scanning, setScanning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [manualCode, setManualCode] = useState("");
  // Antrean entri hasil scan (kode + qty) yang belum ada di keranjang —
  // diproses satu per satu supaya multi-kode baru dalam satu QR semuanya
  // benar-benar masuk keranjang.
  const [pendingQueue, setPendingQueue] = useState<
    Array<{ code: string; qty: number; labelDate?: string }>
  >([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  // Platform & ekspedisi transaksi keluar ini — bisa terisi otomatis dari
  // QR resi baru ("Platform: Shopee", "Ekspedisi: JNE") dan tetap bisa
  // diganti manual lewat selector di keranjang.
  const [platform, setPlatform] = useState("");
  const [expedition, setExpedition] = useState("");
  // Resi pesanan aktif (dari scan resi atau manual) + tanggal order dari
  // resi — sumber metrik waktu pemrosesan & SLA di Analitik.
  const [resiRef, setResiRef] = useState("");
  const [resiOrder, setResiOrder] = useState("");
  // Kebutuhan barang keluar: "sale" (penjualan normal, default) atau
  // kebutuhan khusus non-penjualan — tetap mengurangi stok tetapi
  // direkap terpisah di Laporan Tren → Kebutuhan Khusus.
  const [outCategory, setOutCategory] = useState<
    "sale" | "kol" | "sample" | "konten" | "lainnya"
  >("sale");
  const [confirming, setConfirming] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [lastOut, setLastOut] = useState<{
    items: number;
    qty: number;
    hpp: number;
  } | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  // Antrean QR khusus DEFECT — alur keluar stok defect terpisah dari
  // keranjang barang normal.
  const [defectQueue, setDefectQueue] = useState<
    Array<{ key: string; code: string; labelDate?: string; qty: number }>
  >([]);

  const stockOut = useMutation(api.warehouse.stockOut);
  const head = pendingQueue[0];
  const foundProduct = useQuery(
    api.warehouse.getProductByCode,
    head ? { code: head.code } : "skip",
  );
  const today = useQuery(api.warehouse.todayRange, {});
  const appSettings = useQuery(api.settings.getAppSettings, {});
  const PLATFORMS = appSettings?.platforms ?? [];
  const EXPEDITIONS = appSettings?.expeditions ?? [];

  const chipCls = (active: boolean) =>
    "rounded-full border px-3 py-1 text-xs font-medium transition-colors " +
    (active
      ? "border-primary bg-primary text-primary-foreground"
      : "border-border bg-card text-muted-foreground hover:text-foreground");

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

  // Mode layar penuh bisa ditutup dengan tombol Esc.
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  const addEntryToCart = useCallback(
    (entry: { code: string; qty?: number; labelDate?: string }) => {
      const code = entry.code.trim();
      if (!code) return;
      const add = entry.qty && entry.qty > 0 ? entry.qty : 1;
      setPendingQueue((q) => [
        ...q,
        {
          code,
          qty: add,
          ...(entry.labelDate ? { labelDate: entry.labelDate } : {}),
        },
      ]);
    },
    [],
  );

  // Proses antrean scan: cari produk dari kode di kepala antrean, lalu
  // tambahkan/merge ke keranjang beserta qty dari QR (jika ada).
  useEffect(() => {
    const head = pendingQueue[0];
    if (!head) return;
    if (foundProduct === undefined) return; // masih memuat
    // Query masih menampilkan hasil kode sebelumnya — tunggu dulu.
    if (foundProduct && foundProduct.code !== head.code) return;
    const dropHead = () => setPendingQueue((q) => q.slice(1));

    if (foundProduct === null) {
      // Token menyerupai no. resi → simpan sebagai resi pesanan aktif,
      // jangan keluarkan galat "kode tidak ditemukan".
      if (isProbablyResiToken(head.code)) {
        const info = parseResiInfo(head.code);
        if (!resiRef) setResiRef(head.code);
        if (info?.orderAt && !resiOrder) setResiOrder(localDateKey(info.orderAt));
        toast.message("Resi terpasang", {
          description: `No. ${head.code} — berlaku untuk transaksi berikutnya.`,
        });
        dropHead();
        return;
      }
      toast.error(`Kode "${head.code}" tidak ditemukan di katalog.`);
      dropHead();
      return;
    }
    const p = foundProduct;
    const qty = head.qty;
    if (p.stock > 0 && qty > p.stock) {
      toast.warning(
        `${p.code}: jumlah di QR (${qty}) melebihi stok (sisa ${p.stock}) — sesuaikan di keranjang.`,
      );
    }
    setCart((c) => {
      // Kunci kerangka per produk + tanggal label: label tanggal beda tampil
      // sebagai baris terpisah supaya sumber batch tidak tercampur.
      const idx = c.findIndex(
        (i) =>
          i.productId === p._id &&
          (i.labelDate ?? "") === (head.labelDate ?? ""),
      );
      // Cari batch sumber bila hasil scan label (kode|tanggal masuk).
      let batchIds: Id<"stockBatches">[] | undefined;
      if (head.labelDate && p.openBatches) {
        batchIds = p.openBatches
          .filter(
            (b) => localDateKey(b.receivedAt) === head.labelDate,
          )
          .map((b) => b._id);
      }
      if (idx >= 0) {
        // Baris sama sudah ada → tambahkan qty, hormati batas stok.
        const cur = c[idx];
        const merged =
          p.stock > 0
            ? Math.min(cur.qty + qty, p.stock)
            : cur.qty + qty;
        const next = [...c];
        next[idx] = {
          ...cur,
          qty: merged,
          ...(batchIds ? { batchIds } : {}),
        };
        return next;
      }
      return [
        ...c,
        {
          productId: p._id,
          code: p.code,
          label: productLabel({ name: p.name, color: p.color, size: p.size }),
          unit: p.unit,
          stock: p.stock,
          qty,
          ...(head.labelDate ? { labelDate: head.labelDate } : {}),
          ...(batchIds ? { batchIds } : {}),
        },
      ];
    });
    dropHead();
  }, [pendingQueue, foundProduct]);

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
          playScanBeep();

          // QR khusus DEFECT → masuk antrean keluar stok defect (bukan
          // keranjang barang normal).
          const defect = parseDefectPayload(decoded);
          if (defect) {
            setDefectQueue((q) => {
              const key = `${defect.code}|${defect.labelDate ?? ""}`;
              const idx = q.findIndex((x) => x.key === key);
              if (idx >= 0) {
                const next = [...q];
                next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
                return next;
              }
              return [
                ...q,
                {
                  key,
                  code: defect.code,
                  ...(defect.labelDate ? { labelDate: defect.labelDate } : {}),
                  qty: 1,
                },
              ];
            });
            toast.success("QR defect terbaca — siap keluar dari stok defect.");
            return;
          }
          // QR berisi beberapa kode produk (disertai qty) plus info
          // Platform & Ekspedisi dari resi baru, dipisah baris/koma/
          // titik-koma. Contoh: "Platform: Shopee\nEkspedisi: JNE\nAZN-001 x3".
          const { entries, platform: qrPlatform, expedition: qrExpedition } =
            parseScanPayload(decoded);
          // Info resi dari payload (QR marketplace: tanggal order, no. resi)
          const resiInfo = parseResiInfo(decoded);
          if (resiInfo) {
            if (resiInfo.reference && !resiRef) setResiRef(resiInfo.reference);
            if (resiInfo.orderAt && !resiOrder) {
              setResiOrder(localDateKey(resiInfo.orderAt));
            }
            if (entries.length === 0) {
              if (resiInfo.platform && !qrPlatform) setPlatform(resiInfo.platform);
              if (resiInfo.expedition && !qrExpedition)
                setExpedition(resiInfo.expedition);
              toast.message("Resi terpasang", {
                description: [
                  `No. ${resiInfo.reference}`,
                  resiInfo.orderAt
                    ? `Order: ${localDateKey(resiInfo.orderAt)}`
                    : undefined,
                  resiInfo.platform,
                  resiInfo.expedition,
                  "Keranjang tidak berubah",
                ]
                  .filter(Boolean)
                  .join(" · "),
              });
            }
          } else if (qrPlatform || qrExpedition) {
            // QR berisi platform/ekspedisi saja (tanpa no. resi/produk).
            if (qrPlatform) setPlatform(qrPlatform);
            if (qrExpedition) setExpedition(qrExpedition);
            if (qrPlatform || qrExpedition) {
              toast.message("Platform & ekspedisi terisi dari QR", {
                description: [qrPlatform, qrExpedition].filter(Boolean).join(" · "),
              });
            }
          }
          if (entries.length > 1) {
            const withQty = entries.filter((e) => e.qty !== undefined).length;
            toast.success(
              withQty > 0
                ? `${entries.length} kode terbaca dari QR (${withQty} disertai jumlah)`
                : `${entries.length} kode terbaca dari QR`,
            );
          }
          entries.forEach((e) => addEntryToCart(e));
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
    // Ketik payload defect manual juga didukung.
    const defectManual = parseDefectPayload(raw);
    if (defectManual) {
      setDefectQueue((q) => {
        const key = `${defectManual.code}|${defectManual.labelDate ?? ""}`;
        const idx = q.findIndex((x) => x.key === key);
        if (idx >= 0) {
          const next = [...q];
          next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
          return next;
        }
        return [
          ...q,
          {
            key,
            code: defectManual.code,
            ...(defectManual.labelDate
              ? { labelDate: defectManual.labelDate }
              : {}),
            qty: 1,
          },
        ];
      });
      setManualCode("");
      return;
    }
    const { entries, platform: qrPlatform, expedition: qrExpedition } =
      parseScanPayload(raw);
    const resiInfo = parseResiInfo(raw);
    if (resiInfo) {
      if (resiInfo.reference && !resiRef) setResiRef(resiInfo.reference);
      if (resiInfo.orderAt && !resiOrder) setResiOrder(localDateKey(resiInfo.orderAt));
      if (entries.length === 0) {
        if (resiInfo.platform && !qrPlatform) setPlatform(resiInfo.platform);
        if (resiInfo.expedition && !qrExpedition) setExpedition(resiInfo.expedition);
        toast.message("Resi terpasang", {
          description: [
            `No. ${resiInfo.reference}`,
            resiInfo.orderAt ? `Order: ${localDateKey(resiInfo.orderAt)}` : undefined,
            resiInfo.platform,
            resiInfo.expedition,
          ]
            .filter(Boolean)
            .join(" · "),
        });
        setManualCode("");
        return;
      }
    }
    if (qrPlatform) setPlatform(qrPlatform);
    if (qrExpedition) setExpedition(qrExpedition);
    entries.forEach((e) => addEntryToCart(e));
    setManualCode("");
  };

  const updateQty = (
    productId: Id<"products">,
    qty: number,
    labelDate?: string,
  ) => {
    setCart((c) =>
      c.map((i) =>
        i.productId === productId && (i.labelDate ?? "") === (labelDate ?? "")
          ? { ...i, qty: Math.max(1, Math.min(i.stock || 1, qty)) }
          : i,
      ),
    );
  };

  const removeItem = (productId: Id<"products">, labelDate?: string) => {
    setCart((c) =>
      c.filter(
        (i) =>
          !(
            i.productId === productId &&
            (i.labelDate ?? "") === (labelDate ?? "")
          ),
      ),
    );
  };

  const handleConfirmAll = async () => {
    if (cart.length === 0) return;
    setConfirming(true);
    try {
      let totalHpp = 0;
      let totalQty = 0;
      let viaLabel = 0;
      for (const item of cart) {
        const res = await stockOut({
          productId: item.productId,
          quantity: item.qty,
          ...(item.batchIds && item.batchIds.length > 0
            ? { fromBatchIds: item.batchIds }
            : {}),
          source: "scan",
          platform:
            outCategory === "sale" ? platform || undefined : undefined,
          expedition:
            outCategory === "sale" ? expedition || undefined : undefined,
          outCategory: outCategory === "sale" ? undefined : outCategory,
          // No. resi & tanggal order aktif (resi/Plugo/manual) → metrik SLA.
          ...(resiRef.trim() ? { reference: resiRef.trim() } : {}),
          ...(resiOrder
            ? { orderAt: new Date(`${resiOrder}T00:00:00+07:00`).getTime() }
            : {}),
        });
        totalHpp += res.totalHpp;
        totalQty += item.qty;
        if (item.batchIds && item.batchIds.length > 0) viaLabel++;
      }
      setLastOut({ items: cart.length, qty: totalQty, hpp: totalHpp });
      setCart([]);
      // Resi habis terpakai pada transaksi ini → bersihkan untuk pesanan baru.
      setResiRef("");
      setResiOrder("");
      toast.success(
        `${cart.length} produk (${totalQty} unit) tercatat keluar · HPP ${formatRupiah(totalHpp)}` +
          (viaLabel > 0 ? ` · ${viaLabel} dari label batch` : ""),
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
          satu varian. QR berisi banyak kode, jumlah (qty), serta Platform
          & Ekspedisi dari resi baru juga didukung.
        </p>
        {today && (
          <p className="mt-2 text-xs font-medium text-muted-foreground">
            Keluar hari ini:{" "}
            <span className="font-bold text-foreground">{today.outQty}</span>{" "}
            unit · {today.outCount} transaksi
          </p>
        )}
      </div>

      {/* Camera area — bisa diperbesar layar penuh */}
      <Card
        className={
          expanded
            ? "fixed inset-0 z-50 flex flex-col rounded-none border-0 bg-zinc-950"
            : "overflow-hidden rounded-2xl border-border/70 card-soft"
        }
      >
        {expanded && (
          <div
            key="scan-header"
            className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
          >
            <p className="flex items-center gap-2 text-sm font-semibold text-white">
              <ScanLine className="size-4" />
              Scan Barang Keluar — Layar Penuh
              {cart.length > 0 && (
                <Badge className="bg-primary/90 text-primary-foreground">
                  {cart.length} produk · {totalQty} unit
                </Badge>
              )}
            </p>
            <div className="flex gap-2">
              {scanning && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void stopScanner()}
                  className="gap-1.5 border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
                >
                  <X className="size-4" />
                  Hentikan Kamera
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => setExpanded(false)}
                className="gap-1.5 border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
              >
                <Minimize2 className="size-4" />
                Perkecil
              </Button>
            </div>
          </div>
        )}
        <div
          className={
            expanded
              ? "relative min-h-0 flex-1 bg-zinc-900"
              : "relative min-h-56 bg-zinc-900"
          }
        >
          {/* key stabil: region kamera tidak boleh di-unmount saat toggle
              layar penuh, supaya stream video tetap jalan. */}
          <div
            key={REGION_ID}
            id={REGION_ID}
            className={
              expanded
                ? "mx-auto h-full w-full [&_img]:h-full [&_img]:w-full [&_video]:h-full [&_video]:object-cover [&_video]:rounded-none"
                : "mx-auto w-full [&_video]:w-full [&_video]:rounded-none [&_img]:w-full"
            }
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
                Setiap scan langsung masuk keranjang — multi-produk dipisah
                baris/koma, qty ditulis setelah kode (mis. AZN-001 x3)
              </p>
              {!expanded && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setExpanded(true)}
                  className="gap-1.5 text-white/60 hover:bg-white/10 hover:text-white"
                >
                  <Maximize2 className="size-3.5" />
                  Mode layar penuh
                </Button>
              )}
            </div>
          )}
          {starting && (
            <div className="absolute inset-0 flex items-center justify-center bg-zinc-900/70">
              <Loader2 className="size-6 animate-spin text-white" />
            </div>
          )}
          {scanning && !expanded && (
            <Button
              size="sm"
              onClick={() => setExpanded(true)}
              className="absolute right-3 top-3 gap-1.5 bg-black/60 text-white shadow-lg hover:bg-black/80"
            >
              <Maximize2 className="size-4" />
              Perbesar
            </Button>
          )}
        </div>
        <CardContent className={expanded ? "border-t border-white/10 bg-zinc-950 p-4" : "p-4"}>
          <form onSubmit={handleManualSubmit} className="flex gap-2">
            <Input
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="…atau ketik: AZN-001 x3, AZN-002"
              className="h-10"
            />
            <Button type="submit" variant="secondary" className="gap-1.5">
              <Keyboard className="size-4" />
              <span className="hidden sm:inline">Tambah</span>
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Antrean keluar stok defect dari QR khusus */}
      {defectQueue.length > 0 && (
        <DefectScanQueue
          items={defectQueue}
          onDone={(key) =>
            setDefectQueue((q) => q.filter((x) => x.key !== key))
          }
          onRemove={(key) =>
            setDefectQueue((q) => q.filter((x) => x.key !== key))
          }
        />
      )}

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
                  key={`${item.productId}-${item.labelDate ?? ""}`}
                  className="rounded-2xl border-border/70 card-soft"
                >
                  <CardContent className="flex flex-wrap items-center gap-3 p-3.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {item.label}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        <span className="font-mono">{item.code}</span> ·{" "}
                        {item.labelDate ? (
                          <span className="font-medium text-primary">
                            batch {item.labelDate}
                          </span>
                        ) : (
                          <span>FIFO</span>
                        )}{" "}
                        · stok {item.stock} {item.unit}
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
                        onClick={() =>
                          updateQty(item.productId, item.qty - 1, item.labelDate)
                        }
                      >
                        −
                      </Button>
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={item.qty}
                        onChange={(e) =>
                          updateQty(
                            item.productId,
                            parseInt(e.target.value, 10) || 1,
                            item.labelDate,
                          )
                        }
                        className="h-8 w-16 text-center text-sm font-semibold"
                      />
                      <Button
                        size="icon"
                        variant="outline"
                        className="size-8"
                        aria-label="Tambah"
                        onClick={() =>
                          updateQty(item.productId, item.qty + 1, item.labelDate)
                        }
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
                        onClick={() =>
                          removeItem(item.productId, item.labelDate)
                        }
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

            {/* Platform & Ekspedisi — prefill dari QR resi, bisa diubah */}
            <Card className="mt-3 rounded-2xl border-border/70 card-soft">
              <CardContent className="p-4">
                <p className="flex items-center gap-1.5 text-sm font-semibold">
                  <Store className="size-4 text-primary" />
                  Platform &amp; Ekspedisi
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Terisi otomatis dari QR resi (bila ada) dan berlaku untuk
                  semua item di keranjang — tetap bisa diganti manual.
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label className="text-xs font-medium">
                      Platform / kanal
                    </Label>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {PLATFORMS.map((pl) => (
                        <button
                          key={pl}
                          type="button"
                          onClick={() =>
                            setPlatform((v) => (v === pl ? "" : pl))
                          }
                          className={chipCls(platform === pl)}
                        >
                          {pl}
                        </button>
                      ))}
                      {platform && !PLATFORMS.includes(platform) && (
                        <button
                          type="button"
                          onClick={() => setPlatform("")}
                          className={chipCls(true)}
                          title="Klik untuk hapus"
                        >
                          {platform} (dari QR)
                          <X className="ml-0.5 inline size-3" />
                        </button>
                      )}
                      {PLATFORMS.length === 0 && !platform && (
                        <span className="text-xs text-muted-foreground">
                          Atur daftar di Pengaturan → Kanal.
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs font-medium">Ekspedisi</Label>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {EXPEDITIONS.map((ex) => (
                        <button
                          key={ex}
                          type="button"
                          onClick={() =>
                            setExpedition((v) => (v === ex ? "" : ex))
                          }
                          className={chipCls(expedition === ex)}
                        >
                          {ex}
                        </button>
                      ))}
                      {expedition && !EXPEDITIONS.includes(expedition) && (
                        <button
                          type="button"
                          onClick={() => setExpedition("")}
                          className={chipCls(true)}
                          title="Klik untuk hapus"
                        >
                          {expedition} (dari QR)
                          <X className="ml-0.5 inline size-3" />
                        </button>
                      )}
                      {EXPEDITIONS.length === 0 && !expedition && (
                        <span className="text-xs text-muted-foreground">
                          Atur daftar di Pengaturan → Kanal.
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Resi marketplace — no. resi & tanggal order */}
            <Card className="mt-3 rounded-2xl border-border/70 card-soft">
              <CardContent className="p-4">
                <p className="flex items-center gap-1.5 text-sm font-semibold">
                  <PackageSearch className="size-4 text-primary" />
                  Resi Pesanan (opsional)
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Scan barcode/QR resi Shopee, TikTok, Plugo, atau ekspedisi
                  — atau ketik no. resi &amp; tanggal order manual. Dipakai
                  untuk metrik waktu pemrosesan &amp; SLA di halaman
                  Analitik → Gudang.
                </p>
                <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
                  <Input
                    value={resiRef}
                    onChange={(e) => setResiRef(e.target.value)}
                    placeholder="No. resi / waybill (mis. SP1824431234)"
                    inputMode="text"
                    className="uppercase"
                  />
                  <div className="flex items-center gap-2">
                    <Label className="shrink-0 text-xs text-muted-foreground">
                      Tanggal order
                    </Label>
                    <Input
                      type="date"
                      value={resiOrder}
                      max={localDateKey(Date.now())}
                      onChange={(e) => setResiOrder(e.target.value)}
                      className="w-40"
                      aria-label="Tanggal order"
                    />
                  </div>
                </div>
                {(resiRef || resiOrder) && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="mt-2 h-7 px-2 text-xs text-muted-foreground"
                    onClick={() => {
                      setResiRef("");
                      setResiOrder("");
                    }}
                  >
                    <X className="size-3.5" /> Hapus resi
                  </Button>
                )}
              </CardContent>
            </Card>

            {/* Kebutuhan keluar — Penjualan (default) atau non-penjualan */}
            <Card className="mt-3 rounded-2xl border-border/70 card-soft">
              <CardContent className="p-4">
                <p className="flex items-center gap-1.5 text-sm font-semibold">
                  <Megaphone className="size-4 text-primary" />
                  Kebutuhan Barang Keluar
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Pilih kategori ini bila produk diambil BUKAN untuk dijual —
                  mis. untuk KOL, sample, atau konten. Stok tetap berkurang,
                  tetapi rekapannya dipisahkan dari barang terjual.
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(
                    [
                      ["sale", "Penjualan"],
                      ["kol", "KOL"],
                      ["sample", "Sample"],
                      ["konten", "Konten"],
                      ["lainnya", "Lainnya"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setOutCategory(value)}
                      className={chipCls(outCategory === value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {outCategory !== "sale" && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                    <AlertTriangle className="size-3.5" />
                    Mode kebutuhan khusus — {totalQty} unit akan direkap
                    terpisah (bukan penjualan).
                  </p>
                )}
              </CardContent>
            </Card>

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

/* =================================================================== */
/* Alur scan QR khusus DEFECT: keluar stok defect (FIFO defect)          */
/* =======================================================*/

type DefectQueueItem = {
  key: string;
  code: string;
  labelDate?: string;
  qty: number;
};

type DefectScanTarget =
  | { found: false }
  | {
      found: true;
      productId: Id<"products">;
      code: string;
      productName: string;
      unit: string;
      defectStock: number;
      defectSellingPrice?: number;
      batch: {
        batchId: Id<"defectBatches">;
        quantity: number;
        keterangan?: string;
        severity?: "minor" | "major";
        receivedAt: number;
        photoUrls: string[];
      } | null;
    };

function DefectScanQueue({
  items,
  onDone,
  onRemove,
}: {
  items: DefectQueueItem[];
  onDone: (key: string) => void;
  onRemove: (key: string) => void;
}) {
  return (
    <Card className="rounded-2xl border-rose-500/30 bg-rose-500/5 card-soft">
      <CardContent className="p-4">
        <div className="mb-3 flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400">
            <CircleOff className="size-4.5" />
          </div>
          <div>
            <p className="text-sm font-semibold">Keluar Stok Defect</p>
            <p className="text-[11px] text-muted-foreground">
              Dari stiker QR defect — konfirmasi per produk, FIFO defect
              otomatis.
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-3">
          {items.map((item) => (
            <DefectScanRow
              key={item.key}
              item={item}
              onDone={onDone}
              onRemove={onRemove}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function DefectScanRow({
  item,
  onDone,
  onRemove,
}: {
  item: DefectQueueItem;
  onDone: (key: string) => void;
  onRemove: (key: string) => void;
}) {
  const defectStockOut = useMutation(api.warehouse.defectStockOut);
  const target = useQuery(api.warehouse.getDefectScanTarget, {
    code: item.code,
    ...(item.labelDate ? { labelDate: item.labelDate } : {}),
  }) as DefectScanTarget | undefined;
  const [qty, setQty] = useState(item.qty);
  const [seenQty, setSeenQty] = useState(item.qty);
  const [saving, setSaving] = useState(false);

  // Scan ulang QR yang sama menambah qty di item antrean — sinkron ke
  // input jumlah ketika qty antrean berubah.
  if (item.qty !== seenQty) {
    setSeenQty(item.qty);
    setQty(item.qty);
  }

  const handleConfirm = async () => {
    if (target === undefined || target.found !== true) return;
    setSaving(true);
    try {
      const res = await defectStockOut({
        productId: target.productId,
        quantity: qty,
        note: `Scan QR defect${item.labelDate ? ` batch ${item.labelDate}` : ""}`,
      });
      toast.success(
        `${qty} ${target.unit} defect keluar · HPP ${formatRupiah(res.totalHpp)}` +
          (res.revenue > 0
            ? ` · omzet ${formatRupiahShort(res.revenue)}`
            : ""),
      );
      onDone(item.key);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  };

  if (target === undefined) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-card p-3">
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
        <p className="text-sm text-muted-foreground">
          Mencari {item.code} di katalog defect…
        </p>
      </div>
    );
  }

  if (target.found === false) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-card p-3">
        <PackageX className="size-5 text-amber-600 dark:text-amber-400" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            Kode <span className="font-mono">{item.code}</span> tidak ditemukan
            di katalog.
          </p>
        </div>
        <Button
          size="icon"
          variant="ghost"
          className="size-8 text-muted-foreground"
          aria-label="Hapus"
          onClick={() => onRemove(item.key)}
        >
          <X className="size-4" />
        </Button>
      </div>
    );
  }

  const tooMuch = qty > target.defectStock;
  return (
    <div className="rounded-xl border border-border/60 bg-card p-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{target.productName}</p>
          <p className="text-xs text-muted-foreground">
            <span className="font-mono">{target.code}</span> · stok defect{" "}
            <span className="font-semibold text-foreground">
              {target.defectStock} {target.unit}
            </span>
          </p>
          {item.labelDate && (
            <p className="text-[11px] text-muted-foreground">
              Batch tanggal label: {item.labelDate}
            </p>
          )}
        </div>
        <Button
          size="icon"
          variant="ghost"
          className="size-8 shrink-0 text-muted-foreground"
          aria-label="Hapus dari antrean"
          onClick={() => onRemove(item.key)}
        >
          <X className="size-4" />
        </Button>
      </div>

      {/* Keterangan & tingkat defect dari batch target */}
      {target.batch &&
        (target.batch.severity || target.batch.keterangan) && (
          <div className="mt-2 rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-xs">
            {target.batch.severity && (
              <span
                className={
                  "font-semibold uppercase " +
                  (target.batch.severity === "major"
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-amber-600 dark:text-amber-400")
                }
              >
                {target.batch.severity}
              </span>
            )}
            {target.batch.keterangan && (
              <span className="ml-1.5 text-foreground/80">
                {target.batch.keterangan}
              </span>
            )}
          </div>
        )}
      {target.batch && target.batch.photoUrls.length > 0 && (
        <div className="mt-2 flex gap-1.5">
          {target.batch.photoUrls.slice(0, 3).map((u) => (
            <img
              key={u}
              src={u}
              alt="Foto defect"
              className="size-12 rounded-md border border-border/70 object-cover"
            />
          ))}
        </div>
      )}

      <div className="mt-2.5 flex items-end gap-2">
        <div className="grid gap-1">
          <Label htmlFor={`dq-${item.key}`} className="text-[11px] text-muted-foreground">
            Jumlah keluar
          </Label>
          <Input
            id={`dq-${item.key}`}
            type="number"
            inputMode="numeric"
            min={1}
            max={target.defectStock}
            value={qty}
            onChange={(e) =>
              setQty(
                Math.max(1, Math.min(target.defectStock || 1, parseInt(e.target.value, 10) || 1)),
              )
            }
            className="h-9 w-24"
          />
        </div>
        <Button
          className="h-9 flex-1 gap-1.5"
          disabled={saving || tooMuch || target.defectStock <= 0}
          onClick={() => void handleConfirm()}
        >
          {saving && <Loader2 className="size-4 animate-spin" />}
          <ArrowUpRight className="size-4" />
          Keluar ({qty})
        </Button>
      </div>
      {target.defectStock <= 0 && (
        <p className="mt-1.5 text-[11px] text-muted-foreground">
          Stok defect kosong.
        </p>
      )}
      {target.defectSellingPrice === undefined && target.defectStock > 0 && (
        <p className="mt-1.5 text-[11px] text-muted-foreground">
          Harga jual defect belum diatur — isi di tab Defect bila perlu.
        </p>
      )}
    </div>
  );
}
