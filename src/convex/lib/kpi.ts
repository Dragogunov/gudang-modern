/**
 * Modul KPI Dashboard R&D — Fase 1.
 * Semua fungsi murni (pure) tanpa akses database supaya mudah dites.
 * Aturan pembulatan: tampilkan nilai apa adanya, format di UI.
 */

/* ------------------------------ Konstanta ------------------------------ */

/** Tahap pipeline dalam urutan kerja. */
export const TAHAPAN_PIPELINE = [
  "Ide",
  "Riset",
  "Desain",
  "Sampel",
  "Revisi",
  "Approval",
  "Produksi",
  "QC",
  "Rilis",
  "Evaluasi",
] as const;

export type Tahap = (typeof TAHAPAN_PIPELINE)[number];

/** Rentang toleransi persentase yang wajar untuk validasi input. */
export const PCT_MIN = -100;
export const PCT_MAX = 100;

/** Batas aman angka (mencegah input tidak logis). */
export function angkaWajar(n: number | undefined, max = 1e12): boolean {
  if (n === undefined) return true;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > max) return false;
  return true;
}

/* --------------------------- F1. Pipeline proyek --------------------------- */

export type ProyekUntukKpi = {
  _id: string;
  tahap: string;
  prioritas: string;
  targetRilis?: number;
  tanggalUpdateTahap: number;
  tanggalRilis?: number;
};

export type KpiPipeline = {
  perTahap: { tahap: string; jumlah: number }[];
  aktif: number;
  macet: { _id: string; nama?: string; hariDiTahap: number; tahap: string }[];
  terlambat: { _id: string; nama?: string; sisaHari: number; tahap: string }[];
  sudahRilis: number;
  tepatWaktuRilis: number;
  persenTepatWaktu: number; // 0-100
};

/**
 * KPI pipeline (F1). `hariIni` (ms awal hari WIB) dilempar dari pemanggil
 * supaya hasilnya deterministik; `batasHariMacet` dan `toleransiRilis` dari
 * tabel pengaturan.
 */
export function kpiPipeline(
  proyek: ProyekUntukKpi[],
  hariIni: number,
  batasHariMacet: number,
  toleransiRilis: number,
): KpiPipeline {
  const selesai = new Set(["Rilis", "Evaluasi", "Selesai", "Dibatalkan"]);
  const perTahap = TAHAPAN_PIPELINE.map((t) => ({
    tahap: t,
    jumlah: proyek.filter((p) => p.tahap === t).length,
  }));
  proyek.forEach((p) => {
    if (p.tahap === "Dibatalkan") return;
    if (!TAHAPAN_PIPELINE.includes(p.tahap as Tahap)) {
      const existing = perTahap.find((x) => x.tahap === p.tahap);
      if (existing) existing.jumlah++;
    }
  });

  const DAY = 24 * 60 * 60 * 1000;
  const macet: KpiPipeline["macet"] = [];
  const terlambat: KpiPipeline["terlambat"] = [];
  let aktif = 0;
  let sudahRilis = 0;
  let tepatWaktuRilis = 0;

  for (const p of proyek) {
    const hariDiTahap = Math.max(
      0,
      Math.floor((hariIni - p.tanggalUpdateTahap) / DAY),
    );
    if (p.tahap === "Dibatalkan") continue;
    if (selesai.has(p.tahap)) {
      // Sudah rilis/selesai — cek ketepatan waktu rilis.
      if (p.tanggalRilis && p.targetRilis) {
        sudahRilis++;
        if (p.tanggalRilis <= p.targetRilis + toleransiRilis * DAY) {
          tepatWaktuRilis++;
        }
      }
      continue;
    }
    aktif++;
    if (hariDiTahap > batasHariMacet) {
      macet.push({
        _id: p._id,
        tahap: p.tahap,
        hariDiTahap,
      });
    }
    if (p.targetRilis && p.targetRilis < hariIni) {
      terlambat.push({
        _id: p._id,
        tahap: p.tahap,
        sisaHari: Math.floor((hariIni - p.targetRilis) / DAY),
      });
    }
  }

  const persenTepatWaktu =
    sudahRilis === 0 ? 0 : (tepatWaktuRilis / sudahRilis) * 100;

  return { perTahap, aktif, macet, terlambat, sudahRilis, tepatWaktuRilis, persenTepatWaktu };
}

/* ------------------------------- F5. Costing ------------------------------- */

export type CostingInput = {
  konsumsiKainMeter?: number;
  hargaPerMeter?: number;
  biayaKain?: number;
  biayaJahit?: number;
  biayaAksesori?: number;
  biayaPackaging?: number;
  biayaQC?: number;
  biayaLain?: number;
  hargaJual?: number;
};

export type HasilCosting = {
  biayaKainDihitung: number; // konsumsiKainMeter x hargaPerMeter (jika keduanya ada)
  hppTotal: number;
  marginRp: number;
  marginPersen: number; // 0-100; negatif bila rugi
  hargaJualMinimum: number; // untuk target margin
  selisihHppVsTargetPersen: number | null; // butuh targetHPP
};

/**
 * Hitung costing F5. Semua komponen (size 0) dijumlah; harga jual minimum =
 * hppTotal / (1 - targetMarginPersen/100). targetHPP opsional.
 */
export function hitungCosting(
  c: CostingInput,
  targetMarginPersen: number,
  targetHPP?: number,
): HasilCosting {
  const kain =
    c.biayaKain ??
    (c.konsumsiKainMeter && c.hargaPerMeter
      ? c.konsumsiKainMeter * c.hargaPerMeter
      : 0);
  const biayaKainDihitung = kain;
  const hppTotal =
    kain +
    (c.biayaJahit ?? 0) +
    (c.biayaAksesori ?? 0) +
    (c.biayaPackaging ?? 0) +
    (c.biayaQC ?? 0) +
    (c.biayaLain ?? 0);
  const hargaJual = c.hargaJual ?? 0;
  const marginRp = hargaJual - hppTotal;
  const marginPersen =
    hargaJual === 0 ? 0 : (marginRp / hargaJual) * 100;
  const sisa = 1 - targetMarginPersen / 100;
  const hargaJualMinimum =
    sisa <= 0 ? Infinity : Math.ceil(hppTotal / sisa);
  const selisihHppVsTargetPersen =
    targetHPP && targetHPP > 0
      ? ((hppTotal - targetHPP) / targetHPP) * 100
      : null;

  return {
    biayaKainDihitung,
    hppTotal,
    marginRp,
    marginPersen,
    hargaJualMinimum,
    selisihHppVsTargetPersen,
  };
}
