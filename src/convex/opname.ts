import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { query, mutation } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

type DbReader = import("./_generated/server").QueryCtx["db"];

async function nextAdjustmentRef(db: DbReader): Promise<string> {
  const rows = await db.query("stockOpnames").collect();
  const n = rows.length + 1;
  return `SO-${String(n).padStart(4, "0")}`;
}

/** Semua produk + stok sistem saat ini, untuk formulir opname. */
export const listOpnameSheet = query({
  args: {},
  handler: async (ctx) => {
    const products = await ctx.db.query("products").collect();
    const active = products.filter((p) => !p.archived);
    return await Promise.all(
      active.map(async (p) => {
        const batches = await ctx.db
          .query("stockBatches")
          .withIndex("by_product", (q) => q.eq("productId", p._id))
          .collect();
        const stock = batches.reduce((s, b) => s + b.quantity, 0);
        return {
          productId: p._id,
          code: p.code,
          name: [p.name, p.color, p.size].filter((x) => x && x !== "-").join(" · "),
          unit: p.unit,
          systemQty: stock,
        };
      }),
    );
  },
});

/** Riwayat sesi opname. */
export const listOpnames = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("stockOpnames").collect();
    return await Promise.all(
      rows.map(async (o) => {
        const product = await ctx.db.get(o.productId);
        return {
          ...o,
          productName: product
            ? [product.name, product.color, product.size]
                .filter((x) => x && x !== "-")
                .join(" · ")
            : "(produk dihapus)",
          productCode: product?.code ?? "-",
        };
      }),
    );
  },
});

/** Mulai sesi opname untuk satu produk (snapshot stok sistem). */
export const startOpname = mutation({
  args: { productId: v.id("products") },
  handler: async (ctx, { productId }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    const product = await ctx.db.get(productId);
    if (!product) throw new Error("Produk tidak ditemukan.");

    const existing = await ctx.db
      .query("stockOpnames")
      .withIndex("by_status", (q) => q.eq("status", "draft"))
      .collect();
    if (existing.some((o) => o.productId === productId)) {
      throw new Error("Produk ini sudah punya sesi opname berjalan.");
    }

    const batches = await ctx.db
      .query("stockBatches")
      .withIndex("by_product", (q) => q.eq("productId", productId))
      .collect();
    const systemQty = batches.reduce((s, b) => s + b.quantity, 0);
    const user = await ctx.db.get(userId);

    const id = await ctx.db.insert("stockOpnames", {
      productId,
      systemQty,
      status: "draft",
      startedByName: user?.name ?? user?.email ?? undefined,
    });
    return { id };
  },
});

/** Simpan hasil hitung fisik. */
export const submitCount = mutation({
  args: { opnameId: v.id("stockOpnames"), countedQty: v.number() },
  handler: async (ctx, { opnameId, countedQty }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    const opname = await ctx.db.get(opnameId);
    if (!opname) throw new Error("Sesi opname tidak ditemukan.");
    if (opname.status !== "draft") {
      throw new Error("Sesi opname ini sudah selesai.");
    }
    if (!Number.isFinite(countedQty) || countedQty < 0) {
      throw new Error("Jumlah fisik tidak valid.");
    }
    const user = await ctx.db.get(userId);
    await ctx.db.patch(opnameId, {
      countedQty,
      status: "submitted",
      countedByName: user?.name ?? user?.email ?? undefined,
      countedAt: Date.now(),
    });
  },
});

/**
 * Terapkan hasil opname: koreksi stok di batch FIFO paling lama/paling baru
 * dan catat movement "opname". Wajib PIN atasan.
 */
export const applyOpname = mutation({
  args: {
    opnameId: v.id("stockOpnames"),
    pin: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { opnameId, pin, note }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    const approver = await ctx.db.get(userId);
    if (approver?.warehouseRole !== "supervisor") {
      throw new Error("Hanya atasan yang dapat menyetujui penyesuaian stok.");
    }
    if (!approver.pinHash || !approver.pinSalt) {
      throw new Error("Atasan belum menetapkan PIN. Atur dulu di Pengaturan.");
    }
    const hash = await hashPin(pin, approver.pinSalt);
    if (hash !== approver.pinHash) throw new Error("PIN salah.");

    const opname = await ctx.db.get(opnameId);
    if (!opname) throw new Error("Sesi opname tidak ditemukan.");
    if (opname.status !== "submitted") {
      throw new Error("Hasil hitung belum tersimpan untuk sesi ini.");
    }
    const counted = opname.countedQty ?? 0;
    const diff = counted - opname.systemQty;
    const now = Date.now();

    const batches = (
      await ctx.db
        .query("stockBatches")
        .withIndex("by_product", (q) => q.eq("productId", opname.productId))
        .collect()
    ).sort(
      (a, b) => a.receivedAt - b.receivedAt || a._creationTime - b._creationTime,
    );
    const open = batches.filter((b) => b.quantity > 0);

    if (diff < 0) {
      // Stok fisik lebih sedikit: kurangi dari batch paling tua dulu.
      let remaining = -diff;
      for (const b of open) {
        if (remaining <= 0) break;
        const take = Math.min(b.quantity, remaining);
        await ctx.db.patch(b._id, { quantity: b.quantity - take });
        remaining -= take;
      }
    } else if (diff > 0) {
      // Stok fisik lebih banyak: tambahkan batch koreksi (unitCost 0 =
      // tidak mengubah nilai persediaan; HPP nyata menyusul via barang masuk).
      // receivedAt dinormalisasi ke tengah malam WIB agar konsisten dengan
      // sistem batch-per-tanggal (label QR kode+tanggal).
      const wibKey = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(now);
      const dayStart = new Date(`${wibKey}T00:00:00+07:00`).getTime();
      await ctx.db.insert("stockBatches", {
        productId: opname.productId,
        quantity: diff,
        initialQuantity: diff,
        receivedAt: dayStart,
        note: "Koreksi stock opname",
        createdBy: userId,
      });
    }

    const ref = await nextAdjustmentRef(ctx.db);
    await ctx.db.insert("movements", {
      productId: opname.productId,
      type: diff >= 0 ? "in" : "out",
      quantity: Math.abs(diff),
      note: note?.trim() || `Stock opname ${ref} (selisih ${diff > 0 ? "+" : ""}${diff})`,
      movedAt: now,
      createdBy: userId,
      createdByName: approver.name ?? approver.email ?? undefined,
      source: "opname",
    });

    await ctx.db.patch(opnameId, {
      status: "applied",
      appliedByName: approver.name ?? approver.email ?? undefined,
      appliedAt: now,
    });

    return { diff };
  },
});

/** Batalkan sesi opname yang belum diterapkan. */
export const cancelOpname = mutation({
  args: { opnameId: v.id("stockOpnames") },
  handler: async (ctx, { opnameId }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    const opname = await ctx.db.get(opnameId);
    if (!opname) throw new Error("Sesi opname tidak ditemukan.");
    if (opname.status === "applied") {
      throw new Error("Sesi yang sudah diterapkan tidak bisa dibatalkan.");
    }
    await ctx.db.patch(opnameId, { status: "cancelled" });
  },
});

/** Daftar supplier untuk dropdown di dialog barang masuk. */
export const supplierOptions = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("suppliers").collect();
    return rows
      .filter((s) => !s.archived)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((s) => ({ _id: s._id, name: s.name }));
  },
});

async function hashPin(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  const key = await crypto.subtle.importKey("raw", data, "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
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
