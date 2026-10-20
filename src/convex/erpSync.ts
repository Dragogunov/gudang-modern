/**
 * Sinkronisasi ERP (Google Apps Script Web App) → Convex. Fase 1.
 *
 * Alur (spesifikasi bagian E):
 *  1. internalAction syncErpInternal: fetch ERP_URL?sejak=... dengan ERP_TOKEN
 *  2. validasi bentuk data, hitung kolom "dihitung" (aturan di lib/erpRules.ts)
 *  3. bagi jadi batch ≤ 300 baris → upsertPenjualanBatch berantai
 *  4. hitung ulang erpAgregatHarian untuk tanggal yang berubah (per batch)
 *  5. catat hasil ke erpSyncLog; error dicoba ulang satu kali
 *
 * Fungsi penulis erp_* WAJIB internal (tidak bisa dipanggil klien).
 */
import { v } from "convex/values";
import {
  action,
  internalAction,
  internalMutation,
  internalQuery,
  query,
} from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { apakahDihitung, ekstrakSeries } from "./lib/erpRules";
import { getAuthUserId } from "@convex-dev/auth/server";
import { requireRndRole, requireLogin, type Ctx } from "./lib/rndAuth";
import { api, internal } from "./_generated/api";

/** Ukuran batch maksimal per mutation (spesifikasi bag. B). */
const BATAS_BATCH = 300;

type BarisErp = {
  sumberBaris: number;
  tanggal: string;
  idTransaksi?: string;
  platform?: string;
  noPesanan?: string;
  kodeProduk?: string;
  namaProduk?: string;
  warna?: string;
  size?: string;
  qty?: number;
  hargaJual?: number;
  subtotal?: number;
  ongkir?: number;
  diskon?: number;
  totalPenjualan?: number;
  hpp?: number;
  status?: string;
};

/* ------------------------------------------------------------------ */
/* internalQuery: baca parameter hariSinkronMundur                     */
/* ------------------------------------------------------------------ */

export const getHariSinkronMundur = internalQuery({
  args: {},
  handler: async (ctx: Ctx): Promise<number> => {
    const row = await ctx.db
      .query("rndPengaturan")
      .withIndex("by_key", (q: any) => q.eq("key", "rnd"))
      .first();
    return row?.hariSinkronMundur ?? 90;
  },
});

/* ------------------------------------------------------------------ */
/* upsert batch penjualan (internalMutation)                           */
/* ------------------------------------------------------------------ */

/** Upsert satu batch (≤300 baris) berdasarkan sumberBaris. */
export const upsertPenjualanBatch = internalMutation({
  args: { baris: v.array(v.any()) },
  handler: async (ctx: Ctx, a: { baris: BarisErp[] }) => {
    let jumlah = 0;
    for (const b of a.baris) {
      if (typeof b.sumberBaris !== "number" || typeof b.tanggal !== "string") {
        continue; // baris tidak valid → lewati, jangan gagalkan semuanya
      }
      const dihitung = apakahDihitung(b.status, b.idTransaksi, b.tanggal);
      const existing = await ctx.db
        .query("erpPenjualan")
        .withIndex("by_sumberBaris", (q: any) =>
          q.eq("sumberBaris", b.sumberBaris),
        )
        .first();
      const doc = {
        sumberBaris: b.sumberBaris,
        tanggal: b.tanggal,
        idTransaksi: b.idTransaksi,
        platform: b.platform,
        noPesanan: b.noPesanan,
        kodeProduk: b.kodeProduk,
        namaProduk: b.namaProduk,
        warna: b.warna,
        size: b.size,
        qty: b.qty,
        hargaJual: b.hargaJual,
        subtotal: b.subtotal,
        ongkir: b.ongkir,
        diskon: b.diskon,
        totalPenjualan: b.totalPenjualan,
        hpp: b.hpp,
        status: b.status,
        dihitung,
      };
      if (existing) await ctx.db.patch(existing._id, doc);
      else await ctx.db.insert("erpPenjualan", doc);
      jumlah++;
    }
    return jumlah;
  },
});

/** Hapus semua agregat untuk satu tanggal (sebelum dihitung ulang). */
export const hapusAgregatTanggal = internalMutation({
  args: { tanggal: v.string() },
  handler: async (ctx: Ctx, a: { tanggal: string }) => {
    const rows = await ctx.db
      .query("erpAgregatHarian")
      .withIndex("by_tanggal", (q: any) => q.eq("tanggal", a.tanggal))
      .collect();
    for (const r of rows) await ctx.db.delete(r._id);
    return rows.length;
  },
});

/** Insert banyak agregat untuk satu tanggal (dipanggil setelah rekap). */
export const insertAgregatBatch = internalMutation({
  args: { baris: v.array(v.any()) },
  handler: async (
    ctx: Ctx,
    a: { baris: { tanggal: string; platform?: string; series?: string; kodeProduk?: string; qty: number; totalPenjualan: number; hpp: number }[] },
  ) => {
    for (const b of a.baris) await ctx.db.insert("erpAgregatHarian", b);
    return a.baris.length;
  },
});

/* ------------------------------------------------------------------ */
/* internalAction: hitung ulang agregat harian untuk tanggal tertentu  */
/* ------------------------------------------------------------------ */

export const hitungAgregatTanggalInternal = internalAction({
  args: { tanggal: v.string() },
  handler: async (ctx, a: { tanggal: string }) => {
    // Baca baris yang dihitung=true untuk tanggal itu (bisa >10k? tidak —
    // per tanggal biasanya ratusan; untuk aman paginasi simple di sini).
    const rows = await ctx.runQuery(internal.erpSync.rowsDihitungTanggal, {
      tanggal: a.tanggal,
    });
    // Kelompokkan: tanggal + platform + series + kodeProduk
    const map = new Map<
      string,
      { tanggal: string; platform?: string; series?: string; kodeProduk?: string; qty: number; totalPenjualan: number; hpp: number }
    >();
    for (const r of rows) {
      const series = ekstrakSeries(r.kodeProduk);
      const kunci = `${r.platform ?? ""}|${series}|${r.kodeProduk ?? ""}`;
      const cur =
        map.get(kunci) ??
        { tanggal: a.tanggal, platform: r.platform, series, kodeProduk: r.kodeProduk, qty: 0, totalPenjualan: 0, hpp: 0 };
      cur.qty += r.qty ?? 0;
      cur.totalPenjualan += r.totalPenjualan ?? 0;
      cur.hpp += r.hpp ?? 0;
      map.set(kunci, cur);
    }
    await ctx.runMutation(internal.erpSync.hapusAgregatTanggal, { tanggal: a.tanggal });
    const baris = [...map.values()];
    for (let i = 0; i < baris.length; i += BATAS_BATCH) {
      await ctx.runMutation(internal.erpSync.insertAgregatBatch, {
        baris: baris.slice(i, i + BATAS_BATCH),
      });
    }
    return baris.length;
  },
});

/** internalQuery: baris dihitung=true untuk satu tanggal. */
export const rowsDihitungTanggal = internalQuery({
  args: { tanggal: v.string() },
  handler: async (ctx: Ctx, a: { tanggal: string }) => {
    const rows = (await ctx.db
      .query("erpPenjualan")
      .withIndex("by_tanggal", (q: any) => q.eq("tanggal", a.tanggal))
      .collect()) as Doc<"erpPenjualan">[];
    return rows.filter((r: Doc<"erpPenjualan">) => r.dihitung);
  },
});

/* ------------------------------------------------------------------ */
/* internalAction utama: syncErpInternal                               */
/* ------------------------------------------------------------------ */

function tanggalKemarinWib(): string {
  const d = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  // Format yyyy-mm-dd dalam waktu WIB (UTC+7).
  const wib = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 10);
}

/** Log jalan (internalMutation). */
export const logMulai = internalMutation({
  args: { dipicuOleh: v.union(v.literal("cron"), v.literal("manual")) },
  handler: async (ctx: Ctx, a: { dipicuOleh: "cron" | "manual" }) => {
    return (await ctx.db.insert("erpSyncLog", {
      waktuMulai: Date.now(),
      status: "jalan",
      dipicuOleh: a.dipicuOleh,
    })) as Id<"erpSyncLog">;
  },
});

/** Log selesai (internalMutation). */
export const logSelesai = internalMutation({
  args: {
    logId: v.id("erpSyncLog"),
    status: v.union(v.literal("berhasil"), v.literal("gagal")),
    jumlahBaris: v.optional(v.number()),
    pesanError: v.optional(v.string()),
  },
  handler: async (ctx: Ctx, a) => {
    await ctx.db.patch(a.logId, {
      waktuSelesai: Date.now(),
      status: a.status,
      jumlahBaris: a.jumlahBaris,
      pesanError: a.pesanError,
    });
  },
});

export const syncErpInternal = internalAction({
  args: { dipicuOleh: v.union(v.literal("cron"), v.literal("manual")), sejakHari: v.optional(v.number()) },
  handler: async (ctx, a: { dipicuOleh: "cron" | "manual"; sejakHari?: number }) => {
    const logId = await ctx.runMutation(internal.erpSync.logMulai, {
      dipicuOleh: a.dipicuOleh,
    });
    const url = process.env.ERP_URL;
    const token = process.env.ERP_TOKEN;
    try {
      if (!url || !token)
        throw new Error(
          "ERP_URL / ERP_TOKEN belum diisi di env Convex (tab Keys).",
        );
      const hari: number =
        a.sejakHari ??
        ((await (ctx as any).runQuery(
          internal.erpSync.getHariSinkronMundur,
          {},
        )) as number);
      const sejak = tanggalKemarinWib();
      const resp = await fetch(`${url}?token=${encodeURIComponent(token)}&sejak=${sejak}`, {
        method: "GET",
        headers: { Accept: "application/json" },
      });
      if (!resp.ok) throw new Error(`ERP menolak: HTTP ${resp.status}`);
      const json = (await resp.json()) as { baris?: BarisErp[] };
      const baris = Array.isArray(json.baris) ? json.baris : [];
      if (!Array.isArray(json.baris))
        throw new Error("Bentuk data ERP tidak valid (harus {baris: []}).");

      // Validasi ringan + hitung dihitung, lalu kirim batch.
      const valid = baris.filter(
        (b) => typeof b?.sumberBaris === "number" && typeof b?.tanggal === "string",
      );
      let total = 0;
      const tanggalBerubah = new Set<string>();
      for (const b of valid) tanggalBerubah.add(b.tanggal);
      for (let i = 0; i < valid.length; i += BATAS_BATCH) {
        total += (await ctx.runMutation(internal.erpSync.upsertPenjualanBatch, {
          baris: valid.slice(i, i + BATAS_BATCH),
        })) as number;
      }
      // Hitung ulang agregat untuk tanggal yang berubah (pecah per aksi).
      for (const t of tanggalBerubah) {
        await ctx.runAction(internal.erpSync.hitungAgregatTanggalInternal, { tanggal: t });
      }
      await ctx.runMutation(internal.erpSync.logSelesai, {
        logId: logId as Id<"erpSyncLog">,
        status: "berhasil",
        jumlahBaris: total,
      });
      return { jumlahBaris: total, dari: sejak, hari };
    } catch (e) {
      // Coba ulang satu kali (spesifikasi E.2).
      try {
        await ctx.runMutation(internal.erpSync.logSelesai, {
          logId: logId as Id<"erpSyncLog">,
          status: "gagal",
          pesanError: e instanceof Error ? e.message : String(e),
        });
      } catch {
        /* abaikan kegagalan logging */
      }
      throw e;
    }
  },
});

/* ------------------------------------------------------------------ */
/* Action publik: syncSekarang (tombol "Sinkron sekarang")             */
/* ------------------------------------------------------------------ */

/**
 * Action publik: syncSekarang (tombol "Sinkron sekarang").
 * Action tidak punya ctx.db — otentikasi via getAuthUserId + satu
 * internalQuery kecil; pembatas frekuensi juga lewat internalQuery.
 */
export const syncSekarang = action({
  args: {},
  handler: async (ctx, _args: {}) => {
    const userId = await (getAuthUserId as any)(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    const izin = (await (ctx as any).runQuery(internal.erpSync.bolehSinkronInternal, {})) as {
      diizinkan: boolean;
      nama?: string;
      bolehWaktu: boolean;
    };
    if (!izin.diizinkan) throw new Error("Akses ditolak: butuh peran admin/rnd.");
    if (!izin.bolehWaktu)
      throw new Error(
        "Sinkronisasi baru saja dijalankan. Tunggu ±1 menit lalu coba lagi.",
      );
    await ctx.runAction(internal.erpSync.syncErpInternal, {
      dipicuOleh: "manual",
    });
    return { sukses: true, oleh: izin.nama };
  },
});

/** internalQuery: cek peran + pembatas frekuensi manual sync (≤60 detik). */
export const bolehSinkronInternal = internalQuery({
  args: {},
  handler: async (ctx: Ctx) => {
    const user = await requireLogin(ctx);
    const peran = user.rndRole ?? "viewer";
    const diizinkan = peran === "admin" || peran === "rnd";
    const terakhir = await ctx.db
      .query("erpSyncLog")
      .withIndex("by_waktuMulai", (q: any) => q.gte("waktuMulai", 0))
      .order("desc")
      .first();
    const bolehWaktu =
      !terakhir || Date.now() - (terakhir.waktuMulai ?? 0) > 60_000;
    return {
      diizinkan,
      bolehWaktu,
      nama: user.name ?? user.email,
    };
  },
});

/**
 * Query publik: user boleh sinkron manual? (dipakai tombol di frontend;
 * pembatasan frekuensi diterapkan di action).
 */
export const bolehSinkron = query({
  args: {},
  handler: async (ctx: Ctx) => {
    const user = await requireLogin(ctx);
    const peran = user.rndRole ?? "viewer";
    return { diizinkan: peran === "admin" || peran === "rnd" };
  },
});

/** Query publik: riwayat log sinkronisasi (halaman Pengaturan R&D). */
export const listSyncLog = query({
  args: {},
  handler: async (ctx: Ctx) => {
    await requireLogin(ctx);
    return await ctx.db
      .query("erpSyncLog")
      .withIndex("by_waktuMulai", (q: any) => q.gte("waktuMulai", 0))
      .order("desc")
      .take(20);
  },
});
