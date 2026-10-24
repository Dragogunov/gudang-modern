import type { Id } from "@/convex/_generated/dataModel";

/** Tanggal lokal (Asia/Jakarta) dalam format YYYY-MM-DD. */
export function localDateKey(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(ms);
}

/** Rentang [mulai, selesai) untuk satu hari lokal, dalam ms epoch. */
export function localDayRange(ms: number): { start: number; end: number } {
  const key = localDateKey(ms);
  // WIB = UTC+7
  const start = new Date(`${key}T00:00:00+07:00`).getTime();
  const end = new Date(`${key}T00:00:00+07:00`);
  end.setDate(end.getDate() + 1);
  return { start, end: end.getTime() };
}

/** Rentang [mulai, selesai) untuk N hari terakhir (termasuk hari ini). */
export function lastNDaysRange(n: number): { start: number; end: number } {
  const { start } = localDayRange(Date.now());
  const end = Date.now() + 60 * 1000;
  return { start: start - (n - 1) * 24 * 60 * 60 * 1000, end };
}

/**
 * Rentang [mulai, selesai) untuk N bulan kalender terakhir (termasuk bulan
 * ini). Panjang tiap bulan mengikuti kalender asli — Desember = 31 hari,
 * Februari = 28/29 hari, dst.
 */
export function lastNMonthsRange(n: number): { start: number; end: number } {
  const nowKey = localDateKey(Date.now());
  const [y, m] = nowKey.split("-").map(Number);
  // Tanggal 1 pukul 00:00 WIB pada bulan (n-1) bulan yang lalu.
  const anchor = new Date(Date.UTC(y, m - 1 - (n - 1), 1, 0, 0, 0));
  // WIB = UTC+7 → midnight WIB pada tanggal itu = 17:00 UTC hari sebelumnya.
  const start = anchor.getTime() - 7 * 60 * 60 * 1000;
  const end = Date.now() + 60 * 1000;
  return { start, end };
}

/* ------------- Filter periode: preset / bulan / rentang ------------- */

export const MONTH_NAMES_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

/**
 * Ubah key filter periode menjadi rentang [start, end) ms epoch (WIB).
 * Format key:
 *  - "1" / "7" / "30"  → N hari terakhir (termasuk hari ini)
 *  - "month"           → bulan kalender berjalan (mulai tgl 1 WIB)
 *  - "m:YYYY-MM"       → bulan kalender tertentu
 *  - "c:START-END"     → rentang kustom ms (end eksklusif)
 *  - "all"             → tanpa batas (sejak epoch)
 */
export function periodRangeFromKey(key: string): { start: number; end: number } {
  if (key.startsWith("m:")) {
    const [y, m] = key.slice(2).split("-").map(Number);
    if (Number.isFinite(y) && Number.isFinite(m) && m >= 1 && m <= 12) {
      // WIB = UTC+7 → midnight WIB tanggal 1 = 17:00 UTC hari sebelumnya.
      return {
        start: Date.UTC(y, m - 1, 1) - 7 * 60 * 60 * 1000,
        end: Date.UTC(y, m, 1) - 7 * 60 * 60 * 1000,
      };
    }
  }
  if (key.startsWith("c:")) {
    const [s, e] = key.slice(2).split("-").map(Number);
    if (Number.isFinite(s) && Number.isFinite(e) && e > s) {
      return { start: s, end: e };
    }
  }
  if (key === "all") {
    return { start: 0, end: Date.now() + 60_000 };
  }
  if (key === "month") {
    const nowKey = localDateKey(Date.now());
    const [y, m] = nowKey.split("-").map(Number);
    return {
      start: Date.UTC(y, m - 1, 1) - 7 * 60 * 60 * 1000,
      end: Date.now() + 60_000,
    };
  }
  return lastNDaysRange(Number(key) || 7);
}

/** Label manusiawi untuk key filter periode (mis. "September 2026"). */
export function periodLabelFromKey(key: string): string {
  if (key === "all") return "Semua periode";
  if (key === "1") return "Hari ini";
  if (key === "month") return "Bulan ini";
  if (key === "7") return "7 hari terakhir";
  if (key === "30") return "30 hari terakhir";
  if (key.startsWith("m:")) {
    const [y, m] = key.slice(2).split("-").map(Number);
    return `${MONTH_NAMES_ID[(m ?? 1) - 1]} ${y}`;
  }
  if (key.startsWith("c:")) {
    const { start, end } = periodRangeFromKey(key);
    return `${formatDate(start)} — ${formatDate(end - 1)} (WIB)`;
  }
  const { start } = periodRangeFromKey(key);
  return `${key} hari terakhir · sejak ${formatDate(start)}`;
}

/**
 * Argumen untuk query getAnalytics dari key filter periode.
 * Rentang kustom dipakai bila ada; preset lama tetap days/months
 * (memakai perhitungan WIB di server).
 */
export function analyticsArgsFromKey(key: string): {
  days?: number;
  months?: number;
  startDate?: number;
  endDate?: number;
} {
  if (key.startsWith("m:") || key.startsWith("c:")) {
    const r = periodRangeFromKey(key);
    return { startDate: r.start, endDate: r.end };
  }
  if (key === "month") return { months: 1 };
  if (key === "all") {
    // "Semua periode" → rentang kustom sejak epoch sampai sekarang.
    return { startDate: 0, endDate: Date.now() + 60_000 };
  }
  return { days: Number(key) || 7 };
}

export function formatDateTime(ms: number): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(ms);
}

export function formatDate(ms: number): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(ms);
}

export function relativeDayLabel(ms: number): string {
  const key = localDateKey(ms);
  const today = localDateKey(Date.now());
  const yesterday = localDateKey(Date.now() - 24 * 60 * 60 * 1000);
  if (key === today) return "Hari ini";
  if (key === yesterday) return "Kemarin";
  return formatDate(ms);
}

/** Format angka menjadi Rupiah, mis. Rp1.250.000 */
export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

/** Format singkat untuk nilai besar, mis. Rp12,5 jt */
export function formatRupiahShort(amount: number): string {
  if (amount >= 1_000_000_000) {
    return `Rp${(amount / 1_000_000_000).toLocaleString("id-ID", {
      maximumFractionDigits: 1,
    })} M`;
  }
  if (amount >= 1_000_000) {
    return `Rp${(amount / 1_000_000).toLocaleString("id-ID", {
      maximumFractionDigits: 1,
    })} jt`;
  }
  if (amount >= 10_000) {
    return `Rp${Math.round(amount / 1000).toLocaleString("id-ID")} rb`;
  }
  return formatRupiah(amount);
}

export function productLabel(p: {
  name: string;
  color: string;
  size: string;
}): string {
  return [p.name, p.color, p.size].filter(Boolean).join(" · ");
}

/* ==================== Ekspor laporan WhatsApp ==================== */

/**
 * Bangun teks laporan stok harian siap salin-tempel ke WhatsApp.
 *
 * Format (contoh):
 *   Update stok Produk terbaru 14 September 2026
 *
 *   *DRESS*
 *   1. Zayna Dress
 *   • Black S : 29
 *   • Black M : 70
 *   ——
 *   • White S : 5
 *   ——
 *   2. Sunflower Dress
 *   • Navy All Size : 12
 *
 *   *KHIMAR*
 *   3. Zayna Khimar
 *   • Black All Size  : 55
 *
 * Varian (satu baris produk = nama+warna+size) dikelompokkan per nama
 * produk, lalu blok nama produk dikelompokkan per kategori (bold):
 * Dress, Khimar, dll. Tiap blok warna dipisah "——". Produk tanpa
 * kategori masuk grup "TANPA KATEGORI" di urutan paling akhir.
 * Produk dengan semua varian habis tetap dicantumkan agar pemilik tahu
 * mana yang perlu restock.
 */
export function buildWhatsAppStockReport(
  products: Array<{
    name: string;
    color: string;
    size: string;
    stock: number;
    category?: string;
  }>,
  dateMs: number = Date.now(),
): string {
  // Kelompokkan varian per nama produk, pertahankan urutan alfabetis
  // seperti listProducts. Di dalam grup, urutkan per warna lalu size
  // (S → M → L → XL → …; "All Size" paling awal).
  const sizeRank = (s: string): number => {
    const t = s.trim().toUpperCase().replace("2XL", "XXL").replace("3XL", "XXXL");
    const order = ["ALL SIZE", "S", "M", "L", "XL", "XXL", "XXXL", "4XL", "5XL"];
    const idx = order.indexOf(t);
    return idx === -1 ? 90 : idx;
  };
  const groups = new Map<
    string,
    Array<{ color: string; size: string; stock: number }>
  >();
  const catByName = new Map<string, string>();
  for (const p of products) {
    const arr = groups.get(p.name) ?? [];
    arr.push({ color: p.color, size: p.size, stock: p.stock });
    groups.set(p.name, arr);
    // Satu nama produk = satu kategori (ambil kemunculan pertama).
    if (!catByName.has(p.name)) catByName.set(p.name, p.category?.trim() ?? "");
  }
  for (const arr of groups.values()) {
    arr.sort(
      (a, b) =>
        a.color.localeCompare(b.color) ||
        sizeRank(a.size) - sizeRank(b.size) ||
        a.size.localeCompare(b.size),
    );
  }

  const dateLabel = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(dateMs);

  const lines: string[] = [`Update stok Produk terbaru ${dateLabel}`, ""];
  let no = 0;
  // Kategori unik (huruf kecil sbg kunci) — alfabetis, "Tanpa Kategori"
  // paling akhir supaya grup utama tampil bersih di atas.
  const catOrder = Array.from(
    new Set(
      Array.from(groups.keys()).map(
        (n) => (catByName.get(n) ?? "").trim().toLowerCase(),
      ),
    ),
  ).sort((a, b) => {
    if (a === b) return 0;
    if (!a) return 1;
    if (!b) return -1;
    return a.localeCompare(b);
  });
  for (const catKey of catOrder) {
    const catLabel =
      (Array.from(groups.keys())
        .filter(
          (n) =>
            (catByName.get(n) ?? "").trim().toLowerCase() === catKey,
        )
        .map((n) => (catByName.get(n) ?? "").trim())
        .find(Boolean) || "TANPA KATEGORI").toUpperCase();
    lines.push(`*${catLabel}*`, "");
    for (const [name, variants] of groups) {
      if ((catByName.get(name) ?? "").trim().toLowerCase() !== catKey) continue;
      no += 1;
      lines.push(`${no}. ${name}`);
      let lastColor: string | null = null;
      for (const v of variants) {
        if (lastColor !== null && v.color !== lastColor) lines.push("——");
        const colorPart = v.color && v.color !== "-" ? v.color : "";
        const sizePart = v.size && v.size !== "-" ? v.size : "";
        const label = [colorPart, sizePart].filter(Boolean).join(" ") || "All Size";
        lines.push(`• ${label} : ${v.stock}`);
        lastColor = v.color;
      }
      lines.push("");
    }
  }

  // Buang baris kosong di akhir, tambah footer stok menipis/habis.
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  const variantLabel = (p: { color: string; size: string }) => {
    const c = p.color && p.color !== "-" ? p.color : "";
    const s = p.size && p.size !== "-" ? p.size : "";
    return [c, s].filter(Boolean).join(" ") || "All Size";
  };
  const habis = products.filter((p) => p.stock === 0);
  if (habis.length > 0) {
    const listed = habis.slice(0, 12).map(variantLabel).join(", ");
    lines.push(
      "",
      `⚠️ Perlu restock — varian habis (${habis.length}): ${
        habis.length > 12 ? `${listed}, +${habis.length - 12} lainnya` : listed
      }`,
    );
  }
  return lines.join("\n");
}

import QRCode from "qrcode";

export type ProductListItem = {
  _id: Id<"products">;
  code: string;
  name: string;
  color: string;
  size: string;
  unit: string;
  stock: number;
  batchCount: number;
  oldestBatchAt?: number;
  newestBatchAt?: number;
  avgHpp: number;
  stockValue: number;
};

/**
 * Rapikan pesan error dari Convex agar pendek dan bisa dibaca user.
 *
 * Mentah: "[CONVEX M(warehouse:upsertProduct)] [Request ID: ...] Server
 * Error: Uncaught Error: Kode \"X\" sudah terdaftar. ...\n  Called by client"
 * Hasil: 'Kode "X" sudah terdaftar.'
 */
export function friendlyErrorMessage(
  err: unknown,
  fallback = "Terjadi kesalahan.",
): string {
  const raw =
    err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (!raw) return fallback;

  // Buang baris kedua ("  Called by client") dan info teknis di depan.
  let msg = raw.split("\n")[0].trim();
  const marker = "Server Error:";
  const idx = msg.lastIndexOf(marker);
  if (idx !== -1) msg = msg.slice(idx + marker.length).trim();
  msg = msg.replace(/^(?:Uncaught Error:\s*)+/, "").trim();

  return msg || fallback;
}

/* ------------- Label QR batch barang masuk ------------- */

/**
 * Bentuk isi label QR batch: "KODE|2026-10-11".
 * Format dipakai juga oleh parser alur Scan (see parseScanEntry).
 */
export function batchLabelPayload(code: string, receivedAt: number): string {
  return `${code.trim()}|${localDateKey(receivedAt)}`;
}

/**
 * Bentuk isi label QR batch DEFECT: "DEF:KODE|2026-10-11".
 * Prefix "DEF:" membedakan dari QR barang normal agar alur Scan langsung
 * mengarahkan ke transaksi keluar stok defect.
 */
export function defectLabelPayload(code: string, receivedAt: number): string {
  return `DEF:${code.trim()}|${localDateKey(receivedAt)}`;
}

/**
 * Hasilkan data URL PNG qr label batch (utilitas untuk sheet cetak).
 */
export async function makeBatchQrDataUrl(
  payload: string,
  pixels = 160,
): Promise<string> {
  return QRCode.toDataURL(payload, {
    margin: 1,
    width: pixels,
    errorCorrectionLevel: "M",
    color: { dark: "#111827", light: "#ffffff" },
  });
}

/** Label tanggal singkat utk label cetak: "11/10/26". */
export function shortLabelDate(ms: number): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  }).format(ms);
}
