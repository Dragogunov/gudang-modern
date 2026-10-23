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

const SHEET_PENJUALAN = "DATA PENJUALAN";

/**
 * Jalur A (direkomendasikan): URL spreadsheet Google — dibaca langsung via
 * CSV publik gviz (syarat: sheet di-share "Anyone with the link" → Viewer).
 * Jalur B: Web app Apps Script dengan token (erp/apps-script-endpoint.gs).
 */
function idSpreadsheet(u: string): string | null {
  const m = /docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/.exec(u);
  return m && m[1] ? m[1] : null;
}

/**
 * Parse CSV sederhana: tanda kutip, koma, dan baris baru di dalam kutip.
 * Output baris[0] dianggap label — baris berikutnya saja yang dipetakan.
 */
function parseCsv(teks: string): string[][] {
  const out: string[][] = [];
  let kolom: string[] = [];
  let sel = "";
  let kutip = false;
  for (let i = 0; i < teks.length; i++) {
    const c = teks[i];
    if (kutip) {
      if (c === '"') {
        if (teks[i + 1] === '"') {
          sel += '"';
          i++;
        } else kutip = false;
      } else sel += c;
      continue;
    }
    if (c === '"') {
      kutip = true;
      continue;
    }
    if (c === ",") {
      kolom.push(sel);
      sel = "";
      continue;
    }
    if (c === "\n") {
      kolom.push(sel);
      out.push(kolom);
      kolom = [];
      sel = "";
      continue;
    }
    if (c === "\r") continue;
    sel += c;
  }
  if (sel.length > 0 || kolom.length > 0) {
    kolom.push(sel);
    out.push(kolom);
  }
  return out;
}

const BULAN: Record<string, number> = {
  januari: 1, februari: 2, maret: 3, april: 4, mei: 5, juni: 6,
  juli: 7, agustus: 8, september: 9, oktober: 10, november: 11, desember: 12,
  january: 1, february: 2, march: 3, june: 6, july: 7, august: 8,
  october: 10, december: 12,
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8,
  sep: 9, oct: 10, nov: 11, dec: 12,
};

/**
 * Sel tanggal CSV → "yyyy-MM-dd" (WIB). Tidak dapat dibaca → null (baris
 * dilewati oleh validasi sinkron, sama seperti di endpoint Apps Script).
 */
function normalisasiTanggal(v: string): string | null {
  const s = (v ?? "").trim();
  if (!s) return null;
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (m)
    return `${m[1]}-${String(Number(m[2])).padStart(2, "0")}-${String(Number(m[3])).padStart(2, "0")}`;
  // dd/mm/yyyy atau dd-mm-yyyy (konteks Indonesia: hari dulu).
  m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${String(Number(m[2])).padStart(2, "0")}-${String(Number(m[1])).padStart(2, "0")}`;
  // "3 April 2026" / "3 Apr 2026" — nama bulan Indonesia/Inggris.
  m = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(s);
  if (m) {
    const bulan = BULAN[m[2].toLowerCase()];
    if (bulan)
      return `${m[3]}-${String(bulan).padStart(2, "0")}-${String(Number(m[1])).padStart(2, "0")}`;
  }
  // Serial Google Sheets (hari sejak 1899-12-30) — tampil sebagai angka polos.
  const serial = Number(s);
  if (Number.isInteger(serial) && serial >= 20000 && serial <= 80000) {
    const d = new Date(Math.round((serial - 25569) * 86_400_000));
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
  }
  return null;
}

/** Sel angka CSV → number — paham "Rp25.318.015", "1.234,56", "45". */
function angkaCsv(v: string): number {
  let s = (v ?? "").trim().replace(/^Rp\s*/i, "");
  s = s.replace(/[^\d.,-]/g, "");
  if (!s) return 0;
  const koma = (s.match(/,/g) ?? []).length;
  const titik = (s.match(/\./g) ?? []).length;
  if (koma > 0 && titik > 0) {
    // Format Indonesia "1.234,56" → buang titik, koma jadi desimal.
    s = s.replace(/\./g, "").replace(/,/g, ".");
  } else if (titik > 0) {
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ""); // pemisah ribuan
  } else if (koma > 0) {
    if (/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, ""); // pemisah ribuan
    else s = s.replace(/,/, ".");
  }
  const n = Number(s);
  return isFinite(n) ? n : 0;
}

/**
 * CSV gviz (headers=3 → data mulai baris sheet 4) → baris dengan bentuk
 * sama seperti endpoint Apps Script. Pemetaan kolom (0-based, A=0) mengikuti
 * pemetaan di erp/apps-script-endpoint.gs:
 *   tanggal B(1) · idTransaksi C(2) · platform E(4) · noPesanan F(5) ·
 *   kodeProduk L(11) · qty P(15) · totalPenjualan W(22) · status AB(27)
 * Baris tanpa tanggal valid otomatis dibuang saat validasi sinkron.
 */
function barisDariCsv(teks: string): BarisErp[] {
  const semua = parseCsv(teks);
  const out: BarisErp[] = [];
  for (let i = 1; i < semua.length; i++) {
    const c = semua[i];
    if (c.length <= 1 && !(c[0] ?? "").trim()) continue; // baris kosong
    out.push({
      // Baris data ke-i (1-based CSV) = baris sheet i+3 (headers=3).
      sumberBaris: i + 3,
      tanggal: normalisasiTanggal(c[1] ?? "") ?? "",
      idTransaksi: (c[2] ?? "").trim(),
      platform: (c[4] ?? "").trim(),
      noPesanan: (c[5] ?? "").trim(),
      kodeProduk: (c[11] ?? "").trim(),
      qty: angkaCsv(c[15] ?? ""),
      totalPenjualan: angkaCsv(c[22] ?? ""),
      status: (c[27] ?? "").trim(),
    });
  }
  return out;
}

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
    let mentah: BarisErp[];
    const sheetsId = idSpreadsheet(url);
    if (sheetsId) {
      // Jalur A — CSV publik Google Sheets (tanpa Apps Script, tanpa token).
      const gviz = `https://docs.google.com/spreadsheets/d/${sheetsId}/gviz/tq?tqx=out:csv&headers=3&sheet=${encodeURIComponent(SHEET_PENJUALAN)}`;
      const tanggapan = await fetch(gviz);
      if (!tanggapan.ok)
        throw new Error(
          `Google Sheets menjawab HTTP ${tanggapan.status} — pastikan ada sheet "${SHEET_PENJUALAN}" dan Share: "Anyone with the link" (Viewer).`,
        );
      const jenisi = tanggapan.headers.get("content-type") ?? "";
      const teks = await tanggapan.text();
      if (!jenisi.includes("csv") || teks.trimStart().startsWith("<"))
        throw new Error(
          `Sumber bukan CSV publik — Share spreadsheet: "Anyone with the link" → Viewer.`,
        );
      mentah = barisDariCsv(teks);
    } else {
      // Jalur B — Web app Apps Script bertoken.
      const param = await ctx.runQuery(internal.rnd.erpData.paramInternal, {});
      const tanggapan = await fetch(
        `${url}${url.includes("?") ? "&" : "?"}token=${encodeURIComponent(token)}&sejak=${sejakMundur(param)}`,
      );
      if (tanggapan.status === 401)
        throw new Error("ERP menolak token — periksa Token koneksi.");
      if (!tanggapan.ok)
        throw new Error(`ERP menjawab HTTP ${tanggapan.status}.`);
      const json = (await tanggapan.json()) as { baris?: BarisErp[] };
      mentah = Array.isArray(json.baris) ? json.baris : [];
    }
    if (mentah.length === 0)
      throw new Error(
        `ERP mengembalikan 0 baris — pastikan ada sheet "${SHEET_PENJUALAN}" (header baris 3, data mulai baris 4).`,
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
  if (!url)
    throw new Error(
      "ERP belum terhubung — tempel URL spreadsheet (kartu Koneksi Spreadsheet di halaman ERP), atau isi ERP_URL di tab Keys Freebuff.",
    );
  if (!/^https:\/\//.test(url))
    throw new Error("URL ERP harus https (link spreadsheet atau Web app Apps Script).");
  // Link Google Sheets tidak butuh token; jalur Apps Script wajib token.
  if (!idSpreadsheet(url) && !token)
    throw new Error(
      "Token belum ada (wajib untuk jalur Apps Script) — untuk jalur spreadsheet, tempel URL Google Sheets saja.",
    );
  return { url, token };
}

