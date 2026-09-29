import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { query, mutation, type MutationCtx } from "./_generated/server";

/**
 * Get the current signed in user. Returns null if the user is not signed in.
 * Usage: const signedInUser = await ctx.runQuery(api.authHelpers.currentUser);
 * THIS FUNCTION IS READ-ONLY. DO NOT MODIFY.
 */
export const currentUser = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return null;
    return await ctx.db.get(userId);
  },
});

/* ------------------------------------------------------------------ */
/* Catatan peran                                                       */
/* ------------------------------------------------------------------ */
// Tidak ada lagi mutation yang boleh diubah pegawai sendiri.
// Peran (pegawai/atasan) HANYA bisa diubah oleh atasan lewat
// api.settings.setUserRoleWithPin (di Pengaturan → Tim, wajib PIN).
// Akun baru otomatis dianggap "staff" (field warehouseRole kosong = staff).

/* --------------------------- Foto profil --------------------------- */

/** Simpan foto profil dari file yang sudah diupload ke Convex storage. */
export const setProfileImage = mutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, { storageId }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    const url = await ctx.storage.getUrl(storageId);
    if (!url) throw new Error("File foto tidak ditemukan di storage.");
    await ctx.db.patch(userId, { image: url });
    return { image: url };
  },
});

/** Hapus foto profil. */
export const clearProfileImage = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    await ctx.db.patch(userId, { image: undefined });
  },
});

/* ------------------- Kelola akun pegawai (atasan) ------------------- */

/**
 * Pastikan pemanggil adalah atasan (supervisor). Untuk aksi kelola akun
 * pegawai: blokir / buka blokir / hapus akun.
 */
async function requireSupervisor(ctx: MutationCtx) {
  const currentId = await getAuthUserId(ctx);
  if (currentId === null) throw new Error("Harus masuk terlebih dahulu.");
  const current = await ctx.db.get(currentId);
  if (current?.warehouseRole !== "supervisor") {
    throw new Error("Hanya atasan yang dapat mengelola akun pegawai.");
  }
  return { currentId, current };
}

/** Hapus semua sesi login aktif milik satu pengguna (tendang dari app). */
async function deleteUserSessions(ctx: MutationCtx, userId: any) {
  const sessions = await ctx.db.query("authSessions").collect();
  for (const s of sessions) {
    if ((s as any).userId === userId) {
      await ctx.db.delete(s._id);
    }
  }
}

/**
 * Blokir akun pegawai: semua sesinya langsung dihapus (ditendang keluar)
 * dan ia tidak akan bisa masuk lagi sampai dibuka blokirnya.
 * Hanya atasan yang boleh.
 */
export const blockUser = mutation({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    await requireSupervisor(ctx);
    const target = await ctx.db.get(userId);
    if (!target) throw new Error("Akun tidak ditemukan.");
    if (target.blocked) {
      throw new Error("Akun ini sudah diblokir sebelumnya.");
    }
    await ctx.db.patch(userId, { blocked: true, blockedAt: Date.now() });
    await deleteUserSessions(ctx, userId);
    return { ok: true as const };
  },
});

/** Buka blokir akun pegawai. Hanya atasan. */
export const unblockUser = mutation({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    await requireSupervisor(ctx);
    const target = await ctx.db.get(userId);
    if (!target) throw new Error("Akun tidak ditemukan.");
    await ctx.db.patch(userId, { blocked: false, blockedAt: undefined });
    return { ok: true as const };
  },
});

/**
 * Hapus akun pegawai secara permanen:
 *  - semua sesi & kredensial login-nya dihapus (tidak bisa masuk lagi,
 *    dan email yang sama tidak bisa dipakai daftar ulang);
 *  - referensi petugas pada riwayat transaksi dikosongkan (riwayat tetap ada);
 *  - dokumen user dihapus.
 * Hanya atasan yang boleh. Tindakan ini tidak bisa dibatalkan.
 */
export const deleteUser = mutation({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const { currentId } = await requireSupervisor(ctx);
    const target = await ctx.db.get(userId);
    if (!target) throw new Error("Akun tidak ditemukan.");
    if (userId === currentId) {
      throw new Error("Tidak bisa menghapus akun sendiri.");
    }

    // 1. Sesi login aktif.
    await deleteUserSessions(ctx, userId);

    // 2. Kredensial & kode verifikasi auth (agar email tidak terkunci
    //    maupun bisa dipakai masuk lagi).
    const accounts = await ctx.db.query("authAccounts").collect();
    for (const a of accounts) {
      if ((a as any).userId === userId) await ctx.db.delete(a._id);
    }
    const codes = await ctx.db.query("authVerificationCodes").collect();
    for (const c of codes) {
      if ((c as any).userId === userId) await ctx.db.delete(c._id);
    }

    // 3. Kosongkan referensi petugas di riwayat (riwayat tetap utuh).
    const movements = await ctx.db.query("movements").collect();
    for (const m of movements) {
      if (m.createdBy === userId) {
        await ctx.db.patch(m._id, { createdBy: undefined });
      }
    }
    const defectMovements = await ctx.db.query("defectMovements").collect();
    for (const m of defectMovements) {
      if (m.createdBy === userId) {
        await ctx.db.patch(m._id, { createdBy: undefined });
      }
    }
    const batches = await ctx.db.query("stockBatches").collect();
    for (const b of batches) {
      if (b.createdBy === userId) {
        await ctx.db.patch(b._id, { createdBy: undefined });
      }
    }
    const defectBatches = await ctx.db.query("defectBatches").collect();
    for (const b of defectBatches) {
      if (b.createdBy === userId) {
        await ctx.db.patch(b._id, { createdBy: undefined });
      }
    }

    // 4. Hapus dokumen user.
    await ctx.db.delete(userId);
    return { ok: true as const };
  },
});
