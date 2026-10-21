/**
 * GERBANG Dashboard R&D — login kedua yang terpisah dari login gudang:
 * satu akun tim tetap dipakai, tetapi membuka area R&D butuh KODE MASUK
 * (dipilih sendiri, min 6 karakter) yang diset atasan. Alur:
 *   1. Status: query statusGerbang → {kodeAktif, sudahBuka, ...}
 *   2. Buka: mutation bukaGerbang(memasukan kode) → sesi 12 jam (per user).
 *   3. Kunci: mutation tutupGerbang → sesi dihapus.
 *   4. Aturan kode: atasan (PIN) di Pengaturan R&D → aturKodeGerbang /
 *      matikanKodeGerbang; mengganti/mematikan kode langsung menutup SEMUA
 *      sesi terbuka (termasuk milik atasan).
 * Keamanan di server juga: seluruh fungsi tulis R&D (requireRndEdit /
 * requireRndAtasan) menolak bila gerbang aktif tetapi sesi habis —
 * lihat rnd/gerbangData.ts. Percobaan salah dibatasi 5× lalu
 * dikunci sementara 15 menit; setiap percobaan tercatat di rnd_log.
 */
import { v } from "convex/values";
import { mutation, query } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { hashPin } from "../settings";
import {
  aksesRnd,
  catatLog,
  requireLogin,
  requireRndAtasan,
  namaUser,
  type Ctx,
} from "./auth";
import {
  ambilKunci,
  ambilSesiAktif,
  hapusSemuaSesi,
  hapusSesiUser,
  MASA_SESI_MS,
  MAKS_PERCOBAAN,
  BLOK_MS,
  verifikasiPin,
} from "./gerbangData";

/** Status gerbang bagi user yang sedang membuka halaman /rnd. */
export const statusGerbang = query({
  args: {},
  handler: async (ctx: Ctx) => {
    const user = await requireLogin(ctx);
    const kunci = await ambilKunci(ctx);
    const aktif = kunci?.aktif === true;
    const sesi = aktif ? await ambilSesiAktif(ctx, String(user._id)) : null;
    return {
      kodeAktif: aktif,
      sudahBuka: sesi !== null,
      kadaluarsa: sesi?.kadaluarsaWaktu,
      // untuk layar gerbang — jumlah percobaan sisa
      sisaPercobaan: aktif
        ? Math.max(0, MAKS_PERCOBAAN - (kunci as Doc<"rnd_kunci">).percobaan)
        : undefined,
      // status pengelolaan kode (hanya relevan untuk atasan)
      diubahNama: (kunci as Doc<"rnd_kunci"> | null)?.diubahNama,
      diubahWaktu: (kunci as Doc<"rnd_kunci"> | null)?.diubahWaktu,
    };
  },
});

/**
 * Buka gerbang dengan kode. Sama sekali TIDAK memeriksa izin R&D di sini
 * (izin tetap diperiksa di fungsi data lain) — gerbang hanya pintu kedua.
 */
export const bukaGerbang = mutation({
  args: { kode: v.string() },
  handler: async (ctx: Ctx, a) => {
    const user = await requireLogin(ctx);
    if (aksesRnd(user) === null)
      throw new Error("Anda tidak punya izin Dashboard R&D.");

    const kunci = await ambilKunci(ctx);
    if (!kunci || !kunci.aktif || !kunci.kodeSalt || !kunci.kodeHash)
      throw new Error("Kode Masuk R&D belum diaktifkan atasan.");

    // Kunci sementara usai percobaan gagal beruntun.
    const now = Date.now();
    if (kunci.blokSampai && kunci.blokSampai > now) {
      const menit = Math.ceil((kunci.blokSampai - now) / 60000);
      throw new Error(
        `Terlalu banyak percobaan — gerbang dikunci ${menit} menit lagi.`,
      );
    }

    const hash = await hashPin(a.kode.trim(), kunci.kodeSalt);
    if (hash !== kunci.kodeHash) {
      const percobaan = kunci.percobaan + 1;
      const kataKunci =
        percobaan >= MAKS_PERCOBAAN
          ? { percobaan: 0, blokSampai: now + BLOK_MS }
          : { percobaan };
      await ctx.db.patch(kunci._id, kataKunci);
      await catatLog(ctx, user, "gerbang_gagal", "rnd_kunci", String(kunci._id), `percobaan ${percobaan}`);
      throw new Error(
        percobaan >= MAKS_PERCOBAAN
          ? "Kode salah — gerbang dikunci sementara 15 menit."
          : `Kode salah. Sisa percobaan: ${MAKS_PERCOBAAN - percobaan}.`,
      );
    }

    // Sukses: reset pembatas, tutup sesi lama, buka sesi baru.
    await ctx.db.patch(kunci._id, { percobaan: 0, blokSampai: undefined });
    await hapusSesiUser(ctx, String(user._id));
    await ctx.db.insert("rnd_sesiLogin", {
      userId: user._id as any,
      waktuBuka: now,
      kadaluarsaWaktu: now + MASA_SESI_MS,
    });
    await catatLog(ctx, user, "gerbang_buka", "rnd_kunci", String(kunci._id));
    return { kadaluarsa: now + MASA_SESI_MS };
  },
});

/** Tutup (kunci) sesi gerbang milik sendiri — tombol "Kunci" di shell. */
export const tutupGerbang = mutation({
  args: {},
  handler: async (ctx: Ctx) => {
    const user = await requireLogin(ctx);
    const sesi = await ambilSesiAktif(ctx, String(user._id));
    await hapusSesiUser(ctx, String(user._id));
    if (sesi)
      await catatLog(ctx, user, "gerbang_kunci", "rnd_kunci", String((await ambilKunci(ctx))?._id ?? ""));
    return { ok: true as const };
  },
});

/** Status pengelolaan kode — sudut pandang atasan (hash tidak dikirim). */
export const statusKode = query({
  args: {},
  handler: async (ctx: Ctx) => {
    await requireRndAtasan(ctx, { lewatiGerbang: true });
    const kunci = await ambilKunci(ctx);
    return {
      aktif: kunci?.aktif ?? false,
      diubahNama: kunci?.diubahNama,
      diubahWaktu: kunci?.diubahWaktu,
    };
  },
});

/** Aktifkan / ganti Kode Masuk R&D — atasan, WAJIB PIN (pola gudang). */
export const aturKodeGerbang = mutation({
  args: { kode: v.string(), pin: v.string() },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndAtasan(ctx, { lewatiGerbang: true });
    const kode = a.kode.trim();
    if (kode.length < 6)
      throw new Error("Kode masuk R&D minimal 6 karakter.");
    await verifikasiPin(ctx, user, a.pin);
    const salt = crypto.randomUUID().replace(/-/g, "");
    const hash = await hashPin(kode, salt);

    const existing = await ambilKunci(ctx);
    if (existing) {
      await ctx.db.patch(existing._id, {
        aktif: true,
        kodeHash: hash,
        kodeSalt: salt,
        percobaan: 0,
        blokSampai: undefined,
        diubahNama: namaUser(user),
        diubahWaktu: Date.now(),
      });
    } else {
      await ctx.db.insert("rnd_kunci", {
        key: "rnd",
        aktif: true,
        kodeHash: hash,
        kodeSalt: salt,
        percobaan: 0,
        diubahNama: namaUser(user),
        diubahWaktu: Date.now(),
      });
    }
    // Kode baru → semua sesi lama tidak berlaku (termasuk milik atasan).
    await hapusSemuaSesi(ctx);
    await catatLog(ctx, user, "atur_kode_gerbang", "rnd_kunci", undefined);
  },
});

/** Matikan gerbang (tanpa kode R&D lagi) — atasan, WAJIB PIN. */
export const matikanKodeGerbang = mutation({
  args: { pin: v.string() },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndAtasan(ctx, { lewatiGerbang: true });
    await verifikasiPin(ctx, user, a.pin);
    const kunci = await ambilKunci(ctx);
    if (!kunci || !kunci.aktif)
      throw new Error("Gerbang memang belum aktif.");
    await ctx.db.patch(kunci._id, {
      aktif: false,
      kodeHash: undefined,
      kodeSalt: undefined,
      percobaan: 0,
      blokSampai: undefined,
      diubahNama: namaUser(user),
      diubahWaktu: Date.now(),
    });
    await hapusSemuaSesi(ctx);
    await catatLog(ctx, user, "matikan_kode_gerbang", "rnd_kunci", String(kunci._id));
  },
});
