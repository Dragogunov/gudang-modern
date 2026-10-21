/**
 * Keamanan Dashboard R&D (revisi lampiran §PERAN).
 * - Peran gudang tetap: pegawai/atasan (users.warehouseRole).
 * - Izin R&D: users.rndIzin = "tanpa" | "lihat" | "edit";
 *   undefined dianggap "tanpa" (semua pengguna lama otomatis).
 * - ATASAN SELALU akses penuh R&D tanpa perlu izin ditambahkan.
 * - Pengguna diblokir otomatis kehilangan akses (helper sama).
 */
import { getAuthUserId } from "@convex-dev/auth/server";
import type { Doc, Id } from "../_generated/dataModel";
import { pastikanGerbangTerbuka } from "./gerbangData";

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
 * - izin "edit" → "edit"
 * - izin "lihat" / lainnya → "lihat"
 * - tanpa izin → null (tidak boleh masuk halaman R&D sama sekali)
 */
export function aksesRnd(user: Doc<"users">): Akses | null {
  if (user.warehouseRole === "supervisor") return "penuh";
  const izin = user.rndIzin;
  if (izin === "edit") return "edit";
  if (izin === "lihat") return "lihat";
  return null;
}

/** Untuk halaman/lihat: pastikan login + izin minimal "lihat". */
export async function requireRndLihat(ctx: Ctx): Promise<Doc<"users">> {
  const user = await requireLogin(ctx);
  if (aksesRnd(user) === null)
    throw new Error("Anda tidak punya izin akses Dashboard R&D.");
  return user;
}

/**
 * Untuk tulis (input proyek/sampel/costing): izin "edit" atau atasan,
 * PLUS gerbang kode R&D harus terbuka (login kedua, khusus R&D).
 */
export async function requireRndEdit(ctx: Ctx): Promise<Doc<"users">> {
  const user = await requireLogin(ctx);
  const akses = aksesRnd(user);
  if (akses !== "edit" && akses !== "penuh")
    throw new Error("Akses ditolak: butuh izin edit atau atasan.");
  await pastikanGerbangTerbuka(ctx, user);
  return user;
}

/**
 * Untuk aksi penuh (gate, pengaturan, sinkron ERP, kelola izin tim):
 * atasan + gerbang kode R&D terbuka.
 * lewati=true: hanya untuk mengelola kode gerbang itu sendiri.
 */
export async function requireRndAtasan(
  ctx: Ctx,
  opsi?: { lewatiGerbang?: boolean },
): Promise<Doc<"users">> {
  const user = await requireLogin(ctx);
  if (user.warehouseRole !== "supervisor")
    throw new Error("Akses ditolak: hanya atasan.");
  await pastikanGerbangTerbuka(ctx, user, opsi?.lewatiGerbang === true);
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
