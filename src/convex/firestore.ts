"use node";

/**
 * Integrasi Google Firestore (Admin SDK, akun layanan).
 *
 * Kredensial dibaca dari environment Convex (diisi lewat tab Keys):
 *  - FIREBASE_PROJECT_ID
 *  - FIREBASE_CLIENT_EMAIL
 *  - FIREBASE_PRIVATE_KEY
 *
 * Data yang disinkronkan: ringkasan stok per produk (koleksi
 * `warehouse_stock`, id dokumen = kode produk) sehingga tim lain /
 * dashboard eksternal bisa membaca stok Azane secara realtime.
 */

import { v } from "convex/values";
import { action } from "./_generated/server";
import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";

/** Buat (dan cache) klien Firestore dari kredensial lingkungan. */
async function getDb() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Kredensial Firestore belum diisi. Tambahkan FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, dan FIREBASE_PRIVATE_KEY di tab Keys.",
    );
  }

  const { initializeApp, getApps, cert } = await import("firebase-admin/app");
  const { getFirestore } = await import("firebase-admin/firestore");

  const app =
    getApps().find((a) => a.name === "azane-firestore") ??
    initializeApp(
      {
        credential: cert({
          projectId,
          clientEmail,
          privateKey,
        }),
      },
      "azane-firestore",
    );
  return getFirestore(app);
}

/** Cek koneksi ke Firestore: tulis dokumen status, baca kembali, lalu hapus. */
export const ping = action({
  args: {},
  handler: async () => {
    const db = await getDb();
    const ref = db.collection("_azane_meta").doc("connection_check");
    const now = new Date().toISOString();
    await ref.set({ ok: true, checkedAt: now });
    const snap = await ref.get();
    await ref.delete();
    return {
      ok: snap.exists && snap.data()?.ok === true,
      projectId: process.env.FIREBASE_PROJECT_ID,
      checkedAt: now,
    };
  },
});

/** Ringkasan stok satu produk → dokumen Firestore. */
function stockDoc(p: {
  code: string;
  name: string;
  color: string;
  size: string;
  unit: string;
  stock: number;
  batchCount: number;
  avgHpp: number;
  stockValue: number;
  sellingPrice?: number;
}) {
  return {
    code: p.code,
    name: p.name,
    color: p.color,
    size: p.size,
    unit: p.unit,
    stock: p.stock,
    batches: p.batchCount,
    avgHpp: Math.round(p.avgHpp),
    stockValue: Math.round(p.stockValue),
    sellingPrice: p.sellingPrice ?? null,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Sinkronkan seluruh ringkasan stok produk aktif ke koleksi
 * `warehouse_stock` (batched write, id dokumen = kode produk).
 */
export const syncStock = action({
  args: {},
  handler: async (ctx) => {
    const products = (await ctx.runQuery(api.warehouse.listProducts, {})) as Array<
      Doc<"products"> & {
        stock: number;
        batchCount: number;
        avgHpp: number;
        stockValue: number;
      }
    >;

    const db = await getDb();
    const col = db.collection("warehouse_stock");

    // Tulis per 400 dokumen (batas batched write Firestore).
    for (let i = 0; i < products.length; i += 400) {
      const chunk = products.slice(i, i + 400);
      const writer = db.bulkWriter();
      for (const p of chunk) {
        writer.set(col.doc(p.code), stockDoc(p));
      }
      await writer.close();
    }

    return { synced: products.length, collection: "warehouse_stock" };
  },
});

/** Sinkronkan satu produk saja (id dokumen = kode produk). */
export const syncOneProduct = action({
  args: { productId: v.id("products") },
  handler: async (ctx, { productId }: { productId: Id<"products"> }) => {
    const all = (await ctx.runQuery(api.warehouse.listProducts, {})) as Array<
      Doc<"products"> & { stock: number; batchCount: number; avgHpp: number; stockValue: number }
    >;
    const p = all.find((x) => x._id === productId);
    if (!p) throw new Error("Produk tidak ditemukan atau sedang diarsipkan.");

    const db = await getDb();
    await db.collection("warehouse_stock").doc(p.code).set(stockDoc(p));
    return { code: p.code, stock: p.stock };
  },
});
