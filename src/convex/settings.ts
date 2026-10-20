import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { query, mutation } from "./_generated/server";
import { warehouseRoleValidator, analyticsParams } from "./schema";
import type { Infer } from "convex/values";

/* ------------------------------ Profile ------------------------------ */

/** Perbarui nama tampilan & email akun sendiri. */
export const updateProfile = mutation({
  args: { name: v.string(), email: v.optional(v.string()) },
  handler: async (ctx, { name, email }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Nama tidak boleh kosong.");
    await ctx.db.patch(userId, {
      name: trimmed,
      ...(email !== undefined ? { email: email.trim() || undefined } : {}),
    });
  },
});

/* ------------------------- Upload foto (storage) ------------------------- */

/**
 * Buat URL upload sementara untuk foto (profil / produk).
 * Alur: client POST file ke URL ini → dapat storageId → panggil
 * mutation penyimpan (setProfileImage / setProductImage).
 */
export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    return await ctx.storage.generateUploadUrl();
  },
});

/* ------------------------- PIN / Password ------------------------- */

/** Cek apakah akun ini sudah punya PIN. */
export const hasPin = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return false;
    const user = await ctx.db.get(userId);
    return Boolean(user?.pinHash);
  },
});

/** Tetapkan PIN (di-set ulang kapan saja). */
export const setPin = mutation({
  args: { pin: v.string() },
  handler: async (ctx, { pin }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    if (pin.length < 4) {
      throw new Error("PIN minimal 4 karakter.");
    }
    const salt = crypto.randomUUID().replace(/-/g, "");
    const hash = await hashPin(pin, salt);
    await ctx.db.patch(userId, { pinHash: hash, pinSalt: salt });
  },
});

/** Hapus PIN dari akun sendiri. */
export const clearPin = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    await ctx.db.patch(userId, { pinHash: undefined, pinSalt: undefined });
  },
});

/** Verifikasi PIN akun sendiri (dipakai sebelum aksi sensitif). */
export const verifyPin = mutation({
  args: { pin: v.string() },
  handler: async (ctx, { pin }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) return false;
    const user = await ctx.db.get(userId);
    if (!user?.pinHash || !user.pinSalt) return false;
    const hash = await hashPin(pin, user.pinSalt);
    return hash === user.pinHash;
  },
});

/** Ekspor publik: dipakai modul R&D untuk verifikasi PIN gate/izin. */
export async function hashPin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  const key = await crypto.subtle.importKey(
    "raw",
    data,
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      // Kombinasi ini didukung semua runtime Convex.
      hash: "SHA-256",
      salt: new TextEncoder().encode(salt),
      iterations: 100_000,
    },
    key,
    256,
  );
  return Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/* ------------------------------ Tim ------------------------------ */

/**
 * Ubah peran anggota tim — wajib konfirmasi PIN atasan.
 * Ini SATU-SATUNYA jalur perubahan peran: pegawai tidak bisa mempromosikan
 * dirinya sendiri, dan pendaftaran baru selalu dianggap pegawai (staff).
 */
export const setUserRoleWithPin = mutation({
  args: {
    userId: v.id("users"),
    warehouseRole: warehouseRoleValidator,
    pin: v.string(),
  },
  handler: async (ctx, { userId, warehouseRole, pin }) => {
    const currentId = await getAuthUserId(ctx);
    if (currentId === null) throw new Error("Harus masuk terlebih dahulu.");
    const current = await ctx.db.get(currentId);
    if (current?.warehouseRole !== "supervisor") {
      throw new Error("Hanya atasan yang dapat mengubah peran anggota tim.");
    }
    if (!current.pinHash || !current.pinSalt) {
      throw new Error(
        "Atasan belum menetapkan PIN. Atur dulu di menu Pengaturan → Akun.",
      );
    }
    const hash = await hashPin(pin, current.pinSalt);
    if (hash !== current.pinHash) {
      throw new Error("PIN salah.");
    }
    await ctx.db.patch(userId, { warehouseRole });
  },
});

/* ---------------------------- Suppliers ---------------------------- */

export const listSuppliers = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("suppliers").collect();
    return rows
      .filter((s) => !s.archived)
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const upsertSupplier = mutation({
  args: {
    id: v.optional(v.id("suppliers")),
    name: v.string(),
    phone: v.optional(v.string()),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { id, name, phone, note }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Nama supplier wajib diisi.");
    if (id) {
      await ctx.db.patch(id, {
        name: trimmed,
        phone: phone?.trim() || undefined,
        note: note?.trim() || undefined,
      });
      return { id };
    }
    const newId = await ctx.db.insert("suppliers", {
      name: trimmed,
      phone: phone?.trim() || undefined,
      note: note?.trim() || undefined,
    });
    return { id: newId };
  },
});

export const archiveSupplier = mutation({
  args: { id: v.id("suppliers") },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    await ctx.db.patch(id, { archived: true });
  },
});

/* ------------------- Pilihan platform & ekspedisi ------------------- */

export const getAppSettings = query({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db
      .query("appSettings")
      .withIndex("key", (q) => q.eq("key", "main"))
      .unique();
    return {
      platforms:
        row?.platforms ?? [
          "Shopee",
          "TikTok Shop",
          "Tokopedia",
          "Website",
          "WA",
          "Offline",
        ],
      expeditions:
        row?.expeditions ?? [
          "JNE",
          "J&T",
          "SiCepat",
          "AnterAja",
          "Instant",
          "Ambil Sendiri",
        ],
      lowStockThreshold: row?.lowStockThreshold ?? 5,
    };
  },
});

export const saveChannelOptions = mutation({
  args: {
    platforms: v.optional(v.array(v.string())),
    expeditions: v.optional(v.array(v.string())),
    lowStockThreshold: v.optional(v.number()),
  },
  handler: async (ctx, { platforms, expeditions, lowStockThreshold }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    const row = await ctx.db
      .query("appSettings")
      .withIndex("key", (q) => q.eq("key", "main"))
      .unique();

    const clean = (arr?: string[]) =>
      arr
        ?.map((s) => s.trim())
        .filter(Boolean)
        .filter((s, i, a) => a.indexOf(s) === i);

    // Siapkan nilai final untuk tiap field. Jika argumen tidak dikirim,
    // pertahankan nilai yang sudah ada di dokumen (jangan sampai daftar
    // yang lama tertimpa undefined saat menyimpan dari UI berbeda).
    const nextPlatforms =
      platforms !== undefined
        ? clean(platforms)
        : (row?.platforms ?? [
            "Shopee",
            "TikTok Shop",
            "Tokopedia",
            "Website",
            "WA",
            "Offline",
          ]);
    const nextExpeditions =
      expeditions !== undefined
        ? clean(expeditions)
        : (row?.expeditions ?? [
            "JNE",
            "J&T",
            "SiCepat",
            "AnterAja",
            "Instant",
            "Ambil Sendiri",
          ]);
    const nextThreshold =
      lowStockThreshold !== undefined
        ? Number.isFinite(lowStockThreshold) && lowStockThreshold >= 0
          ? Math.floor(lowStockThreshold)
          : 5
        : (row?.lowStockThreshold ?? 5);

    if (row) {
      await ctx.db.patch(row._id, {
        platforms: nextPlatforms,
        expeditions: nextExpeditions,
        lowStockThreshold: nextThreshold,
      });
    } else {
      await ctx.db.insert("appSettings", {
        key: "main",
        platforms: nextPlatforms,
        expeditions: nextExpeditions,
        lowStockThreshold: nextThreshold,
      });
    }
  },
});

/* ------------------ Parameter dashboard analitik ------------------ */

export const DEFAULT_ANALYTICS_PARAMS = {
  periodeAnalisis: 30,
  ambangSlowMoving: 30,
  ambangDeadStock: 90,
  safetyDays: 7,
  ambangOverstockDays: 90,
  biayaSimpanPct: 20,
  biayaOrder: 0,
  leadTimeDays: 7,
  leadTimeMaxDays: 10,
  reviewPeriodDays: 7,
  slaJam: 24,
  opnameRepeatCount: 3,
} as const;

/** Parameter analitik saat ini (fallback nilai default bila belum diatur). */
export const getAnalyticsParams = query({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db
      .query("appSettings")
      .withIndex("key", (q) => q.eq("key", "main"))
      .unique();
    return { ...DEFAULT_ANALYTICS_PARAMS, ...(row?.analyticsParams ?? {}) };
  },
});

/**
 * Simpan parameter analitik — hanya atasan, wajib PIN.
 */
export const saveAnalyticsParams = mutation({
  args: {
    params: analyticsParams,
    pin: v.string(),
  },
  handler: async (ctx, { params, pin }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    const user = await ctx.db.get(userId);
    if (user?.warehouseRole !== "supervisor") {
      throw new Error("Hanya atasan yang dapat mengubah parameter analitik.");
    }
    if (!user?.pinHash || !user.pinSalt) {
      throw new Error(
        "Atasan belum menetapkan PIN. Atur dulu di menu Pengaturan → Akun.",
      );
    }
    const hash = await hashPin(pin, user.pinSalt);
    if (hash !== user.pinHash) {
      throw new Error("PIN salah.");
    }
    const clean = (x: unknown, min: number, fallback: number): number =>
      typeof x === "number" && Number.isFinite(x) && x >= min
        ? x
        : fallback;
    const out: Infer<typeof analyticsParams> = {
      periodeAnalisis: clean(params.periodeAnalisis, 7, DEFAULT_ANALYTICS_PARAMS.periodeAnalisis),
      ambangSlowMoving: clean(params.ambangSlowMoving, 1, DEFAULT_ANALYTICS_PARAMS.ambangSlowMoving),
      ambangDeadStock: clean(params.ambangDeadStock, 1, DEFAULT_ANALYTICS_PARAMS.ambangDeadStock),
      safetyDays: clean(params.safetyDays, 0, DEFAULT_ANALYTICS_PARAMS.safetyDays),
      ambangOverstockDays: clean(params.ambangOverstockDays, 7, DEFAULT_ANALYTICS_PARAMS.ambangOverstockDays),
      biayaSimpanPct: clean(params.biayaSimpanPct, 0, DEFAULT_ANALYTICS_PARAMS.biayaSimpanPct),
      biayaOrder: clean(params.biayaOrder, 0, DEFAULT_ANALYTICS_PARAMS.biayaOrder),
      leadTimeDays: clean(params.leadTimeDays, 0, DEFAULT_ANALYTICS_PARAMS.leadTimeDays),
      leadTimeMaxDays: clean(params.leadTimeMaxDays, 0, DEFAULT_ANALYTICS_PARAMS.leadTimeMaxDays),
      reviewPeriodDays: clean(params.reviewPeriodDays, 0, DEFAULT_ANALYTICS_PARAMS.reviewPeriodDays),
      slaJam: clean(params.slaJam, 1, DEFAULT_ANALYTICS_PARAMS.slaJam),
      opnameRepeatCount: clean(
        params.opnameRepeatCount,
        1,
        DEFAULT_ANALYTICS_PARAMS.opnameRepeatCount,
      ),
    };

    const row = await ctx.db
      .query("appSettings")
      .withIndex("key", (q) => q.eq("key", "main"))
      .unique();
    if (row) {
      await ctx.db.patch(row._id, { analyticsParams: out });
    } else {
      await ctx.db.insert("appSettings", { key: "main", analyticsParams: out });
    }
    return out;
  },
});
