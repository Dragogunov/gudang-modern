/**
 * Pengaturan R&D & kelola izin tim — Fase 1 (revisi).
 * - Parameter KPI: hanya atasan (menyimpan ke rnd_pengaturan).
 * - Izin R&D anggota tim: hanya atasan + PIN (pola setUserRoleWithPin).
 *   Peran gudang (staff/supervisor) TIDAK berubah arti.
 */
import { v } from "convex/values";
import { mutation, query } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import {
  requireRndAtasan,
  requireRndLihat,
  catatLog,
  namaUser,
  type Ctx,
} from "./auth";
import { hashPin } from "../settings";

/** Baca parameter R&D (semua yang punya izin lihat R&D). */
export const getPengaturan = query({
  args: {},
  handler: async (ctx: Ctx) => {
    await requireRndLihat(ctx);
    const row = await ctx.db
      .query("rnd_pengaturan")
      .withIndex("by_key", (q: any) => q.eq("key", "rnd"))
      .first();
    return row ?? { key: "rnd" }; // UI memakai default bila field kosong
  },
});

/** Simpan parameter (hanya atasan). Validasi rentang wajar. */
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
    const user = await requireRndAtasan(ctx);
    for (const p of [
      a.targetMarginPersen, a.targetSellThrough14Hari, a.targetSellThrough30Hari,
      a.batasRasioRetur, a.batasRejectRate, a.toleransiSelisihHPP,
    ]) {
      if (!Number.isFinite(p) || p < 0 || p > 100)
        throw new Error("Persentase harus 0-100.");
    }
    if (
      a.batasRevisiSampel < 1 || a.batasRevisiSampel > 50 ||
      a.batasHariMacetPerTahap < 1 || a.batasHariMacetPerTahap > 365 ||
      a.toleransiRilis < 0 || a.toleransiRilis > 30 ||
      a.hariSinkronMundur < 1 || a.hariSinkronMundur > 730 ||
      a.batasSkorIde < 1 || a.batasSkorIde > 5
    )
      throw new Error("Nilai parameter di luar rentang wajar.");
    if (a.bobotDampak + a.bobotKelayakan + a.bobotBiaya !== 100)
      throw new Error("Total bobot skor harus 100.");
    const existing = await ctx.db
      .query("rnd_pengaturan")
      .withIndex("by_key", (q: any) => q.eq("key", "rnd"))
      .first();
    const vals = { key: "rnd", ...a };
    if (existing) await ctx.db.patch((existing as Doc<"rnd_pengaturan">)._id, vals);
    else await ctx.db.insert("rnd_pengaturan", vals);
    await catatLog(ctx, user, "ubah_pengaturan", "rnd_pengaturan", undefined, JSON.stringify(a));
  },
});

/** Daftar pengguna + izin R&D (lihat oleh siapa saja berizin lihat R&D). */
export const listTim = query({
  args: {},
  handler: async (ctx: Ctx) => {
    await requireRndLihat(ctx);
    const rows = (await ctx.db.query("users").collect()) as Doc<"users">[];
    return rows.map((u) => ({
      _id: String(u._id),
      name: u.name,
      email: u.email,
      warehouseRole: u.warehouseRole ?? "staff",
      rndIzin: u.rndIzin ?? "tanpa",
      blocked: u.blocked ?? false,
    }));
  },
});

/**
 * Set izin R&D seorang pengguna — hanya atasan, WAJIB PIN (pola
 * setUserRoleWithPin). Peran gudang tidak tersentuh.
 */
export const setRndIzin = mutation({
  args: {
    userId: v.id("users"),
    rndIzin: v.union(v.literal("tanpa"), v.literal("lihat"), v.literal("edit")),
    pin: v.string(),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndAtasan(ctx);
    if (!user.pinHash || !user.pinSalt)
      throw new Error("Atasan belum menetapkan PIN (Pengaturan → Akun).");
    const hash = await hashPin(a.pin, user.pinSalt);
    if (hash !== user.pinHash) throw new Error("PIN salah.");
    // Atasan tidak butuh izin R&D (akses penuh) — tolak mengubah diri sendiri
    // supaya status tim konsisten.
    if (String(a.userId) === String(user._id))
      throw new Error("Atasan sudah punya akses penuh; tidak perlu izin.");
    const target = (await ctx.db.get(a.userId)) as Doc<"users"> | null;
    if (!target) throw new Error("Pengguna tidak ditemukan.");
    await ctx.db.patch(a.userId, { rndIzin: a.rndIzin });
    await catatLog(
      ctx,
      user,
      "set_izin_rnd",
      "users",
      String(a.userId),
      `${namaUser(target)} → ${a.rndIzin}`,
    );
  },
});
