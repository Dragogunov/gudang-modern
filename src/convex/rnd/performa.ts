/**
 * Performa Produk (Fase 2) — satu query, lima sumber:
 *   - HPP AKTUAL = rata-rata tertimbang unitCost batch FIFO stockBatches
 *     (satuan bar barang gudang), DIBANDINGKAN dengan HPP costing (selisih %).
 *   - Sell-through = qty keluar penjualan normal (outCategory "sale", bukan
 *     retur) ÷ qty masuk normal pada periode.
 *   - Defect% = qty defect masuk (defectMovements in) ÷ qty masuk normal.
 *   - Retur% = qty retur pelanggan (movements isReturn, returnDirection
 *     customer) ÷ qty keluar penjualan normal.
 *   - Omzet = ERP saja (rnd_erpPenjualan dihitung=true per series).
 *   - Kualitas konveksi/supplier = dari batch (lead time) yang menerima
 *     barang series ini.
 * Semua tanggal periode memakai rentang ms sama dengan dashboard gudang
 * (WIB), supaya angka gudang & R&D bisa disandingkan.
 */
import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { query } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { ekstrakSeries } from "../lib/erpRules";

type Ctx = { db: any };

async function aksesRnd(ctx: Ctx) {    const userId = (await getAuthUserId(ctx as any)) as any | null;
  if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
  const user = await ctx.db.get(userId);
  if (!user) throw new Error("Akun tidak ditemukan.");
  if (user.blocked) throw new Error("Akun Anda diblokir. Hubungi atasan.");
  const penuh = user.warehouseRole === "supervisor";
  const izin = penuh ? "penuh" : (user.rndIzin ?? "tanpa");
  if (izin !== "penuh" && izin !== "edit" && izin !== "lihat")
    throw new Error("Anda tidak punya izin akses Dashboard R&D.");
  return { user, izin };
}

export async function hitungPerforma(ctx: Ctx, a: { proyekId: any; start: number; end: number }) {
    await aksesRnd(ctx);
    if (!(a.end > a.start)) throw new Error("Rentang periode tidak valid.");
    const DAY = 24 * 60 * 60 * 1000;

    const proyek = (await ctx.db.get(a.proyekId)) as Doc<"rnd_proyek"> | null;
    if (!proyek || proyek.dihapus) throw new Error("Proyek tidak ditemukan.");
    const series = proyek.series.toUpperCase();

    const products = (await ctx.db.query("products").collect()) as Doc<"products">[];
    const produkSeries = products.filter(
      (p) => !p.archived && !p.dead && ekstrakSeries(p.code) === series,
    );
    const idSet = new Set(produkSeries.map((p) => String(p._id)));

    const batches = ((await ctx.db.query("stockBatches").collect()) as Doc<"stockBatches">[]).filter(
      (b) => idSet.has(String(b.productId)),
    );
    const movements = (await ctx.db.query("movements").collect()).filter(
      (m: any) => idSet.has(String(m.productId)) && m.movedAt >= a.start && m.movedAt < a.end,
    );
    const defectMovements = (await ctx.db.query("defectMovements").collect()).filter(
      (m: any) => idSet.has(String(m.productId)) && m.movedAt >= a.start && m.movedAt < a.end,
    );
    const costing = await ctx.db
      .query("rnd_costing")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.proyekId))
      .order("desc")
      .first();

    /* ---------- HPP aktual (batch open) per kode produk ---------- */
    type HppRow = { kode: string; nilai: number; qty: number };
    const hppPerKode = new Map<string, HppRow>();
    const supplierQty = new Map<string, { qty: number; tePat: number; ontime: number; leadtime: number }>();
    const paramRow = await ctx.db
      .query("appSettings")
      .withIndex("key", (q: any) => q.eq("key", "main"))
      .first();
    const leadTimeParam = (paramRow as any)?.analyticsParams?.leadTimeDays ?? 21;
    for (const b of batches) {
      if (b.quantity <= 0) continue;
      const p = produkSeries.find((x) => String(x._id) === String(b.productId))!;
      const kolom = hppPerKode.get(p.code) ?? { kode: p.code, nilai: 0, qty: 0 };
      kolom.qty += b.quantity;
      kolom.nilai += b.quantity * (b.unitCost ?? p.defaultCost ?? 0);
      hppPerKode.set(p.code, kolom);
      // Kualitas konveksi/supplier dari batch series ini.
      if (b.supplierId) {
        const sup = await ctx.db.get(b.supplierId);
        if (!sup) continue;
        const g =
          supplierQty.get(sup.name) ??
          { qty: 0, tePat: 0, ontime: 0, leadtime: 0 };
        g.qty += b.initialQuantity;
        if (b.orderedAt) {
          const lt = (b.receivedAt - b.orderedAt) / DAY;
          g.leadtime += lt;
          g.tePat += 1;
          if (lt <= leadTimeParam) g.ontime += 1;
        }
        supplierQty.set(sup.name, g);
      }
    }
    const hppAktualRows = [...hppPerKode.values()]
      .filter((r) => r.qty > 0)
      .map((r) => ({ kode: r.kode, hppAktual: r.nilai / r.qty }));
    const totalQtyOpen = [...hppPerKode.values()].reduce((s, r) => s + r.qty, 0);
    const hppAktualSeries =
      totalQtyOpen > 0
        ? [...hppPerKode.values()].reduce((s, r) => s + r.nilai, 0) / totalQtyOpen
        : null;

    /* ---------- Costing terbaru ---------- */
    const kain =
      costing
        ? (costing.biayaKain ??
          (costing.konsumsiKainMeter ?? 0) * (costing.hargaPerMeter ?? 0))
        : 0;
    const hppCosting = costing
      ? kain +
        (costing.biayaJahit ?? 0) +
        (costing.biayaAksesori ?? 0) +
        (costing.biayaPackaging ?? 0) +
        (costing.biayaQC ?? 0) +
        (costing.biayaLain ?? 0)
      : null;
    const selisihHppPersen =
      hppAktualSeries !== null && hppCosting !== null && hppCosting > 0
        ? ((hppAktualSeries - hppCosting) / hppCosting) * 100
        : null;

    /* ---------- Kuantitas periode ---------- */
    const normal = (m: any) => m.toDefect !== true;
    let qtyMasuk = 0;
    let qtyKeluarSale = 0;
    let qtyKeluarNonSale = 0;
    let returCustomer = 0;
    let returSupplier = 0;
    for (const m of movements) {
      if (m.type === "in") {
        if (m.isReturn === true) continue; // retur ke atas dipisah
        if (!normal(m)) continue;
        qtyMasuk += m.quantity;
      } else {
        if (m.isReturn === true) {
          if (m.returnDirection === "supplier") returSupplier += m.quantity;
          continue;
        }
        if (!normal(m)) continue;
        if (m.outCategory === "sale") qtyKeluarSale += m.quantity;
        else qtyKeluarNonSale += m.quantity;
      }
    }
    for (const m of movements) {
      if (m.type === "in" && m.isReturn === true && m.returnDirection !== "supplier")
        returCustomer += m.quantity;
    }
    let qtyDefect = 0;
    for (const m of defectMovements) {
      if (m.type === "in") qtyDefect += m.quantity;
    }

    const sellThrough =
      qtyMasuk > 0 ? (qtyKeluarSale / qtyMasuk) * 100 : null;
    const defectPct = qtyMasuk > 0 ? (qtyDefect / qtyMasuk) * 100 : null;
    const returPct =
      qtyKeluarSale > 0 ? (returCustomer / qtyKeluarSale) * 100 : null;

    /* ---------- Omzet ERP (periode) ---------- */
    const fYmd = (ms: number) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);
    const d0 = fYmd(a.start);
    const d1 = fYmd(a.end);
    const erpBaris = ((await ctx.db
      .query("rnd_erpPenjualan")
      .withIndex("by_sumberBaris", (q: any) => q.gte("sumberBaris", 0))
      .collect()) as Doc<"rnd_erpPenjualan">[]).filter(
      (b) => b.dihitung && b.tanggal >= d0 && b.tanggal < d1 && (b.series ?? ekstrakSeries(b.kodeProduk)) === series,
    );
    const omzetErp = erpBaris.reduce((s, b) => s + (b.totalPenjualan ?? 0), 0);
    const qtyErp = erpBaris.reduce((s, b) => s + (b.qty ?? 0), 0);

    /* ---------- Kualitas konveksi ---------- */
    const suppliers = [...supplierQty.entries()].map(([nama, v]) => ({
      nama,
      qty: v.qty,
      persenOnTime: v.tePat > 0 ? (v.ontime / v.tePat) * 100 : null,
      leadTimeRata: v.tePat > 0 ? v.leadtime / v.tePat : null,
    }));
    const batasRasioRetur = proyek.targetHargaJual
      ? undefined
      : undefined; // nilai ikut param (dibaca di UI); server hanya data mentah

    return {
      proyek: {
        _id: String(proyek._id),
        nama: proyek.nama,
        series,
        targetHPP: proyek.targetHPP,
        targetHargaJual: proyek.targetHargaJual,
      },
      periode: { start: a.start, end: a.end, hari: Math.round((a.end - a.start) / DAY) },
      cost: {
        haveCosting: costing !== null,
        hppCosting,
        hargaJual: costing?.hargaJual ?? proyek.targetHargaJual,
        marginPersen:
          costing?.hargaJual && costing?.hargaJual > 0 && hppCosting !== null
            ? ((costing.hargaJual - hppCosting) / costing.hargaJual) * 100
            : null,
      },
      hppAktual: {
        perKode: hppAktualRows,
        rata: hppAktualSeries,
        stokOpen: totalQtyOpen,
      },
      selisihHpp: {
        persen: selisihHppPersen,
        dalamToleransi:
          selisihHppPersen !== null && Math.abs(selisihHppPersen) <= 5,
      },
      kuantitas: {
        qtyMasuk,
        qtyKeluarSale,
        qtyKeluarNonSale,
        returCustomer,
        returSupplier,
        qtyDefect,
      },
      kpi: {
        sellThrough,
        defectPct,
        returPct,
        rasioRetail: qtyErp > 0 ? qtyKeluarSale / qtyErp : null,
      },
      omzet: { q: qtyErp, total: Math.round(omzetErp) },
      hppAktualList: hppAktualRows,
      suppliers,
      kosongProduk: produkSeries.length === 0,
    };
}

/** Endpoint query performa produk untuk halaman Performa. */
export const performaProyek = query({
  args: { proyekId: v.id("rnd_proyek"), start: v.number(), end: v.number() },
  handler: async (ctx: Ctx, a) => {
    await aksesRnd(ctx);
    return await hitungPerforma(ctx, a);
  },
});
