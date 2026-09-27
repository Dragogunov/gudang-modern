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
