/**
 * Data sinkron ERP (log, upsert, agregat, status, rekonsiliasi).
 * Terpisah dari rnd/erp.ts (action Node.js) karena Convex hanya mengizinkan
 * actions dalam modul "use node" — query/mutation berjalan di runtime bawaan.
 */
import { internalMutation, internalQuery, query } from "../_generated/server";
import { v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { ekstrakSeries } from "../lib/erpRules";
import { requireRndLihat, type Ctx } from "./auth";
import { DEFAULT_PARAM } from "./proyek";

/* ------------------------------------------------------------------ */
/* Helper internal untuk action sinkron (rnd/erp.ts)                   */
/* ------------------------------------------------------------------ */

/** Log mulai sinkron (dipanggil internal sebelum fetch). */
export const mulaiSinkronLog = internalMutation({
  args: { dipicuOleh: v.union(v.literal("cron"), v.literal("manual")) },
  handler: async (ctx, a) => {
    const id = await ctx.db.insert("rnd_erpSyncLog", {
      waktuMulai: Date.now(),
      status: "jalan",
      dipicuOleh: a.dipicuOleh,
    });
    return id;
  },
});

/** Log selesai / gagal sinkron. */
export const selesaiSinkronLog = internalMutation({
  args: {
    logId: v.id("rnd_erpSyncLog"),
    status: v.union(v.literal("berhasil"), v.literal("gagal")),
    jumlahBaris: v.optional(v.number()),
    tanggalAgregat: v.optional(v.number()),
    pesanError: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    await ctx.db.patch(a.logId, {
      waktuSelesai: Date.now(),
      status: a.status,
      jumlahBaris: a.jumlahBaris,
      pesanError: a.pesanError,
    });
  },
});

/** internalQuery: parameter R&D (dipakai action sinkron). */
export const paramInternal = internalQuery({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db
      .query("rnd_pengaturan")
      .withIndex("by_key", (q: any) => q.eq("key", "rnd"))
      .first();
    return { ...DEFAULT_PARAM, ...(row ?? {}) };
  },
});

/**
 * internalQuery: koneksi ERP (URL + token) dari database — diisi lewat UI
 * halaman ERP. Token hanya beredar di sisi server, tidak ke klien.
 */
export const koneksiInternal = internalQuery({
  args: {},
  handler: async (ctx) => {
    const row = (await ctx.db
      .query("rnd_pengaturan")
      .withIndex("by_key", (q: any) => q.eq("key", "rnd"))
      .first()) as Doc<"rnd_pengaturan"> | null;
    return { url: row?.erpUrl, token: row?.erpToken };
  },
});

/** Upsert satu baris ERP berdasarkan sumberBaris (kunci baris sheet). */
export const upsertBaris = internalMutation({
  args: { baris: v.any() },
  handler: async (ctx, a: { baris: any }) => {
    const b = a.baris as {
      sumberBaris: number;
      tanggal: string;
      dihitung: boolean;
    };
    const lama = (await ctx.db
      .query("rnd_erpPenjualan")
      .withIndex("by_sumberBaris", (q: any) => q.eq("sumberBaris", b.sumberBaris))
      .first()) as Doc<"rnd_erpPenjualan"> | null;
    if (lama) {
      await ctx.db.patch(lama._id, b as any);
      return "patch" as const;
    }
    await ctx.db.insert("rnd_erpPenjualan", b as any);
    return "insert" as const;
  },
});

/**
 * Membangun ulang rekap harian untuk SEBUAH DAFTAR tanggal (yyyy-MM-dd).
 * Agregat dihitung HANYA dari baris dihitung=true, per
 * (tanggal, platform, series, kodeProduk) agar filter dashboard fleksibel.
 * Return: jumlah grup agregat yang ditulis untuk semua tanggal.
 */
export const bangunAgregat = internalMutation({
  args: { tanggal: v.array(v.string()) },
  handler: async (ctx, a: { tanggal: string[] }) => {
    let ditulis = 0;
    for (const tanggal of a.tanggal) {
      const lama = (await ctx.db
        .query("rnd_erpAgregatHarian")
        .withIndex("by_tanggal", (q: any) => q.eq("tanggal", tanggal))
        .collect()) as Doc<"rnd_erpAgregatHarian">[];
      for (const row of lama) await ctx.db.delete(row._id);
      const baris = (await ctx.db
        .query("rnd_erpPenjualan")
        .withIndex("by_tanggal", (q: any) => q.eq("tanggal", tanggal))
        .collect()) as Doc<"rnd_erpPenjualan">[];
      const grup = new Map<
        string,
        { platform: string; series: string; kodeProduk: string; qty: number; total: number }
      >();
      for (const b of baris) {
        if (!b.dihitung) continue;
        const platform = b.platform ?? "";
        const series = b.series ?? "";
        const kodeProduk = b.kodeProduk ?? "";
        const key = `${platform}|${series}|${kodeProduk}`;
        const g = grup.get(key) ?? { platform, series, kodeProduk, qty: 0, total: 0 };
        g.qty += b.qty ?? 0;
        g.total += b.totalPenjualan ?? 0;
        grup.set(key, g);
      }
      for (const g of grup.values()) {
        await ctx.db.insert("rnd_erpAgregatHarian", {
          tanggal,
          platform: g.platform || undefined,
          series: g.series || undefined,
          kodeProduk: g.kodeProduk || undefined,
          qty: g.qty,
          totalPenjualan: Math.round(g.total),
        });
      }
      ditulis += grup.size;
    }
    return ditulis;
  },
});

/* ------------------------------------------------------------------ */
/* Query untuk halaman ERP R&D                                          */
/* ------------------------------------------------------------------ */

/** Status sinkron terakhir + ukuran cache, untuk halaman ERP R&D. */
export const statusSinkron = query({
  args: {},
  handler: async (ctx: Ctx) => {
    await requireRndLihat(ctx);
    const log = await ctx.db
      .query("rnd_erpSyncLog")
      .withIndex("by_waktuMulai", (q: any) => q.gte("waktuMulai", 0))
      .order("desc")
      .first();
    const baris = (await ctx.db
      .query("rnd_erpPenjualan")
      .withIndex("by_sumberBaris", (q: any) => q.gte("sumberBaris", 0))
      .collect()) as Doc<"rnd_erpPenjualan">[];
    const dihitung = baris.filter((b) => b.dihitung).length;
    const tanggalMin = baris.reduce<string | null>(
      (m, b) => (m === null || b.tanggal < m ? b.tanggal : m),
      null,
    );
    const tanggalMax = baris.reduce<string | null>(
      (m, b) => (m === null || b.tanggal > m ? b.tanggal : m),
      null,
    );
    return {
      log,
      jumlahBaris: baris.length,
      dihitung,
      tanggalMin,
      tanggalMax,
    };
  },
});

/**
 * Rekonsiliasi ERP vs gudang (Fase 2): qty & omzet per series dari ERP
 * DIBANDINGKAN dengan qty barang keluar penjualan normal (outCategory
 * "sale", non-retur) dari movements selama rentang tanggal (start..end, ms).
 * Selisih = qtyGudang − qtyERP: positif → gudang keluar lebih banyak.
 */
export const rekonsiliasi = query({
  args: { start: v.number(), end: v.number() },
  handler: async (ctx: Ctx, a) => {
    await requireRndLihat(ctx);
    if (!(a.end > a.start)) throw new Error("Rentang periode tidak valid.");
    const DAY = 24 * 60 * 60 * 1000;
    const fYmd = (ms: number) =>
      new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);
    const d0 = fYmd(a.start);
    const d1 = fYmd(a.end);

    const baris = (await ctx.db
      .query("rnd_erpPenjualan")
      .withIndex("by_sumberBaris", (q: any) => q.gte("sumberBaris", 0))
      .collect()) as Doc<"rnd_erpPenjualan">[];
    const movements = (await ctx.db.query("movements").collect()).filter(
      (m: any) => m.movedAt >= a.start && m.movedAt < a.end,
    );
    const products = (await ctx.db.query("products").collect()) as Doc<"products">[];
    const byId = new Map(products.map((p) => [String(p._id), p]));

    // Agregat ERP per series (dihitung saja).
    const erp = new Map<string, { qty: number; omzet: number }>();
    for (const b of baris) {
      if (!b.dihitung) continue;
      if (b.tanggal < d0 || b.tanggal >= d1) continue;
      const key = b.series || ekstrakSeries(b.kodeProduk);
      const g = erp.get(key) ?? { qty: 0, omzet: 0 };
      g.qty += b.qty ?? 0;
      g.omzet += b.totalPenjualan ?? 0;
      erp.set(key, g);
    }
    // Agregat gudang per series (keluar penjualan normal, bukan retur).
    const gudang = new Map<string, { qty: number; nilai: number }>();
    const perHari = new Map<string, { qtyErp: number; qtyGudang: number }>();
    for (const m of movements) {
      if (m.type !== "out" || m.isReturn === true || m.toDefect === true) continue;
      if (m.outCategory !== "sale") continue;
      const p = byId.get(String(m.productId));
      if (!p) continue;
      const key = ekstrakSeries(p.code);
      const g = gudang.get(key) ?? { qty: 0, nilai: 0 };
      g.qty += m.quantity;
      g.nilai += m.quantity * (p.sellingPrice ?? 0);
      gudang.set(key, g);
      const ymd = fYmd(m.movedAt);
      if (ymd >= d0 && ymd < d1) {
        const h = perHari.get(ymd) ?? { qtyErp: 0, qtyGudang: 0 };
        h.qtyGudang += m.quantity;
        perHari.set(ymd, h);
      }
    }

    const series = [...new Set([...erp.keys(), ...gudang.keys()])].sort();
    const rows = series.map((s) => {
      const e = erp.get(s) ?? { qty: 0, omzet: 0 };
      const w = gudang.get(s) ?? { qty: 0, nilai: 0 };
      return {
        series: s,
        qtyErp: e.qty,
        omzetErp: Math.round(e.omzet),
        qtyGudang: w.qty,
        nilaiGudang: Math.round(w.nilai),
        selisih: w.qty - e.qty,
      };
    });
    const tot = (fn: (r: (typeof rows)[number]) => number) =>
      rows.reduce((s, r) => s + fn(r), 0);

    const tanggalList: string[] = [];
    for (let t = a.start; t < a.end; t += DAY) tanggalList.push(fYmd(t));
    const perHariErp = (await ctx.db
      .query("rnd_erpAgregatHarian")
      .withIndex("by_tanggal", (q: any) => q.gte("tanggal", d0))
      .collect()) as Doc<"rnd_erpAgregatHarian">[];
    for (const agg of perHariErp) {
      if (agg.tanggal < d0 || agg.tanggal >= d1) continue;
      const h = perHari.get(agg.tanggal) ?? { qtyErp: 0, qtyGudang: 0 };
      h.qtyErp += agg.qty;
      perHari.set(agg.tanggal, h);
    }
    return {
      rows,
      total: {
        qtyErp: tot((r) => r.qtyErp),
        omzetErp: tot((r) => r.omzetErp),
        qtyGudang: tot((r) => r.qtyGudang),
        nilaiGudang: tot((r) => r.nilaiGudang),
        selisih: tot((r) => r.selisih),
      },
      perHari: tanggalList
        .map((t) => ({ tanggal: t, ...(perHari.get(t) ?? { qtyErp: 0, qtyGudang: 0 }) }))
        .filter((r) => r.qtyErp > 0 || r.qtyGudang > 0)
        .slice(-45),
      cacheRentang: { d0, d1 },
    };
  },
});
