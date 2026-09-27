import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { query, mutation, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { warehouseRoleValidator } from "./schema";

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
        const stock = open.reduce((s, b) => s + b.quantity, 0);
        const stockValue = open.reduce(
          (s, b) => s + b.quantity * (b.unitCost ?? 0),
          0,
        );
        return {
          ...p,
          stock,
          batchCount: open.length,
          oldestBatchAt: oldest?.receivedAt,
          newestBatchAt: newest?.receivedAt,
          avgHpp: stock > 0 ? stockValue / stock : 0,
          stockValue,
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
    const stockValue = batches.reduce(
      (s, b) => s + b.quantity * (b.unitCost ?? 0),
      0,
    );
    return {
      product,
      batches,
      stock,
      stockValue,
      avgHpp: stock > 0 ? stockValue / stock : 0,
    };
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
    const stock = open.reduce((s, b) => s + b.quantity, 0);
    const stockValue = open.reduce(
      (s, b) => s + b.quantity * (b.unitCost ?? 0),
      0,
    );
    return {
      ...product,
      stock,
      oldestBatchAt: oldest?.receivedAt,
      batchCount: open.length,
      avgHpp: stock > 0 ? stockValue / stock : 0,
      stockValue,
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
        let totalHpp: number | undefined = undefined;
        if (m.type === "out" && m.allocations) {
          let hpp = 0;
          for (const a of m.allocations) {
            const batch = await ctx.db.get(a.batchId);
            hpp += a.quantity * (batch?.unitCost ?? 0);
          }
          totalHpp = hpp;
        } else if (m.type === "in" && m.unitCost !== undefined) {
          totalHpp = m.quantity * m.unitCost;
        }
        return {
          ...m,
          productName: product?.name ?? "(produk dihapus)",
          productCode: product?.code ?? "-",
          productColor: product?.color ?? "",
          productSize: product?.size ?? "",
          unit: product?.unit ?? "pcs",
          totalHpp,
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

/**
 * Catat RETUR: barang kembali dari pelanggan (masuk lagi ke stok, kembali
 * ke batch asalnya bila masih ada) atau barang dikembalikan ke supplier.
 */
export const recordReturn = mutation({
  args: {
    productId: v.id("products"),
    quantity: v.number(),
    direction: v.union(v.literal("customer"), v.literal("supplier")),
    reason: v.optional(v.string()),
    reference: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { productId, quantity, direction, reason, reference },
  ) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error("Jumlah harus lebih dari 0.");
    }
    const product = await ctx.db.get(productId);
    if (!product) throw new Error("Produk tidak ditemukan.");
    const user = await ctx.db.get(userId);
    const now = Date.now();

    if (direction === "customer") {
      // Barang kembali dari pelanggan: masukkan ke batch stok yang masih
      // terbuka paling tua supaya FIFO tetap konsisten (nilai HPP ikut batch).
      const open = (
        await ctx.db
          .query("stockBatches")
          .withIndex("by_product", (q) => q.eq("productId", productId))
          .collect()
      )
        .filter((b) => b.quantity > 0)
        .sort(
          (a, b) =>
            a.receivedAt - b.receivedAt || a._creationTime - b._creationTime,
        );
      if (open.length > 0) {
        const target = open[0];
        await ctx.db.patch(target._id, {
          quantity: target.quantity + quantity,
        });
      } else {
        // Tidak ada batch terbuka: buat batch retur baru dengan HPP default.
        await ctx.db.insert("stockBatches", {
          productId,
          quantity,
          initialQuantity: quantity,
          unitCost: product.defaultCost ?? undefined,
          receivedAt: now,
          note: "Retur dari pelanggan",
          createdBy: userId,
        });
      }
      await ctx.db.insert("movements", {
        productId,
        type: "in",
        quantity,
        isReturn: true,
        returnReason: reason?.trim() || undefined,
        reference: reference?.trim() || undefined,
        note: "Retur dari pelanggan",
        movedAt: now,
        createdBy: userId,
        createdByName: user?.name ?? user?.email ?? undefined,
        source: "manual",
      });
    } else {
      // Retur ke supplier: kurangi stok dari batch paling tua (FIFO).
      const allocations = await allocateFifo(ctx, productId, quantity);
      let totalHpp = 0;
      for (const a of allocations) {
        const batch = await ctx.db.get(a.batchId);
        if (!batch) continue;
        totalHpp += a.quantity * (batch.unitCost ?? 0);
        await ctx.db.patch(batch._id, {
          quantity: batch.quantity - a.quantity,
        });
      }
      await ctx.db.insert("movements", {
        productId,
        type: "out",
        quantity,
        allocations,
        totalHpp,
        isReturn: true,
        returnReason: reason?.trim() || undefined,
        reference: reference?.trim() || undefined,
        note: "Retur ke supplier",
        movedAt: now,
        createdBy: userId,
        createdByName: user?.name ?? user?.email ?? undefined,
        source: "manual",
      });
    }

    return { ok: true };
  },
});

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
    let outCount = 0;
    for (const m of rows) {
      if (m.type === "in") inQty += m.quantity;
      else {
        outQty += m.quantity;
        outCount += 1;
      }
    }
    return { inQty, outQty, outCount };
  },
});

/* ---------------------------- Analitik ---------------------------- */

const ANALYTICS_LIMIT = 1000;

function wibDayStart(offsetDays: number): number {
  const key = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(Date.now() - offsetDays * 86_400_000);
  return new Date(`${key}T00:00:00+07:00`).getTime();
}

/**
 * Bundel KPI gudang untuk halaman Analitik.
 * Dua mode periode:
 *  - `days: N`    → N hari terakhir (termasuk hari ini).
 *  - `months: N`  → N bulan kalender (panjang bulan mengikuti kalender
 *    asli — Desember = 31 hari, Februari = 28/29 hari, dst).
 */
export const getAnalytics = query({
  args: { days: v.optional(v.number()), months: v.optional(v.number()) },
  handler: async (ctx, { days, months }) => {
    const now = Date.now();

    // Pukul 00:00 WIB pada tanggal 1, `monthsBack` bulan yang lalu.
    const wibMonthStart = (monthsBack: number): number => {
      const key = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
      }).format(now); // YYYY-MM
      const [y, m] = key.split("-").map(Number);
      const anchor = new Date(Date.UTC(y, m - 1 - monthsBack, 1));
      // WIB = UTC+7 → midnight WIB tanggal 1 = 17:00 UTC hari sebelumnya.
      return anchor.getTime() - 7 * 60 * 60 * 1000;
    };
    // Jumlah hari pada bulan kalender WIB (hitung dari panjang bulannya).
    const wibDaysInMonth = (monthsBack: number): number =>
      Math.round((wibMonthStart(monthsBack - 1) - wibMonthStart(monthsBack)) / 86_400_000);

    const useMonths = months !== undefined;
    const periodDays = useMonths ? wibDaysInMonth(0) : (days ?? 7);
    const periodStart = useMonths ? wibMonthStart(0) : wibDayStart(periodDays - 1);
    const prevStart = useMonths ? wibMonthStart(1) : wibDayStart(periodDays * 2 - 1);
    const prevPeriodDays = useMonths ? wibDaysInMonth(1) : periodDays;

    const allMovements = await ctx.db
      .query("movements")
      .withIndex("by_date", (q) => q.gte("movedAt", prevStart).lt("movedAt", now + 60_000))
      .collect();
    const products = await ctx.db.query("products").collect();
    const batches = await ctx.db.query("stockBatches").collect();

    const active = products.filter((p) => !p.archived);

    /* ---------- 1. Kesehatan Stok ---------- */
    const stockHealth = active.map((p) => {
      const pb = batches
        .filter((b) => b.productId === p._id && b.quantity > 0)
      const stock = pb.reduce((s, b) => s + b.quantity, 0);
      const stockValue = pb.reduce(
        (s, b) => s + b.quantity * (b.unitCost ?? 0),
        0,
      );
      const oldest = pb[0]; // by_product index sudah urut receivedAt
      const lastOut = allMovements
        .filter((m) => m.productId === p._id && m.type === "out")
        .sort((a, b) => b.movedAt - a.movedAt)[0];
      const lastOutAt = lastOut?.movedAt;
      const dailyRate =
        lastOutAt && lastOutAt >= periodStart
          ? allMovements
              .filter((m) => m.productId === p._id && m.type === "out" && m.movedAt >= periodStart)
              .reduce((s, m) => s + m.quantity, 0) / periodDays
          : 0;
      const daysLeft = dailyRate > 0 ? stock / dailyRate : null;
      return {
        productId: p._id,
        name: [p.name, p.color, p.size].filter((x) => x && x !== "-").join(" · "),
        code: p.code,
        unit: p.unit,
        stock,
        stockValue,
        sellingPrice: p.sellingPrice,
        oldestBatchAt: oldest?.receivedAt,
        agingDays:
          oldest && now - oldest.receivedAt >= 0
            ? Math.floor((now - oldest.receivedAt) / 86_400_000)
            : 0,
        lastOutAt,
        slowMovingDays:
          lastOutAt === undefined
            ? null
            : Math.floor((now - lastOutAt) > 0 ? (now - lastOutAt) / 86_400_000 : 0),
        dailyRate,
        daysLeft: daysLeft === null ? null : Math.max(0, Math.round(daysLeft)),
      }; 
    });
    const totalValue = stockHealth.reduce((s, x) => s + x.stockValue, 0);
    const lowStock = stockHealth.filter((x) => x.stock > 0 && x.stock < 5);
    const outOfStock = stockHealth.filter((x) => x.stock === 0);

    /* ---------- 2. Aktivitas Barang Keluar ---------- */
    const period = allMovements.filter((m) => m.movedAt >= periodStart && m.type === "out");
    const prevPeriod = allMovements.filter(
      (m) => m.movedAt >= prevStart && m.movedAt < periodStart && m.type === "out",
    );
    const sumQty = (arr: typeof period) => arr.reduce((s, m) => s + m.quantity, 0);
    const outQty = sumQty(period);
    const prevOutQty = sumQty(prevPeriod);
    const returnCount = period.filter((m) => m.isReturn).length;
    const returnQty = period
      .filter((m) => m.isReturn)
      .reduce((s, m) => s + m.quantity, 0);
    const noRefOut = period.filter(
      (m) => m.type === "out" && !m.reference && !m.isReturn,
    ).length;
    const platformMap = new Map<string, { qty: number; txns: number }>();
    const expeditionMap = new Map<string, { qty: number; txns: number }>();
    for (const m of period) {
      const plat = m.platform ?? "(tidak diisi)";
      const exp = m.expedition ?? "(tidak diisi)";
      const pe = platformMap.get(plat) ?? { qty: 0, txns: 0 };
      pe.qty += m.quantity;
      pe.txns += 1;
      platformMap.set(plat, pe);
      const ee = expeditionMap.get(exp) ?? { qty: 0, txns: 0 };
      ee.qty += m.quantity;
      ee.txns += 1;
      expeditionMap.set(exp, ee);
    }
    const avgQtyPerTxn = period.length > 0 ? outQty / period.length : 0;
    const outHpp = period.reduce((s, m) => s + (m.totalHpp ?? 0), 0);

    /* ---------- 3. Operasional ---------- */
    const staffMap = new Map<string, { scans: number; qty: number }>();
    const hourMap = new Map<number, number>();
    for (const m of period) {
      const who = m.createdByName ?? "Tidak diketahui";
      const se = staffMap.get(who) ?? { scans: 0, qty: 0 };
      se.scans += 1;
      se.qty += m.quantity;
      staffMap.set(who, se);
      const hour = new Date(m.movedAt).toLocaleString("en-US", {
        timeZone: "Asia/Jakarta",
        hour: "numeric",
        hour12: false,
  });
      const h = parseInt(hour, 10);
      hourMap.set(h, (hourMap.get(h) ?? 0) + 1);
    }
    const staffBreakdown = Array.from(staffMap.entries())
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.scans - a.scans);
    const peakHours = Array.from(hourMap.entries())
      .map(([hour, count]) => ({ hour, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

    /* ---------- 5. Tren harian & perbandingan periode ---------- */
    // Mode hari: N hari terakhir. Mode bulan: dari tanggal 1 bulan ini
    // sampai hari ini (panjangnya otomatis mengikuti kalender).
    const dayStarts: number[] = [];
    for (let i = 0; i < 400; i++) {
      const s = wibDayStart(i);
      if (useMonths ? s < periodStart : i >= periodDays) break;
      dayStarts.push(s);
    }
    dayStarts.reverse();
    const daily: Array<{ day: string; outQty: number; txns: number }> = [];
    for (const s of dayStarts) {
      const e = s + 86_400_000;
      const dayRows = allMovements.filter(
        (m) => m.type === "out" && m.movedAt >= s && m.movedAt < e,
      );
      daily.push({
        day: new Intl.DateTimeFormat("id-ID", {
          timeZone: "Asia/Jakarta",
          day: "numeric",
          month: "short",
        }).format(s),
        outQty: dayRows.reduce((acc, m) => acc + m.quantity, 0),
        txns: dayRows.length,
      });
    }

    return {
      periodDays,
      prevPeriodDays,
      periodMode: useMonths ? ("month" as const) : ("days" as const),
      stockHealth,
      totalValue,
      lowStock,
      outOfStock,
      outQty,
      outCount: period.length,
      prevOutQty,
      avgQtyPerTxn,
      outHpp,
      returnCount,
      returnQty,
      noRefOut,
      platforms: Array.from(platformMap.entries()).map(([k, v]) => ({ name: k, ...v })),
      expeditions: Array.from(expeditionMap.entries()).map(([k, v]) => ({ name: k, ...v })),
      staffBreakdown,
      peakHours,
      daily,
    };
  },
});

/* ---------------------------- Mutations ---------------------------- */

/** Barang masuk: buat batch baru (lot FIFO). */
export const stockIn = mutation({
  args: {
    productId: v.id("products"),
    quantity: v.number(),
    unitCost: v.optional(v.number()),
    receivedAt: v.optional(v.number()),
    supplierId: v.optional(v.id("suppliers")),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { productId, quantity, unitCost, receivedAt, supplierId, note }) => {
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
      unitCost: unitCost ?? undefined,
      receivedAt: receivedAt ?? now,
      supplierId: supplierId ?? undefined,
      note: note?.trim() || undefined,
      createdBy: userId,
    });

    await ctx.db.insert("movements", {
      productId,
      type: "in",
      quantity,
      unitCost: unitCost ?? undefined,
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
    platform: v.optional(v.string()), // mis. "Shopee", "WA", "Website"
    expedition: v.optional(v.string()), // mis. "JNE", "J&T", "Ambil Sendiri"
  },
  handler: async (
    ctx,
    { productId, quantity, movedAt, reference, note, source, platform, expedition },
  ) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error("Jumlah harus lebih dari 0.");
    }
    const product = await ctx.db.get(productId);
    if (!product) throw new Error("Produk tidak ditemukan.");

    const allocations = await allocateFifo(ctx, productId, quantity);

    // HPP FIFO: jumlahkan nilai tiap batch yang dipakai, lalu kurangi stoknya
    let totalHpp = 0;
    for (const a of allocations) {
      const batch = await ctx.db.get(a.batchId);
      if (!batch) continue;
      totalHpp += a.quantity * (batch.unitCost ?? 0);
      await ctx.db.patch(batch._id, { quantity: batch.quantity - a.quantity });
    }

    const user = await ctx.db.get(userId);
    const movementId = await ctx.db.insert("movements", {
      productId,
      type: "out",
      quantity,
      allocations,
      totalHpp,
      reference: reference?.trim() || undefined,
      note: note?.trim() || undefined,
      movedAt: movedAt ?? Date.now(),
      createdBy: userId,
      createdByName: user?.name ?? user?.email ?? undefined,
      source: source ?? "manual",
      platform: platform?.trim() || undefined,
      expedition: expedition?.trim() || undefined,
    });

    return { movementId, allocations, totalHpp, avgHppOut: totalHpp / quantity };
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
    defaultCost: v.optional(v.number()),
    sellingPrice: v.optional(v.number()),
  },
  handler: async (ctx, { id, code, name, color, size, unit, defaultCost, sellingPrice }) => {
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
        defaultCost: defaultCost ?? undefined,
        sellingPrice: sellingPrice ?? undefined,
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
      defaultCost: defaultCost ?? undefined,
      sellingPrice: sellingPrice ?? undefined,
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

/** Aktifkan kembali produk yang diarsipkan. */
export const restoreProduct = mutation({
  args: { id: v.id("products") },
  handler: async (ctx, { id }) => {
    const userId = await getAuthUserId(ctx);
    if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
    await ctx.db.patch(id, { archived: false });
  },
});

/** Daftar anggota tim (untuk area admin). */
export const listTeam = query({
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db.query("users").collect();
    return users.map((u) => ({
      _id: u._id,
      name: u.name,
      email: u.email,
      isAnonymous: u.isAnonymous ?? false,
      warehouseRole: u.warehouseRole ?? ("staff" as const),
    }));
  },
});

/** Ubah peran anggota tim (hanya atasan). */
export const setUserRole = mutation({
  args: {
    userId: v.id("users"),
    warehouseRole: warehouseRoleValidator,
  },
  handler: async (ctx, { userId, warehouseRole }) => {
    const currentId = await getAuthUserId(ctx);
    if (currentId === null) throw new Error("Harus masuk terlebih dahulu.");
    const current = await ctx.db.get(currentId);
    if (current?.warehouseRole !== "supervisor") {
      throw new Error("Hanya atasan yang dapat mengubah peran anggota tim.");
    }
    await ctx.db.patch(userId, { warehouseRole });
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

      const cost = 65_000 + Math.round(Math.random() * 4) * 2_500;
      const b1 = await ctx.db.insert("stockBatches", {
        productId,
        quantity: 40,
        initialQuantity: 60,
        unitCost: cost,
        receivedAt: now - 30 * day,
        note: "Batch awal",
        createdBy: userId,
      });
      await ctx.db.insert("stockBatches", {
        productId,
        quantity: 25,
        initialQuantity: 25,
        unitCost: cost + 3_000,
        receivedAt: now - 10 * day,
        note: "Restock minggu lalu",
        createdBy: userId,
      });
      await ctx.db.insert("movements", {
        productId,
        type: "in",
        quantity: 60,
        unitCost: cost,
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
        totalHpp: 20 * cost,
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
        unitCost: cost + 3_000,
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
