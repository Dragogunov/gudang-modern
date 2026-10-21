/**
 * Proyek, Gate (pola audit-trail opname + PIN), Sampel, Costing — Fase 1.
 * Semua fungsi publik cek login & izin (rnd/auth.ts).
 */
import { v } from "convex/values";
import { mutation, query, internalQuery } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import {
  requireRndLihat,
  requireRndEdit,
  requireRndAtasan,
  catatLog,
  namaUser,
  type Ctx,
} from "./auth";
import { hashPin } from "../settings"; // PBKDF2 yang sudah dipakai gudang
import { hitungPerforma } from "./performa";

/** Cek PIN atasan (server-side, sama seperti setUserRoleWithPin). */
async function verifikasiPinAtasan(
  ctx: Ctx,
  user: Doc<"users">,
  pin: string,
): Promise<void> {
  if (!user.pinHash || !user.pinSalt)
    throw new Error("Atasan belum menetapkan PIN (Pengaturan → Akun).");
  const hash = await hashPin(pin, user.pinSalt);
  if (hash !== user.pinHash) throw new Error("PIN salah.");
}

/* ------------------------------------------------------------------ */
/* Proyek                                                              */
/* ------------------------------------------------------------------ */

/** Daftar proyek aktif (belum dihapus), untuk kanban & ringkasan. */
export const listProyek = query({
  args: {},
  handler: async (ctx: Ctx): Promise<Doc<"rnd_proyek">[]> => {
    await requireRndLihat(ctx);
    const rows = (await ctx.db.query("rnd_proyek").collect()) as Doc<"rnd_proyek">[];
    return rows.filter((r) => !r.dihapus).sort(
      (a, b) => b.tanggalUpdateTahap - a.tanggalUpdateTahap,
    );
  },
});

/** Detail proyek + riwayat + sampel + costing + log (halaman Detail). */
export const getProyek = query({
  args: { id: v.id("rnd_proyek") },
  handler: async (ctx: Ctx, a: { id: Id<"rnd_proyek"> }) => {
    await requireRndLihat(ctx);
    const proyek = (await ctx.db.get(a.id)) as Doc<"rnd_proyek"> | null;
    if (!proyek || proyek.dihapus) return null;
    const riwayat = await ctx.db
      .query("rnd_riwayatTahap")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.id))
      .order("desc")
      .take(100);
    const gate = await ctx.db
      .query("rnd_gatePengajuan")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.id))
      .order("desc")
      .take(20);
    const sampelRaw = (await ctx.db
      .query("rnd_sampel")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.id))
      .collect()) as Doc<"rnd_sampel">[];
    // Fase 3: lampirkan URL foto (Convex storage) pada tiap sampel.
    const sampel = await Promise.all(
      sampelRaw.map(async (s) => ({
        ...s,
        fotoUrls: s.photos
          ? (await Promise.all(
              s.photos.map((pid) => (ctx as any).storage.getUrl(pid)),
            )).filter(Boolean)
          : [],
      })),
    );
    const produksi = (await ctx.db
      .query("rnd_produksi")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.id))
      .collect()) as Doc<"rnd_produksi">[];
    // Meta batch gudang yang ditautkan produksi — KONEKSI dua arah: halaman
    // R&D menampilkan status stok batch tanpa menulis apa pun di gudang.
    const batchMeta = await Promise.all(
      produksi
        .filter((x) => x.batchId)
        .map(async (x) => {
          const b = x.batchId ? ((await ctx.db.get(x.batchId)) as Doc<"stockBatches"> | null) : null;
          const p = b ? ((await ctx.db.get(b.productId)) as Doc<"products"> | null) : null;
          if (!b || !p) return null;
          return {
            produksiId: String(x._id),
            batchId: String(b._id),
            productId: String(p._id),
            kode: p.code,
            nama: p.name,
            sisa: b.quantity,
            awal: b.initialQuantity,
            unit: p.unit,
            receivedAt: b.receivedAt,
            unitCost: b.unitCost,
          };
        }),
    );
    const costing = await ctx.db
      .query("rnd_costing")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.id))
      .order("desc")
      .collect();
    const log = await ctx.db
      .query("rnd_log")
      .withIndex("by_waktu", (q: any) => q.gte("waktu", 0))
      .order("desc")
      .take(30);
    return {
      proyek, riwayat, gate, sampel, costing, log,
      produksi,
      batchMeta: batchMeta.filter(Boolean),
    };
  },
});

/**
 * Logika inti buat proyek — diekspor supaya Fase 3 (gudang ide → jadikan
 * proyek) memakai jalur berikut: satu aturan validasi & audit trail.
 * Mutation buatProyek hanya membungkus cek izin di luar sini.
 */
export async function insertProyekCore(
  ctx: Ctx,
  user: Doc<"users">,
  a: {
    nama: string;
    series: string;
    kategori: "Dress" | "One Set" | "Pashmina" | "Khiban" | "Lainnya";
    deskripsi?: string;
    pic?: string;
    targetRilis?: number;
    prioritas: "Tinggi" | "Sedang" | "Rendah";
    targetHargaJual?: number;
    targetHPP?: number;
    skorDampak?: number;
    skorKelayakan?: number;
    skorBiaya?: number;
  },
): Promise<Id<"rnd_proyek">> {
    if (!a.nama.trim()) throw new Error("Nama proyek wajib diisi.");
    if (!a.series.trim()) throw new Error("Series wajib diisi.");
    for (const s of [a.skorDampak, a.skorKelayakan, a.skorBiaya]) {
      if (s !== undefined && (s < 1 || s > 5)) throw new Error("Skor harus 1-5.");
    }
    const now = Date.now();
    const id = await ctx.db.insert("rnd_proyek", {
      nama: a.nama.trim(),
      series: a.series.trim().toUpperCase(),
      kategori: a.kategori,
      deskripsi: a.deskripsi,
      pic: a.pic,
      tanggalMulai: now,
      targetRilis: a.targetRilis,
      tahap: "Ide",
      prioritas: a.prioritas,
      skorDampak: a.skorDampak,
      skorKelayakan: a.skorKelayakan,
      skorBiaya: a.skorBiaya,
      targetHargaJual: a.targetHargaJual,
      targetHPP: a.targetHPP,
      tanggalUpdateTahap: now,
      statusGate1: "Belum",
      statusGate2: "Belum",
      statusGate3: "Belum",
      createdBy: user._id,
    });
    await ctx.db.insert("rnd_riwayatTahap", {
      proyekId: id,
      dariTahap: "",
      keTahap: "Ide",
      tanggal: now,
      oleh: namaUser(user),
      olehId: user._id,
    });
    await catatLog(ctx, user, "buat", "rnd_proyek", String(id), a.nama);
    return id;
}

/** Buat proyek baru (izin edit / atasan) — menyumpah logika insertProyekCore. */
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
    const user = await requireRndEdit(ctx);
    return await insertProyekCore(ctx, user, a);
  },
});

/** Soft delete proyek — hanya atasan. */
export const hapusProyek = mutation({
  args: { id: v.id("rnd_proyek") },
  handler: async (ctx: Ctx, a: { id: Id<"rnd_proyek"> }) => {
    const user = await requireRndAtasan(ctx);
    await ctx.db.patch(a.id, { dihapus: true });
    await catatLog(ctx, user, "hapus", "rnd_proyek", String(a.id));
  },
});

/* --------------------------- Gate (auditrail) --------------------------- */

type CekGate = { lulus: boolean; itemKurang: string[] };
type Param = Record<string, number> & { batasSkorIde: number };

/**
 * Kumpulan parameter default (dipakai bila tabel pengaturan kosong).
 * Bobot & batas dikonsistenkan dengan rnd_pengaturan (lihat pengaturan.ts).
 */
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

/** Hitung apakah Gate 1 (menuju tahap Sampel) lulus. */
export function cekGate1(p: Doc<"rnd_proyek">, param: Param): CekGate {
  const itemKurang: string[] = [];
  if (
    p.skorDampak === undefined ||
    p.skorKelayakan === undefined ||
    p.skorBiaya === undefined
  ) {
    itemKurang.push("Skor dampak/kelayakan/biaya belum lengkap (1-5)");
  } else {
    const skor =
      (p.skorDampak * param.bobotDampak +
        p.skorKelayakan * param.bobotKelayakan +
        p.skorBiaya * param.bobotBiaya) /
      100;
    if (skor < param.batasSkorIde)
      itemKurang.push(`Skor ide (${skor.toFixed(2)}) < batas ${param.batasSkorIde}`);
  }
  if (!p.targetHPP) itemKurang.push("Target HPP belum diisi");
  if (!p.targetHargaJual) itemKurang.push("Target harga jual belum diisi");
  return { lulus: itemKurang.length === 0, itemKurang };
}

/** Hitung apakah Gate 2 (menuju tahap Produksi) lulus. */
export function cekGate2(
  p: Doc<"rnd_proyek">,
  sampelDisetujui: number,
  costingTerbaru: Doc<"rnd_costing"> | undefined,
  param: Param,
): CekGate {
  const itemKurang: string[] = [];
  if (sampelDisetujui === 0)
    itemKurang.push("Belum ada sampel berstatus Disetujui");
  if (!costingTerbaru) itemKurang.push("Belum ada costing");
  if (!p.targetHargaJual) itemKurang.push("Target harga jual belum diisi");
  if (costingTerbaru && p.targetHargaJual) {
    const { hppTotal, marginPersen } = hitungCpp(costingTerbaru);
    const margin =
      p.targetHargaJual > 0
        ? ((p.targetHargaJual - hppTotal) / p.targetHargaJual) * 100
        : 0;
    if (margin < param.targetMarginPersen)
      itemKurang.push(
        `Margin ${margin.toFixed(1)}% < target ${param.targetMarginPersen}%`,
      );
    if (marginPersen < param.targetMarginPersen && marginPersen > margin)
      itemKurang.push(
        `Margin costing ${marginPersen.toFixed(1)}% < target ${param.targetMarginPersen}%`,
      );
  }
  return { lulus: itemKurang.length === 0, itemKurang };
}

function hitungCpp(c: Doc<"rnd_costing">): { hppTotal: number; marginPersen: number } {
  const kain = c.biayaKain ?? (c.konsumsiKainMeter ?? 0) * (c.hargaPerMeter ?? 0);
  const hpp =
    kain +
    (c.biayaJahit ?? 0) +
    (c.biayaAksesori ?? 0) +
    (c.biayaPackaging ?? 0) +
    (c.biayaQC ?? 0) +
    (c.biayaLain ?? 0);
  const marginPersen =
    c.hargaJual && c.hargaJual > 0 ? ((c.hargaJual - hpp) / c.hargaJual) * 100 : 0;
  return { hppTotal: hpp, marginPersen };
}

/* ------------------------------------------------------------------ */
/* Evaluasi Gate 3 — sesnama evaluasi performa produk (mesin Fase 2)   */
/* ------------------------------------------------------------------ */

/**
 * Evaluasi saat keputusan pengajuan gate agar atasan mengusulkan dan para
 * apruvnyya menghendaki. Angka-angka performa produk (KPI lulusan) dihitung
 * server side (mesin Fase 2). Lulus gate 3 berdasar parameter: mesin ini
 * mendahului putusan atasan — jika selisih performa memberi angka gagal,
 * kesan "belum siap" di antara angka-angka.
 */
function kumpulkanItemsKGate3(
  hasil: Awaited<ReturnType<typeof hitungPerforma>>,
  param: Record<string, number>,
): { lulus: boolean; itemKurang: string[] } {
  const itemKurang: string[] = [];
  if (hasil.kpi.sellThrough === null)
    itemKurang.push("Belum ada qty masuk penjualan untuk menghitung sell-through");
  else if (hasil.kpi.sellThrough < param.targetSellThrough30Hari)
    itemKurang.push(
      `Sell-through ${hasil.kpi.sellThrough.toFixed(1)}% < target ${param.targetSellThrough30Hari}%`,
    );
  if (hasil.kpi.defectPct === null) itemKurang.push("Belum ada stok jawab (aktual defect)");
  else if (hasil.kpi.defectPct > param.batasRejectRate)
    itemKurang.push(
      `Defect ${hasil.kpi.defectPct.toFixed(1)}% > batas ${param.batasRejectRate}%`,
    );
  if (hasil.kpi.returPct === null)
    itemKurang.push("Belum ada qty keluar penjualan untuk menghitung retur");
  else if (hasil.kpi.returPct > param.batasRasioRetur)
    itemKurang.push(
      `Rasio retur ${hasil.kpi.returPct.toFixed(1)}% > batas ${param.batasRasioRetur}%`,
    );
  if (hasil.selisihHpp.persen === null)
    itemKurang.push("Selisih HPP belum bisa dihitung (costing/HPP aktual kurang)");
  else if (!hasil.selisihHpp.dalamToleransi)
    itemKurang.push(
      `Selisih HPP aktual vs costing ${hasil.selisihHpp.persen.toFixed(1)}% > toleransi ${param.toleransiSelisihHPP}%`,
    );
  return { lulus: itemKurang.length === 0, itemKurang };
}

/**
 * Laporan evaluasi gate untuk UI (sebelum atasan memutus gate).
 * - gate 1/2: cek atas target skor ide & kelayakan costing (sudah Fase 1).
 * - gate 3: mesin performa Fase 2 menghitung 30 hari terakhir (atau sejak
 *   tanggalRilis bila kurang dari 30 hari lalu).
 */
export const evaluasiGate = query({
  args: {
    proyekId: v.id("rnd_proyek"),
    gate: v.union(v.literal("1"), v.literal("2"), v.literal("3")),
  },
  handler: async (ctx: Ctx, a) => {
    await requireRndLihat(ctx);
    const proyek = (await ctx.db.get(a.proyekId)) as Doc<"rnd_proyek"> | null;
    if (!proyek || proyek.dihapus) throw new Error("Proyek tidak ditemukan.");
    const paramRow = await ctx.db
      .query("rnd_pengaturan")
      .withIndex("by_key", (q: any) => q.eq("key", "rnd"))
      .first();
    const param: Param = { ...DEFAULT_PARAM, ...(paramRow ?? {}) } as Param;

    if (a.gate === "1")
      return { gate: "1", ...cekGate1(proyek, param) };
    if (a.gate === "2") {
      // Data gate dihitung langsung (sama dengan gateDataInternal).
      const sampel = (await ctx.db
        .query("rnd_sampel")
        .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.proyekId))
        .collect()) as Doc<"rnd_sampel">[];
      const costing = (await ctx.db
        .query("rnd_costing")
        .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.proyekId))
        .order("desc")
        .first()) as Doc<"rnd_costing"> | undefined;
      return {
        gate: "2",
        ...cekGate2(proyek, sampel.filter((s) => s.status === "Disetujui").length, costing, param),
      };
    }

    // gate 3 — mesin performa.
    const DAY = 24 * 60 * 60 * 1000;
    const sejak =
      proyek.tanggalRilis && proyek.tanggalRilis < Date.now() - 30 * DAY
        ? proyek.tanggalRilis
        : Date.now() - 30 * DAY;
    const hasil = await hitungPerforma(ctx, { proyekId: a.proyekId, start: sejak, end: Date.now() });
    const ceck = kumpulkanItemsKGate3(hasil, param as unknown as Record<string, number>);
    return {
      gate: "3",
      ...ceck,
      kuantitas: hasil.kuantitas,
      kpi: hasil.kpi,
      selisihHpp: hasil.selisihHpp,
      omzet: hasil.omzet,
    };
  },
});

/** internalQuery: data gate bila diperlukan dari luar. */
export const gateDataInternal = internalQuery({
  args: { proyekId: v.id("rnd_proyek") },
  handler: async (
    ctx: Ctx,
    a: { proyekId: Id<"rnd_proyek"> },
  ): Promise<{ sampelDisetujui: number; costingTerbaru?: Doc<"rnd_costing"> }> => {
    const sampel = (await ctx.db
      .query("rnd_sampel")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.proyekId))
      .collect()) as Doc<"rnd_sampel">[];
    const costing = await ctx.db
      .query("rnd_costing")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.proyekId))
      .order("desc")
      .first();
    return {
      sampelDisetujui: sampel.filter((s) => s.status === "Disetujui").length,
      costingTerbaru: (costing ?? undefined) as Doc<"rnd_costing"> | undefined,
    };
  },
});

/**
 * USULKAN gate (izin edit). Server menghitung item kurang; hasil disimpan
 * sebagai pengajuan — persetujuan tetap oleh atasan + PIN (audit trail).
 */
export const usulGate = mutation({
  args: { proyekId: v.id("rnd_proyek"), gate: v.union(v.literal("1"), v.literal("2"), v.literal("3")), catatan: v.optional(v.string()) },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndEdit(ctx);
    const proyek = (await ctx.db.get(a.proyekId)) as Doc<"rnd_proyek"> | null;
    if (!proyek || proyek.dihapus) throw new Error("Proyek tidak ditemukan.");
    await ctx.db.insert("rnd_gatePengajuan", {
      proyekId: a.proyekId,
      gate: a.gate,
      status: "Usul",
      diusulkanNama: namaUser(user),
      usulWaktu: Date.now(),
      catatanUsul: a.catatan,
    });
    await catatLog(ctx, user, "usul_gate", "rnd_gatePengajuan", String(a.proyekId), `gate ${a.gate}`);
  },
});

/**
 * Putuskan gate (atasan + PIN). Terima → status gate proyek = Go dan
 * perpindahan tahap dibuka. Tolak → dicatat sebagai riwayat.
 * Pola audit trail stock opname.
 */
export const putusGate = mutation({
  args: {
    pengajuanId: v.id("rnd_gatePengajuan"),
    setuju: v.boolean(),
    pin: v.string(),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndAtasan(ctx);
    await verifikasiPinAtasan(ctx, user, a.pin);
    const pengajuan = (await ctx.db.get(a.pengajuanId)) as Doc<"rnd_gatePengajuan"> | null;
    if (!pengajuan || pengajuan.status !== "Usul")
      throw new Error("Pengajuan gate tidak ditemukan / sudah diputus.");
    const proyek = (await ctx.db.get(pengajuan.proyekId)) as Doc<"rnd_proyek"> | null;
    if (!proyek) throw new Error("Proyek tidak ditemukan.");
    const kolomGate =
      pengajuan.gate === "1" ? "statusGate1" : pengajuan.gate === "2" ? "statusGate2" : "statusGate3";
    await ctx.db.patch(a.pengajuanId, {
      status: a.setuju ? "Setuju" : "Tolak",
      diputusNama: namaUser(user),
      putusWaktu: Date.now(),
    });
    if (a.setuju) {
      await ctx.db.patch(pengajuan.proyekId, { [kolomGate]: "Go" } as any);
    }
    await catatLog(
      ctx,
      user,
      a.setuju ? "setuju_gate" : "tolak_gate",
      "rnd_gatePengajuan",
      String(a.pengajuanId),
      `gate ${pengajuan.gate} proyek ${proyek.nama}`,
    );
  },
});

/** Pindah tahap — dicek ketat di server: gate harus Go (diputus atasan). */
export const pindahTahap = mutation({
  args: { proyekId: v.id("rnd_proyek"), keTahap: v.string() },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndEdit(ctx);
    const proyek = (await ctx.db.get(a.proyekId)) as Doc<"rnd_proyek"> | null;
    if (!proyek || proyek.dihapus) throw new Error("Proyek tidak ditemukan.");

    // Pindah langkah ke Sampel / Produksi / Rilis butuh gate Go
    // (diputus atasan dengan PIN — pola audit-trail opname).
    if (a.keTahap === "Sampel" && proyek.statusGate1 !== "Go")
      throw new Error("Gate 1 belum disetujui atasan (Pengaturan → gate).");
    if (a.keTahap === "Produksi" && proyek.statusGate2 !== "Go")
      throw new Error("Gate 2 belum disetujui atasan.");
    if (a.keTahap === "Rilis" && proyek.statusGate3 !== "Go")
      throw new Error("Gate 3 (evaluasi performa) belum disetujui atasan.");
    const now = Date.now();
    await ctx.db.patch(a.proyekId, { tahap: a.keTahap, tanggalUpdateTahap: now });
    await ctx.db.insert("rnd_riwayatTahap", {
      proyekId: a.proyekId,
      dariTahap: proyek.tahap,
      keTahap: a.keTahap,
      tanggal: now,
      oleh: namaUser(user),
      olehId: user._id,
    });
    if (a.keTahap === "Rilis") {
      await ctx.db.patch(a.proyekId, { tanggalRilis: now });
    }
    await catatLog(ctx, user, "pindah_tahap", "rnd_proyek", String(a.proyekId), `${proyek.tahap} → ${a.keTahap}`);
  },
});

/* ------------------------------------------------------------------ */
/* Sampel                                                              */
/* ------------------------------------------------------------------ */

export const tambahSampel = mutation({
  args: {
    proyekId: v.id("rnd_proyek"),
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
    const user = await requireRndEdit(ctx);
    if (
      a.tanggalKirim !== undefined &&
      a.tanggalTerima !== undefined &&
      a.tanggalTerima < a.tanggalKirim
    )
      throw new Error("Tanggal terima tidak boleh sebelum tanggal kirim.");
    if (a.biayaSampel !== undefined && a.biayaSampel < 0)
      throw new Error("Biaya sampel tidak boleh negatif.");
    const existing = (await ctx.db
      .query("rnd_sampel")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.proyekId))
      .collect()) as Doc<"rnd_sampel">[];
    const { proyekId, ...rest } = a;
    const id = await ctx.db.insert("rnd_sampel", {
      proyekId,
      ...rest,
      versi: existing.length + 1,
      createdBy: user._id,
    });
    await catatLog(ctx, user, "tambah", "rnd_sampel", String(id));
    return id;
  },
});

/**
 * Set foto lampiran sampel (maks 3) — izin edit. File diupload lewat
 * generateUploadUrl (komponen ImageUpload gudang yang dipakai ulang);
 * mutation ini hanya menyimpan daftar storageId.
 */
export const setFotoSampel = mutation({
  args: {
    sampelId: v.id("rnd_sampel"),
    photos: v.array(v.id("_storage")),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndEdit(ctx);
    if (a.photos.length > 3)
      throw new Error("Maksimal 3 foto per sampel.");
    await ctx.db.patch(a.sampelId, { photos: a.photos.length ? a.photos : undefined });
    await catatLog(ctx, user, "set_foto", "rnd_sampel", String(a.sampelId), `${a.photos.length} foto`);
  },
});

export const ubahStatusSampel = mutation({
  args: {
    sampelId: v.id("rnd_sampel"),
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
    const user = await requireRndEdit(ctx);
    const { sampelId, ...rest } = a;
    await ctx.db.patch(sampelId, rest);
    await catatLog(ctx, user, "ubah_status", "rnd_sampel", String(sampelId), a.status);
  },
});

/* ------------------------------------------------------------------ */
/* Costing                                                             */
/* ------------------------------------------------------------------ */

/**
 * Simpan versi costing baru. HPP aktual TIDAK disimpan di sini —
 * dibaca dari stockBatches (FIFO) di query performa (Fase 2).
 */
export const simpanCosting = mutation({
  args: {
    proyekId: v.id("rnd_proyek"),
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
    const user = await requireRndEdit(ctx);
    for (const n of [
      a.konsumsiKainMeter, a.hargaPerMeter, a.biayaKain, a.biayaJahit,
      a.biayaAksesori, a.biayaPackaging, a.biayaQC, a.biayaLain, a.hargaJual,
    ]) {
      if (n !== undefined && (n < 0 || !Number.isFinite(n)))
        throw new Error("Biaya tidak boleh negatif.");
    }
    const existing = await ctx.db
      .query("rnd_costing")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.proyekId))
      .collect();
    const { proyekId, ...rest } = a;
    const id = await ctx.db.insert("rnd_costing", {
      proyekId,
      ...rest,
      versiCosting: existing.length + 1,
      tanggal: Date.now(),
      createdBy: user._id,
    });
    await catatLog(ctx, user, "simpan", "rnd_costing", String(id), `versi ${existing.length + 1}`);
    return id;
  },
});

/* ------------------------------------------------------------------ */
/* Ringkasan (halaman Ringkasan)                                       */
/* ------------------------------------------------------------------ */

export const ringkasanPipeline = query({
  args: {},
  handler: async (ctx: Ctx) => {
    await requireRndLihat(ctx);
    const proyek = ((await ctx.db.query("rnd_proyek").collect()) as Doc<"rnd_proyek">[]).filter(
      (p) => !p.dihapus,
    );
    const paramRow = await ctx.db
      .query("rnd_pengaturan")
      .withIndex("by_key", (q: any) => q.eq("key", "rnd"))
      .first();
    const param: Param = { ...DEFAULT_PARAM, ...(paramRow ?? {}) } as Param;
    const DAY = 24 * 60 * 60 * 1000;
    const hariIniWib =
      Math.floor((Date.now() + 7 * 60 * 60 * 1000) / DAY) * DAY - 7 * 60 * 60 * 1000;

    const macet: { _id: string; nama: string; tahap: string; hariDiTahap: number }[] = [];
    const terlambat: { _id: string; nama: string; tahap: string; sisaHari: number }[] = [];
    const perTahap = new Map<string, number>();
    let aktif = 0;
    let sudahRilis = 0;
    let tepatWaktu = 0;
    for (const p of proyek) {
      if (p.tahap === "Dibatalkan") continue;
      perTahap.set(p.tahap, (perTahap.get(p.tahap) ?? 0) + 1);
      const hari = Math.floor((hariIniWib - p.tanggalUpdateTahap) / DAY);
      const selesai = ["Rilis", "Evaluasi", "Selesai"].includes(p.tahap);
      if (selesai) {
        if (p.tanggalRilis && p.targetRilis) {
          sudahRilis++;
          if (p.tanggalRilis <= p.targetRilis + param.toleransiRilis * DAY) tepatWaktu++;
        }
        continue;
      }
      aktif++;
      if (hari > param.batasHariMacetPerTahap)
        macet.push({ _id: String(p._id), nama: p.nama, tahap: p.tahap, hariDiTahap: hari });
      if (p.targetRilis && p.targetRilis < hariIniWib)
        terlambat.push({
          _id: String(p._id),
          nama: p.nama,
          tahap: p.tahap,
          sisaHari: Math.floor((hariIniWib - p.targetRilis) / DAY),
        });
    }
    const pengajuanMenunggu = (
      (await ctx.db.query("rnd_gatePengajuan").collect()) as Doc<"rnd_gatePengajuan">[]
    ).filter((g) => g.status === "Usul").length;
    return {
      aktif,
      macet,
      terlambat,
      perTahap: [...perTahap.entries()].map(([tahap, n]) => ({ tahap, n })),
      sudahRilis,
      tepatWaktu,
      persenTepatWaktu: sudahRilis > 0 ? (tepatWaktu / sudahRilis) * 100 : null,
      totalProyek: proyek.length,
      pengajuanMenunggu,
    };
  },
});
