/**
 * Aturan perhitungan baris ERP (Fase 1).
 * Semua tanggal "yyyy-MM-dd" adalah zona WIB (Asia/Jakarta) — di sini cukup
 * string, tanpa konversi timezone, karena ERP sudah mengirim tanggal WIB.
 */

/** Pecah "yyyy-MM-dd" jadi {y,m,d} (1-indexed bulan). */
export function parseYmd(s: string): { y: number; m: number; d: number } | null {
  const mch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!mch) return null;
  const y = Number(mch[1]);
  const m = Number(mch[2]);
  const d = Number(mch[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

/**
 * Parse ID PO berformat "PO-nomor/tanggal/bulan/tahun".
 * Contoh: "PO-249/30/09/2026" → {tanggal: 30, bulan: 9, tahun: 2026}.
 * Mengembalikan null kalau bukan PO (ID kosong / tidak berawalan "PO-").
 */
export function parseIdPo(id: string | undefined | null): {
  tanggal: number;
  bulan: number;
  tahun: number;
} | null {
  if (!id) return null;
  const mch = /^PO-[^/]*\/(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(id.trim());
  if (!mch) return null;
  return {
    tanggal: Number(mch[1]),
    bulan: Number(mch[2]),
    tahun: Number(mch[3]),
  };
}

/**
 * Aturan "dihitung" (bagian E.5 spesifikasi):
 * dihitung = true jika
 *   - status "Sudah Dilepas" atau "Pending",  DAN
 *   - ID bukan PO,  ATAU  bulan+tahun pada ID PO sama dengan bulan+tahun
 *     kolom tanggal baris itu.
 *
 * Contoh dari spesifikasi (tes di bawah):
 *   - "PO-249/30/09/2026" pada tanggal 2026-10-01 → false (PO bulan 9)
 *   - "PO-260/02/10/2026" pada tanggal 2026-10-03 → true  (PO bulan 10)
 *   - ID kosong / bukan "PO-..." → tetap dihitung (true, jika status cocok)
 */
export function apakahDihitung(
  status: string | undefined | null,
  idTransaksi: string | undefined | null,
  tanggalYyyyMmDd: string,
): boolean {
  const st = (status ?? "").trim().toLowerCase();
  if (st !== "sudah dilepas" && st !== "pending") return false;

  const po = parseIdPo(idTransaksi);
  if (!po) return true; // bukan PO → tetap dihitung

  const tgl = parseYmd(tanggalYyyyMmDd);
  if (!tgl) return false; // tanggal baris tidak valid → jangan dihitung

  return po.bulan === tgl.m && po.tahun === tgl.y;
}

/** Ekstrak series dari kode produk: bagian sebelum "-" pertama, huruf besar. */
export function ekstrakSeries(kodeProduk: string | undefined | null): string {
  if (!kodeProduk) return "";
  const idx = kodeProduk.indexOf("-");
  const s = (idx === -1 ? kodeProduk : kodeProduk.slice(0, idx)).trim();
  return s.toUpperCase();
}

/* --------------------------- Unit test ringan --------------------------- */
/* Dijalankan otomatis saat file ini diimpor oleh tes sinkronisasi           */
/* (lihat src/convex/lib/erpRules.test.ts) atau manual via console.          */

export function jalankanTesErpRules(): { lulus: number; gagal: string[] } {
  const gagal: string[] = [];
  let lulus = 0;
  function cek(nama: string, aktual: unknown, harapan: unknown) {
    const ok = JSON.stringify(aktual) === JSON.stringify(harapan);
    if (ok) lulus++;
    else gagal.push(`${nama}: harapan ${JSON.stringify(harapan)}, dapat ${JSON.stringify(aktual)}`);
  }

  // Spesifikasi E.5
  cek("PO-249/30/09/2026 @ 2026-10-01 = false", apakahDihitung("Sudah Dilepas", "PO-249/30/09/2026", "2026-10-01"), false);
  cek("PO-260/02/10/2026 @ 2026-10-03 = true", apakahDihitung("Sudah Dilepas", "PO-260/02/10/2026", "2026-10-03"), true);
  // Status
  cek("status lain = false", apakahDihitung("Batal", "XYZ", "2026-10-01"), false);
  cek("status pending = dihitung", apakahDihitung("Pending", "XYZ", "2026-10-01"), true);
  // ID bukan PO / kosong
  cek("ID kosong dihitung", apakahDihitung("Sudah Dilepas", "", "2026-10-01"), true);
  cek("ID bukan PO dihitung", apakahDihitung("Sudah Dilepas", "INV-77", "2026-10-01"), true);
  // PO tahun beda
  cek("PO bulan 9 tahun 2025 @ 2026-10-01 = false", apakahDihitung("Sudah Dilepas", "PO-1/30/09/2025", "2026-10-01"), false);
  // parseIdPo
  cek("parseIdPo", parseIdPo("PO-249/30/09/2026"), { tanggal: 30, bulan: 9, tahun: 2026 });
  cek("parseIdPo bukan PO", parseIdPo("INV-1"), null);
  // ekstrakSeries
  cek("series KRN-BSM-L", ekstrakSeries("KRN-BSM-L"), "KRN");
  cek("series tanpa strip", ekstrakSeries("NALA"), "NALA");
  cek("series kosong", ekstrakSeries(undefined), "");

  return { lulus, gagal };
}
