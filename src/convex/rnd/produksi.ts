/**
 * Produksi & QC R&D (Fase 2) — tautan dua arah dengan gudang lewat batchId.
 * - Editor menambah rencana produksi (konveksi, qty, tanggal).
 * - Status berjalan: Rencana → Diproduksi → Diterima → QC Lulus / Ada Reject.
 * - Menautkan batch gudang memakai pola konfirmasi atasan (PIN) karena
 *   menautkan batch menandai barang hasil proyek R&D masuk ke stok resmi;
 *   server memvalidasi series produk pada batch = series proyek.
 */
import { v } from "convex/values";
import { mutation, query } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { ekstrakSeries } from "../lib/erpRules";
import { hashPin } from "../settings";
import {
  requireRndEdit,
  requireRndLihat,
  requireRndAtasan,
  catatLog,
  namaUser,
  type Ctx,
} from "./auth";

const STATUS_PRODUKSI = [
  "Rencana",
  "Diproduksi",
  "Diterima",
  "QC Lulus",
  "Ada Reject",
] as const;
export type StatusProduksi = (typeof STATUS_PRODUKSI)[number];

function cekStatusValid(status: string): asserts status is StatusProduksi {
  if (!STATUS_PRODUKSI.includes(status as StatusProduksi))
    throw new Error("Status produksi tidak valid.");
}

/** Tambah rencana/baru produksi proyek. */
export const tambahProduksi = mutation({
  args: {
    proyekId: v.id("rnd_proyek"),
    konveksi: v.optional(v.string()),
    qty: v.number(),
    tanggalKirim: v.optional(v.number()),
    tanggalTerima: v.optional(v.number()),
    biayaProduksi: v.optional(v.number()),
    catatan: v.optional(v.string()),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndEdit(ctx);
    if (!Number.isFinite(a.qty) || a.qty <= 0)
      throw new Error("Jumlah produksi harus lebih dari 0.");
    if (a.qty !== Math.floor(a.qty)) throw new Error("Jumlah harus bilangan bulat.");
    if (
      a.tanggalKirim !== undefined &&
      a.tanggalTerima !== undefined &&
      a.tanggalTerima < a.tanggalKirim
    )
      throw new Error("Tanggal terima tidak boleh sebelum tanggal kirim.");
    if (a.biayaProduksi !== undefined && a.biayaProduksi < 0)
      throw new Error("Biaya produksi tidak boleh negatif.");
    const proyek = (await ctx.db.get(a.proyekId)) as Doc<"rnd_proyek"> | null;
    if (!proyek || proyek.dihapus) throw new Error("Proyek tidak ditemukan.");
    const id = await ctx.db.insert("rnd_produksi", {
      proyekId: a.proyekId,
      konveksi: a.konveksi?.trim() || undefined,
      qty: a.qty,
      tanggalKirim: a.tanggalKirim,
      tanggalTerima: a.tanggalTerima,
      biayaProduksi: a.biayaProduksi,
      catatan: a.catatan?.trim() || undefined,
      status: a.tanggalTerima ? "Diterima" : a.tanggalKirim ? "Diproduksi" : "Rencana",
      createdBy: user._id,
    });
    await catatLog(ctx, user, "tambah", "rnd_produksi", String(id), `qty ${a.qty}`);
    return id;
  },
});

/** Ubah status produksi / catatan / biaya (izin edit). */
export const ubahProduksi = mutation({
  args: {
    produksiId: v.id("rnd_produksi"),
    status: v.optional(
      v.union(
        v.literal("Rencana"),
        v.literal("Diproduksi"),
        v.literal("Diterima"),
        v.literal("QC Lulus"),
        v.literal("Ada Reject"),
      ),
    ),
    catatan: v.optional(v.string()),
    biayaProduksi: v.optional(v.number()),
    tanggalKirim: v.optional(v.number()),
    tanggalTerima: v.optional(v.number()),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndEdit(ctx);
    const row = (await ctx.db.get(a.produksiId)) as Doc<"rnd_produksi"> | null;
    if (!row) throw new Error("Data produksi tidak ditemukan.");
    if (a.biayaProduksi !== undefined && a.biayaProduksi < 0)
      throw new Error("Biaya produksi tidak boleh negatif.");
    if (
      a.tanggalKirim !== undefined &&
      a.tanggalTerima !== undefined &&
      a.tanggalTerima < a.tanggalKirim
    )
      throw new Error("Tanggal terima tidak boleh sebelum tanggal kirim.");
    const patch: Record<string, unknown> = {};
    if (a.status) patch.status = a.status;
    if (a.catatan !== undefined) patch.catatan = a.catatan.trim() || undefined;
    if (a.biayaProduksi !== undefined) patch.biayaProduksi = a.biayaProduksi;
    if (a.tanggalKirim !== undefined) patch.tanggalKirim = a.tanggalKirim;
    if (a.tanggalTerima !== undefined) patch.tanggalTerima = a.tanggalTerima;
    await ctx.db.patch(a.produksiId, patch);
    await catatLog(ctx, user, "ubah", "rnd_produksi", String(a.produksiId), a.status);
  },
});

/** Hapus catatan produksi (izin edit) — batch tetap ada di gudang. */
export const hapusProduksi = mutation({
  args: { produksiId: v.id("rnd_produksi") },
  handler: async (ctx: Ctx, a: { produksiId: any }) => {
    const user = await requireRndEdit(ctx);
    const row = (await ctx.db.get(a.produksiId)) as Doc<"rnd_produksi"> | null;
    if (!row) throw new Error("Data produksi tidak ditemukan.");
    await ctx.db.patch(a.produksiId, { batchId: undefined });
    await ctx.db.delete(a.produksiId);
    await catatLog(ctx, user, "hapus", "rnd_produksi", String(a.produksiId));
  },
});

/**
 * Kandidat batch gudang yang bisa ditautkan ke proyek: batch milik produk
 * dengan series sama (kode produk berawalan series), terbaru dulu.
 */
export const batchKandidat = query({
  args: { proyekId: v.id("rnd_proyek") },
  handler: async (ctx: Ctx, a: { proyekId: any }) => {
    await requireRndLihat(ctx);
    const proyek = (await ctx.db.get(a.proyekId)) as Doc<"rnd_proyek"> | null;
    if (!proyek || proyek.dihapus) return [];
    const products = (await ctx.db.query("products").collect()) as Doc<"products">[];
    const cocok = products.filter(
      (p) => !p.archived && !p.dead && ekstrakSeries(p.code) === proyek.series,
    );
    const byId = new Map(cocok.map((p) => [String(p._id), p]));
    const batches = ((await ctx.db.query("stockBatches").collect()) as Doc<"stockBatches">[]).filter(
      (b) => byId.has(String(b.productId)),
    );
    const rows = await Promise.all(
      batches
        .sort((x, y) => y.receivedAt - x.receivedAt)
        .slice(0, 30)
        .map(async (b) => {
          const product = byId.get(String(b.productId))!;
          return {
            batchId: String(b._id),
            productId: String(b.productId),
            kode: product.code,
            nama: product.name,
            warna: product.color,
            size: product.size,
            unit: product.unit,
            receivedAt: b.receivedAt,
            qty: b.quantity,
            initialQty: b.initialQuantity,
            unitCost: b.unitCost,
          };
        }),
    );
    return rows;
  },
});

/**
 * Tautkan sebuah batch gudang ke catatan produksi — HANYA atasan, WAJIB PIN
 * (pola audit-trail gudang). Menautkan juga otomatis memperbarui status jadi
 * "Diterima" bila masih Rencana/Diproduksi. Server memvalidasi:
 *   - batch ada,
 *   - series produk pada batch = series proyek (kunci koneksi).
 */
export const tautkanBatch = mutation({
  args: {
    produksiId: v.id("rnd_produksi"),
    batchId: v.id("stockBatches"),
    pin: v.string(),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndAtasan(ctx);
    if (!user.pinHash || !user.pinSalt)
      throw new Error("Atasan belum menetapkan PIN (Pengaturan → Akun).");
    const hash = await hashPin(a.pin, user.pinSalt);
    if (hash !== user.pinHash) throw new Error("PIN salah.");

    const row = (await ctx.db.get(a.produksiId)) as Doc<"rnd_produksi"> | null;
    if (!row) throw new Error("Data produksi tidak ditemukan.");
    const proyek = (await ctx.db.get(row.proyekId)) as Doc<"rnd_proyek"> | null;
    if (!proyek) throw new Error("Proyek tidak ditemukan.");

    const batch = await ctx.db.get(a.batchId);
    if (!batch) throw new Error("Batch gudang tidak ditemukan.");
    const product = await ctx.db.get(batch.productId);
    if (!product) throw new Error("Produk pada batch tidak ditemukan.");
    const seriesBatch = ekstrakSeries(product.code);
    if (seriesBatch !== proyek.series.toUpperCase())
      throw new Error(
        `Batch ini milik series ${seriesBatch}, bukan ${proyek.series.toUpperCase()} — tidak bisa ditautkan.`,
      );

    await ctx.db.patch(a.produksiId, {
      batchId: a.batchId,
      // barang sudah masuk gudang berarti telah diterima — status yang
      // masih Rencana/Diproduksi otomatis maju ke Diterima.
      status:
        row.status === "Ada Reject" || row.status === "QC Lulus" || row.status === "Diterima"
          ? row.status
          : "Diterima",
      tanggalTerima: row.tanggalTerima ?? batch.receivedAt,
    });
    await catatLog(
      ctx, user, "taut_batch", "rnd_produksi", String(a.produksiId),
      `${product.code} oleh ${namaUser(user)}`,
    );
  },
});

/** Lepas tautan batch (atasan + PIN) — mis. salah taut. */
export const lepasBatch = mutation({
  args: { produksiId: v.id("rnd_produksi"), pin: v.string() },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndAtasan(ctx);
    if (!user.pinHash || !user.pinSalt)
      throw new Error("Atasan belum menetapkan PIN (Pengaturan → Akun).");
    const hash = await hashPin(a.pin, user.pinSalt);
    if (hash !== user.pinHash) throw new Error("PIN salah.");
    const row = (await ctx.db.get(a.produksiId)) as Doc<"rnd_produksi"> | null;
    if (!row) throw new Error("Data produksi tidak ditemukan.");
    if (!row.batchId) throw new Error("Catatan ini belum menautkan batch.");
    await ctx.db.patch(a.produksiId, { batchId: undefined });
    await catatLog(ctx, user, "lepas_batch", "rnd_produksi", String(a.produksiId));
  },
});
