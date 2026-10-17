import { v } from "convex/values";
import { query } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";

/**
 * Bundle data mentah (ledger) untuk dashboard Analitik di sisi client.
 *
 * Semua perhitungan KPI rumit (aging, ABC-XYZ, restock, dst) sebaiknya
 * berbasis RIWAYAT TRANSAKSI — jadi kita kirim:
 *  - produk aktif + batch stok (bentuk saat ini, untuk stok & HPP),
 *  - seluruh movements dalaman [start, end) − untuk flow, retur, opname,
 *  - ringkasan periode sebelumnya − untuk pertumbuhan %,
 *  - agregat riwayat per produk (lastOut / firstIn / total in-out sejak
 *    awal — untuk hari tidak bergerak & status produk baru).
 */
export const getAnalyticsBundle = query({
  args: { start: v.number(), end: v.number() },
  handler: async (ctx, { start, end }) => {
    if (!(end > start)) {
      throw new Error("Rentang periode tidak valid.");
    }

    const [allProducts, allBatches, allMovements, allOpnames, allSuppliers, defectInMovements] =
      await Promise.all([
        ctx.db.query("products").collect(),
        ctx.db.query("stockBatches").collect(),
        ctx.db.query("movements").collect(), // semua riwayat (ledger utuh)
        ctx.db.query("stockOpnames").collect(),
        ctx.db.query("suppliers").collect(),
        ctx.db.query("defectMovements").collect(),
      ]);

    const products = allProducts
      .filter((p) => !p.archived && !p.dead)
      .sort((a, b) => a.name.localeCompare(b.name));
    const activeIds = new Set(products.map((p) => p._id));

    // Batch milik produk aktif (batch sudah habis tetap dikirim bila masih
    // dalam periode — untuk FIFO & aging).
    const batches = allBatches.filter((b) => activeIds.has(b.productId));

    /* ---------- Periode ini & periode sebelumnya (sama panjang) ---------- */
    const periodLen = end - start;
    const prevStart = start - periodLen;
    const inRange = (m: Doc<"movements">, a: number, b: number) =>
      m.movedAt >= a && m.movedAt < b;

    const periodMovements = allMovements.filter((m) =>
      inRange(m, start, end),
    );
    const prevMovements = allMovements.filter((m) =>
      inRange(m, prevStart, start),
    );

    // Retur pelanggan ke defect tidak menyentuh stok normal → keluarkan dari
    // ledger stok normal di semua agregasi di bawah.
    const normalStock = (m: Doc<"movements">) => m.toDefect !== true;
    const inQtyOf = (rows: Doc<"movements">[]) =>
      rows
        .filter((m) => m.type === "in" && m.isReturn !== true && normalStock(m))
        .reduce((s, m) => s + m.quantity, 0);
    const outQtyOf = (rows: Doc<"movements">[]) =>
      rows
        .filter(
          // Keluar normal (termasuk retur ke supplier) mengurangi stok,
          // tetapi KPI "barang keluar" hanya menghitung keluar non-retur.
          (m) => m.type === "out" && normalStock(m),
        )
        .reduce((s, m) => s + m.quantity, 0);

    const prev = {
      inQty: inQtyOf(prevMovements),
      outQty: outQtyOf(prevMovements),
      outCount: prevMovements.filter(
        (m) => m.type === "out" && m.isReturn !== true,
      ).length,
    };

    /* ---------- Ringkasan riwayat lama per produk (semua waktu) ---------- */
    type History = {
      inQty: number; // masuk non-retur seluruh periode
      outQty: number; // keluar termasuk retur ke supplier
      lastOutAt?: number; // transaksi keluar terakhir
      firstInAt?: number; // masuk pertama
      firstOutAt?: number; // keluar pertama
    };
    const history = new Map<Id<"products">, History>();
    const histOf = (pid: Id<"products">): History => {
      let h = history.get(pid);
      if (!h) {
        h = { inQty: 0, outQty: 0 };
        history.set(pid, h);
      }
      return h;
    };
    for (const m of allMovements) {
      if (!activeIds.has(m.productId) || m.toDefect === true) continue;
      const h = histOf(m.productId);
      if (m.type === "in") {
        if (m.isReturn !== true) h.inQty = (h.inQty ?? 0) + m.quantity;
        if (h.firstInAt === undefined || m.movedAt < h.firstInAt) {
          h.firstInAt = m.movedAt;
        }
      } else {
        h.outQty = (h.outQty ?? 0) + m.quantity;
        if (h.lastOutAt === undefined || m.movedAt > h.lastOutAt) {
          h.lastOutAt = m.movedAt;
        }
        if (h.firstOutAt === undefined || m.movedAt < h.firstOutAt) {
          h.firstOutAt = m.movedAt;
        }
      }
    }

    /* ---------- Opname (hasil hitung fisik, terbaru dulu) ---------- */
    const opnames = allOpnames
      .filter((o) => (o.status === "applied" || o.status === "submitted") && o.countedQty !== undefined)
      .sort((a, b) => (b.countedAt ?? 0) - (a.countedAt ?? 0))
      .slice(0, 500)
      .map((o) => ({
        _id: o._id,
        productId: o.productId,
        systemQty: o.systemQty,
        countedQty: o.countedQty ?? 0,
        countedAt: o.countedAt ?? 0,
        status: o.status,
      }))
      .filter((o) => activeIds.has(o.productId));

    return {
      periods: { start, end, prevStart } as const,
      products,
      batches,
      movements: periodMovements,
      prev,
      history: Object.fromEntries(
        Array.from(history.entries()).map(([k, v2]) => [k as string, v2]),
      ),
      opnames,
      suppliers: allSuppliers
        .filter((s) => !s.archived)
        .map((s) => ({ _id: s._id, name: s.name })),
      // Qty barang masuk defect manual per produk di periode — aproksimasi
      // untuk persentase reject per supplier (D12).
      defectManualQtyByProduct: Object.fromEntries(
        Array.from(
          defectInMovements
            .filter(
              (d) =>
                d.type === "in" &&
                (d.origin ?? "manual") === "manual" &&
                d.movedAt >= start &&
                d.movedAt < end &&
                activeIds.has(d.productId),
            )
            .reduce((acc, d) => {
              acc.set(d.productId, (acc.get(d.productId) ?? 0) + d.quantity);
              return acc;
            }, new Map<Id<"products">, number>())
            .entries(),
        ).map(([k, v]) => [k as string, v]),
      ),
    };
  },
});
