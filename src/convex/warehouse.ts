import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { query, mutation, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

/* ----------------------------- Queries ----------------------------- */

/** Daftar produk + ringkasan stok (FIFO-aware). */
export const listProducts = query({
  args: { search: v.optional(v.string()) },
  handler: async (ctx, { search }) => {
    const all = await ctx.db.query("products").collect();
    const visible = all
      .filter((p) => !p.archived)
      .sort((a, b) => a.name.localeCompare(b.name));

    const q = (search ?? "").trim().toLowerCase();
    const filtered = q
      ? visible.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.code.toLowerCase().includes(q) ||
            p.color.toLowerCase().includes(q) ||
            p.size.toLowerCase().includes(q),
        )
      : visible;

    return await Promise.all(
      filtered.map(async (p) => {
        const batches = await ctx.db
          .query("stockBatches")
          .withIndex("by_product", (q) => q.eq("productId", p._id))
          .collect();
        const open = batches.filter((b) => b.quantity > 0);
        const oldest = open[0];
        const newest = open[open.length - 1];
        return {
          ...p,
          stock: open.reduce((s, b) => s + b.quantity, 0),
          batchCount: open.length,
          oldestBatchAt: oldest?.receivedAt,
          newestBatchAt: newest?.receivedAt,
        };
      }),
    );
  },
});

/** Satu produk + batch FIFO-nya (urut paling tua dulu) + stok. */
export const getProduct = query({
  args: { id: v.id("products") },
  handler: async (ctx, { id }) => {
    const product = await ctx.db.get(id);
    if (!product) return null;
    const batches = (
      await ctx.db
        .query("stockBatches")
        .withIndex("by_product", (q) => q.eq("productId", id))
        .collect()
    ).sort((a, b) => a.receivedAt - b.receivedAt || a._creationTime - b._creationTime);
    const stock = batches.reduce((s, b) => s + b.quantity, 0);
    return { product, batches, stock };
  },
});

/** Cari produk berdasarkan kode (hasil scan). */
export const getProductByCode = query({
  args: { code: v.string() },
  handler: async (ctx, { code }) => {
    const trimmed = code.trim();
    const product = await ctx.db
      .query("products")
      .withIndex("code", (q) => q.eq("code", trimmed))
      .unique();
    if (!product) return null;
    const batches = (
      await ctx.db
        .query("stockBatches")
        .withIndex("by_product", (q) => q.eq("productId", product._id))
        .collect()
    ).sort((a, b) => a.receivedAt - b.receivedAt || a._creationTime - b._creationTime);
    const open = batches.filter((b) => b.quantity > 0);
    const oldest = open[0];
    return {
      ...product,
      stock: open.reduce((s, b) => s + b.quantity, 0),
      oldestBatchAt: oldest?.receivedAt,
      batchCount: open.length,
    };
  },
});

/** Riwayat pergerakan stok, bisa difilter per tanggal (hari lokal Asia/Jakarta). */
export const listMovements = query({
  args: {
    productId: v.optional(v.id("products")),
    type: v.optional(v.union(v.literal("in"), v.literal("out"))),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, { productId, type, startDate, endDate, limit }) => {
    let rows;
    if (startDate !== undefined && endDate !== undefined) {
      rows = await ctx.db
        .query("movements")
        .withIndex("by_date", (q) => q.gte("movedAt", startDate).lt("movedAt", endDate))
        .collect();
    } else {
      rows = await ctx.db.query("movements").collect();
    }
    let out = rows.filter(
      (m) =>
        (!productId || m.productId === productId) &&
        (!type || m.type === type),
    );
    out.sort((a, b) => b.movedAt - a.movedAt || b._creationTime - a._creationTime);
    if (limit && limit > 0) out = out.slice(0, limit);
    return await Promise.all(
      out.map(async (m) => {
        const product = await ctx.db.get(m.productId);
        return {
          ...m,
          productName: product?.name ?? "(produk dihapus)",
          productCode: product?.code ?? "-",
          productColor: product?.color ?? "",
          productSize: product?.size ?? "",
          unit: product?.unit ?? "pcs",
        };
      }),
    );
  },
});

/* ----------------------- Shared FIFO helper ----------------------- */

type DbReader = QueryCtx["db"];

async function allocateFifo(
  ctx: { db: DbReader },
  productId: Id<"products">,
  quantity: number,
): Promise<Array<{ batchId: Id<"stockBatches">; quantity: number }>> {
  const batches = (
    await ctx.db
      .query("stockBatches")
      .withIndex("by_product", (q) => q.eq("productId", productId))
      .collect()
  )
    .filter((b) => b.quantity > 0)
    .sort(
      (a, b) => a.receivedAt - b.receivedAt || a._creationTime - b._creationTime,
    );

  const total = batches.reduce((s, b) => s + b.quantity, 0);
  if (total < quantity) {
    throw new Error(
      `Stok tidak cukup. Sisa stok: ${total}, diminta: ${quantity}.`,
    );
  }

  let remaining = quantity;
  const allocations: Array<{ batchId: Id<"stockBatches">; quantity: number }> = [];
  for (const b of batches) {
    if (remaining <= 0) break;
    const take = Math.min(b.quantity, remaining);
    allocations.push({ batchId: b._id, quantity: take });
    remaining -= take;
  }
  return allocations;
}

/** Rekap hari ini (WIB): total barang masuk & keluar. */
export const todayRange = query({
  args: {},
  handler: async (ctx) => {
    const key = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(Date.now()); // YYYY-MM-DD di WIB
    const start = new Date(`${key}T00:00:00+07:00`).getTime();
    const end = start + 24 * 60 * 60 * 1000;

    const rows = await ctx.db
      .query("movements")
      .withIndex("by_date", (q) => q.gte("movedAt", start).lt("movedAt", end))
      .collect();

    let inQty = 0;
    let outQty = 0;
    for (const m of rows) {
      if (m.type === "in") inQty += m.quantity;
      else outQty += m.quantity;
    }
    return { inQty, outQty };
  },
});

/* ---------------------------- Mutations ---------------------------- */

/** Barang masuk: buat batch baru (lot FIFO). */
export const stockIn = mutation({
  args: {
    productId: v.id("products"),
    quantity: v.number(),
    receivedAt: v.optional(v.number()),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { productId, quantity, receivedAt, note }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error("Jumlah harus lebih dari 0.");
    }
    const product = await ctx.db.get(productId);
    if (!product) throw new Error("Produk tidak ditemukan.");

    const user = await ctx.db.get(userId);
    const now = Date.now();

    const batchId = await ctx.db.insert("stockBatches", {
      productId,
      quantity,
      initialQuantity: quantity,
      receivedAt: receivedAt ?? now,
      note: note?.trim() || undefined,
      createdBy: userId,
    });

    await ctx.db.insert("movements", {
      productId,
      type: "in",
      quantity,
      note: note?.trim() || undefined,
      movedAt: receivedAt ?? now,
      createdBy: userId,
      createdByName: user?.name ?? user?.email ?? undefined,
      source: "manual",
    });

    return { batchId };
  },
});

/**
 * Barang keluar: otomatis FIFO. Mengurangi batch paling tua dulu, lalu
 * mencatat alokasi per batch di kartu stok.
 */
export const stockOut = mutation({
  args: {
    productId: v.id("products"),
    quantity: v.number(),
    movedAt: v.optional(v.number()),
    reference: v.optional(v.string()),
    note: v.optional(v.string()),
    source: v.optional(v.union(v.literal("manual"), v.literal("scan"))),
  },
  handler: async (ctx, { productId, quantity, movedAt, reference, note, source }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error("Jumlah harus lebih dari 0.");
    }
    const product = await ctx.db.get(productId);
    if (!product) throw new Error("Produk tidak ditemukan.");

    const allocations = await allocateFifo(ctx, productId, quantity);

    for (const a of allocations) {
      const batch = await ctx.db.get(a.batchId);
      if (!batch) continue;
      await ctx.db.patch(batch._id, { quantity: batch.quantity - a.quantity });
    }

    const user = await ctx.db.get(userId);
    const movementId = await ctx.db.insert("movements", {
      productId,
      type: "out",
      quantity,
      allocations,
      reference: reference?.trim() || undefined,
      note: note?.trim() || undefined,
      movedAt: movedAt ?? Date.now(),
      createdBy: userId,
      createdByName: user?.name ?? user?.email ?? undefined,
      source: source ?? "manual",
    });

    return { movementId, allocations };
  },
});

/** Tambah / ubah produk katalog. */
export const upsertProduct = mutation({
  args: {
    id: v.optional(v.id("products")),
    code: v.string(),
    name: v.string(),
    color: v.string(),
    size: v.string(),
    unit: v.string(),
  },
  handler: async (ctx, { id, code, name, color, size, unit }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");

    const trimmedCode = code.trim();
    if (!trimmedCode) throw new Error("Kode produk wajib diisi.");
    if (!name.trim()) throw new Error("Nama produk wajib diisi.");

    const existing = await ctx.db
      .query("products")
      .withIndex("code", (q) => q.eq("code", trimmedCode))
      .unique();

    if (id) {
      const current = await ctx.db.get(id);
      if (!current) throw new Error("Produk tidak ditemukan.");
      if (existing && existing._id !== id) {
        throw new Error(`Kode "${trimmedCode}" sudah dipakai produk lain.`);
      }
      await ctx.db.patch(id, {
        code: trimmedCode,
        name: name.trim(),
        color: color.trim() || "-",
        size: size.trim() || "-",
        unit: unit.trim() || "pcs",
      });
      return { id };
    }

    if (existing) {
      throw new Error(`Kode "${trimmedCode}" sudah terdaftar. Gunakan kode lain.`);
    }

    const newId = await ctx.db.insert("products", {
      code: trimmedCode,
      name: name.trim(),
      color: color.trim() || "-",
      size: size.trim() || "-",
      unit: unit.trim() || "pcs",
    });
    return { id: newId };
  },
});

/** Hapus (arsip) produk. */
export const archiveProduct = mutation({
  args: { id: v.id("products") },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    await ctx.db.patch(id, { archived: true });
  },
});

/** Seed contoh data (hanya jalan kalau katalog masih kosong). */
export const seedDemoData = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    const existing = await ctx.db.query("products").first();
    if (existing) return { seeded: false };

    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;

    const demo = [
      { code: "KBL-001", name: "Kemeja Flanel", color: "Biru Navy", size: "M", unit: "pcs" },
      { code: "KBL-002", name: "Kemeja Flanel", color: "Merah Kotak", size: "L", unit: "pcs" },
      { code: "CPT-001", name: "Celana Chino", color: "Hitam", size: "32", unit: "pcs" },
      { code: "JKT-001", name: "Jaket Hoodie", color: "Abu Misty", size: "XL", unit: "pcs" },
      { code: "TAS-001", name: "Tas Ransel Daypack", color: "Hitam", size: "20L", unit: "pcs" },
    ];

    for (const d of demo) {
      const productId = await ctx.db.insert("products", d);

      const b1 = await ctx.db.insert("stockBatches", {
        productId,
        quantity: 40,
        initialQuantity: 60,
        receivedAt: now - 30 * day,
        note: "Batch awal",
        createdBy: userId,
      });
      const b2 = await ctx.db.insert("stockBatches", {
        productId,
        quantity: 25,
        initialQuantity: 25,
        receivedAt: now - 10 * day,
        note: "Restock minggu lalu",
        createdBy: userId,
      });
      await ctx.db.insert("movements", {
        productId,
        type: "in",
        quantity: 60,
        note: "Batch awal",
        movedAt: now - 30 * day,
        createdBy: userId,
        createdByName: "Data contoh",
        source: "manual",
      });
      await ctx.db.insert("movements", {
        productId,
        type: "out",
        quantity: 20,
        allocations: [{ batchId: b1, quantity: 20 }],
        reference: "RC-SEED-001",
        movedAt: now - 12 * day,
        createdBy: userId,
        createdByName: "Data contoh",
        source: "manual",
      });
      await ctx.db.insert("movements", {
        productId,
        type: "in",
        quantity: 25,
        note: "Restock minggu lalu",
        movedAt: now - 10 * day,
        createdBy: userId,
        createdByName: "Data contoh",
        source: "manual",
      });
    }

    return { seeded: true };
  },
});
