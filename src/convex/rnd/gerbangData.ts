/**
 * Data GERBANG R&D (login kedua yang terpisah).
 * Modul murni akses-db (tanpa import auth) supaya bisa dipakai oleh
 * rnd/auth.ts tanpa dependency melingkar:
 *  - rnd/auth.ts  → pastikanGerbangTerbuka (tidak mengimport gerbang.ts)
 *  - rnd/gerbang.ts → endpoint publik status/buka/kunci/atur-kode
 */
import type { Doc } from "../_generated/dataModel";
import { hashPin } from "../settings";

export type Ctx = { db: any };

/** Masa aktif sesi gerbang setelah kode benar. */
export const MASA_SESI_MS = 12 * 60 * 60 * 1000; // 12 jam
/** Maksimum percobaan gagal beruntun sebelum kunci sementara. */
export const MAKS_PERCOBAAN = 5;
/** Durasi kunci sementara setelah percobaan melebihi batas. */
export const BLOK_MS = 15 * 60 * 1000;

/** Ambil dokumen kunci R&D (satu, key "rnd"). */
export async function ambilKunci(
  ctx: Ctx,
): Promise<Doc<"rnd_kunci"> | null> {
  return (await ctx.db
    .query("rnd_kunci")
    .withIndex("by_key", (q: any) => q.eq("key", "rnd"))
    .first()) as Doc<"rnd_kunci"> | null;
}

/** Cek apakah user punya sesi gerbang yang belum kedaluarsa. */
export async function ambilSesiAktif(ctx: Ctx, userId: any) {
  const rows = (await ctx.db
    .query("rnd_sesiLogin")
    .withIndex("by_user", (q: any) => q.eq("userId", userId))
    .collect()) as Doc<"rnd_sesiLogin">[];
  const now = Date.now();
  return rows.find((s) => s.kadaluarsaWaktu > now) ?? null;
}

/** Hapus semua sesi (aktif & kedaluarsa) satu user. */
export async function hapusSesiUser(ctx: Ctx, userId: any) {
  const rows = (await ctx.db
    .query("rnd_sesiLogin")
    .withIndex("by_user", (q: any) => q.eq("userId", userId))
    .collect()) as Doc<"rnd_sesiLogin">[];
  for (const s of rows) await ctx.db.delete(s._id);
}

/** Hapus seluruh sesi semua user (dipakai saat kode diganti/dimatikan). */
export async function hapusSemuaSesi(ctx: Ctx) {
  const rows = (await ctx.db
    .query("rnd_sesiLogin")
    .collect()) as Doc<"rnd_sesiLogin">[];
  for (const s of rows) await ctx.db.delete(s._id);
}

/**
 * PENGAMAN SERVER: bila gerbang aktif, seluruh penulisan R&D (izin edit /
 * keputusan atasan) hanya boleh dilakukan user yang punya sesi gerbang
 * masih hangat. Data baca tidak dibatasi di sini (gerbang UI sudah
 * menutup layarnya) supaya query status gerbang tetap jelak.
 * Juga dipakai untuk PIN atasan ketika gerbang aktif — kecuali melewati
 * (lewati=true) untuk mengelola kode gerbang itu sendiri.
 */
export async function pastikanGerbangTerbuka(
  ctx: Ctx,
  user: Doc<"users">,
  lewati = false,
): Promise<void> {
  if (lewati) return;
  const kunci = await ambilKunci(ctx);
  if (!kunci || !kunci.aktif) return;
  const sesi = await ambilSesiAktif(ctx, String(user._id));
  if (!sesi)
    throw new Error(
      "R&D terkunci — masukkan Kode Masuk R&D di gerbang terlebih dahulu.",
    );
}

/** Verifikasi PIN atasan (algoritma & hash yang sama dengan sistem gudang). */
export async function verifikasiPin(
  ctx: Ctx,
  user: Doc<"users">,
  pin: string,
): Promise<void> {
  if (!user.pinHash || !user.pinSalt)
    throw new Error("Atasan belum menetapkan PIN (Pengaturan → Akun).");
  const hash = await hashPin(pin, user.pinSalt);
  if (hash !== user.pinHash) throw new Error("PIN salah.");
}
