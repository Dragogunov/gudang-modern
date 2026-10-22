/**
 * Keamanan Dashboard R&D — REVISI SATU LOGIN.
 * Cukup SEKALI login (akun utama aplikasi) untuk masuk semua dashboard,
 * termasuk R&D — tidak ada lagi izin extra (rndIzin) maupun gerbang
 * kode/login kedua. Yang tetap dijunjung:
 * - Pengguna diblokir otomatis kehilangan akses.
 * - Peran gudang tetap menentukan aksi khusus atasan (persetujuan gate,
 *   parameter, dll). Perbedaan hanya "penuh" (atasan) vs "edit" (lainnya).
 */
import { getAuthUserId } from "@convex-dev/auth/server";
import type { Doc, Id } from "../_generated/dataModel";

export type Ctx = { db: any };

export type RndIzin = "tanpa" | "lihat" | "edit";
export type Akses = "lihat" | "edit" | "penuh";

/** Ambil user login; lempar error bila belum masuk / diblokir. */
export async function requireLogin(ctx: Ctx): Promise<Doc<"users">> {
  const userId = (await getAuthUserId(ctx as any)) as Id<"users"> | null;
  if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
  const user = await ctx.db.get(userId);
  if (!user) throw new Error("Akun tidak ditemukan.");
  if (user.blocked) throw new Error("Akun Anda diblokir. Hubungi atasan.");
  return user;
}

/**
 * Hitung akses R&D seorang pengguna:
 * - atasan (supervisor) → "penuh"
 * - pengguna login lainnya → "edit" (semua akun aktif boleh masuk R&D)
 * (kolom users.rndIzin tidak lagi dipakai; kolom tetap ada agar data lama
 * tidak perlu dimodifikasi.)
 */
export function aksesRnd(user: Doc<"users">): Akses {
  if (user.warehouseRole === "supervisor") return "penuh";
  return "edit";
}

/** Untuk halaman/lihat: cukup login (akun aktif, tidak diblokir). */
export async function requireRndLihat(ctx: Ctx): Promise<Doc<"users">> {
  return await requireLogin(ctx);
}

/**
 * Untuk tulis (input proyek/sampel/costing): cukup login satu kali.
 * Akun aktif apa pun boleh mengisi; keputusan khusus tetap milik atasan.
 */
export async function requireRndEdit(ctx: Ctx): Promise<Doc<"users">> {
  return await requireLogin(ctx);
}

/**
 * Untuk aksi khusus atasan (persetujuan gate, parameter, sinkron ERP).
 * Parameter opsi lama (lewatiGerbang) diabaikan sejak revisi satu login.
 */
export async function requireRndAtasan(
  ctx: Ctx,
  _opsi?: { lewatiGerbang?: boolean },
): Promise<Doc<"users">> {
  const user = await requireLogin(ctx);
  if (user.warehouseRole !== "supervisor")
    throw new Error("Akses ditolak: hanya atasan.");
  return user;
}

/** Nama tampilan user (untuk log & audit trail). */
export function namaUser(user: Doc<"users">): string {
  return user.name || user.email || "Tanpa Nama";
}

/** Log aktivitas R&D — dipanggil dari setiap mutation penting. */
export async function catatLog(
  ctx: Ctx,
  user: Doc<"users"> | null,
  aksi: string,
  tabel: string,
  dokumenId?: string,
  detail?: string,
): Promise<void> {
  await ctx.db.insert("rnd_log", {
    waktu: Date.now(),
    userId: user ? (user._id as Id<"users">) : undefined,
    userName: user ? namaUser(user) : undefined,
    aksi,
    tabel,
    dokumenId,
    detail,
  });
}
