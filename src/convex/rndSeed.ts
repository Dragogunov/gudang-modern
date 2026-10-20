/**
 * Seed data contoh Fase 1 — supaya dashboard bisa diuji tanpa menunggu ERP.
 * PANGGILAN: dari dashboard near "Pengaturan R&D", hanya admin R&D.
 * Idempoten: kalau sudah ada proyek seed, tidak menggandakan lagi.
 */
import { v } from "convex/values";
import { mutation } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { requireRndRole, catatLog, type Ctx } from "./lib/rndAuth";
import { apakahDihitung, ekstrakSeries } from "./lib/erpRules";
import { internal } from "./_generated/api";

/** Tanggal WIB "n hari lalu" → "yyyy-MM-dd". */
function tglWib(nHariLalu: number): string {
  const d = new Date(Date.now() - nHariLalu * 24 * 60 * 60 * 1000 + 7 * 3600_000);
  return d.toISOString().slice(0, 10);
}

export const seedRnd = mutation({
  args: {},
  handler: async (ctx: Ctx) => {
    const user = await requireRndRole(ctx, ["admin"]);

    // Idempoten: lewati jika sudah ada proyek dengan nama seed.
    const semua = (await ctx.db.query("rndProyek").collect()) as Doc<"rndProyek">[];
    const sudahAda = semua.some((p) => p.nama.startsWith("[SEED]"));
    if (sudahAda) {
      throw new Error("Data seed sudah ada. Hapus dulu lewat soft delete bila ingin isi ulang.");
    }

    const DAY = 24 * 60 * 60 * 1000;
    const now = Date.now();

    /* ------------------------------ Proyek 1 ------------------------------ */
    const proyekKirani = await ctx.db.insert("rndProyek", {
      nama: "[SEED] Kirani Dress Bellsleeve",
      series: "KRN",
      kategori: "Dress",
      deskripsi: "Dress bellsleeve motif bunga",
      pic: "Rina",
      tanggalMulai: now - 45 * DAY,
      targetRilis: now + 20 * DAY,
      tahap: "Sampel",
      prioritas: "Tinggi",
      skorDampak: 4,
      skorKelayakan: 4,
      skorBiaya: 3,
      targetHargaJual: 259000,
      targetHPP: 100000,
      targetQtyProduksi: 150,
      tanggalUpdateTahap: now - 9 * DAY, // di bawah ambang macet
      createdBy: user._id,
    });
    await ctx.db.insert("rndRiwayatTahap", {
      proyekId: proyekKirani,
      dariTahap: "Ide",
      keTahap: "Sampel",
      tanggal: now - 9 * DAY,
      oleh: "seed",
    });

    // Sampel: v1 revisi, v2 disetujui.
    await ctx.db.insert("rndSampel", {
      proyekId: proyekKirani,
      versi: 1,
      konveksi: "CV Berkah",
      tanggalKirim: now - 8 * DAY,
      tanggalTerima: now - 5 * DAY,
      biayaSampel: 150000,
      status: "Revisi",
      catatanRevisi: "Lengan terlalu panjang, potong 3 cm",
    });
    await ctx.db.insert("rndSampel", {
      proyekId: proyekKirani,
      versi: 2,
      konveksi: "CV Berkah",
      tanggalKirim: now - 4 * DAY,
      tanggalTerima: now - 1 * DAY,
      biayaSampel: 150000,
      status: "Disetujui",
    });

    // Costing 2 versi.
    await ctx.db.insert("rndCosting", {
      proyekId: proyekKirani,
      kodeProduk: "KRN-BSM-L",
      konsumsiKainMeter: 1.8,
      hargaPerMeter: 38000,
      biayaJahit: 32000,
      biayaAksesori: 8000,
      biayaPackaging: 3000,
      biayaQC: 2000,
      biayaLain: 2000,
      hargaJual: 259000,
      versiCosting: 1,
      tanggal: now - 10 * DAY,
    });
    await ctx.db.insert("rndCosting", {
      proyekId: proyekKirani,
      kodeProduk: "KRN-BSM-L",
      konsumsiKainMeter: 1.7,
      hargaPerMeter: 38000,
      biayaJahit: 30000,
      biayaAksesori: 7500,
      biayaPackaging: 3000,
      biayaQC: 2000,
      biayaLain: 1500,
      hargaJual: 259000,
      versiCosting: 2,
      tanggal: now - 2 * DAY,
    });

    /* ------------------------------ Proyek 2 ------------------------------ */
    const proyekNala = await ctx.db.insert("rndProyek", {
      nama: "[SEED] Nala One Set Linen",
      series: "NMA",
      kategori: "One Set",
      deskripsi: "One set linen terpakai sehari",
      pic: "Dewi",
      tanggalMulai: now - 25 * DAY,
      targetRilis: now - 3 * DAY, // terlambat
      tahap: "Desain",
      prioritas: "Sedang",
      skorDampak: 3,
      skorKelayakan: 3,
      skorBiaya: 4,
      targetHargaJual: 189000,
      targetHPP: 75000,
      targetQtyProduksi: 100,
      tanggalUpdateTahap: now - 20 * DAY, // > 14 hari → macet
      createdBy: user._id,
    });
    await ctx.db.insert("rndRiwayatTahap", {
      proyekId: proyekNala,
      dariTahap: "Ide",
      keTahap: "Desain",
      tanggal: now - 20 * DAY,
      oleh: "seed",
    });

    /* --------------------------- Data ERP palsu --------------------------- */
    // Simulasi penjualan 30 hari terakhir untuk kode KRN-BSM-L & NMA-SET-M.
    const baris: {
      sumberBaris: number;
      tanggal: string;
      idTransaksi: string;
      platform: string;
      kodeProduk: string;
      namaProduk: string;
      warna: string;
      size: string;
      qty: number;
      hargaJual: number;
      totalPenjualan: number;
      hpp: number;
      status: string;
      dihitung: boolean;
    }[] = [];
    let sourceRow = 900; // nomor baris sheet palsu, hindari tabrakan data asli
    const daftarHari = [30, 29, 28, 24, 20, 15, 10, 5, 4, 3, 2, 1, 0];
    const platformR = ["Shopee", "WhatsApp", "Website"] as const;
    daftarHari.forEach((h, i) => {
      const tanggal = tglWib(h);
      [0, 1].forEach((j) => {
        const kode = j === 0 ? "KRN-BSM-L" : "NMA-SET-M";
        const qty = 1 + ((i * 3 + j * 5) % 4);
        const harga = j === 0 ? 259000 : 189000;
        baris.push({
          sumberBaris: sourceRow++,
          tanggal,
          idTransaksi: `TRX-${8300 + sourceRow}`,
          platform: platformR[(i + j) % 3],
          kodeProduk: kode,
          namaProduk: j === 0 ? "Kirani Dress Bellsleeve" : "Nala One Set Linen",
          warna: j === 0 ? "BSM" : "BLK",
          size: j === 0 ? "L" : "M",
          qty,
          hargaJual: harga,
          totalPenjualan: qty * harga,
          hpp: Math.round(qty * (j === 0 ? 100000 : 75000)),
          status: h === 1 ? "Pending" : "Sudah Dilepas",
          dihitung: true, // dihitung ulang persis oleh aturan erpRules di bawah
        });
        baris[baris.length - 1].dihitung = apakahDihitung(
          baris[baris.length - 1].status,
          baris[baris.length - 1].idTransaksi,
          tanggal,
        );
      });
    });
    for (const b of baris) {
      // Tulis lewat internal upsert agar konsisten dengan jalur ERP asli.
      await (ctx as any).runMutation(internal.erpSync.upsertPenjualanBatch, { baris: [b] });
    }
    // Hitung ulang agregat harian Langsung di mutation ini (mutation tidak
    // boleh memanggil action): hapus lalu insert rekap dengan ctx.db.
    const tanggalUnik = [...new Set(baris.map((b) => b.tanggal))];
    for (const t of tanggalUnik) {
      const lama = (await ctx.db
        .query("erpPenjualan")
        .withIndex("by_tanggal", (q: any) => q.eq("tanggal", t))
        .collect()) as Doc<"erpPenjualan">[];
      const dihitungRows = lama.filter((r) => r.dihitung);
      const mapBaru = new Map<
        string,
        { tanggal: string; platform?: string; series?: string; kodeProduk?: string; qty: number; totalPenjualan: number; hpp: number }
      >();
      for (const r of dihitungRows) {
        const s = ekstrakSeries(r.kodeProduk);
        const kunci = `${r.platform ?? ""}|${s}|${r.kodeProduk ?? ""}`;
        const cur =
          mapBaru.get(kunci) ??
          { tanggal: t, platform: r.platform, series: s, kodeProduk: r.kodeProduk, qty: 0, totalPenjualan: 0, hpp: 0 };
        cur.qty += r.qty ?? 0;
        cur.totalPenjualan += r.totalPenjualan ?? 0;
        cur.hpp += r.hpp ?? 0;
        mapBaru.set(kunci, cur);
      }
      const lamaAgregat = (await ctx.db
        .query("erpAgregatHarian")
        .withIndex("by_tanggal", (q: any) => q.eq("tanggal", t))
        .collect()) as Doc<"erpAgregatHarian">[];
      for (const a of lamaAgregat) await ctx.db.delete(a._id);
      for (const a of mapBaru.values()) {
        await ctx.db.insert("erpAgregatHarian", a as any);
      }
    }

    await catatLog(
      ctx,
      user,
      "seed",
      "rndProyek",
      undefined,
      `2 proyek, ${baris.length} baris ERP palsu (series ${ekstrakSeries("KRN-BSM-L")}, NMA)`,
    );
    return { proyek: 2, barisErp: baris.length };
  },
});
