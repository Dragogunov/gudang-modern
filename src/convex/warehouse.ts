import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import {
  query,
  mutation,
  type QueryCtx,
  type MutationCtx,
} from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { warehouseRoleValidator } from "./schema";

/**
 * Ambil userId pemanggil dan pastikan akunnya tidak diblokir.
 * Pegawai yang diblokir tidak boleh melakukan transaksi apa pun.
 */
async function requireActiveUser(ctx: QueryCtx | MutationCtx): Promise<Id<"users">> {
  const userId = await getAuthUserId(ctx);
  if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
  const user = await ctx.db.get(userId);
  if (user?.blocked) {
    throw new Error("Akun Anda diblokir. Hubungi atasan.");
  }
  return userId;
}

/* ----------------------------- Queries ----------------------------- */

/** Daftar produk + ringkasan stok (FIFO-aware). */
export const listProducts = query({
  args: { search: v.optional(v.string()) },
  handler: async (ctx, { search }) => {
    const all = await ctx.db.query("products").collect();
    const visible = all
      .filter((p) => !p.archived && !p.dead)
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
    // Produk mati dianggap tidak ada — tidak bisa discan keluar.
    if (!product || product.dead) return null;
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
      // Batch terbuka utk alur scan label QR (kode+tanggal masuk):
      // id batch memetakan sumber pengambilan di mutation stockOut.
      openBatches: open.map((b) => ({
        _id: b._id,
        receivedAt: b.receivedAt,
        quantity: b.quantity,
      })),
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
        // Supplier barang masuk: diambil lewat batch terkait (link FIFO),
        // dipakai untuk pengelompokan riwayat "Masuk" per supplier.
        let supplierId: string | undefined = undefined;
        let supplierName: string | undefined = undefined;
        if (m.type === "in" && m.batchId) {
          const batch = await ctx.db.get(m.batchId);
          if (batch?.supplierId) {
            supplierId = batch.supplierId;
            const sup = await ctx.db.get(batch.supplierId);
            supplierName = sup?.name;
          }
        }
        return {
          ...m,
          productName: product?.name ?? "(produk dihapus)",
          productCode: product?.code ?? "-",
          productColor: product?.color ?? "",
          productSize: product?.size ?? "",
          unit: product?.unit ?? "pcs",
          totalHpp,
          supplierId: supplierId as string | undefined,
          supplierName,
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
 * Ambil batas waktu [mulai, selesai) untuk satu tanggal kalender WIB
 * (UTC+7). Input "YYYY-MM-DD" atau timestamp — keduanya dinormalisasi
 * ke tengah malam WIB tanggal tersebut.
 */
async function wibDayBounds(
  date: string | number,
): Promise<{ start: number; end: number; key: string }> {
  const NUM_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let y: number;
  let m: number;
  let d: number;
  if (typeof date === "number") {
    // Waktu WIB = UTC + 7 jam → geser maju untuk membaca tanggal WIB.
    const shift = new Date(date + 7 * 3600_000);
    y = shift.getUTCFullYear();
    m = shift.getUTCMonth() + 1;
    d = shift.getUTCDate();
  } else {
    const mMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
    if (!mMatch) throw new Error(`Format tanggal tidak valid: "${date}"`);
    y = parseInt(mMatch[1], 10);
    m = parseInt(mMatch[2], 10);
    d = parseInt(mMatch[3], 10);
  }
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 1 : 0;
  const dim = m === 2 ? NUM_DAYS[1] + leap : (NUM_DAYS[m - 1] ?? 31);
  if (y < 1970 || y > 2200 || m < 1 || m > 12 || d < 1 || d > dim) {
    throw new Error(`Tanggal tidak valid: "${date}"`);
  }
  // Tengah malam WIB tanggal itu = 17:00 UTC hari sebelumnya =
  // Date.UTC(tahun, bulan-1, tanggal) - 7 jam (bukan +7).
  const msUtc = Date.UTC(y, m - 1, d) - 7 * 3600_000;
  const key = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return { start: msUtc, end: msUtc + 86_400_000, key };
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
    toDefect: v.optional(v.boolean()), // true = langsung masuk stok defect
  },
  handler: async (
    ctx,
    { productId, quantity, direction, reason, reference, toDefect },
  ) => {
    const userId = await requireActiveUser(ctx);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error("Jumlah harus lebih dari 0.");
    }
    const product = await ctx.db.get(productId);
    if (!product) throw new Error("Produk tidak ditemukan.");
    const user = await ctx.db.get(userId);
    const now = Date.now();

    if (direction === "customer") {
      // Barang kembali dari pelanggan: masuk ke batch stok pada TANGGAL
      // RETUR (WIB) — merge bila tanggal itu sudah punya batch; bila tidak,
      // buat batch retur baru tanggal itu (HPP ikut HPP default produk).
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
      const returnDay = await wibDayBounds(now);
      const sameDay = open.filter(
        (b) => b.receivedAt >= returnDay.start && b.receivedAt < returnDay.end,
      );
      let targetBatchId: Id<"stockBatches"> | undefined = undefined;
      if (toDefect) {
        // Retur pelanggan langsung masuk ke STOK DEFECT (bukan stok normal):
        // stok normal tidak berubah, HPP defect mengikuti HPP default produk.
        const unitCost = product.defaultCost ?? undefined;
        const defectBatchId = await ctx.db.insert("defectBatches", {
          productId,
          quantity,
          initialQuantity: quantity,
          unitCost,
          source: "return",
          receivedAt: now,
          note: "Retur pelanggan → defect",
          createdBy: userId,
        });
        await ctx.db.insert("defectMovements", {
          productId,
          type: "in",
          quantity,
          unitCost,
          batchId: defectBatchId,
          origin: "return",
          reference: reference?.trim() || undefined,
          note: "Retur pelanggan → defect",
          movedAt: now,
          createdBy: userId,
          createdByName: user?.name ?? user?.email ?? undefined,
        });
      } else if (sameDay.length > 0) {
        // Tanggal retur sudah punya batch → gabungkan (1 batch = 1 tanggal).
        const target = sameDay[0];
        await ctx.db.patch(target._id, {
          quantity: target.quantity + quantity,
          initialQuantity: target.initialQuantity + quantity,
        });
        targetBatchId = target._id;
      } else if (open.length > 0) {
        const target = open[0];
        await ctx.db.patch(target._id, {
          quantity: target.quantity + quantity,
          initialQuantity: target.initialQuantity + quantity,
        });
        targetBatchId = target._id;
      } else {
        // Tidak ada batch terbuka: buat batch retur baru dengan HPP default.
        targetBatchId = await ctx.db.insert("stockBatches", {
          productId,
          quantity,
          initialQuantity: quantity,
          unitCost: product.defaultCost ?? undefined,
          receivedAt: returnDay.start,
          note: "Retur dari pelanggan",
          createdBy: userId,
        });
      }
      await ctx.db.insert("movements", {
        productId,
        type: "in",
        quantity,
        isReturn: true,
        returnDirection: "customer",
        returnReason: reason?.trim() || undefined,
        toDefect: toDefect === true ? true : undefined,
        batchId: targetBatchId,
        reference: reference?.trim() || undefined,
        note: toDefect
          ? "Retur dari pelanggan → defect"
          : "Retur dari pelanggan",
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
        returnDirection: "supplier",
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

/**
 * Ubah riwayat retur: jumlah, alasan, referensi & catatan.
 * Stok menyesuaikan otomatis (retur dari pelanggan → batch asal; retur ke
 * supplier → alokasi FIFO dikembalikan lalu ditarik ulang).
 * Hanya atasan dengan PIN.
 */
export const updateReturn = mutation({
  args: {
    id: v.id("movements"),
    quantity: v.optional(v.number()),
    returnReason: v.optional(v.string()),
    reference: v.optional(v.string()),
    note: v.optional(v.string()),
    pin: v.string(),
  },
  handler: async (
    ctx,
    { id, quantity, returnReason, reference, note, pin },
  ) => {
    await requireSupervisorWithPin(ctx, pin);

    const m = await ctx.db.get(id);
    if (!m) throw new Error("Transaksi retur tidak ditemukan.");
    if (!m.isReturn) {
      throw new Error("Ini bukan transaksi retur — gunakan edit riwayat biasa.");
    }

    if (quantity !== undefined && quantity <= 0) {
      throw new Error("Jumlah harus lebih dari 0.");
    }
    const newQty = quantity ?? m.quantity;
    const qtyChanged = newQty !== m.quantity;

    if (m.type === "in") {
      // Retur dari pelanggan: batch target dikurangi/isikan ulang.
      const batch =
        (m.batchId ? await ctx.db.get(m.batchId) : undefined) ??
        (await ctx.db
          .query("stockBatches")
          .withIndex("by_product", (q) => q.eq("productId", m.productId))
          .collect()
          .then((rows) =>
            rows.find(
              (b) =>
                b.receivedAt === m.movedAt && b.initialQuantity === m.quantity,
            ),
          ));
      if (batch) {
        const qtyDiff = newQty - m.quantity;
        if (batch.quantity + qtyDiff < 0) {
          throw new Error(
            "Batch sudah terpakai (FIFO) — pengurangan ini akan membuat stok negatif.",
          );
        }
        await ctx.db.patch(batch._id, {
          quantity: batch.quantity + qtyDiff,
          initialQuantity: batch.initialQuantity + qtyDiff,
        });
      }
    } else {
      // Retur ke supplier: kembalikan alokasi lama lalu tarik ulang FIFO.
      if (m.allocations) {
        for (const a of m.allocations) {
          const batch = await ctx.db.get(a.batchId);
          if (!batch) continue;
          await ctx.db.patch(batch._id, {
            quantity: batch.quantity + a.quantity,
          });
        }
      }
      const allocations = await allocateFifo(ctx, m.productId, newQty);
      let totalHpp = 0;
      for (const a of allocations) {
        const batch = await ctx.db.get(a.batchId);
        if (!batch) continue;
        totalHpp += a.quantity * (batch.unitCost ?? 0);
        await ctx.db.patch(batch._id, {
          quantity: batch.quantity - a.quantity,
        });
      }
      await ctx.db.patch(id, { allocations, totalHpp });
    }

    await ctx.db.patch(id, {
      ...(qtyChanged ? { quantity: newQty } : {}),
      ...(returnReason !== undefined
        ? { returnReason: returnReason.trim() || undefined }
        : {}),
      ...(reference !== undefined
        ? { reference: reference.trim() || undefined }
        : {}),
      ...(note !== undefined ? { note: note.trim() || undefined } : {}),
    });

    return { ok: true as const };
  },
});

/**
 * Hapus riwayat retur dan kembalikan efeknya ke stok:
 *  - retur dari pelanggan (in) → batch target dikurangi kembali;
 *  - retur ke supplier (out) → stok dikembalikan ke batch FIFO asal.
 * Hanya atasan dengan PIN.
 */
export const deleteReturn = mutation({
  args: { id: v.id("movements"), pin: v.string() },
  handler: async (ctx, { id, pin }) => {
    await requireSupervisorWithPin(ctx, pin);

    const m = await ctx.db.get(id);
    if (!m) throw new Error("Transaksi retur tidak ditemukan.");
    if (!m.isReturn) {
      throw new Error("Ini bukan transaksi retur — gunakan hapus riwayat biasa.");
    }

    if (m.type === "in") {
      const batch =
        (m.batchId ? await ctx.db.get(m.batchId) : undefined) ??
        (await ctx.db
          .query("stockBatches")
          .withIndex("by_product", (q) => q.eq("productId", m.productId))
          .collect()
          .then((rows) =>
            rows.find(
              (b) =>
                b.receivedAt === m.movedAt &&
                b.initialQuantity === m.quantity,
            ),
          ));
      if (batch) {
        const remaining = batch.quantity - m.quantity;
        if (remaining > 0) {
          await ctx.db.patch(batch._id, { quantity: remaining });
        } else {
          await ctx.db.delete(batch._id);
        }
      }
    } else if (m.allocations) {
      for (const a of m.allocations) {
        const batch = await ctx.db.get(a.batchId);
        if (!batch) continue;
        await ctx.db.patch(batch._id, {
          quantity: batch.quantity + a.quantity,
        });
      }
    }

    await ctx.db.delete(id);
    return { ok: true as const };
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
  args: {
    days: v.optional(v.number()),
    months: v.optional(v.number()),
    // Rentang kustom (WIB, end eksklusif). Mengabaikan days/months.
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
  },
  handler: async (ctx, { days, months, startDate, endDate }) => {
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
    // Mode rentang kustom: periode, perbandingan periode sebelumnya
    // (panjang sama, tepat sebelumnya), dan batas atas mengikuti endDate.
    const hasCustom =
      startDate !== undefined && endDate !== undefined && endDate > startDate;
    const customLen = hasCustom
      ? Math.max(1, Math.round((endDate - startDate) / 86_400_000))
      : 0;
    const periodDays = hasCustom
      ? customLen
      : useMonths
        ? wibDaysInMonth(0)
        : (days ?? 7);
    const periodStart = hasCustom
      ? startDate
      : useMonths
        ? wibMonthStart(0)
        : wibDayStart(periodDays - 1);
    const periodEnd = hasCustom ? endDate : now + 60_000;
    const prevStart = hasCustom
      ? startDate - (endDate - startDate)
      : useMonths
        ? wibMonthStart(1)
        : wibDayStart(periodDays * 2 - 1);
    const prevPeriodDays = hasCustom
      ? periodDays
      : useMonths
        ? wibDaysInMonth(1)
        : periodDays;

    const allMovements = await ctx.db
      .query("movements")
      .withIndex("by_date", (q) => q.gte("movedAt", prevStart).lt("movedAt", periodEnd))
      .collect();
    const products = await ctx.db.query("products").collect();
    const batches = await ctx.db.query("stockBatches").collect();

    const active = products.filter((p) => !p.archived && !p.dead);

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
    /* ---------- 1b. KPI Harga Jual per produk ---------- */
    const pricingKpis = stockHealth
      .map((x) => {
        const price = x.sellingPrice ?? 0;
        const avgHpp = x.stock > 0 ? x.stockValue / x.stock : 0;
        const marginUnit = price > 0 ? price - avgHpp : 0;
        const marginPct =
          price > 0 && marginUnit !== 0 ? (marginUnit / price) * 100 : 0;
        return {
          productId: x.productId,
          name: x.name,
          code: x.code,
          unit: x.unit,
          stock: x.stock,
          stockValue: x.stockValue,
          sellingPrice: x.sellingPrice,
          avgHpp,
          marginUnit,
          marginPct,
          potentialRevenue: price * x.stock,
          potentialMargin: marginUnit * x.stock,
        };
      })
      .sort((a, b) => b.potentialMargin - a.potentialMargin);
    const pricingSummary = pricingKpis.reduce(
      (acc, x) => {
        acc.potentialRevenue += x.potentialRevenue;
        acc.potentialMargin += x.potentialMargin;
        if ((x.sellingPrice ?? 0) > 0) acc.withPrice += 1;
        else acc.withoutPrice += 1;
        return acc;
      },
      { potentialRevenue: 0, potentialMargin: 0, withPrice: 0, withoutPrice: 0 },
    );

    const totalValue = stockHealth.reduce((s, x) => s + x.stockValue, 0);
    const lowStock = stockHealth.filter((x) => x.stock > 0 && x.stock < 5);
    const outOfStock = stockHealth.filter((x) => x.stock === 0);

    /* ---------- 2. Aktivitas Barang Keluar ---------- */
    const period = allMovements.filter(
      (m) => m.movedAt >= periodStart && m.movedAt < periodEnd && m.type === "out",
    );
    const prevPeriod = allMovements.filter(
      (m) => m.movedAt >= prevStart && m.movedAt < periodStart && m.type === "out",
    );
    const sumQty = (arr: typeof period) => arr.reduce((s, m) => s + m.quantity, 0);
    const outQty = sumQty(period);
    const prevOutQty = sumQty(prevPeriod);

    /* ---------- Retur: KPI lengkap ---------- */
    const returnRows = allMovements.filter(
      (m) =>
        m.isReturn && m.movedAt >= periodStart && m.movedAt < periodEnd,
    );
    const returnInRows = returnRows.filter((m) => m.type === "in");
    const returnOutRows = returnRows.filter((m) => m.type === "out");
    const returnInQty = returnInRows.reduce((s, m) => s + m.quantity, 0);
    const returnOutQty = returnOutRows.reduce((s, m) => s + m.quantity, 0);
    const returnOutHpp = returnOutRows.reduce(
      (s, m) => s + (m.totalHpp ?? 0),
      0,
    );
    const returnCount = returnRows.length;
    const returnQty = returnInQty + returnOutQty;
    // Tingkat retur pelanggan: unit kembali dari pelanggan vs unit terjual
    // (barang keluar non-retur).
    const salesOutQty = outQty - returnOutQty;
    const returnRate = salesOutQty > 0 ? (returnInQty / salesOutQty) * 100 : 0;
    const prevReturnQty = allMovements
      .filter(
        (m) =>
          m.isReturn && m.movedAt >= prevStart && m.movedAt < periodStart,
      )
      .reduce((s, m) => s + m.quantity, 0);

    // Breakdown per alasan retur
    const reasonMap = new Map<
      string,
      { count: number; qty: number; inQty: number; outQty: number }
    >();
    for (const m of returnRows) {
      const key = m.returnReason?.trim() || "(tanpa alasan)";
      const e =
        reasonMap.get(key) ?? { count: 0, qty: 0, inQty: 0, outQty: 0 };
      e.count += 1;
      e.qty += m.quantity;
      if (m.type === "in") e.inQty += m.quantity;
      else e.outQty += m.quantity;
      reasonMap.set(key, e);
    }
    const returnReasons = Array.from(reasonMap.entries())
      .map(([reason, v]) => ({ reason, ...v }))
      .sort((a, b) => b.qty - a.qty);

    // Breakdown per produk retur
    const productInfo = new Map(products.map((p) => [p._id, p]));
    const returnProductMap = new Map<
      Id<"products">,
      {
        count: number;
        returnInQty: number;
        returnOutQty: number;
        returnHpp: number;
      }
    >();
    for (const m of returnRows) {
      const e =
        returnProductMap.get(m.productId) ??
        { count: 0, returnInQty: 0, returnOutQty: 0, returnHpp: 0 };
      e.count += 1;
      if (m.type === "in") e.returnInQty += m.quantity;
      else {
        e.returnOutQty += m.quantity;
        e.returnHpp += m.totalHpp ?? 0;
      }
      returnProductMap.set(m.productId, e);
    }
    const returnProducts = Array.from(returnProductMap.entries())
      .map(([productId, v]) => {
        const p = productInfo.get(productId);
        return {
          productId,
          name: p
            ? [p.name, p.color, p.size]
                .filter((x) => x && x !== "-")
                .join(" · ")
            : "(produk dihapus)",
          code: p?.code ?? "-",
          unit: p?.unit ?? "pcs",
          ...v,
        };
      })
      .sort(
        (a, b) =>
          b.returnInQty + b.returnOutQty - (a.returnInQty + a.returnOutQty),
      );

    const noRefOut = period.filter(
      (m) => m.type === "out" && !m.reference && !m.isReturn,
    ).length;

    /* ---------- Defect: KPI lengkap (stok terpisah) ---------- */
    const allDefectBatches = await ctx.db.query("defectBatches").collect();
    const allDefectMovements = await ctx.db.query("defectMovements").collect();
    const defectPeriod = allDefectMovements.filter(
      (m) => m.movedAt >= periodStart && m.movedAt < periodEnd,
    );
    const defectInRows = defectPeriod.filter((m) => m.type === "in");
    const defectOutRows = defectPeriod.filter((m) => m.type === "out");
    const defectInQty = defectInRows.reduce((s, m) => s + m.quantity, 0);
    const defectOutQty = defectOutRows.reduce((s, m) => s + m.quantity, 0);
    const defectOutHpp = defectOutRows.reduce(
      (s, m) => s + (m.totalHpp ?? 0),
      0,
    );
    const defectRevenue = defectOutRows.reduce(
      (s, m) => s + (m.sellingPrice ?? 0) * m.quantity,
      0,
    );
    const defectInHpp = defectInRows.reduce(
      (s, m) => s + m.quantity * (m.unitCost ?? 0),
      0,
    );
    const defectOutCount = defectOutRows.length;
    const defectInCount = defectInRows.length;

    // Nilai & jumlah stok defect saat ini (hanya produk aktif).
    const activeIds = new Set(active.map((p) => p._id));
    const openDefectBatches = allDefectBatches.filter(
      (b) => activeIds.has(b.productId) && b.quantity > 0,
    );
    const defectStockQty = openDefectBatches.reduce(
      (s, b) => s + b.quantity,
      0,
    );
    const defectStockValue = openDefectBatches.reduce(
      (s, b) => s + b.quantity * (b.unitCost ?? 0),
      0,
    );

    // Breakdown defect per produk (periode + stok saat ini).
    const defectProductMap = new Map<
      Id<"products">,
      {
        inQty: number;
        outQty: number;
        outHpp: number;
        revenue: number;
        fromReturnQty: number;
        stock: number;
        stockValue: number;
      }
    >();
    for (const b of openDefectBatches) {
      const e =
        defectProductMap.get(b.productId) ??
        {
          inQty: 0,
          outQty: 0,
          outHpp: 0,
          revenue: 0,
          fromReturnQty: 0,
          stock: 0,
          stockValue: 0,
        };
      e.stock += b.quantity;
      e.stockValue += b.quantity * (b.unitCost ?? 0);
      defectProductMap.set(b.productId, e);
    }
    for (const m of defectPeriod) {
      const e =
        defectProductMap.get(m.productId) ??
        {
          inQty: 0,
          outQty: 0,
          outHpp: 0,
          revenue: 0,
          fromReturnQty: 0,
          stock: 0,
          stockValue: 0,
        };
      if (m.type === "in") {
        e.inQty += m.quantity;
        if (m.origin === "return") e.fromReturnQty += m.quantity;
      } else {
        e.outQty += m.quantity;
        e.outHpp += m.totalHpp ?? 0;
        e.revenue += (m.sellingPrice ?? 0) * m.quantity;
      }
      defectProductMap.set(m.productId, e);
    }
    const defectProducts = Array.from(defectProductMap.entries())
      .map(([productId, v]) => {
        const p = productInfo.get(productId);
        return {
          productId,
          name: p
            ? [p.name, p.color, p.size]
                .filter((x) => x && x !== "-")
                .join(" · ")
            : "(produk dihapus)",
          code: p?.code ?? "-",
          unit: p?.unit ?? "pcs",
          defectSellingPrice: p?.defectSellingPrice,
          ...v,
        };
      })
      .sort((a, b) => b.inQty + b.outQty - (a.inQty + a.outQty));

    // Asal barang defect pada periode ini.
    const defectFromReturn = defectInRows
      .filter((m) => m.origin === "return")
      .reduce((s, m) => s + m.quantity, 0);
    const defectFromManual = defectInRows
      .filter((m) => m.origin !== "return")
      .reduce((s, m) => s + m.quantity, 0);
    // Rasio defect: defect masuk vs total barang masuk (normal + defect).
    const periodInQty = allMovements
      .filter(
        (m) =>
          m.movedAt >= periodStart && m.movedAt < periodEnd && m.type === "in",
      )
      .reduce((s, m) => s + m.quantity, 0);
    const defectInRatio =
      periodInQty + defectInQty > 0
        ? (defectInQty / (periodInQty + defectInQty)) * 100
        : 0;
    const prevDefectQty = allDefectMovements
      .filter(
        (m) =>
          m.type === "in" && m.movedAt >= prevStart && m.movedAt < periodStart,
      )
      .reduce((s, m) => s + m.quantity, 0);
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

    /* ---------- KPI AOV: rata-rata (nilai/order · AOV HPP & Harga Jual) ----------
     * Tiga kelompok KPI rata-rata nilai per unit:
     *   1. Stok gudang sa'at ini  → HPP dari batch FIFO, harga jual dari katalog.
     *   2. Barang keluar periode → HPP dari alokasi FIFO (totalHpp), harga jual
     *      memakai harga katalog produk saat ini.
     *   3. Barang masuk periode  → HPP dari unitCost batch masuk, harga jual
     *      harga katalog produk saat ini.
     */
    const stockQty = stockHealth.reduce((s, x) => s + x.stock, 0);
    const outRevenue = period.reduce(
      (s, m) =>
        s + (productInfo.get(m.productId)?.sellingPrice ?? 0) * m.quantity,
      0,
    );
    const inRowsAov = allMovements.filter(
      (m) =>
        m.movedAt >= periodStart && m.movedAt < periodEnd && m.type === "in",
    );
    const inQtyAov = inRowsAov.reduce((s, m) => s + m.quantity, 0);
    const inHpp = inRowsAov.reduce(
      (s, m) => s + (m.unitCost ?? 0) * m.quantity,
      0,
    );
    const inRevenue = inRowsAov.reduce(
      (s, m) =>
        s + (productInfo.get(m.productId)?.sellingPrice ?? 0) * m.quantity,
      0,
    );
    const aov = {
      stock: {
        qty: stockQty,
        hppTotal: totalValue,
        avgHpp: stockQty > 0 ? totalValue / stockQty : 0,
        avgPrice:
          stockQty > 0 ? pricingSummary.potentialRevenue / stockQty : 0,
      },
      out: {
        qty: outQty,
        hppTotal: outHpp,
        avgHpp: outQty > 0 ? outHpp / outQty : 0,
        avgPrice: outQty > 0 ? outRevenue / outQty : 0,
      },
      in: {
        qty: inQtyAov,
        hppTotal: inHpp,
        avgHpp: inQtyAov > 0 ? inHpp / inQtyAov : 0,
        avgPrice: inQtyAov > 0 ? inRevenue / inQtyAov : 0,
      },
    };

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
    // Grafik harian: maksimum 120 hari terakhir dalam periode (agar mode
    // "Semua periode"/rentang panjang tetap ringan digambar).
    for (let i = 0; i < 800; i++) {
      const s = wibDayStart(i);
      if (s < periodStart) break;
      if (s < periodEnd && periodEnd - s <= 120 * 86_400_000)
        dayStarts.push(s);
    }
    dayStarts.reverse();
    const daily: Array<{
      day: string;
      outQty: number;
      txns: number;
      returnQty: number;
    }> = [];
    for (const s of dayStarts) {
      const e = s + 86_400_000;
      const dayRows = allMovements.filter(
        (m) => m.type === "out" && m.movedAt >= s && m.movedAt < e,
      );
      const dayReturnQty = allMovements
        .filter(
          (m) =>
            m.type === "in" && m.isReturn && m.movedAt >= s && m.movedAt < e,
        )
        .reduce((acc, m) => acc + m.quantity, 0);
      daily.push({
        day: new Intl.DateTimeFormat("id-ID", {
          timeZone: "Asia/Jakarta",
          day: "numeric",
          month: "short",
        }).format(s),
        outQty: dayRows.reduce((acc, m) => acc + m.quantity, 0),
        txns: dayRows.length,
        returnQty: dayReturnQty,
      });
    }

    // Tren defect harian (untuk grafik di tab Defect).
    const defectDaily: Array<{ day: string; inQty: number; outQty: number }> =
      [];
    for (const s of dayStarts) {
      const e = s + 86_400_000;
      const dRows = allDefectMovements.filter(
        (m) => m.movedAt >= s && m.movedAt < e,
      );
      defectDaily.push({
        day: new Intl.DateTimeFormat("id-ID", {
          timeZone: "Asia/Jakarta",
          day: "numeric",
          month: "short",
        }).format(s),
        inQty: dRows
          .filter((m) => m.type === "in")
          .reduce((acc, m) => acc + m.quantity, 0),
        outQty: dRows
          .filter((m) => m.type === "out")
          .reduce((acc, m) => acc + m.quantity, 0),
      });
    }

    return {
      periodDays,
      prevPeriodDays,
      periodMode: hasCustom
        ? ("custom" as const)
        : useMonths
          ? ("month" as const)
          : ("days" as const),
      stockHealth,
      totalValue,
      pricingKpis,
      pricingSummary,
      lowStock,
      outOfStock,
      outQty,
      outCount: period.length,
      prevOutQty,
      avgQtyPerTxn,
      outHpp,
      aov,
      returnCount,
      returnQty,
      returnInCount: returnInRows.length,
      returnInQty,
      returnOutCount: returnOutRows.length,
      returnOutQty,
      returnOutHpp,
      returnRate,
      prevReturnQty,
      returnReasons,
      returnProducts,
      noRefOut,
      defect: {
        stockQty: defectStockQty,
        stockValue: defectStockValue,
        inQty: defectInQty,
        inCount: defectInCount,
        inHpp: defectInHpp,
        outQty: defectOutQty,
        outCount: defectOutCount,
        outHpp: defectOutHpp,
        revenue: defectRevenue,
        fromReturnQty: defectFromReturn,
        fromManualQty: defectFromManual,
        inRatio: defectInRatio,
        prevInQty: prevDefectQty,
        products: defectProducts,
        daily: defectDaily,
      },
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
    // Tanggal order ke supplier — untuk lead time aktual (D12).
    orderedAt: v.optional(v.number()),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { productId, quantity, unitCost, receivedAt, supplierId, orderedAt, note }) => {
    const userId = await requireActiveUser(ctx);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error("Jumlah harus lebih dari 0.");
    }
    const product = await ctx.db.get(productId);
    if (!product) throw new Error("Produk tidak ditemukan.");

    // Batch = kelompok barang masuk pada TANGGAL yang sama (WIB).
    // Semua batch tanggal sama digabung agar label QR "kode + tanggal"
    // selalu mengarah ke tepat satu batch.
    const day = await wibDayBounds(receivedAt ?? Date.now());

    const user = await ctx.db.get(userId);

    const sameDay = (
      await ctx.db
        .query("stockBatches")
        .withIndex("by_product", (q) => q.eq("productId", productId))
        .collect()
    ).filter((b) => b.receivedAt >= day.start && b.receivedAt < day.end);
    if (sameDay.length > 1) {
      // Data lama (sebelum sistem per-tanggal) bisa punya >1 batch pada
      // tanggal yang sama — gabungkan dulu ke batch tertua agar label QR
      // "kode + tanggal" selalu mengarah ke tepat satu batch.
      const keeper = sameDay.reduce((a, b) =>
        a._creationTime <= b._creationTime ? a : b,
      );
      for (const b of sameDay) {
        if (b._id === keeper._id) continue;
        await ctx.db.patch(keeper._id, {
          quantity: keeper.quantity + b.quantity,
          initialQuantity: keeper.initialQuantity + b.initialQuantity,
        });
        keeper.quantity += b.quantity;
        keeper.initialQuantity += b.initialQuantity;
        if (!keeper.unitCost && b.unitCost) keeper.unitCost = b.unitCost;
        if (!keeper.supplierId && b.supplierId)
          keeper.supplierId = b.supplierId;
        if (!keeper.orderedAt && b.orderedAt) keeper.orderedAt = b.orderedAt;
        if (!keeper.note && b.note) keeper.note = b.note;
        await ctx.db.delete(b._id);
      }
      keeper.receivedAt = day.start;
      await ctx.db.patch(keeper._id, {
        receivedAt: day.start,
        ...(orderedAt !== undefined ? { orderedAt } : {}),
      });
    }

    if (sameDay.length > 0) {
      // Barang masuk tanggal sama digabung ke batch yang sudah ada
      // (1 batch = 1 tanggal masuk = 1 label QR). Movement "in" tetap
      // dicatat sebagai riwayat transaksi tersendiri.
      const target = sameDay[0];
      await ctx.db.patch(target._id, {
        quantity: target.quantity + quantity,
        initialQuantity: target.initialQuantity + quantity,
        ...(orderedAt !== undefined ? { orderedAt } : {}),
        ...(unitCost !== undefined && (target.unitCost ?? 0) !== unitCost
          ? { unitCost }
          : {}),
        ...(supplierId !== undefined && !target.supplierId
          ? { supplierId: supplierId ?? undefined }
          : {}),
      });

      await ctx.db.insert("movements", {
        productId,
        type: "in",
        quantity,
        unitCost: unitCost ?? undefined,
        batchId: target._id,
        note: note?.trim() || undefined,
        movedAt: day.start,
        createdBy: userId,
        createdByName: user?.name ?? user?.email ?? undefined,
        source: "manual",
      });

      return { batchId: target._id, merged: true };
    }

    const batchId = await ctx.db.insert("stockBatches", {
      productId,
      quantity,
      initialQuantity: quantity,
      unitCost: unitCost ?? undefined,
      receivedAt: day.start,
      supplierId: supplierId ?? undefined,
      orderedAt:
        orderedAt !== undefined && Number.isFinite(orderedAt) && orderedAt > 0
          ? orderedAt
          : undefined,
      note: note?.trim() || undefined,
      createdBy: userId,
    });

    await ctx.db.insert("movements", {
      productId,
      type: "in",
      quantity,
      unitCost: unitCost ?? undefined,
      batchId, // link ke batch supaya edit/hapus riwayat bisa menyesuaikan stok
      note: note?.trim() || undefined,
      movedAt: day.start,
      createdBy: userId,
      createdByName: user?.name ?? user?.email ?? undefined,
      source: "manual",
    });

    return { batchId };
  },
});

/**
 * Barang keluar. Pengambilan stok:
 *  1. Bila `fromBatchIds` diisi (hasil scan label QR "kode + tanggal masuk"),
 *     ambil dari batch-batch itu dulu (urut tertua).
 *  2. Sisa yang belum tercakup (atau tanpa label) dialokasikan FIFO batch
 *     tertua — jadi transaksi tetap jalan walau label lama stoknya habis.
 * HPP mengikuti batch yang benar-benar dipakai.
 */
export const stockOut = mutation({
  args: {
    productId: v.id("products"),
    quantity: v.number(),
    fromBatchIds: v.optional(v.array(v.id("stockBatches"))),
    movedAt: v.optional(v.number()),
    reference: v.optional(v.string()),
    note: v.optional(v.string()),
    source: v.optional(v.union(v.literal("manual"), v.literal("scan"))),
    platform: v.optional(v.string()), // mis. "Shopee", "WA", "Website"
    expedition: v.optional(v.string()), // mis. "JNE", "J&T", "Ambil Sendiri"
    // Tanggal order dari resi (untuk metrik SLA D10). Searah tanggal
    // order marketplace; nilainya tindakanen scan resi jam scan lewat.
    orderAt: v.optional(v.number()),
    // Kategori kebutuhan: "sale" (default, penjualan normal) atau
    // kebutuhan khusus non-penjualan (kol/sample/konten/lainnya).
    outCategory: v.optional(
      v.union(
        v.literal("sale"),
        v.literal("kol"),
        v.literal("sample"),
        v.literal("konten"),
        v.literal("lainnya"),
      ),
    ),
  },
  handler: async (
    ctx,
    {
      productId,
      quantity,
      fromBatchIds,
      movedAt,
      reference,
      note,
      source,
      platform,
      expedition,
      orderAt,
      outCategory,
    },
  ) => {
    const userId = await requireActiveUser(ctx);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error("Jumlah harus lebih dari 0.");
    }
    const product = await ctx.db.get(productId);
    if (!product) throw new Error("Produk tidak ditemukan.");

    // 1) Alokasi dari batch sumber (label QR) — urut tertua dulu.
    const allocations: Array<{
      batchId: Id<"stockBatches">;
      quantity: number;
    }> = [];
    let remaining = quantity;
    const fromIds = (fromBatchIds ?? []).filter(
      (bid, i, arr) => arr.indexOf(bid) === i,
    );
    const fromBatches = (
      await Promise.all(fromIds.map((bid) => ctx.db.get(bid)))
    )
      .filter(
        (b): b is Doc<"stockBatches"> =>
          b !== null && b.productId === productId && b.quantity > 0,
      )
      .sort(
        (a, b) =>
          a.receivedAt - b.receivedAt || a._creationTime - b._creationTime,
      );
    for (const b of fromBatches) {
      if (remaining <= 0) break;
      const take = Math.min(b.quantity, remaining);
      allocations.push({ batchId: b._id, quantity: take });
      remaining -= take;
    }

    // 2) Sisa dialokasikan FIFO dari semua batch (termasuk yang sudah di atas).
    if (remaining > 0) {
      const batches = (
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
      const total = batches.reduce((s, b) => s + b.quantity, 0);
      if (total < remaining) {
        const fromLabel = fromIds.length > 0;
        throw new Error(
          fromLabel
            ? `Stok tidak cukup untuk isi label ini. Sisa stok produk: ${total}, diminta: ${quantity}.`
            : `Stok tidak cukup. Sisa stok: ${total}, diminta: ${quantity}.`,
        );
      }
      for (const b of batches) {
        if (remaining <= 0) break;
        const already = allocations
          .filter((a) => a.batchId === b._id)
          .reduce((s, a) => s + a.quantity, 0);
        const take = Math.min(b.quantity - already, remaining);
        if (take <= 0) continue;
        allocations.push({ batchId: b._id, quantity: take });
        remaining -= take;
      }
    }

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
      orderAt:
        orderAt !== undefined && Number.isFinite(orderAt) && orderAt > 0
          ? orderAt
          : undefined,
      outCategory:
        outCategory === undefined || outCategory === "sale"
          ? undefined
          : outCategory,
    });

    return { movementId, allocations, totalHpp, avgHppOut: totalHpp / quantity };
  },
});

/* ----------------- Edit / hapus riwayat (atasan + PIN) ----------------- */

async function hashPin(pin: string, salt: string): Promise<string> {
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

/**
 * Pastikan pemanggil adalah atasan (supervisor) dengan PIN yang benar.
 * Dipakai untuk aksi sensitif: edit & hapus riwayat stok.
 */
async function requireSupervisorWithPin(ctx: MutationCtx, pin: string) {
  const userId = await requireActiveUser(ctx);
  const user = await ctx.db.get(userId);
  if (user?.blocked) {
    throw new Error("Akun Anda diblokir. Hubungi atasan.");
  }
  if (user?.warehouseRole !== "supervisor") {
    throw new Error(
      "Hanya atasan (supervisor) yang dapat mengubah riwayat stok.",
    );
  }
  if (!user.pinHash || !user.pinSalt) {
    throw new Error("Atasan belum menetapkan PIN. Atur dulu di Pengaturan.");
  }
  const hash = await hashPin(pin, user.pinSalt);
  if (hash !== user.pinHash) throw new Error("PIN salah.");
  return user;
}

/**
 * Ubah riwayat transaksi: jumlah, referensi, catatan, kanal, ekspedisi,
 * tanggal, dan HPP satuan (barang masuk).
 *
 * Stok & FIFO menyesuaikan otomatis:
 *  - "out": alokasi lama dikembalikan ke batch, lalu FIFO dialokasikan ulang.
 *  - "in": batch terkait (movement.batchId / pasangan qty+tanggal) & stok
 *    ikut disesuaikan.
 * Hanya atasan dengan PIN yang bisa melakukan ini.
 */
export const updateMovement = mutation({
  args: {
    id: v.id("movements"),
    quantity: v.optional(v.number()),
    unitCost: v.optional(v.number()),
    reference: v.optional(v.string()),
    note: v.optional(v.string()),
    platform: v.optional(v.string()),
    expedition: v.optional(v.string()),
    movedAt: v.optional(v.number()),
    pin: v.string(),
  },
  handler: async (
    ctx,
    {
      id,
      quantity,
      unitCost,
      reference,
      note,
      platform,
      expedition,
      movedAt,
      pin,
    },
  ) => {
    await requireSupervisorWithPin(ctx, pin);

    const m = await ctx.db.get(id);
    if (!m) throw new Error("Transaksi tidak ditemukan.");

    // Validasi input
    if (quantity !== undefined && quantity <= 0) {
      throw new Error("Jumlah harus lebih dari 0.");
    }
    if (unitCost !== undefined && unitCost < 0) {
      throw new Error("HPP tidak boleh negatif.");
    }
    if (movedAt !== undefined && movedAt > Date.now() + 60_000) {
      throw new Error("Tanggal transaksi tidak boleh di masa depan.");
    }

    const newQty = quantity ?? m.quantity;
    const qtyChanged = newQty !== m.quantity;
    const dateChanged = movedAt !== undefined && movedAt !== m.movedAt;

    if (m.type === "out") {
      if (unitCost !== undefined) {
        throw new Error(
          "HPP barang keluar dihitung otomatis dari FIFO — tidak bisa diubah langsung.",
        );
      }

      // 1. Kembalikan alokasi lama ke batch masing-masing.
      if (m.allocations) {
        for (const a of m.allocations) {
          const batch = await ctx.db.get(a.batchId);
          if (!batch) continue;
          await ctx.db.patch(batch._id, {
            quantity: batch.quantity + a.quantity,
          });
        }
      }

      // 2. Alokasikan ulang FIFO dengan jumlah baru (stok sudah pulih
      //    lewat langkah 1, jadi alokasi selalu diulang agar konsisten).
      const allocations = await allocateFifo(ctx, m.productId, newQty);
      let totalHpp = 0;
      for (const a of allocations) {
        const batch = await ctx.db.get(a.batchId);
        if (!batch) continue;
        totalHpp += a.quantity * (batch.unitCost ?? 0);
        await ctx.db.patch(batch._id, {
          quantity: batch.quantity - a.quantity,
        });
      }

      await ctx.db.patch(id, {
        ...(qtyChanged ? { quantity: newQty } : {}),
        allocations,
        totalHpp,
        ...(reference !== undefined
          ? { reference: reference.trim() || undefined }
          : {}),
        ...(note !== undefined ? { note: note.trim() || undefined } : {}),
        ...(platform !== undefined
          ? { platform: platform.trim() || undefined }
          : {}),
        ...(expedition !== undefined
          ? { expedition: expedition.trim() || undefined }
          : {}),
        ...(dateChanged ? { movedAt: movedAt as number } : {}),
      });

      return { ok: true as const, totalHpp };
    }

    // ---- type "in" ----
    const batch =
      (m.batchId ? await ctx.db.get(m.batchId) : undefined) ??
      (await ctx.db
        .query("stockBatches")
        .withIndex("by_product", (q) => q.eq("productId", m.productId))
        .collect()
        .then((rows) =>
          rows.find(
            (b) =>
              b.receivedAt === m.movedAt && b.initialQuantity === m.quantity,
          ),
        ));

    if (batch) {
      const qtyDiff = newQty - m.quantity;
      if (batch.quantity + qtyDiff < 0) {
        throw new Error(
          "Batch stok sudah terpakai (FIFO) — pengurangan ini akan membuat stok negatif. Gunakan stock opname untuk koreksi.",
        );
      }
      const costChanged =
        unitCost !== undefined && unitCost !== (batch.unitCost ?? 0);
      // Tanggal baru dinormalisasi ke tengah malam WIB (1 batch = 1 tanggal).
      // Bila tanggal baru menabrak batch lain milik produk yang sama,
      // gabungkan isinya ke batch itu (label tetap 1 tanggal = 1 batch).
      let newReceivedAt: number | undefined = undefined;
      let mergeTarget: Doc<"stockBatches"> | undefined = undefined;
      if (dateChanged) {
        const day = await wibDayBounds(movedAt as number);
        const others = (
          await ctx.db
            .query("stockBatches")
            .withIndex("by_product", (q) => q.eq("productId", m.productId))
            .collect()
        ).filter(
          (b) =>
            b._id !== batch._id &&
            b.receivedAt >= day.start &&
            b.receivedAt < day.end,
        );
        if (others.length > 0) {
          mergeTarget = others[0];
        }
        newReceivedAt = day.start;
      }
      if (mergeTarget) {
        // Gabungkan batch lama ke target tanggal-baru lalu hapus batch lama.
        await ctx.db.patch(mergeTarget._id, {
          quantity: mergeTarget.quantity + batch.quantity,
          initialQuantity: mergeTarget.initialQuantity + batch.initialQuantity,
          ...(mergeTarget.unitCost === undefined && batch.unitCost
            ? { unitCost: batch.unitCost }
            : {}),
          ...(mergeTarget.supplierId === undefined && batch.supplierId
            ? { supplierId: batch.supplierId }
            : {}),
        });
        await ctx.db.delete(batch._id);
        // Movement mengikuti batch target.
        await ctx.db.patch(id, { batchId: mergeTarget._id });
      } else {
        await ctx.db.patch(batch._id, {
          quantity: batch.quantity + qtyDiff,
          initialQuantity: batch.initialQuantity + qtyDiff,
          ...(costChanged ? { unitCost } : {}),
          ...(newReceivedAt !== undefined
            ? { receivedAt: newReceivedAt }
            : {}),
        });
      }
    } else if (qtyChanged) {
      // Batch tidak ditemukan (mis. sudah habis terpakai FIFO):
      // buat batch penyesuaian supaya stok tetap konsisten.
      await ctx.db.insert("stockBatches", {
        productId: m.productId,
        quantity: newQty,
        initialQuantity: newQty,
        unitCost: unitCost ?? m.unitCost,
        receivedAt: await wibDayBounds(movedAt ?? m.movedAt).then((d) => d.start),
        note: "Penyesuaian edit riwayat",
      });
    }

    await ctx.db.patch(id, {
      ...(qtyChanged ? { quantity: newQty } : {}),
      ...(unitCost !== undefined ? { unitCost } : {}),
      ...(reference !== undefined
        ? { reference: reference.trim() || undefined }
        : {}),
      ...(note !== undefined ? { note: note.trim() || undefined } : {}),
      ...(dateChanged ? { movedAt: movedAt as number } : {}),
    });

    return { ok: true as const };
  },
});

/**
 * Hapus riwayat transaksi dan kembalikan efeknya ke stok:
 *  - "out" → alokasi FIFO dikembalikan ke batch (stok bertambah lagi).
 *  - "in" → batch terkait dikurangi/dihapus (stok berkurang).
 * Riwayat retur juga bisa dihapus dengan pola yang sama.
 * Hanya atasan dengan PIN yang bisa melakukan ini.
 */
export const deleteMovement = mutation({
  args: { id: v.id("movements"), pin: v.string() },
  handler: async (ctx, { id, pin }) => {
    await requireSupervisorWithPin(ctx, pin);

    const m = await ctx.db.get(id);
    if (!m) throw new Error("Transaksi tidak ditemukan.");

    if (m.type === "out") {
      // Kembalikan barang sesuai alokasi FIFO ke batch asalnya.
      if (m.allocations) {
        for (const a of m.allocations) {
          const batch = await ctx.db.get(a.batchId);
          if (!batch) continue;
          await ctx.db.patch(batch._id, {
            quantity: batch.quantity + a.quantity,
          });
        }
      }
    } else {
      // Barang masuk: kurangi batch terkait. Bila batch jadi kosong,
      // hapus agar tidak menumpuk.
      const batch =
        (m.batchId ? await ctx.db.get(m.batchId) : undefined) ??
        (await ctx.db
          .query("stockBatches")
          .withIndex("by_product", (q) => q.eq("productId", m.productId))
          .collect()
          .then((rows) =>
            rows.find(
              (b) =>
                b.receivedAt === m.movedAt &&
                b.initialQuantity === m.quantity,
            ),
          ));
      if (batch) {
        const remaining = batch.quantity - m.quantity;
        if (remaining > 0) {
          await ctx.db.patch(batch._id, { quantity: remaining });
        } else {
          await ctx.db.delete(batch._id);
        }
      }
    }

    await ctx.db.delete(id);
    return { ok: true as const };
  },
});

/**
 * Ubah data batch barang masuk: jumlah awal, HPP/unit, tanggal masuk,
 * catatan & supplier. Stok produk dan kartu riwayat "in" yang terkait
 * ikut menyesuaikan otomatis.
 * Aturan FIFO:
 *  - Jumlah awal tidak boleh dikurangi melewati jumlah yang sudah
 *    terkonsumsi barang keluar (sisa batch tidak boleh jadi negatif).
 *  - Mengubah tanggal masuk hanya mengubah urutan prioritas FIFO.
 * Hanya atasan dengan PIN yang bisa melakukan ini.
 */
export const updateStockBatch = mutation({
  args: {
    id: v.id("stockBatches"),
    initialQuantity: v.optional(v.number()),
    unitCost: v.optional(v.number()),
    receivedAt: v.optional(v.number()),
    note: v.optional(v.string()),
    supplierId: v.optional(v.id("suppliers")),
    orderedAt: v.optional(v.number()),
    pin: v.string(),
  },
  handler: async (
    ctx,
    { id, initialQuantity, unitCost, receivedAt, note, supplierId, orderedAt, pin },
  ) => {
    await requireSupervisorWithPin(ctx, pin);

    const batch = await ctx.db.get(id);
    if (!batch) throw new Error("Batch tidak ditemukan.");

    const newInitial = initialQuantity ?? batch.initialQuantity;
    if (!Number.isFinite(newInitial) || newInitial <= 0) {
      throw new Error("Jumlah awal harus lebih dari 0.");
    }
    const qtyDiff = newInitial - batch.initialQuantity;
    if (batch.quantity + qtyDiff < 0) {
      throw new Error(
        "Batch stok sudah terpakai (FIFO) — pengurangan ini akan membuat stok negatif. Gunakan stock opname untuk koreksi.",
      );
    }
    if (unitCost !== undefined && unitCost < 0) {
      throw new Error("HPP tidak boleh negatif.");
    }
    if (receivedAt !== undefined && receivedAt > Date.now() + 60_000) {
      throw new Error("Tanggal masuk tidak boleh di masa depan.");
    }

    // Tanggal masuk selalu dinormalisasi ke tengah malam WIB (1 batch =
    // 1 tanggal) dan tidak boleh menabrak tanggal batch lain milik produk
    // yang sama — itu akan merusak pemetaan label QR (kode+tanggal).
    let effectiveReceivedAt: number | undefined = undefined;
    if (receivedAt !== undefined && receivedAt !== batch.receivedAt) {
      const day = await wibDayBounds(receivedAt);
      const others = (
        await ctx.db
          .query("stockBatches")
          .withIndex("by_product", (q) => q.eq("productId", batch.productId))
          .collect()
      ).filter(
        (b) =>
          b._id !== id &&
          b.receivedAt >= day.start &&
          b.receivedAt < day.end,
      );
      if (others.length > 0) {
        throw new Error(
          `Tanggal ${day.key} sudah dipakai batch lain produk ini. Gabungkan stoknya dulu atau pilih tanggal berbeda.`,
        );
      }
      effectiveReceivedAt = day.start;
    }

    await ctx.db.patch(id, {
      quantity: batch.quantity + qtyDiff,
      initialQuantity: newInitial,
      ...(unitCost !== undefined && unitCost !== (batch.unitCost ?? 0)
        ? { unitCost }
        : {}),
      ...(effectiveReceivedAt !== undefined
        ? { receivedAt: effectiveReceivedAt }
        : {}),
      ...(note !== undefined ? { note: note.trim() || undefined } : {}),
      ...(supplierId !== undefined
        ? { supplierId: supplierId || undefined }
        : {}),
      ...(orderedAt !== undefined
        ? { orderedAt: orderedAt > 0 ? orderedAt : undefined }
        : {}),
    });

    // Sinkronkan kartu riwayat barang masuk yang terkait batch ini.
    const movement =
      (await ctx.db
        .query("movements")
        .withIndex("by_product", (q) =>
          q.eq("productId", batch.productId).eq("movedAt", batch.receivedAt),
        )
        .collect()
        .then((rows) =>
          rows.find(
            (m) =>
              m.type === "in" &&
              (m.batchId === id ||
                (m.batchId === undefined &&
                  m.quantity === batch.initialQuantity &&
                  m.unitCost === (batch.unitCost ?? undefined))),
          ),
        )) ??
      (await ctx.db
        .query("movements")
        .filter((q) => q.eq(q.field("batchId"), id))
        .first());

    if (movement) {
      await ctx.db.patch(movement._id, {
        ...(qtyDiff !== 0 ? { quantity: newInitial } : {}),
        ...(unitCost !== undefined ? { unitCost } : {}),
        ...(effectiveReceivedAt !== undefined
          ? { movedAt: effectiveReceivedAt }
          : {}),
        ...(!movement.isReturn && note !== undefined
          ? { note: note.trim() || undefined }
          : {}),
      });
    }

    return { ok: true as const };
  },
});

/**
 * Hapus batch barang masuk: stok produk berkurang sesuai sisa batch,
 * kartu riwayat "in" terkait juga dihapus. Jika batch sudah terkonsumsi
 * sebagian oleh FIFO, penghapusan ditolak — batalkan/maklumi transaksi
 * keluar dulu atau gunakan stock opname.
 * Hanya atasan dengan PIN yang bisa melakukan ini.
 */
export const deleteStockBatch = mutation({
  args: { id: v.id("stockBatches"), pin: v.string() },
  handler: async (ctx, { id, pin }) => {
    await requireSupervisorWithPin(ctx, pin);

    const batch = await ctx.db.get(id);
    if (!batch) throw new Error("Batch tidak ditemukan.");

    if (batch.quantity < batch.initialQuantity) {
      throw new Error(
        "Batch ini sudah terpakai barang keluar (FIFO) — tidak bisa dihapus. Batalkan/hapus transaksi keluarnya dulu, atau gunakan stock opname.",
      );
    }

    // Hapus kartu riwayat "in" yang menunjuk batch ini (movement.batchId).
    const movements = await ctx.db
      .query("movements")
      .filter((q) => q.eq(q.field("batchId"), id))
      .collect();
    for (const m of movements) {
      await ctx.db.delete(m._id);
    }

    await ctx.db.delete(id);
    return { ok: true as const };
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
    category: v.optional(v.string()),
    defaultCost: v.optional(v.number()),
    sellingPrice: v.optional(v.number()),
  },
  handler: async (ctx, { id, code, name, color, size, unit, category, defaultCost, sellingPrice }) => {
    const userId = await requireActiveUser(ctx);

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
        category: category?.trim() || undefined,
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
      category: category?.trim() || undefined,
      defaultCost: defaultCost ?? undefined,
      sellingPrice: sellingPrice ?? undefined,
    });
    return { id: newId };
  },
});

/* ------------------- Kategori Produk (dikelola Settings) ------------------- */

/**
 * Daftar kategori untuk dropdown form produk: gabungan daftar "whitelist"
 * (tabel productCategories) + kategori yang sudah terpasang di produk aktif.
 * Urut alfabetis; kepakai = jumlah produk aktif yang memakai kategori itu.
 */
export const listProductCategories = query({
  args: {},
  handler: async (ctx) => {
    const [rows, products] = await Promise.all([
      ctx.db.query("productCategories").collect(),
      ctx.db.query("products").collect(),
    ]);
    // Label pertama yang dipakai produk untuk kategori tsb (huruf aslinya).
    const label = new Map<string, string>();
    const pakai = new Map<string, number>();
    for (const p of products) {
      if (p.archived || p.dead) continue;
      const cat = (p.category ?? "").trim();
      const k = cat.toLowerCase();
      if (!k) continue;
      if (!label.has(k)) label.set(k, cat);
      pakai.set(k, (pakai.get(k) ?? 0) + 1);
    }
    // Entri tabel menang bila kasus hurufnya beda dengan di produk.
    const byKey = new Map<
      string,
      { name: string; rowId?: Id<"productCategories">; kepakai: number }
    >();
    for (const t of rows) {
      const k = t.name.trim().toLowerCase();
      if (!k) continue;
      byKey.set(k, { name: t.name, rowId: t._id, kepakai: pakai.get(k) ?? 0 });
    }
    for (const [k, n] of pakai) {
      if (!byKey.has(k)) byKey.set(k, { name: label.get(k) ?? k, kepakai: n });
    }
    return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
  },
});

/** Pastikan pemanggil atasan (pengelolaan kategori = tempat atasan). */
async function requireSupervisor(ctx: MutationCtx): Promise<void> {
  const userId = await requireActiveUser(ctx);
  const user = await ctx.db.get(userId);
  if (user?.warehouseRole !== "supervisor") {
    throw new Error("Hanya atasan yang dapat mengelola kategori.");
  }
}

/** Tambah kategori baru ke daftar dropdown. Atasan saja. */
export const tambahProductCategory = mutation({
  args: { name: v.string() },
  handler: async (ctx, { name }) => {
    await requireSupervisor(ctx);
    const nama = name.trim();
    if (!nama) throw new Error("Nama kategori wajib diisi.");
    const ada = await ctx.db.query("productCategories").collect();
    if (ada.some((t) => t.name.trim().toLowerCase() === nama.toLowerCase())) {
      throw new Error(`Kategori "${nama}" sudah ada di daftar.`);
    }
    const id = await ctx.db.insert("productCategories", { name: nama });
    return { id };
  },
});

/**
 * Ubah nama kategori: baris daftar diperbarui (dibuat bila kategori hanya
 * bersumber dari produk) + semua produk yang memakai nama lama (huruf
 * besar/kecil diabaikan) ikut diperbarui. Atasan saja.
 */
export const ubahProductCategory = mutation({
  args: {
    // Baris daftar (undefined bila kategori belum ada di daftar).
    id: v.optional(v.id("productCategories")),
    // Nama lama (wajib bila id tidak ada).
    lama: v.optional(v.string()),
    baru: v.string(),
  },
  handler: async (ctx, { id, lama: lamaArg, baru: baruArg }) => {
    await requireSupervisor(ctx);
    const baru = baruArg.trim();
    if (!baru) throw new Error("Nama kategori baru wajib diisi.");
    const row = id ? await ctx.db.get(id) : undefined;
    const lama = (row?.name ?? lamaArg ?? "").trim();
    if (!lama) throw new Error("Kategori lama tidak dikenali.");
    if (lama.toLowerCase() === baru.toLowerCase()) return { id };

    const semua = await ctx.db.query("productCategories").collect();
    if (
      semua.some(
        (t) => t._id !== (id as any) && t.name.trim().toLowerCase() === baru.toLowerCase(),
      )
    ) {
      throw new Error(`Kategori "${baru}" sudah ada di daftar.`);
    }

    let finalId = id;
    if (row) {
      await ctx.db.patch(id!, { name: baru });
    } else {
      finalId = await ctx.db.insert("productCategories", { name: baru });
    }
    // Cascade: semua produk yang memakai nama lama ikut berubah.
    const produk = await ctx.db.query("products").collect();
    for (const p of produk) {
      if ((p.category ?? "").trim().toLowerCase() === lama.toLowerCase()) {
        await ctx.db.patch(p._id, { category: baru });
      }
    }
    return { id: finalId };
  },
});

/**
 * Hapus kategori dari daftar dropdown. Produk yang masih memakai nama ini
 * TIDAK diubah (nilainya tetap tampil di Stock List laporan WA) — hanya
 * opsi dropdown-nya yang hilang. Atasan saja.
 */
export const hapusProductCategory = mutation({
  args: { id: v.id("productCategories") },
  handler: async (ctx, { id }) => {
    await requireSupervisor(ctx);
    await ctx.db.delete(id);
    return { ok: true as const };
  },
});

/**
 * Tandai produk sebagai "mati" (tidak dilanjutkan). Stok & nilai persediaan
 * produk ini dikecualikan dari seluruh dashboard, KPI, dan pemindaian —
 * tapi data tidak hilang dan bisa diaktifkan kembali kapan saja.
 * Hanya atasan yang boleh.
 */
export const markProductDead = mutation({
  args: { id: v.id("products"), note: v.optional(v.string()) },
  handler: async (ctx, { id, note }) => {
    const userId = await requireActiveUser(ctx);
    const user = await ctx.db.get(userId);
    if (user?.warehouseRole !== "supervisor") {
      throw new Error("Hanya atasan yang dapat menandai produk mati.");
    }
    const product = await ctx.db.get(id);
    if (!product) throw new Error("Produk tidak ditemukan.");
    await ctx.db.patch(id, {
      dead: true,
      deadAt: Date.now(),
      deadNote: note?.trim() || undefined,
    });
  },
});

/** Aktifkan kembali produk yang ditandai mati. Hanya atasan. */
export const reviveProduct = mutation({
  args: { id: v.id("products") },
  handler: async (ctx, { id }) => {
    const userId = await requireActiveUser(ctx);
    const user = await ctx.db.get(userId);
    if (user?.warehouseRole !== "supervisor") {
      throw new Error("Hanya atasan yang dapat mengaktifkan kembali produk.");
    }
    await ctx.db.patch(id, { dead: false, deadAt: undefined, deadNote: undefined });
  },
});

/* ------------------------- Stok Barang Defect ------------------------- */

/**
 * Hapus file foto bagian defect milik satu batch dari Convex storage.
 * File di storage TIDAK ikut terhapus otomatis saat dokumen batch
 * di-delete — tanpa ini foto jadi "orphan" dan tetap memakan kuota file
 * storage (1 GB di tier Free). Panggil di setiap jalur yang menghapus
 * dokumen defectBatches atau yang menghabiskan stoknya.
 */
async function cleanupDefectPhotos(
  ctx: MutationCtx,
  batch: Doc<"defectBatches">,
): Promise<void> {
  if (!batch.photos || batch.photos.length === 0) return;
  for (const sid of batch.photos) {
    try {
      await ctx.storage.delete(sid);
    } catch {
      /* file sudah tidak ada — biarkan */
    }
  }
}

/** Alokasi FIFO khusus stok defect (batch defect tertua dulu). */
async function allocateDefectFifo(
  ctx: { db: DbReader },
  productId: Id<"products">,
  quantity: number,
): Promise<Array<{ batchId: Id<"defectBatches">; quantity: number }>> {
  const batches = (
    await ctx.db
      .query("defectBatches")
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
      `Stok defect tidak cukup. Sisa: ${total}, diminta: ${quantity}.`,
    );
  }
  let remaining = quantity;
  const allocations: Array<{
    batchId: Id<"defectBatches">;
    quantity: number;
  }> = [];
  for (const b of batches) {
    if (remaining <= 0) break;
    const take = Math.min(b.quantity, remaining);
    allocations.push({ batchId: b._id, quantity: take });
    remaining -= take;
  }
  return allocations;
}

/**
 * Barang defect MASUK ke stok defect (dipisah dari stok normal).
 * origin: "manual" (input langsung) | "opname".
 * Untuk retur yang langsung dialihkan ke defect, gunakan recordReturn
 * dengan toDefect: true.
 */
export const defectStockIn = mutation({
  args: {
    productId: v.id("products"),
    quantity: v.number(),
    unitCost: v.optional(v.number()),
    receivedAt: v.optional(v.number()),
    origin: v.optional(
      v.union(v.literal("return"), v.literal("manual"), v.literal("opname")),
    ),
    reference: v.optional(v.string()),
    note: v.optional(v.string()),
    // Keterangan defect & tingkat kerusakan (ditampilkan di negi & stiker QR).
    keterangan: v.optional(v.string()),
    severity: v.optional(v.union(v.literal("minor"), v.literal("major"))),
    // Foto bagian yang defect (dari Convex storage, maks 3).
    photos: v.optional(v.array(v.id("_storage"))),
  },
  handler: async (
    ctx,
    {
      productId,
      quantity,
      unitCost,
      receivedAt,
      origin,
      reference,
      note,
      keterangan,
      severity,
      photos,
    },
  ) => {
    const userId = await requireActiveUser(ctx);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error("Jumlah harus lebih dari 0.");
    }
    const product = await ctx.db.get(productId);
    if (!product) throw new Error("Produk tidak ditemukan.");
    const user = await ctx.db.get(userId);
    const now = Date.now();
    const effOrigin = origin ?? "manual";

    const batchId = await ctx.db.insert("defectBatches", {
      productId,
      quantity,
      initialQuantity: quantity,
      unitCost: unitCost ?? product.defaultCost ?? undefined,
      source: effOrigin,
      receivedAt: receivedAt ?? now,
      note: note?.trim() || undefined,
      keterangan: keterangan?.trim() || undefined,
      severity,
      photos: photos && photos.length > 0 ? photos.slice(0, 3) : undefined,
      createdBy: userId,
    });

    await ctx.db.insert("defectMovements", {
      productId,
      type: "in",
      quantity,
      unitCost: unitCost ?? product.defaultCost ?? undefined,
      batchId,
      origin: effOrigin,
      reference: reference?.trim() || undefined,
      note: note?.trim() || undefined,
      movedAt: receivedAt ?? now,
      createdBy: userId,
      createdByName: user?.name ?? user?.email ?? undefined,
    });

    return { batchId };
  },
});

/**
 * Barang defect KELUAR dari stok defect (FIFO batch defect), dengan harga
 * jual defect sendiri. Return HPP alokasi & estimasi margin.
 */
export const defectStockOut = mutation({
  args: {
    productId: v.id("products"),
    quantity: v.number(),
    sellingPrice: v.optional(v.number()),
    reference: v.optional(v.string()),
    note: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { productId, quantity, sellingPrice, reference, note },
  ) => {
    const userId = await requireActiveUser(ctx);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error("Jumlah harus lebih dari 0.");
    }
    const product = await ctx.db.get(productId);
    if (!product) throw new Error("Produk tidak ditemukan.");

    const allocations = await allocateDefectFifo(ctx, productId, quantity);
    let totalHpp = 0;
    for (const a of allocations) {
      const batch = await ctx.db.get(a.batchId);
      if (!batch) continue;
      totalHpp += a.quantity * (batch.unitCost ?? 0);
      const sisa = batch.quantity - a.quantity;
      await ctx.db.patch(batch._id, {
        quantity: sisa,
        // Batch habis → foto defect juga dibersihkan dari storage supaya
        // kuota file tidak dipenuhi foto barang yang sudah tidak ada.
        ...(sisa <= 0 ? { photos: undefined } : {}),
      });
      if (sisa <= 0) await cleanupDefectPhotos(ctx, batch);
    }

    const user = await ctx.db.get(userId);
    const effPrice = sellingPrice ?? product.defectSellingPrice ?? undefined;
    const movementId = await ctx.db.insert("defectMovements", {
      productId,
      type: "out",
      quantity,
      allocations,
      totalHpp,
      sellingPrice: effPrice,
      reference: reference?.trim() || undefined,
      note: note?.trim() || undefined,
      movedAt: Date.now(),
      createdBy: userId,
      createdByName: user?.name ?? user?.email ?? undefined,
    });

    return {
      movementId,
      totalHpp,
      avgHppOut: totalHpp / quantity,
      revenue: (effPrice ?? 0) * quantity,
    };
  },
});

/** Daftar stok defect per produk (dipisah dari stok normal). */
export const listDefectStock = query({
  args: { search: v.optional(v.string()) },
  handler: async (ctx, { search }) => {
    const all = await ctx.db.query("products").collect();
    const visible = all.filter((p) => !p.archived && !p.dead);
    const q = (search ?? "").trim().toLowerCase();
    const filtered = q
      ? visible.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.code.toLowerCase().includes(q),
        )
      : visible;

    const withStock: Array<{
      productId: Id<"products">;
      code: string;
      name: string;
      color: string;
      size: string;
      unit: string;
      defectStock: number;
      defectValue: number;
      avgDefectHpp: number;
      batchCount: number;
      sellingPrice?: number;
      defectSellingPrice?: number;
    }> = [];
    for (const p of filtered) {
      const batches = await ctx.db
        .query("defectBatches")
        .withIndex("by_product", (qp) => qp.eq("productId", p._id))
        .collect();
      const open = batches.filter((b) => b.quantity > 0);
      if (open.length === 0) continue;
      const stock = open.reduce((s, b) => s + b.quantity, 0);
      const value = open.reduce(
        (s, b) => s + b.quantity * (b.unitCost ?? 0),
        0,
      );
      withStock.push({
        productId: p._id,
        code: p.code,
        name: [p.name, p.color, p.size]
          .filter((x) => x && x !== "-")
          .join(" · "),
        color: p.color,
        size: p.size,
        unit: p.unit,
        defectStock: stock,
        defectValue: value,
        avgDefectHpp: stock > 0 ? value / stock : 0,
        batchCount: open.length,
        sellingPrice: p.sellingPrice,
        defectSellingPrice: p.defectSellingPrice,
      });
    }
    return withStock.sort((a, b) => b.defectStock - a.defectStock);
  },
});

/** Riwayat kartu stok defect (opsional filter per produk). */
export const listDefectMovements = query({
  args: {
    productId: v.optional(v.id("products")),
    type: v.optional(v.union(v.literal("in"), v.literal("out"))),
    limit: v.optional(v.number()),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
  },
  handler: async (ctx, { productId, type, limit, startDate, endDate }) => {
    let rows =
      startDate !== undefined && endDate !== undefined
        ? await ctx.db
            .query("defectMovements")
            .withIndex("by_date", (q) =>
              q.gte("movedAt", startDate).lt("movedAt", endDate),
            )
            .collect()
        : await ctx.db.query("defectMovements").collect();
    rows = rows.filter(
      (m) =>
        (!productId || m.productId === productId) && (!type || m.type === type),
    );
    rows.sort((a, b) => b.movedAt - a.movedAt || b._creationTime - a._creationTime);
    if (limit && limit > 0) rows = rows.slice(0, limit);
    return await Promise.all(
      rows.map(async (m) => {
        const product = await ctx.db.get(m.productId);
        return {
          ...m,
          productName: product?.name ?? "(produk dihapus)",
          productCode: product?.code ?? "-",
          unit: product?.unit ?? "pcs",
        };
      }),
    );
  },
});

/** Daftar batch defect satu produk (FIFO), lengkap foto & keterangan. */
export const getDefectBatches = query({
  args: { productId: v.id("products") },
  handler: async (ctx, { productId }) => {
    const product = await ctx.db.get(productId);
    if (!product) return null;
    const batches = (
      await ctx.db
        .query("defectBatches")
        .withIndex("by_product", (q) => q.eq("productId", productId))
        .collect()
    ).sort((a, b) => a.receivedAt - b.receivedAt);
    const dayKey = (ms: number) =>
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(ms);
    const rows = await Promise.all(
      batches.map(async (b) => ({
        batchId: b._id,
        quantity: b.quantity,
        initialQuantity: b.initialQuantity,
        unitCost: b.unitCost,
        receivedAt: b.receivedAt,
        dayKey: dayKey(b.receivedAt),
        source: b.source,
        note: b.note,
        keterangan: b.keterangan,
        severity: b.severity,
        photoUrls: await Promise.all(
          (b.photos ?? []).map(async (sid) => await ctx.storage.getUrl(sid)),
        ).then((urls) => urls.filter((u): u is string => Boolean(u))),
      })),
    );
    return {
      productId,
      code: product.code,
      name: [product.name, product.color, product.size]
        .filter((x) => x && x !== "-")
        .join(" · "),
      unit: product.unit,
      sellingPrice: product.sellingPrice,
      defectSellingPrice: product.defectSellingPrice,
      defectStock: batches.reduce((s, b) => s + b.quantity, 0),
      batches: rows,
    };
  },
});

/**
 * Ubah keterangan & tingkat defect suatu batch (tampil di detail & stiker
 * QR). Keterangan kosong = hapus; severity tidak dikirim = tidak diubah.
 */
export const updateDefectBatchInfo = mutation({
  args: {
    batchId: v.id("defectBatches"),
    keterangan: v.optional(v.string()),
    severity: v.optional(v.union(v.literal("minor"), v.literal("major"))),
    clearSeverity: v.optional(v.boolean()),
  },
  handler: async (ctx, { batchId, keterangan, severity, clearSeverity }) => {
    await requireActiveUser(ctx);
    const batch = await ctx.db.get(batchId);
    if (!batch) throw new Error("Batch defect tidak ditemukan.");
    await ctx.db.patch(batchId, {
      ...(keterangan !== undefined
        ? { keterangan: keterangan.trim() || undefined }
        : {}),
      ...(severity !== undefined ? { severity } : {}),
      ...(clearSeverity ? { severity: undefined } : {}),
    });
    return { ok: true as const };
  },
});

/**
 * Target scan QR defect: cari produk + batch defect dari isi QR
 * "DEF:ktobercode|YYYY-MM-DD". labelDate kosong = pakai batch FIFO tertua.
 */
export const getDefectScanTarget = query({
  args: { code: v.string(), labelDate: v.optional(v.string()) },
  handler: async (ctx, { code, labelDate }) => {
    // Konvensi sama dengan getProductByCode: match persis setelah trim;
    // fallback uppercase untuk stiker yang diketik manual huruf besar.
    const trimmed = code.trim();
    let product = await ctx.db
      .query("products")
      .withIndex("code", (q) => q.eq("code", trimmed))
      .unique();
    if (!product && trimmed.toUpperCase() !== trimmed) {
      product = await ctx.db
        .query("products")
        .withIndex("code", (q) => q.eq("code", trimmed.toUpperCase()))
        .unique();
    }
    if (!product) return { found: false as const };
    const batches = (
      await ctx.db
        .query("defectBatches")
        .withIndex("by_product", (q) => q.eq("productId", product._id))
        .collect()
    )
      .filter((b) => b.quantity > 0)
      .sort((a, b) => a.receivedAt - b.receivedAt);
    const dayKey = (ms: number) =>
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(ms);
    const matched = labelDate
      ? batches.find((b) => dayKey(b.receivedAt) === labelDate)
      : batches[0];
    const targetBatch = matched ?? batches[0];
    return {
      found: true as const,
      productId: product._id,
      code: product.code,
      productName: [product.name, product.color, product.size]
        .filter((x) => x && x !== "-")
        .join(" · "),
      unit: product.unit,
      defectStock: batches.reduce((s, b) => s + b.quantity, 0),
      defectSellingPrice: product.defectSellingPrice,
      batch: targetBatch
        ? {
            batchId: targetBatch._id,
            quantity: targetBatch.quantity,
            keterangan: targetBatch.keterangan,
            severity: targetBatch.severity,
            receivedAt: targetBatch.receivedAt,
            photoUrls: await Promise.all(
              (targetBatch.photos ?? []).map(
                async (sid) => await ctx.storage.getUrl(sid),
              ),
            ).then((urls) => urls.filter((u): u is string => Boolean(u))),
          }
        : null,
    };
  },
});

/** Atur harga jual khusus barang defect per produk. */
export const setDefectPrice = mutation({
  args: {
    productId: v.id("products"),
    defectSellingPrice: v.optional(v.number()),
  },
  handler: async (ctx, { productId, defectSellingPrice }) => {
    const userId = await requireActiveUser(ctx);
    if (
      defectSellingPrice !== undefined &&
      (!Number.isFinite(defectSellingPrice) || defectSellingPrice < 0)
    ) {
      throw new Error("Harga jual tidak valid.");
    }
    await ctx.db.patch(productId, {
      defectSellingPrice: defectSellingPrice ?? undefined,
    });
  },
});

/**
 * Alihkan retur yang sudah tercatat (dari pelanggan) ke stok defect:
 * barang dikeluarkan lagi dari stok normal, lalu masuk ke stok defect.
 * Hanya atasan.
 */
export const divertReturnToDefect = mutation({
  args: {
    movementId: v.id("movements"),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { movementId, note }) => {
    const userId = await requireActiveUser(ctx);
    const user = await ctx.db.get(userId);
    if (user?.warehouseRole !== "supervisor") {
      throw new Error(
        "Hanya atasan yang dapat mengalihkan retur ke stok defect.",
      );
    }

    const m = await ctx.db.get(movementId);
    if (!m) throw new Error("Transaksi retur tidak ditemukan.");
    if (!m.isReturn || m.type !== "in") {
      throw new Error(
        "Hanya retur DARI PELANGGAN (barang masuk) yang bisa dialihkan.",
      );
    }
    if (m.toDefect) {
      throw new Error("Retur ini sudah masuk ke stok defect.");
    }

    const product = await ctx.db.get(m.productId);
    if (!product) throw new Error("Produk tidak ditemukan.");

    // 1. Tarik barang dari stok normal (batch masuk tadi dikurangi lagi).
    const batch =
      (m.batchId ? await ctx.db.get(m.batchId) : undefined) ??
      (await ctx.db
        .query("stockBatches")
        .withIndex("by_product", (q) => q.eq("productId", m.productId))
        .collect()
        .then((rows) =>
          rows.find(
            (b) =>
              b.receivedAt === m.movedAt && b.initialQuantity === m.quantity,
          ),
        ));
    if (batch) {
      const remaining = batch.quantity - m.quantity;
      if (remaining > 0) {
        await ctx.db.patch(batch._id, { quantity: remaining });
      } else {
        await ctx.db.delete(batch._id);
      }
    }

    // 2. Masukkan ke stok defect (HPP defect mengikuti batch normal asal).
    const unitCost = batch?.unitCost ?? product.defaultCost ?? undefined;
    const now = Date.now();
    const defectBatchId = await ctx.db.insert("defectBatches", {
      productId: m.productId,
      quantity: m.quantity,
      initialQuantity: m.quantity,
      unitCost,
      source: "return",
      receivedAt: now,
      note: note?.trim() || "Alih dari retur pelanggan",
      createdBy: userId,
    });
    await ctx.db.insert("defectMovements", {
      productId: m.productId,
      type: "in",
      quantity: m.quantity,
      unitCost,
      batchId: defectBatchId,
      origin: "return",
      originMovementId: m._id,
      reference: m.reference,
      note: note?.trim() || "Alih dari retur pelanggan",
      movedAt: now,
      createdBy: userId,
      createdByName: user?.name ?? user?.email ?? undefined,
    });

    // 3. Tandai movement retur asal.
    await ctx.db.patch(m._id, { toDefect: true });

    return { ok: true as const };
  },
});

/**
 * Hapus riwayat stok defect dan kembalikan efeknya ke stok defect:
 *  - "out" → alokasi FIFO dikembalikan ke batch defect.
 *  - "in" → batch defect dikurangi/dihapus.
 * Hanya atasan dengan PIN.
 */
export const deleteDefectMovement = mutation({
  args: { id: v.id("defectMovements"), pin: v.string() },
  handler: async (ctx, { id, pin }) => {
    await requireSupervisorWithPin(ctx, pin);

    const m = await ctx.db.get(id);
    if (!m) throw new Error("Transaksi defect tidak ditemukan.");

    if (m.type === "out") {
      if (m.allocations) {
        for (const a of m.allocations) {
          const batch = await ctx.db.get(a.batchId);
          if (!batch) continue;
          await ctx.db.patch(batch._id, {
            quantity: batch.quantity + a.quantity,
          });
        }
      }
    } else {
      const batch =
        (m.batchId ? await ctx.db.get(m.batchId) : undefined) ??
        (await ctx.db
          .query("defectBatches")
          .withIndex("by_product", (q) => q.eq("productId", m.productId))
          .collect()
          .then((rows) =>
            rows.find(
              (b) =>
                b.receivedAt === m.movedAt &&
                b.initialQuantity === m.quantity,
            ),
          ));
      if (batch) {
        const remaining = batch.quantity - m.quantity;
        if (remaining > 0) {
          await ctx.db.patch(batch._id, { quantity: remaining });
        } else {
          // Batch defect ikut terhapus → bersihkan juga file fotonya.
          await cleanupDefectPhotos(ctx, batch);
          await ctx.db.delete(batch._id);
        }
      }
    }

    await ctx.db.delete(id);
    return { ok: true as const };
  },
});

/**
 * Hapus permanen produk beserta seluruh batch & riwayatnya.
 * Stok produk ini langsung hilang dari nilai persediaan.
 * Hanya atasan — tindakan ini tidak bisa dibatalkan.
 */
export const deleteProduct = mutation({
  args: { id: v.id("products") },
  handler: async (ctx, { id }) => {
    const userId = await requireActiveUser(ctx);
    const user = await ctx.db.get(userId);
    if (user?.warehouseRole !== "supervisor") {
      throw new Error("Hanya atasan yang dapat menghapus produk.");
    }
    const product = await ctx.db.get(id);
    if (!product) throw new Error("Produk tidak ditemukan.");

    // Hapus semua batch produk ini.
    const batches = await ctx.db
      .query("stockBatches")
      .withIndex("by_product", (q) => q.eq("productId", id))
      .collect();
    for (const b of batches) {
      await ctx.db.delete(b._id);
    }

    // Hapus semua riwayat transaksi produk ini.
    const movements = await ctx.db
      .query("movements")
      .withIndex("by_product", (q) => q.eq("productId", id))
      .collect();
    for (const m of movements) {
      await ctx.db.delete(m._id);
    }

    // Hapus juga seluruh data stok defect produk ini.
    const defectBatches = await ctx.db
      .query("defectBatches")
      .withIndex("by_product", (q) => q.eq("productId", id))
      .collect();
    for (const b of defectBatches) {
      // Bersihkan file foto defect dari storage sebelum dokumen dihapus,
      // supaya tidak ada foto orphan yang memakan kuota file storage.
      await cleanupDefectPhotos(ctx, b);
      await ctx.db.delete(b._id);
    }
    const defectMovements = await ctx.db
      .query("defectMovements")
      .withIndex("by_product", (q) => q.eq("productId", id))
      .collect();
    for (const m of defectMovements) {
      await ctx.db.delete(m._id);
    }

    await ctx.db.delete(id);
    return { ok: true as const };
  },
});

/** Daftar produk yang diarsipkan (supervisornya bisa mengaktifkan ulang). */
export const listArchivedProducts = query({
  args: {},
  handler: async (ctx) => {
    await requireActiveUser(ctx);
    const all = await ctx.db.query("products").collect();
    const archived = all.filter((p) => p.archived);
    return await Promise.all(
      archived.map(async (p) => {
        const batches = await ctx.db
          .query("stockBatches")
          .withIndex("by_product", (q) => q.eq("productId", p._id))
          .collect();
        const stock = batches.reduce((s, b) => s + b.quantity, 0);
        const stockValue = batches.reduce(
          (s, b) => s + b.quantity * (b.unitCost ?? 0),
          0,
        );
        return {
          _id: p._id,
          code: p.code,
          name: p.name,
          color: p.color,
          size: p.size,
          unit: p.unit,
          stock,
          stockValue,
        };
      }),
    );
  },
});

/** Daftar produk yang ditandai mati (untuk halaman katalog). */
export const listDeadProducts = query({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("products").collect();
    const dead = all.filter((p) => p.dead);
    return await Promise.all(
      dead.map(async (p) => {
        const batches = await ctx.db
          .query("stockBatches")
          .withIndex("by_product", (q) => q.eq("productId", p._id))
          .collect();
        const stock = batches.reduce((s, b) => s + b.quantity, 0);
        const stockValue = batches.reduce(
          (s, b) => s + b.quantity * (b.unitCost ?? 0),
          0,
        );
        return {
          _id: p._id,
          code: p.code,
          name: p.name,
          color: p.color,
          size: p.size,
          unit: p.unit,
          stock,
          stockValue,
          deadAt: p.deadAt,
          deadNote: p.deadNote,
        };
      }),
    );
  },
});

/** Sembunyikan produk dari katalog & stok (bisa diaktifkan ulang). */
export const archiveProduct = mutation({
  args: { id: v.id("products") },
  handler: async (ctx, { id }) => {
    const userId = await requireActiveUser(ctx);
    await ctx.db.patch(id, { archived: true });
  },
});

/** Aktifkan kembali produk yang diarsipkan. */
export const restoreProduct = mutation({
  args: { id: v.id("products") },
  handler: async (ctx, { id }) => {
    const userId = await requireActiveUser(ctx);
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
      image: u.image,
      isAnonymous: u.isAnonymous ?? false,
      warehouseRole: u.warehouseRole ?? ("staff" as const),
      blocked: u.blocked ?? false,
      createdAt: u._creationTime,
    }));
  },
});

/**
 * Simpan foto produk dari file yang sudah diupload ke Convex storage.
 * (Dahulu ada setUserRole di sini — sekarang peran HANYA bisa diubah
 * atasan via api.settings.setUserRoleWithPin, supaya pegawai tidak bisa
 * mempromosikan dirinya sendiri.)
 */
export const setProductImage = mutation({
  args: {
    id: v.id("products"),
    storageId: v.optional(v.id("_storage")), // kosongkan = hapus foto
  },
  handler: async (ctx, { id, storageId }) => {
    const userId = await requireActiveUser(ctx);
    if (!userId) throw new Error("Harus masuk terlebih dahulu.");
    const product = await ctx.db.get(id);
    if (!product) throw new Error("Produk tidak ditemukan.");
    if (!storageId) {
      await ctx.db.patch(id, { imageUrl: undefined });
      return { imageUrl: undefined };
    }
    const url = await ctx.storage.getUrl(storageId);
    if (!url) throw new Error("File foto tidak ditemukan di storage.");
    await ctx.db.patch(id, { imageUrl: url });
    return { imageUrl: url };
  },
});

/** Seed contoh data (hanya jalan kalau katalog masih kosong). */
export const seedDemoData = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await requireActiveUser(ctx);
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

/* ------------------- Analitik Tren (Laporan Tren) ------------------- */

/**
 * Analitik tren barang keluar & masuk untuk halaman "Laporan Tren":
 *  - tren harian in/out (grafik garis)
 *  - pie chart warna & size yang keluar per series (nama produk)
 *  - top produk keluar, bisa diurutkan berdasarkan qty atau nilai jual
 *  - varian (warna/size) yang paling sering keluar
 *  - rekap kebutuhan khusus non-penjualan (KOL/sample/konten/lainnya)
 */
export const getTrendAnalytics = query({
  args: {
    days: v.optional(v.number()),
    months: v.optional(v.number()),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
    // Pilih series (nama produk) secara eksplisit — pie komposisi warna &
    // size mengikuti series ini, bukan selalu series teratas.
    seriesName: v.optional(v.string()),
  },
  handler: async (ctx, { days, months, startDate, endDate, seriesName }) => {
    const now = Date.now();

    const wibDayStart = (offsetDays: number): number => {
      const key = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(now - offsetDays * 86_400_000);
      return new Date(`${key}T00:00:00+07:00`).getTime();
    };
    const wibMonthStart = (monthsBack: number): number => {
      const key = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
      }).format(now);
      const [y, m] = key.split("-").map(Number);
      const anchor = new Date(Date.UTC(y, m - 1 - monthsBack, 1));
      return anchor.getTime() - 7 * 60 * 60 * 1000;
    };

    const hasCustom =
      startDate !== undefined && endDate !== undefined && endDate > startDate;
    const useMonths = months !== undefined;
    const periodDays = hasCustom
      ? Math.max(1, Math.round((endDate - startDate) / 86_400_000))
      : useMonths
        ? Math.round((wibMonthStart(0) - wibMonthStart(1)) / 86_400_000)
        : (days ?? 30);
    const periodStart = hasCustom
      ? startDate
      : useMonths
        ? wibMonthStart(0)
        : wibDayStart(periodDays - 1);
    const periodEnd = hasCustom ? endDate : now + 60_000;

    const allMovements = await ctx.db
      .query("movements")
      .withIndex("by_date", (q) =>
        q.gte("movedAt", periodStart).lt("movedAt", periodEnd),
      )
      .collect();
    const products = await ctx.db.query("products").collect();
    const productInfo = new Map(products.map((p) => [p._id, p]));

    const period = allMovements.filter(
      (m) => m.movedAt >= periodStart && m.movedAt < periodEnd,
    );
    const outRows = period.filter((m) => m.type === "out");
    const inRows = period.filter((m) => m.type === "in");

    /* ---------- Tren harian in/out ---------- */
    const dayStarts: number[] = [];
    for (let i = 0; i < 800; i++) {
      const s = wibDayStart(i);
      if (s < periodStart) break;
      if (s < periodEnd && periodEnd - s <= 120 * 86_400_000) dayStarts.push(s);
    }
    dayStarts.reverse();
    const daily = dayStarts.map((s) => {
      const e = s + 86_400_000;
      const dOut = allMovements.filter(
        (m) => m.type === "out" && m.movedAt >= s && m.movedAt < e,
      );
      const dIn = allMovements.filter(
        (m) => m.type === "in" && m.movedAt >= s && m.movedAt < e,
      );
      return {
        day: new Intl.DateTimeFormat("id-ID", {
          timeZone: "Asia/Jakarta",
          day: "numeric",
          month: "short",
        }).format(s),
        outQty: dOut.reduce((acc, m) => acc + m.quantity, 0),
        inQty: dIn.reduce((acc, m) => acc + m.quantity, 0),
      };
    });

    /* ---------- Ringkasan periode ---------- */
    const outQty = outRows.reduce((s, m) => s + m.quantity, 0);
    const inQty = inRows.reduce((s, m) => s + m.quantity, 0);
    const saleOutRows = outRows.filter((m) => !m.outCategory);
    const specialOutRows = outRows.filter((m) => m.outCategory !== undefined);
    const specialQty = specialOutRows.reduce((s, m) => s + m.quantity, 0);

    const categoryLabel: Record<string, string> = {
      kol: "KOL",
      sample: "Sample",
      konten: "Konten",
      lainnya: "Lainnya",
    };
    const catMap = new Map<
      string,
      { category: string; label: string; count: number; qty: number }
    >();
    for (const m of specialOutRows) {
      const cat = m.outCategory ?? "lainnya";
      const e =
        catMap.get(cat) ?? { category: cat, label: categoryLabel[cat] ?? cat, count: 0, qty: 0 };
      e.count += 1;
      e.qty += m.quantity;
      catMap.set(cat, e);
    }
    const specialCategories = Array.from(catMap.values()).sort((a, b) => b.qty - a.qty);

    const specialProductMap = new Map<
      Id<"products">,
      { qty: number; count: number; categories: string[] }
    >();
    for (const m of specialOutRows) {
      const e = specialProductMap.get(m.productId) ?? { qty: 0, count: 0, categories: [] };
      e.qty += m.quantity;
      e.count += 1;
      const cat = m.outCategory ?? "lainnya";
      if (!e.categories.includes(cat)) e.categories.push(cat);
      specialProductMap.set(m.productId, e);
    }
    const specialProducts = Array.from(specialProductMap.entries())
      .map(([productId, v]) => {
        const p = productInfo.get(productId);
        return {
          productId,
          name: p
            ? [p.name, p.color, p.size]
                .filter((x) => x && x !== "-")
                .join(" · ")
            : "(produk dihapus)",
          code: p?.code ?? "-",
          ...v,
          categories: v.categories.map((c) => categoryLabel[c] ?? c),
        };
      })
      .sort((a, b) => b.qty - a.qty);

    /* ---------- Top produk keluar (per nama produk/series) ---------- */
    const prodMap = new Map<
      string,
      { productId: Id<"products"> | null; name: string; qty: number; count: number; revenue: number }
    >();
    for (const m of saleOutRows) {
      const p = productInfo.get(m.productId);
      const name = p?.name ?? "(produk dihapus)";
      const price = p?.sellingPrice ?? 0;
      const e =
        prodMap.get(name) ??
        { productId: p?._id ?? null, name, qty: 0, count: 0, revenue: 0 };
      e.qty += m.quantity;
      e.count += 1;
      // Nilai jual: qty keluar × harga jual per unit (0 bila belum diisi).
      e.revenue += price * m.quantity;
      prodMap.set(name, e);
    }
    const topProducts = Array.from(prodMap.values())
      .map((v) => ({
        productId: v.productId,
        name: v.name,
        color: "",
        qty: v.qty,
        txns: v.count,
        revenue: v.revenue,
        hasPrice: v.revenue > 0,
      }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 20);

    /* ---------- Pie warna & size per series ---------- */
    const seriesKey = (p: { name: string }) => p.name;
    const seriesTop =
      seriesName?.trim() || topProducts[0]?.name || undefined;
    const colorMap = new Map<string, { name: string; qty: number }>();
    const sizeMap = new Map<string, { name: string; qty: number }>();
    let pieSeriesQty = 0;
    for (const m of saleOutRows) {
      const p = productInfo.get(m.productId);
      if (!p || seriesKey(p) !== seriesTop) continue;
      pieSeriesQty += m.quantity;
      const color = p.color?.trim() || "(tanpa warna)";
      const size = p.size?.trim() || "All Size";
      const ce = colorMap.get(p.color) ?? { name: color, qty: 0 };
      ce.qty += m.quantity;
      colorMap.set(p.color, ce);
      const se = sizeMap.get(p.size) ?? { name: size, qty: 0 };
      se.qty += m.quantity;
      sizeMap.set(p.size, se);
    }
    const addPct = (arr: Array<{ name: string; qty: number }>, total: number) =>
      arr.map((x) => ({
        ...x,
        pct: total > 0 ? Math.round((x.qty / total) * 1000) / 10 : 0,
      }));
    const seriesColorPie = addPct(
      Array.from(colorMap.values()).sort((a, b) => b.qty - a.qty).slice(0, 12),
      pieSeriesQty,
    );
    const seriesSizePie = addPct(
      Array.from(sizeMap.values()).sort((a, b) => b.qty - a.qty).slice(0, 12),
      pieSeriesQty,
    );

    /* ---------- Warna & size yang sering keluar ---------- */
    const allColorMap = new Map<string, { name: string; qty: number; count: number }>();
    const allSizeMap = new Map<string, { name: string; qty: number; count: number }>();
    for (const m of saleOutRows) {
      const p = productInfo.get(m.productId);
      if (!p) continue;
      const color = p.color?.trim() || "(tanpa warna)";
      const ce = allColorMap.get(color) ?? { name: color, qty: 0, count: 0 };
      ce.qty += m.quantity;
      ce.count += 1;
      allColorMap.set(color, ce);
      const size = p.size?.trim() || "All Size";
      const se = allSizeMap.get(size) ?? { name: size, qty: 0, count: 0 };
      se.qty += m.quantity;
      se.count += 1;
      allSizeMap.set(size, se);
    }
    const pctQty2 = (arr: Array<{ name: string; qty: number; count: number }>, total: number) =>
      arr.map((x) => ({
        ...x,
        pct: total > 0 ? Math.round((x.qty / total) * 1000) / 10 : 0,
      }));
    const topColors = pctQty2(
      Array.from(allColorMap.values()).sort((a, b) => b.qty - a.qty).slice(0, 10),
      saleOutRows.reduce((s, m) => s + m.quantity, 0),
    );
    const topSizes = pctQty2(
      Array.from(allSizeMap.values()).sort((a, b) => b.qty - a.qty).slice(0, 10),
      saleOutRows.reduce((s, m) => s + m.quantity, 0),
    );

    /* ---------- Rekap per series (warna × size) ---------- */
    // Untuk tiap series (nama produk), tabulatasi qty keluar per warna
    // (baris) × size (kolom) termasuk totalnya — layaknya rekap di gambar:
    // "Rekap penjualan berdasarkan warna dan ukuran".
    const seriesSet = new Map<
      string,
      {
        colors: Map<string, { qty: number; sizes: Map<string, number> }>;
        sizeOrder: Map<string, number>;
        totalQty: number;
      }
    >();
    for (const m of saleOutRows) {
      const p = productInfo.get(m.productId);
      if (!p) continue;
      const color = p.color?.trim() || "(tanpa warna)";
      const size = p.size?.trim() || "All Size";
      let s = seriesSet.get(p.name);
      if (!s) {
        s = { colors: new Map(), sizeOrder: new Map(), totalQty: 0 };
        seriesSet.set(p.name, s);
      }
      s.totalQty += m.quantity;
      if (!s.sizeOrder.has(size)) s.sizeOrder.set(size, s.sizeOrder.size);
      const c = s.colors.get(color) ?? { qty: 0, sizes: new Map<string, number>() };
      c.qty += m.quantity;
      c.sizes.set(size, (c.sizes.get(size) ?? 0) + m.quantity);
      s.colors.set(color, c);
    }
    // Urutan size konsisten: All Size dulu, lalu S M L XL XXL XXXL …
    const SIZE_ORDER_FULL = [
      "All Size",
      "Free Size",
      "S",
      "M",
      "L",
      "XL",
      "XXL",
      "XXXL",
      "4XL",
      "5XL",
    ];
    const sizeRankFull = (s: string): number => {
      const idx = SIZE_ORDER_FULL.indexOf(s);
      return idx === -1 ? SIZE_ORDER_FULL.length + s.length : idx;
    };
    const sortedSeries = Array.from(seriesSet.entries())
      .map(([name, s]) => {
        const sizes = Array.from(s.sizeOrder.keys()).sort(
          (a, b) => sizeRankFull(a) - sizeRankFull(b) || a.localeCompare(b),
        );
        const rows = Array.from(s.colors.entries())
          .map(([color, { qty, sizes: sizeMap2 }]) => ({
            color,
            qty,
            cells: sizes.map((sz) => sizeMap2.get(sz) ?? 0),
          }))
          .sort((a, b) => b.qty - a.qty)
          .slice(0, 15);
        const colTotals = sizes.map((_, ci) =>
          rows.reduce((acc, r) => acc + r.cells[ci], 0),
        );
        const totalQty = rows.reduce((acc, r) => acc + r.qty, 0);
        // Warna & size terlaris (serta yang tidak jual) untuk panel analisis.
        const bestColor = rows[0];
        const worstColor = rows[rows.length - 1];
        const bestSize = sizes
          .map((sz, ci) => ({ size: sz, qty: colTotals[ci] }))
          .sort((a, b) => b.qty - a.qty)[0];
        const worstSize = sizes
          .map((sz, ci) => ({ size: sz, qty: colTotals[ci] }))
          .sort((a, b) => a.qty - b.qty)[0];
        const pct = (q: number) =>
          totalQty > 0 ? Math.round((q / totalQty) * 1000) / 10 : 0;
        return {
          name,
          totalQty,
          sizes,
          colTotals,
          rows,
          bestColor: bestColor
            ? { name: bestColor.color, qty: bestColor.qty, pct: pct(bestColor.qty) }
            : null,
          worstColor: worstColor
            ? { name: worstColor.color, qty: worstColor.qty, pct: pct(worstColor.qty) }
            : null,
          bestSize: bestSize
            ? { name: bestSize.size, qty: bestSize.qty, pct: pct(bestSize.qty) }
            : null,
          worstSize: worstSize
            ? { name: worstSize.size, qty: worstSize.qty, pct: pct(worstSize.qty) }
            : null,
        };
      })
      .sort((a, b) => b.totalQty - a.totalQty);
    const perSeries = (() => {
      const top = sortedSeries.slice(0, 30);
      if (seriesTop) {
        const chosen = sortedSeries.find((s) => s.name === seriesTop);
        if (chosen && !top.some((s) => s.name === seriesTop)) top.unshift(chosen);
      }
      return top;
    })();

    return {
      periodDays,
      outQty,
      inQty,
      outCount: outRows.length,
      inCount: inRows.length,
      daily,
      topProducts,
      pieSeries: {
        seriesName: seriesTop ?? "-",
        totalQty: pieSeriesQty,
        colors: seriesColorPie,
        sizes: seriesSizePie,
      },
      topColors,
      topSizes,
      // Daftar SEMUA series yang punya keluar di periode ini — untuk
      // dropdown pemilih series di UI (tidak dibatasi 30).
      allSeriesNames: Array.from(
        new Set(
          saleOutRows
            .map((m) => productInfo.get(m.productId)?.name)
            .filter((n): n is string => Boolean(n)),
        ),
      ).sort((a, b) => a.localeCompare(b)),
      special: {
        totalQty: specialQty,
        totalCount: specialOutRows.length,
        categories: specialCategories,
        products: specialProducts.slice(0, 10),
      },
      perSeries,
    };
  },
});
