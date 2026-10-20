/**
 * Fungsi Convex Dashboard R&D — Proyek, Gate 1-2, Sampel, Costing (Fase 1).
 * Semua fungsi publik memanggil requireRndRole di awal (spesifikasi bag. I).
 */
import { v } from "convex/values";
import { query, mutation, internalQuery } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import {
  requireRndRole,
  requireLogin,
  catatLog,
  type Ctx,
  type RndPeran,
} from "./lib/rndAuth";
import {
  kpiPipeline,
  hitungCosting,
  TAHAPAN_PIPELINE,
  angkaWajar,
  type Tahap,
  type ProyekUntukKpi,
} from "./lib/kpi";
import { api, internal } from "./_generated/api";

/* ------------------------------------------------------------------ */
/* Pengaturan parameter R&D (tabel rndPengaturan, key "rnd")           */
/* ------------------------------------------------------------------ */

/** Nilai default parameter (spesifikasi bagian D). */
export const DEFAULT_PARAM = {
  targetMarginPersen: 55,
  targetSellThrough14Hari: 30,
  targetSellThrough30Hari: 55,
  batasRasioRetur: 8,
  batasRejectRate: 3,
  batasRevisiSampel: 3,
  batasHariMacetPerTahap: 14,
  toleransiSelisihHPP: 5,
  bobotDampak: 40,
  bobotKelayakan: 35,
  bobotBiaya: 25,
  batasSkorIde: 3,
  toleransiRilis: 3,
  hariSinkronMundur: 90,
} as const;

export type ParamRnd = typeof DEFAULT_PARAM;

/** Query publik: baca parameter R&D (semua pengguna login boleh lihat). */
export const getPengaturan = query({
  args: {},
  handler: async (ctx: Ctx) => {
    await requireLogin(ctx);
    const row = await ctx.db
      .query("rndPengaturan")
      .withIndex("by_key", (q: any) => q.eq("key", "rnd"))
      .first();
    return row ? { ...DEFAULT_PARAM, ...row } : { ...DEFAULT_PARAM };
  },
});

/** Mutation: simpan parameter (hanya admin R&D). Validasi rentang wajar. */
export const simpanPengaturan = mutation({
  args: {
    targetMarginPersen: v.number(),
    targetSellThrough14Hari: v.number(),
    targetSellThrough30Hari: v.number(),
    batasRasioRetur: v.number(),
    batasRejectRate: v.number(),
    batasRevisiSampel: v.number(),
    batasHariMacetPerTahap: v.number(),
    toleransiSelisihHPP: v.number(),
    bobotDampak: v.number(),
    bobotKelayakan: v.number(),
    bobotBiaya: v.number(),
    batasSkorIde: v.number(),
    toleransiRilis: v.number(),
    hariSinkronMundur: v.number(),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndRole(ctx, ["admin"]);
    // Validasi rentang wajar (spesifikasi bag. I).
    const pct = [a.targetMarginPersen, a.targetSellThrough14Hari, a.targetSellThrough30Hari, a.batasRasioRetur, a.batasRejectRate, a.toleransiSelisihHPP];
    for (const p of pct) {
      if (!Number.isFinite(p) || p < 0 || p > 100)
        throw new Error("Persentase harus 0-100.");
    }
    if (
      !angkaWajar(a.batasRevisiSampel, 50) ||
      !angkaWajar(a.batasHariMacetPerTahap, 365) ||
      !angkaWajar(a.toleransiRilis, 30) ||
      !angkaWajar(a.hariSinkronMundur, 730) ||
      !angkaWajar(a.batasSkorIde, 5)
    ) {
      throw new Error("Nilai parameter di luar rentang wajar.");
    }
    if (a.bobotDampak + a.bobotKelayakan + a.bobotBiaya !== 100) {
      throw new Error("Total bobot skor harus 100.");
    }
    const existing = await ctx.db
      .query("rndPengaturan")
      .withIndex("by_key", (q: any) => q.eq("key", "rnd"))
      .first();
    const vals = { key: "rnd", ...a };
    if (existing) await ctx.db.patch(existing._id, vals);
    else await ctx.db.insert("rndPengaturan", vals);
    await catatLog(ctx, user, "ubah_pengaturan", "rndPengaturan", undefined, JSON.stringify(a));
  },
});

/* ------------------------------------------------------------------ */
/* Proyek                                                              */
/* ------------------------------------------------------------------ */

const TAHAP_VALID = [...TAHAPAN_PIPELINE, "Dibatalkan"] as string[];

/** Query daftar proyek (belum dihapus) untuk kanban & ringkasan. */
export const listProyek = query({
  args: {},
  handler: async (ctx: Ctx): Promise<Doc<"rndProyek">[]> => {
    await requireLogin(ctx);
    const rows = await ctx.db.query("rndProyek").collect();
    return (rows as Doc<"rndProyek">[])
      .filter((r) => !r.dihapus)
      .sort((a, b) => b.tanggalUpdateTahap - a.tanggalUpdateTahap);
  },
});

/** Query satu proyek + riwayat tahap + sampel + costing (halaman detail). */
export const getProyek = query({
  args: { id: v.id("rndProyek") },
  handler: async (ctx: Ctx, a: { id: Id<"rndProyek"> }) => {
    await requireLogin(ctx);
    const proyek = await ctx.db.get(a.id);
    if (!proyek || (proyek as Doc<"rndProyek">).dihapus) return null;
    const riwayat = await ctx.db
      .query("rndRiwayatTahap")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.id))
      .order("desc")
      .take(100);
    const sampel = await ctx.db
      .query("rndSampel")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.id))
      .collect();
    const costing = await ctx.db
      .query("rndCosting")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.id))
      .order("desc")
      .collect();
    const log = await ctx.db
      .query("rndLog")
      .withIndex("by_waktu", (q: any) => q.gte("waktu", 0))
      .order("desc")
      .take(30);
    return {
      proyek,
      riwayat: riwayat.filter(
        (r: Doc<"rndRiwayatTahap">) => String(r.proyekId) === String(a.id),
      ),
      sampel,
      costing,
      log,
    };
  },
});

/** Buat proyek baru (admin / rnd). */
export const buatProyek = mutation({
  args: {
    nama: v.string(),
    series: v.string(),
    kategori: v.union(
      v.literal("Dress"),
      v.literal("One Set"),
      v.literal("Pashmina"),
      v.literal("Khiban"),
      v.literal("Lainnya"),
    ),
    deskripsi: v.optional(v.string()),
    pic: v.optional(v.string()),
    tanggalMulai: v.number(),
    targetRilis: v.optional(v.number()),
    prioritas: v.union(
      v.literal("Tinggi"),
      v.literal("Sedang"),
      v.literal("Rendah"),
    ),
    targetHargaJual: v.optional(v.number()),
    targetHPP: v.optional(v.number()),
    skorDampak: v.optional(v.number()),
    skorKelayakan: v.optional(v.number()),
    skorBiaya: v.optional(v.number()),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndRole(ctx, ["admin", "rnd"]);
    if (!a.nama.trim()) throw new Error("Nama proyek wajib diisi.");
    if (!a.series.trim()) throw new Error("Series wajib diisi.");
    if (a.targetRilis !== undefined && a.targetRilis < a.tanggalMulai)
      throw new Error("Target rilis tidak boleh sebelum tanggal mulai.");
    for (const s of [a.skorDampak, a.skorKelayakan, a.skorBiaya] as (number | undefined)[]) {
      if (s !== undefined && (s < 1 || s > 5))
        throw new Error("Skor harus 1-5.");
    }
    const now = Date.now();
    const id = await ctx.db.insert("rndProyek", {
      ...a,
      tahap: "Ide",
      tanggalUpdateTahap: now,
      statusGate1: "Belum",
      statusGate2: "Belum",
      statusGate3: "Belum",
      createdBy: user._id,
    });
    await ctx.db.insert("rndRiwayatTahap", {
      proyekId: id,
      dariTahap: "",
      keTahap: "Ide",
      tanggal: now,
      oleh: user.name || user.email,
    });
    await catatLog(ctx, user, "buat", "rndProyek", String(id), a.nama);
    return id;
  },
});

/** Soft delete proyek (admin). */
export const hapusProyek = mutation({
  args: { id: v.id("rndProyek") },
  handler: async (ctx: Ctx, a: { id: Id<"rndProyek"> }) => {
    const user = await requireRndRole(ctx, ["admin"]);
    await ctx.db.patch(a.id, { dihapus: true });
    await catatLog(ctx, user, "hapus", "rndProyek", String(a.id));
  },
});

/* ------------------------------- Gate helper ------------------------------- */

type CekGate = {
  lulus: boolean;
  itemKurang: string[];
};

/**
 * Gate 1 (sebelum tahap "Sampel"): skor ide di atas batas,
 * targetHPP & targetHargaJual terisi.
 */
export function cekGate1(
  p: Doc<"rndProyek">,
  param: ParamRnd,
): CekGate {
  const itemKurang: string[] = [];
  const skor =
    ((p.skorDampak ?? 0) * param.bobotDampak +
      (p.skorKelayakan ?? 0) * param.bobotKelayakan +
      (p.skorBiaya ?? 0) * param.bobotBiaya) /
    100;
  if (p.skorDampak === undefined || p.skorKelayakan === undefined || p.skorBiaya === undefined)
    itemKurang.push("Skor dumрak/kelayakan/biaya belum lengkap (1-5)");
  else if (skor < param.batasSkorIde)
    itemKurang.push(`Skor ide (${skor.toFixed(2)}) < batas ${param.batasSkorIde}`);
  if (!p.targetHPP) itemKurang.push("Target HPP belum diisi");
  if (!p.targetHargaJual) itemKurang.push("Target harga jual belum diisi");
  return { lulus: itemKurang.length === 0, itemKurang };
}

/**
 * Gate 2 (sebelum tahap "Produksi"): ada sampel Disetujui,
 * margin costing terbaru >= target, HPP costing tidak lebih dari
 * toleransi di atas targetHPP, target harga jual terisi.
 */
export function cekGate2(
  p: Doc<"rndProyek">,
  sampelDisetujui: number,
  costingTerbaru: Doc<"rndCosting"> | undefined,
  param: ParamRnd,
): CekGate {
  const itemKurang: string[] = [];
  if (sampelDisetujui === 0) itemKurang.push("Belum ada sampel berstatus Disetujui");
  if (!costingTerbaru) itemKurang.push("Belum ada costing");
  if (!p.targetHargaJual) itemKurang.push("Target harga jual belum diisi");
  if (costingTerbaru && p.targetHargaJual) {
    const h = hitungCosting(costingTerbaru as any, param.targetMarginPersen, p.targetHPP);
    if (h.marginPersen < param.targetMarginPersen)
      itemKurang.push(
        `Margin costing ${h.marginPersen.toFixed(1)}% < target ${param.targetMarginPersen}%`,
      );
    if (h.selisihHppVsTargetPersen !== null && h.selisihHppVsTargetPersen > param.toleransiSelisihHPP)
      itemKurang.push(
        `HPP costing melebihi target ${param.toleransiSelisihHPP}% (selisih ${h.selisihHppVsTargetPersen.toFixed(1)}%)`,
      );
  }
  return { lulus: itemKurang.length === 0, itemKurang };
}

/** Query internal: sampel disetujui + costing terbaru per proyek. */
export const gateDataInternal = internalQuery({
  args: { proyekId: v.id("rndProyek") },
  handler: async (
    ctx: Ctx,
    a: { proyekId: Id<"rndProyek"> },
  ): Promise<{ sampelDisetujui: number; costingTerbaru?: Doc<"rndCosting"> }> => {
    const sampel = await ctx.db
      .query("rndSampel")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.proyekId))
      .collect();
    const costing = await ctx.db
      .query("rndCosting")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.proyekId))
      .order("desc")
      .first();
    return {
      sampelDisetujui: (sampel as Doc<"rndSampel">[]).filter(
      (s: Doc<"rndSampel">) => s.status === "Disetujui",
    ).length,
      costingTerbaru: costing as Doc<"rndCosting"> | undefined,
    };
  },
});

/**
 * Perpindahan tahap lewat SATU mutation: memperbarui tanggalUpdateTahap,
 * menambah riwayatTahap, mencatat log. Ketentuan gate dicek di server;
 * admin boleh paksa lanjut dengan alasan tertulis (spesifikasi bag. H).
 */
export const pindahTahap = mutation({
  args: {
    proyekId: v.id("rndProyek"),
    keTahap: v.string(),
    paksaLanjut: v.optional(v.boolean()),
    alasanPaksa: v.optional(v.string()),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndRole(ctx, ["admin", "rnd", "produksi"]);
    const admin = (user.rndRole ?? "viewer") === "admin";
    if (a.paksaLanjut && !admin)
      throw new Error("Hanya admin yang boleh paksa lanjut.");
    if (a.paksaLanjut && !(a.alasanPaksa ?? "").trim())
      throw new Error("Paksa lanjut wajib menyertakan alasan tertulis.");

    const proyek = (await ctx.db.get(a.proyekId)) as Doc<"rndProyek"> | null;
    if (!proyek || proyek.dihapus) throw new Error("Proyek tidak ditemukan.");
    if (!TAHAP_VALID.includes(a.keTahap))
      throw new Error("Tahap tidak valid.");

    const paramRow = await ctx.db
      .query("rndPengaturan")
      .withIndex("by_key", (q: any) => q.eq("key", "rnd"))
      .first();
    const param: ParamRnd = { ...DEFAULT_PARAM, ...(paramRow ?? {}) };

    // Gate dicek ketika menuju tahap yang bergantung padanya.
    let gateDilewati = "";
    if (a.keTahap === "Sampel" && proyek.statusGate1 !== "Go") {
      const g = cekGate1(proyek, param);
      if (!g.lulus) {
        if (!a.paksaLanjut)
          throw new Error(
            "Gate 1 belum lulus: " + g.itemKurang.join("; "),
          );
        gateDilewati = "Gate 1 (paksa lanjut)";
      }
    }
    if (a.keTahap === "Produksi" && proyek.statusGate2 !== "Go") {
      // Mutation TIDAK boleh ctx.runQuery — baca langsung dari db.
      const sampelGate = (await ctx.db
        .query("rndSampel")
        .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.proyekId))
        .collect()) as Doc<"rndSampel">[];
      const costingGate = await ctx.db
        .query("rndCosting")
        .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.proyekId))
        .order("desc")
        .first();
      const gd = {
        sampelDisetujui: sampelGate.filter(
          (s: Doc<"rndSampel">) => s.status === "Disetujui",
        ).length,
        costingTerbaru: costingGate as Doc<"rndCosting"> | undefined,
      };
      const g = cekGate2(
        proyek,
        gd.sampelDisetujui,
        gd.costingTerbaru,
        param,
      );
      if (!g.lulus) {
        if (!a.paksaLanjut)
          throw new Error("Gate 2 belum lulus: " + g.itemKurang.join("; "));
        gateDilewati = "Gate 2 (paksa lanjut)";
      }
    }

    const now = Date.now();
    await ctx.db.patch(a.proyekId, { tahap: a.keTahap, tanggalUpdateTahap: now });
    await ctx.db.insert("rndRiwayatTahap", {
      proyekId: a.proyekId,
      dariTahap: proyek.tahap,
      keTahap: a.keTahap,
      tanggal: now,
      oleh: user.name || user.email,
      alasanPaksaLanjut: a.paksaLanjut ? a.alasanPaksa : undefined,
    });
    // Auto-set status gate ketika melewati titiknya.
    if (a.keTahap === "Sampel" ||
        (TAHAPAN_PIPELINE as readonly string[]).indexOf(a.keTahap) >
          (TAHAPAN_PIPELINE as readonly string[]).indexOf("Sampel"))
      if (proyek.statusGate1 === "Belum")
        await ctx.db.patch(a.proyekId, { statusGate1: "Go" });
    if (a.keTahap === "Produksi" ||
        (TAHAPAN_PIPELINE as readonly string[]).indexOf(a.keTahap) >
          (TAHAPAN_PIPELINE as readonly string[]).indexOf("Produksi"))
      if (proyek.statusGate2 === "Belum")
        await ctx.db.patch(a.proyekId, { statusGate2: "Go" });
    if (a.keTahap === "Rilis" && proyek.statusGate3 === "Belum")
      await ctx.db.patch(a.proyekId, {
        statusGate3: "Go",
        tanggalRilis: now,
      });
    await catatLog(
      ctx,
      user,
      "pindah_tahap",
      "rndProyek",
      String(a.proyekId),
      `${proyek.tahap} → ${a.keTahap}${gateDilewati ? " · " + gateDilewati : ""}`,
    );
  },
});

/* ------------------------------------------------------------------ */
/* Sampel                                                              */
/* ------------------------------------------------------------------ */

/** Query sampel satu proyek. */
export const listSampel = query({
  args: { proyekId: v.id("rndProyek") },
  handler: async (ctx: Ctx, a: { proyekId: Id<"rndProyek"> }) => {
    await requireLogin(ctx);
    return await ctx.db
      .query("rndSampel")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.proyekId))
      .collect();
  },
});

/** Tambah sampel (admin/rnd). Versi otomatis = jumlah sampel proyek + 1. */
export const tambahSampel = mutation({
  args: {
    proyekId: v.id("rndProyek"),
    konveksi: v.optional(v.string()),
    tanggalKirim: v.optional(v.number()),
    tanggalTerima: v.optional(v.number()),
    biayaSampel: v.optional(v.number()),
    status: v.union(
      v.literal("Dikerjakan"),
      v.literal("Diterima"),
      v.literal("Revisi"),
      v.literal("Disetujui"),
      v.literal("Ditolak"),
    ),
    catatanRevisi: v.optional(v.string()),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndRole(ctx, ["admin", "rnd"]);
    if (a.tanggalKirim && a.tanggalTerima && a.tanggalTerima < a.tanggalKirim)
      throw new Error("Tanggal terima tidak boleh sebelum tanggal kirim.");
    if (!angkaWajar(a.biayaSampel)) throw new Error("Biaya sampel tidak wajar.");
    const existing = await ctx.db
      .query("rndSampel")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.proyekId))
      .collect();
    const { proyekId, ...rest } = a;
    const id = await ctx.db.insert("rndSampel", {
      proyekId,
      ...rest,
      versi: existing.length + 1,
      createdBy: user._id,
    });
    await catatLog(ctx, user, "tambah", "rndSampel", String(id));
    return id;
  },
});

/** Ubah status sampel (mis. saat sampel fisik diterima / disetujui). */
export const ubahStatusSampel = mutation({
  args: {
    sampelId: v.id("rndSampel"),
    status: v.union(
      v.literal("Dikerjakan"),
      v.literal("Diterima"),
      v.literal("Revisi"),
      v.literal("Disetujui"),
      v.literal("Ditolak"),
    ),
    catatanRevisi: v.optional(v.string()),
    tanggalTerima: v.optional(v.number()),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndRole(ctx, ["admin", "rnd"]);
    const { sampelId, ...rest } = a;
    await ctx.db.patch(sampelId, rest);
    await catatLog(ctx, user, "ubah_status", "rndSampel", String(sampelId), a.status);
  },
});

/* ------------------------------------------------------------------ */
/* Costing                                                             */
/* ------------------------------------------------------------------ */

/** Query costing satu proyek (semua versi). */
export const listCosting = query({
  args: { proyekId: v.id("rndProyek") },
  handler: async (ctx: Ctx, a: { proyekId: Id<"rndProyek"> }) => {
    await requireLogin(ctx);
    return await ctx.db
      .query("rndCosting")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.proyekId))
      .order("desc")
      .collect();
  },
});

/**
 * Simpan versi costing baru. hppTotal / margin TIDAK disimpan manual —
 * selalu dihitung modul kpi.ts (spesifikasi bag. C).
 */
export const simpanCosting = mutation({
  args: {
    proyekId: v.id("rndProyek"),
    kodeProduk: v.optional(v.string()),
    konsumsiKainMeter: v.optional(v.number()),
    hargaPerMeter: v.optional(v.number()),
    biayaKain: v.optional(v.number()),
    biayaJahit: v.optional(v.number()),
    biayaAksesori: v.optional(v.number()),
    biayaPackaging: v.optional(v.number()),
    biayaQC: v.optional(v.number()),
    biayaLain: v.optional(v.number()),
    hargaJual: v.optional(v.number()),
    catatan: v.optional(v.string()),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndRole(ctx, ["admin", "rnd"]);
    const numFields = [
      a.konsumsiKainMeter, a.hargaPerMeter, a.biayaKain, a.biayaJahit,
      a.biayaAksesori, a.biayaPackaging, a.biayaQC, a.biayaLain, a.hargaJual,
    ] as (number | undefined)[];
    for (const n of numFields) {
      if (!angkaWajar(n)) throw new Error("Biaya tidak boleh negatif / tidak wajar.");
    }
    const existing = await ctx.db
      .query("rndCosting")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.proyekId))
      .collect();
    const { proyekId, ...rest } = a;
    const id = await ctx.db.insert("rndCosting", {
      proyekId,
      ...rest,
      versiCosting: existing.length + 1,
      tanggal: Date.now(),
      createdBy: user._id,
    });
    await catatLog(ctx, user, "simpan", "rndCosting", String(id), `versi ${existing.length + 1}`);
    return id;
  },
});

/* ------------------------------------------------------------------ */
/* Ringkasan KPI pipeline (untuk halaman Ringkasan)                    */
/* ------------------------------------------------------------------ */

/** Query ringkasan pipeline; mengembalikan KPI + daftar proyek mentah. */
export const ringkasanPipeline = query({
  args: {},
  handler: async (ctx: Ctx) => {
    await requireLogin(ctx);
    const proyek = ((await ctx.db.query("rndProyek").collect()) as Doc<"rndProyek">[]).filter(
      (p: Doc<"rndProyek">) => !p.dihapus,
    );
    const paramRow = await ctx.db
      .query("rndPengaturan")
      .withIndex("by_key", (q: any) => q.eq("key", "rnd"))
      .first();
    const param: ParamRnd = { ...DEFAULT_PARAM, ...(paramRow ?? {}) };
    // "Hari ini" pakai awal hari WIB (UTC+7) supaya deterministik.
    const DAY = 24 * 60 * 60 * 1000;
    const hariIniWib = Math.floor(
      (Date.now() + 7 * 60 * 60 * 1000) / DAY,
    ) * DAY - 7 * 60 * 60 * 1000;
    const kpi = kpiPipeline(
      proyek.map((p) => ({
        _id: String(p._id),
        tahap: p.tahap,
        prioritas: p.prioritas,
        targetRilis: p.targetRilis,
        tanggalUpdateTahap: p.tanggalUpdateTahap,
        tanggalRilis: p.tanggalRilis,
      })) as ProyekUntukKpi[],
      hariIniWib,
      param.batasHariMacetPerTahap,
      param.toleransiRilis,
    );
    return { kpi, proyek, param };
  },
});

/* ------------------------------------------------------------------ */
/* Peran R&D (halaman Pengaturan R&D)                                  */
/* ------------------------------------------------------------------ */

/** Query daftar pengguna + peran R&D (admin saja boleh ubah). */
export const listUsersRnd = query({
  args: {},
  handler: async (ctx: Ctx) => {
    await requireLogin(ctx);
    const rows = await ctx.db.query("users").collect();
    return rows.map((u: Doc<"users">) => ({
      _id: String(u._id),
      name: u.name,
      email: u.email,
      rndRole: u.rndRole ?? "viewer",
      warehouseRole: u.warehouseRole,
      blocked: u.blocked ?? false,
    }));
  },
});

/** Set peran R&D seorang pengguna (admin R&D saja). */
export const setRndRole = mutation({
  args: {
    userId: v.id("users"),
    rndRole: v.union(
      v.literal("admin"),
      v.literal("rnd"),
      v.literal("produksi"),
      v.literal("viewer"),
    ),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndRole(ctx, ["admin"]);
    await ctx.db.patch(a.userId, { rndRole: a.rndRole });
    await catatLog(
      ctx,
      user,
      "set_peran",
      "users",
      String(a.userId),
      `rndRole=${a.rndRole}`,
    );
  },
});
