/**
 * Helper keamanan Dashboard R&D.
 * SETIAP fungsi publik R&D wajib memanggil requireRndRole() di awal
 * (spesifikasi bagian I). Peran disimpan di kolom users.rndRole;
 * tanpa kolom = "viewer" (hanya lihat).
 */
import { getAuthUserId } from "@convex-dev/auth/server";
import type { Doc, Id } from "../_generated/dataModel";

export type Ctx = { db: any }; // kompatibel dengan Query/MutationCtx Convex

export type RndPeran = "admin" | "rnd" | "produksi" | "viewer";

/** Ambil user yang sedang login; lempar error bila belum masuk / diblokir. */
export async function requireLogin(ctx: Ctx): Promise<Doc<"users">> {
  const userId = (await getAuthUserId(ctx as any)) as Id<"users"> | null;
  if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
  const user = await ctx.db.get(userId);
  if (!user) throw new Error("Akun tidak ditemukan.");
  if (user.blocked) throw new Error("Akun Anda diblokir. Hubungi atasan.");
  return user;
}

/**
 * Pastikan user login punya salah satu peran R&D yang diizinkan.
 * Tanpa rndRole = "viewer". Contoh: await requireRndRole(ctx, ["admin","rnd"]).
 */
export async function requireRndRole(
  ctx: Ctx,
  peran: RndPeran[],
): Promise<Doc<"users">> {
  const user = await requireLogin(ctx);
  const peranEfektif = (user.rndRole ?? "viewer") as RndPeran;
  if (!peran.includes(peranEfektif)) {
    throw new Error(
      `Akses ditolak: halaman ini butuh peran ${peran.join(" atau ")}, Anda ${peranEfektif}.`,
    );
  }
  return user;
}

/** Nama tampilan user (untuk log & riwayat). */
export function namaUser(user: Doc<"users">): string {
  return user.name || user.email || "Tanpa Nama";
}

/**
 * Log aktivitas R&D — dipanggil dari mutation penting (spesifikasi bagian C).
 * Internal saja; tidak diekspos ke klien.
 */
export async function catatLog(
  ctx: Ctx,
  user: Doc<"users"> | null,
  aksi: string,
  tabel: string,
  dokumenId?: string,
  detail?: string,
): Promise<void> {
  await ctx.db.insert("rndLog", {
    waktu: Date.now(),
    userId: user ? (user._id as Id<"users">) : undefined,
    userName: user ? namaUser(user) : undefined,
    aksi,
    tabel,
    dokumenId,
    detail,
  });
}
