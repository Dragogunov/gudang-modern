/**
 * Statistik ringkas untuk HALAMAN UTAMA (pemilih dashboard).
 * Halaman utama menampilkan kartu Dashboard Gudang & Dashboard R&D dengan
 * angka ikhtisar agar pengguna langsung tahu kondisi tiap dashboard tanpa
 * membukanya. Kedua dashboard tetap aplikasi terpisah dengan alur sendiri;
 * koneksi di sini hanya TAMPILAN (tautan + statistik), bukan data baru.
 */
import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";

/**
 * Statistik Dashboard Gudang — boleh dilihat siapa saja yang sudah masuk
 * dan tidak diblokir (angka gudang bukan rahasia di antara tim).
 */
export const gudangStats = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;
    const user = await ctx.db.get(userId);
    if (!user || user.blocked) return null;

    const products = (await ctx.db.query("products").collect()) as Doc<"products">[];
    const aktif = products.filter((p) => !p.archived && !p.dead);
    const batches = (await ctx.db.query("stockBatches").collect()).filter(
      (b) => b.quantity > 0 && aktif.some((p) => p._id === b.productId),
    );
    const avgKost = new Map(
      aktif.map((p) => [String(p._id), p.defaultCost ?? 0]),
    );
    const stok = batches.reduce((s, b) => s + b.quantity, 0);
    const nilai = batches.reduce(
      (s, b) => s + b.quantity * (b.unitCost ?? avgKost.get(String(b.productId)) ?? 0),
      0,
    );
    // Transaksi keluar hari ini (awal hari WIB).
    const DAY = 24 * 60 * 60 * 1000;
    const hariWib = Math.floor((Date.now() + 7 * 3600_000) / DAY) * DAY - 7 * 3600_000;
    const keluarHariIni = (await ctx.db.query("movements").collect()).filter(
      (m) => m.type === "out" && m.movedAt >= hariWib && m.toDefect !== true,
    );
    return {
      produkAktif: aktif.length,
      stok,
      nilai: Math.round(nilai),
      keluarHariIni: keluarHariIni.reduce((s, m) => s + m.quantity, 0),
    };
  },
});

/**
 * Statistik Dashboard R&D — null bila belum masuk / tidak punya izin R&D.
 * Izin memakai aturan yang sama dengan halaman R&D (atasan selalu boleh).
 */
export const rndStats = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;
    const user = await ctx.db.get(userId);
    if (!user || user.blocked) return null;
    if (user.warehouseRole !== "supervisor" && user.rndIzin !== "lihat" && user.rndIzin !== "edit")
      return null;

    const proyek = ((await ctx.db.query("rnd_proyek").collect()) as Doc<"rnd_proyek">[]).filter(
      (p) => !p.dihapus && p.tahap !== "Dibatalkan",
    );
    const DAY = 24 * 60 * 60 * 1000;
    const hariWib = Math.floor((Date.now() + 7 * 3600_000) / DAY) * DAY - 7 * 3600_000;
    const pengajuanMenunggu = ((await ctx.db.query("rnd_gatePengajuan").collect()) as Doc<"rnd_gatePengajuan">[])
      .filter((g) => g.status === "Usul").length;
    const syncLog = await ctx.db
      .query("rnd_erpSyncLog")
      .withIndex("by_waktuMulai", (q: any) => q.gte("waktuMulai", 0))
      .order("desc")
      .first();
    return {
      proyekAktif: proyek.filter(
        (p) => !["Rilis", "Evaluasi", "Selesai"].includes(p.tahap),
      ).length,
      totalProyek: proyek.length,
      menungguPutusan: pengajuanMenunggu,
      // Sinkron ERP terakhir (ms) — statistik koneksi gudang↔R&D di pilih dashboard.
      sinkronTerakhir: (syncLog as Doc<"rnd_erpSyncLog"> | null)
        ? ((syncLog as Doc<"rnd_erpSyncLog">).waktuSelesai ?? (syncLog as Doc<"rnd_erpSyncLog">).waktuMulai)
        : undefined,
      sinkronStatus: (syncLog as Doc<"rnd_erpSyncLog"> | null)?.status,
      terlambat: proyek.filter((p) => p.targetRilis && p.targetRilis < hariWib &&
        !["Rilis", "Evaluasi", "Selesai"].includes(p.tahap)).length,
    };
  },
});
