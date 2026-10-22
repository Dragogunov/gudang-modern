"use node";

/**
 * ACTION sinkron omzet ERP (Fase 2) — satu-satunya jalur data eksternal R&D.
 * Modul ini murni "use node" (Convex: hanya actions yang boleh di Node.js);
 * log, status, dan rekonsiliasi ada di rnd/erpData.ts.
 *
 * Mengambil baris penjualan dari endpoint Google Apps Script ERP
 * (erp/apps-script-endpoint.gs), menyimpan baris terpetak ke
 * rnd_erpPenjualan (kolom revisi: tanpa ongkir/diskon/HPP), membangun ulang
 * rekap harian rnd_erpAgregatHarian untuk tanggal yang berubah, dan mencatat
 * hasilnya ke rnd_erpSyncLog.
 *
 * Kredensial dibaca dari env Freebuff (tab Keys):
 *   ERP_URL   = Web app URL Apps Script (https://script.google.com/.../exec)
 *   ERP_TOKEN = token rahasia yang sama di Script Properties.
 * Stok, retur, dan HPP TIDAK disinkronkan dari ERP (revisi lampiran) —
 * yang berasal dari ERP hanya omzet (qty + totalPenjualan).
 */
import { action, internalAction } from "../_generated/server";
import { internal } from "../_generated/api";
import { apakahDihitung, ekstrakSeries } from "../lib/erpRules";
import { requireRndAtasan, type Ctx } from "./auth";
import { DEFAULT_PARAM } from "./proyek";

type BarisErp = {
  sumberBaris: number;
  tanggal: string;
  idTransaksi?: string;
  platform?: string;
  noPesanan?: string;
  kodeProduk?: string;
  qty?: number;
  totalPenjualan?: number;
  status?: string;
};

/** Pilih hanya kolom revisi; buang nama/warna/size/ongkir/diskon/HPP. */
function petakanBaris(r: BarisErp) {
  const tanggal = (r.tanggal ?? "").trim();
  return {
    sumberBaris: r.sumberBaris,
    tanggal,
    idTransaksi: (r.idTransaksi ?? "").trim() || undefined,
    platform: (r.platform ?? "").trim() || undefined,
    noPesanan: (r.noPesanan ?? "").trim() || undefined,
    kodeProduk: (r.kodeProduk ?? "").trim() || undefined,
    series: r.kodeProduk ? ekstrakSeries(r.kodeProduk) : "",
    qty: r.qty === undefined || r.qty === null ? undefined : Number(r.qty) || 0,
    totalPenjualan:
      r.totalPenjualan === undefined || r.totalPenjualan === null
        ? undefined
        : Number(r.totalPenjualan) || 0,
    status: (r.status ?? "").trim() || undefined,
    dihitung: apakahDihitung(r.status, r.idTransaksi, tanggal),
  };
}

/** Hitung sejak = hari pertama rentang mundur (yyyy-MM-dd WIB). */
function sejakMundur(param: typeof DEFAULT_PARAM): string {
  const DAY = 24 * 60 * 60 * 1000;
  const mulai = Date.now() - param.hariSinkronMundur * DAY;
  return new Date(mulai + 7 * 3600_000).toISOString().slice(0, 10);
}

export const sinkronSekarang = action({
  args: {},
  handler: async (ctx) => {
    await requireRndAtasan(ctx as unknown as Ctx);
    const hasil = await prosesSinkron(ctx as any, "manual");
    return hasil;
  },
});

export const sinkronCron = internalAction({
  args: {},
  handler: async (ctx) => {
    try {
      await prosesSinkron(ctx as any, "cron");
      // Cron tidak memunculkan UI — log menyimpan status & pesan.
    } catch {
      // tersimpan di rnd_erpSyncLog (status gagal + pesan).
    }
  },
});

/* ------------------------------------------------------------------ */
/* Sinkron inti                                                        */
/* ------------------------------------------------------------------ */

/**
 * Sinkron inti — dipanggil action publik (manual, atasan) maupun cron.
 * Langkah: catat log jalan → fetch → upsert baris (aturan dihitung) →
 * bangun ulang agregat tanggal berubah → tutup log (berhasil/gagal).
 */
async function prosesSinkron(
  ctx: any,
  dipicuOleh: "cron" | "manual",
): Promise<{ jumlahBaris: number; tanggalAgregat: number }> {    const mulaiId = await ctx.runMutation(internal.rnd.erpData.mulaiSinkronLog, {
      dipicuOleh,
    });
  try {
    // Koneksi di database (diisi lewat UI halaman ERP) dipakai dulu;
    // kalau kosong satu-duanya, jatuh ke env tab Keys sebagai fallback.
    const koneksiDb = await ctx.runQuery(internal.rnd.erpData.koneksiInternal, {});
    const { url, token } = ambilEnv(koneksiDb ?? {});
    const param = await ctx.runQuery(internal.rnd.erpData.paramInternal, {});
    const tanggapan = await fetch(
      `${url}${url.includes("?") ? "&" : "?"}token=${encodeURIComponent(token)}&sejak=${sejakMundur(param)}`,
    );
    if (tanggapan.status === 401)
      throw new Error("ERP menolak token — periksa ERP_TOKEN di tab Keys.");
    if (!tanggapan.ok)
      throw new Error(`ERP menjawab HTTP ${tanggapan.status}.`);
    const json = (await tanggapan.json()) as { baris?: BarisErp[] };
    const mentah = Array.isArray(json.baris) ? json.baris : [];
    if (mentah.length === 0)
      throw new Error(
        "ERP mengembalikan 0 baris — periksa nama sheet DATA PENJUALAN.",
      );

    // Validasi pra-simpan: tanggal wajib yyyy-MM-dd; sumberBaris wajib ada.
    const siapSimpan: Record<string, unknown>[] = [];
    const tanggalBerubah = new Set<string>();
    for (const r of mentah) {
      const m = petakanBaris(r);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(m.tanggal)) continue;
      if (m.sumberBaris === undefined || m.sumberBaris === null) continue;
      tanggalBerubah.add(m.tanggal);
      siapSimpan.push(m as unknown as Record<string, unknown>);
    }

    // Upsert per sumberBaris (kunci unik baris sheet) & upsert agregat.
    let jumlahBaris = 0;
    for (const baris of siapSimpan) {
      await ctx.runMutation(internal.rnd.erpData.upsertBaris, { baris } as any);
      jumlahBaris++;
    }
    const tanggalAgregat = await ctx.runMutation(
      internal.rnd.erpData.bangunAgregat,
      { tanggal: [...tanggalBerubah] } as any,
    );
    await ctx.runMutation(internal.rnd.erpData.selesaiSinkronLog, {
      logId: mulaiId,
      status: "berhasil",
      jumlahBaris,
      tanggalAgregat,
    });
    return { jumlahBaris, tanggalAgregat };
  } catch (err) {
    const pesan = err instanceof Error ? err.message : String(err);
    await ctx.runMutation(internal.rnd.erpData.selesaiSinkronLog, {
      logId: mulaiId,
      status: "gagal",
      pesanError: pesan,
    });
    throw new Error(pesan);
  }
}

/**
 * Resolusi koneksi: database dulu (isi lewat UI), env tab Keys sebagai
 * fallback per field. Pesan kesalahan jelas bila tidak ada dua-duanya.
 */
function ambilEnv(db: { url?: string; token?: string }): { url: string; token: string } {
  const url = ((db.url?.trim() || process.env.ERP_URL) ?? "").trim();
  const token = ((db.token?.trim() || process.env.ERP_TOKEN) ?? "").trim();
  if (!url || !token)
    throw new Error(
      "ERP belum terhubung — isi URL Spreadsheet dan Token di halaman ERP (kartu Koneksi Spreadsheet), atau ERP_URL + ERP_TOKEN di tab Keys Freebuff.",
    );
  if (!/^https:\/\//.test(url))
    throw new Error("URL ERP harus https (URL Web app Apps Script …/exec).");
  return { url, token };
}

