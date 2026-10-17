import { localDateKey } from "./warehouse";

/**
 * Engine KPI dashboard Analitik — murni perhitungan (tanpa React/Convex).
 * Semua angka berbasis riwayat transaksi (ledger) dari getAnalyticsBundle,
 * bukan stok yang diinput manual. Pembagian nol aman (null / "tak terhingga").
 */

/* ----------------------------- Tipe input ----------------------------- */

export type AnalyticsParams = {
  periodeAnalisis: number;
  ambangSlowMoving: number;
  ambangDeadStock: number;
  safetyDays: number;
  ambangOverstockDays: number;
  biayaSimpanPct: number;
  biayaOrder: number;
  leadTimeDays: number;
  leadTimeMaxDays: number;
  reviewPeriodDays: number;
  slaJam: number;
  opnameRepeatCount: number;
};

export type BundleProduct = {
  _id: string;
  code: string;
  name: string;
  color: string;
  size: string;
  unit: string;
  defaultCost?: number;
  sellingPrice?: number;
};

export type BundleBatch = {
  _id: string;
  productId: string;
  quantity: number;
  initialQuantity: number;
  unitCost?: number;
  receivedAt: number;
  supplierId?: string;
  orderedAt?: number;
};

export type BundleMovement = {
  _id: string;
  productId: string;
  type: "in" | "out";
  quantity: number;
  unitCost?: number;
  totalHpp?: number;
  allocations?: Array<{ batchId: string; quantity: number }>;
  platform?: string;
  expedition?: string;
  outCategory?: string;
  isReturn?: boolean;
  returnReason?: string;
  toDefect?: boolean;
  reference?: string;
  orderAt?: number;
  batchId?: string;
  note?: string;
  movedAt: number;
  createdByName?: string;
  source?: string;
};

export type BundleOpname = {
  productId: string;
  systemQty: number;
  countedQty: number;
  countedAt: number;
  status: string;
};

export type BundleHistory = {
  inQty?: number;
  outQty?: number;
  lastOutAt?: number;
  firstInAt?: number;
  firstOutAt?: number;
};

export type AnalyticsBundle = {
  periods: { start: number; end: number; prevStart: number };
  products: BundleProduct[];
  batches: BundleBatch[];
  movements: BundleMovement[];
  prev: { inQty: number; outQty: number; outCount: number };
  history: Record<string, BundleHistory>;
  opnames: BundleOpname[];
  /** Daftar supplier (untuk nama pada D12). */
  suppliers?: Array<{ _id: string; name: string }>;
  /** Asal defect manual (product → qty masuk defect manual di periode). */
  defectManualQtyByProduct?: Record<string, number>;
};

/* --------------------------- Util kecil --------------------------- */

const DAY = 86_400_000;

/** Rasio aman: null kalau pembagi 0 (UI menampilkan "-"). */
function div(a: number, b: number): number | null {
  if (!Number.isFinite(b) || b === 0) return null;
  const r = a / b;
  return Number.isFinite(r) ? r : null;
}
function pct(a: number, b: number): number | null {
  const r = div(a, b);
  return r === null ? null : r * 100;
}
const round1 = (x: number | null): number | null =>
  x === null ? null : Math.round(x * 10) / 10;
const sum = (arr: number[]) => arr.reduce((s, x) => s + x, 0);

/** Kuartil ke-q (0..1) dari array angka (metode nearest-rank sederhana). */
function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[idx];
}

/* --------------------- Urutan size (khusus fashion) --------------------- */

const SIZE_ORDER = ["All Size", "Free Size", "S", "M", "L", "XL", "XXL", "XXXL", "4XL", "5XL"];
function sizeRank(s: string): number {
  const idx = SIZE_ORDER.indexOf(s);
  return idx === -1 ? 100 + s.length : idx;
}

/* ----------------------------- Per-SKU ----------------------------- */

export type VelocityClass = "fast" | "medium" | "slow" | "dead" | "new";
export type AbcClass = "A" | "B" | "C";
export type XyzClass = "X" | "Y" | "Z";

export type AgingBucket = {
  label: string;
  minDays: number;
  maxDays: number;
  qty: number;
  value: number;
};

export type SkuRow = {
  productId: string;
  code: string;
  name: string; // series
  color: string;
  size: string;
  stock: number;
  stockValue: number;
  avgHpp: number;
  inQty: number; // periode (non-retur)
  outQty: number; // periode (non-retur)
  returCustomerQty: number;
  returSupplierQty: number;
  netFlow: number;
  daysIdle: number | null; // sejak keluar terakhir (atau umur bila belum pernah)
  isNew: boolean; // belum pernah keluar & umur < ambang slow
  velocity: VelocityClass;
  dailyRateOut: number | null; // rata-rata keluar/hari
  maxDailyOut: number;
  outDays: number; // hari dengan transaksi keluar
  cv: number | null; // coeficient of variasi
  xyz: XyzClass | null;
  abc: AbcClass | null;
  outValue: number; // qty × harga jual
  grossMargin: number;
  // Replenishment
  daysOfStock: number | null; // null = tak terhingga (tidak pernah keluar)
  safetyStock: number;
  rop: number;
  suggestQty: number;
  eoq: number | null;
  overstock: boolean;
  stockoutRisk: boolean; // DOS < lead time
  // Performa persediaan
  stockStart: number;
  avgStock: number;
  turnover: number | null;
  turnoverAnnual: number | null;
  dio: number | null;
  sellThrough: number | null;
  stockToSales: number | null;
  stockoutDays: number;
  stockoutRate: number | null;
  fifoCompliance: number | null;
  // Aging per SKU
  aging: AgingBucket[];
  old90Pct: number | null; // % stok berumur > 90 hari
  oldestBatchAt: number | null;
  // Retur
  returRatio: number | null;
  // Opname terakhir SKU ini
  opnameAccuracy: number | null;
  opnameDiff: number | null;
};

export type FlowPoint = { key: string; label: string; inQty: number; outQty: number };

export type NotificationItem = {
  level: "danger" | "warn" | "info";
  type: string;
  message: string;
  productId?: string;
};

export type AnalyticsResult = {
  params: AnalyticsParams;
  periodDays: number;
  now: number;
  range: { start: number; end: number };
  cards: {
    totalStock: number;
    skuActive: number;
    stockValue: number;
    inToday: number;
    inWeek: number;
    inMonth: number;
    outToday: number;
    outWeek: number;
    outMonth: number;
    avgInPerDay: number;
    avgOutPerDay: number;
    avgOutPerWorkingDay: number | null;
    netFlow: number;
    deadSkuCount: number;
    deadQty: number;
    deadValue: number;
    deadValuePct: number | null;
    restockCount: number;
    emptyCount: number;
    stockAccuracySku: number | null; // rata-rata per SKU (%)
    stockAccuracyTotal: number | null; // total (%)
    returRatio: number | null; // %
    grossMargin: number;
    gmroiPct: number | null;
    avgMarginPct: number | null;
    carryingCost: number;
    fifoCompliance: number | null;
    prevGrowthPct: number | null; // pertumbuhan keluar vs periode lalu
    peakDay: { label: string; qty: number } | null;
    avgItemsPerOrder: number | null;
    uniqueOrders: number;
    avgHpp: number;
  };
  rows: SkuRow[];
  daily: FlowPoint[];
  weekly: FlowPoint[];
  monthly: FlowPoint[];
  topOut: SkuRow[]; // fast moving
  slowRows: SkuRow[];
  deadRows: SkuRow[];
  restockRows: SkuRow[];
  abcMatrix: Record<string, SkuRow[]>; // "AX".."CZ"
  retur: {
    byReason: Array<{ reason: string; qty: number; pct: number | null }>;
    bySku: Array<{ productId: string; label: string; qty: number; outQty: number; pct: number | null }>;
    bySeries: Array<{ name: string; qty: number; pct: number | null }>;
    byPlatform: Array<{ name: string; qty: number; pct: number | null }>;
    value: number;
  };
  opname: {
    latest: Array<{ productId: string; label: string; systemQty: number; countedQty: number; diff: number; accuracy: number | null; countedAt: number }>;
    repeatOffenders: Array<{ productId: string; label: string; diffs: number[] }>;
    shrinkageValue: number;
    shrinkagePct: number | null;
  };
  ops: {
    perHour: Array<{ hour: number; label: string; txns: number; qty: number }>;
    busiestHour: { hour: number; label: string; txns: number } | null;
    byPlatform: Array<{ name: string; qty: number; txns: number; pct: number | null }>;
    byExpedition: Array<{ name: string; qty: number; txns: number; pct: number | null }>;
    perUserPerDay: Array<{ name: string; txns: number; qty: number; days: number; perDay: number | null }>;
    txnsPerDay: number | null;
    txnsPerActiveHour: number | null;
    // D10: waktu pemrosesan & SLA (butuh tanggal order dari resi)
    processing: {
      measured: number; // jumlah pesanan berlabel tanggal order
      avgHours: number | null;
      maxHours: number | null;
      onTimePct: number | null; // ÷ SLA
      lateOrders: Array<{
        reference: string;
        platform: string;
        qty: number;
        hours: number;
        orderAt: number;
        movedAt: number;
      }>;
    };
    // D12: performa supplier (butuh tanggal order pada barang masuk)
    suppliers: Array<{
      supplierId: string;
      name: string;
      shipments: number;
      qtyReceived: number;
      avgLeadDays: number | null;
      maxLeadDays: number | null;
      onTimePct: number | null;
      rejectPct: number | null;
    }>;
    specNote: string; // catatan prihal data timestamp
  };
  fashion: {
    perSeries: Array<{
      name: string;
      soldQty: number;
      stockQty: number;
      sizes: Array<{ size: string; soldQty: number; soldPct: number | null; stockQty: number; stockPct: number | null }>;
      colors: Array<{ color: string; qty: number; pct: number | null }>;
      imbalance: Array<{ size: string; note: string }>;
    }>;
  };
  notifications: NotificationItem[];
};

/* ------------------------- Engine utama ------------------------- */

export function computeAnalytics(
  bundle: AnalyticsBundle,
  params: AnalyticsParams,
): AnalyticsResult {
  const now = Date.now();
  const { start, end, prevStart } = bundle.periods;
  const periodDays = Math.max(1, Math.round((end - start) / DAY));

  const products = bundle.products;
  const productById = new Map(products.map((p) => [p._id, p]));

  /* Index transaksi per produk */
  const batchesByProduct = new Map<string, BundleBatch[]>();
  for (const b of bundle.batches) {
    const arr = batchesByProduct.get(b.productId) ?? [];
    arr.push(b);
    batchesByProduct.set(b.productId, arr);
  }
  const movementsByProduct = new Map<string, BundleMovement[]>();
  for (const m of bundle.movements) {
    const arr = movementsByProduct.get(m.productId) ?? [];
    arr.push(m);
    movementsByProduct.set(m.productId, arr);
  }

  /* Bucket hari WIB untuk periode */
  const dayStarts: number[] = [];
  {
    const firstKey = localDateKey(start);
    let s = new Date(`${firstKey}T00:00:00+07:00`).getTime();
    while (s < end) {
      dayStarts.push(s);
      s += DAY;
    }
    if (dayStarts.length === 0) dayStarts.push(start);
  }
  const dayIndexOf = (ms: number): number => {
    const key = localDateKey(ms);
    return dayStarts.findIndex((s) => localDateKey(s) === key);
  };

  /* Bantu rentang "hari ini / minggu / bulan ini" (WIB) */
  const todayRange = (() => {
    const key = localDateKey(now);
    return { start: new Date(`${key}T00:00:00+07:00`).getTime(), end: now + 60_000 };
  })();
  const weekStart = (() => {
    const d = new Date(`${localDateKey(now)}T00:00:00+07:00`);
    const dow = (d.getDay() + 6) % 7; // Senin = 0
    return d.getTime() - dow * DAY;
  })();
  const monthStart = (() => {
    const key = localDateKey(now);
    const [y, m] = key.split("-").map(Number);
    return Date.UTC(y, m - 1, 1) - 7 * 3_600_000;
  })();

  /* ---------- Per-SKU dasar + series untuk ABC ---------- */
  type Row0 = {
    row: SkuRow;
    outRows: BundleMovement[];
    inRows: BundleMovement[];
    dailyOut: number[];
    dailyIn: number[];
    returnRows: BundleMovement[];
  };
  const rows0: Row0[] = products.map((p) => {
    const batchesAll = batchesByProduct.get(p._id) ?? [];
    const open = batchesAll.filter((b) => b.quantity > 0);
    const stock = sum(open.map((b) => b.quantity));
    const stockValue = sum(open.map((b) => b.quantity * (b.unitCost ?? p.defaultCost ?? 0)));
    const avgHpp = stock > 0 ? stockValue / stock : 0;

    const allMov = movementsByProduct.get(p._id) ?? [];
    const inRows = allMov.filter((m) => m.type === "in" && m.isReturn !== true && m.toDefect !== true);
    const outRows = allMov.filter((m) => m.type === "out" && m.isReturn !== true);
    const returnRows = allMov.filter((m) => m.isReturn === true);

    const inQty = sum(inRows.map((m) => m.quantity));
    const outQty = sum(outRows.map((m) => m.quantity));
    const returCustomerQty = sum(returnRows.filter((m) => m.type === "in").map((m) => m.quantity));
    const returSupplierQty = sum(returnRows.filter((m) => m.type === "out").map((m) => m.quantity));
    const returCustomerAll = returnRows.filter((m) => m.type === "in").length;
    void returCustomerAll;

    const dailyOut = dayStarts.map(() => 0);
    const dailyIn = dayStarts.map(() => 0);
    for (const m of outRows) {
      const i = dayIndexOf(m.movedAt);
      if (i >= 0) dailyOut[i] += m.quantity;
    }
    for (const m of inRows) {
      const i = dayIndexOf(m.movedAt);
      if (i >= 0) dailyIn[i] += m.quantity;
    }

    const hist = bundle.history[p._id] ?? {};
    const lastOutAt = hist.lastOutAt;
    const firstInAt =
      hist.firstInAt ?? Math.min(...batchesAll.map((b) => b.receivedAt), Infinity);
    let daysIdle: number | null = null;
    if (lastOutAt !== undefined) {
      daysIdle = Math.floor((now - lastOutAt) / DAY);
    } else if (Number.isFinite(firstInAt)) {
      daysIdle = Math.floor((now - firstInAt) / DAY);
    }
    const isNew = lastOutAt === undefined && firstInAt !== undefined && (now - firstInAt) / DAY < params.ambangSlowMoving;

    /* Rekonstruksi stok harian (untuk stockout rate & rata-rata stok) */
    const stockStart = stock - inQty + outQty;
    let running = stockStart;
    let stockoutDays = 0;
    // Susun event harian: in mengisi, out mengurangi (opname ikut di in/out).
    const events = dayStarts.map((_, i) => ({
      inQ: dailyIn[i],
      outQ: dailyOut[i],
    }));
    for (const ev of events) {
      running += ev.inQ - ev.outQ;
      if (running <= 0) stockoutDays += 1;
    }

    /* FIFO kepatuhan: replay keluar vs batch tertua yang masih terbuka */
    const batchMap = new Map<string, { receivedAt: number; qty: number }>();
    for (const b of batchesAll) {
      batchMap.set(b._id, { receivedAt: b.receivedAt, qty: b.quantity });
    }
    // Tambahkan kembali qty yang habis karena out dlm periode.
    const sortedAll = [...outRows, ...returnRows.filter((m) => m.type === "out")].sort(
      (a, b) => a.movedAt - b.movedAt,
    );
    for (const m of sortedAll) {
      for (const a of m.allocations ?? []) {
        const b = batchMap.get(a.batchId);
        if (b) b.qty += a.quantity; // kembalikan sisa awal periode
      }
      // In period yang menambah batch juga dihitung bila batch dibuat dlm periode
    }
    // Batch yang dibuat dalam periode: hapus tambal-balik di atas untuk batch
    // dengan receivedAt >= start (batch baru belom ada di awal periode).
    for (const m of sortedAll) {
      for (const a of m.allocations ?? []) {
        const b = batchMap.get(a.batchId);
        if (b && b.receivedAt >= start) b.qty = Math.max(0, b.qty - a.quantity);
      }
    }
    for (const m of inRows) {
      if (m.batchId) {
        const b = batchMap.get(m.batchId);
        if (b && b.receivedAt >= start) b.qty += m.quantity;
      }
    }
    let fifoOk = 0;
    let fifoTotal = 0;
    for (const m of sortedAll) {
      const allocs = m.allocations ?? [];
      if (allocs.length === 0) continue;
      // Daripada menebak kondisi tepat saat out, pakai aturan: qty yang diambil
      // dari batch dengan receivedAt paling tua di antara batch yang dikeluarkan
      // waktu itu dianggap patuh FIFO.
      const dates = allocs.map((a) => batchMap.get(a.batchId)?.receivedAt).filter(
        (x): x is number => x !== undefined,
      );
      const oldest = Math.min(...dates);
      for (const a of allocs) {
        const b = batchMap.get(a.batchId);
        if (!b) continue;
        fifoTotal += a.quantity;
        if (b.receivedAt === oldest) fifoOk += a.quantity;
      }
    }

    const totalStockAll = sum(batchesAll.map((b) => b.quantity));
    const aging: AgingBucket[] = [
      { label: "0–30 hr", minDays: 0, maxDays: 30, qty: 0, value: 0 },
      { label: "31–60 hr", minDays: 31, maxDays: 60, qty: 0, value: 0 },
      { label: "61–90 hr", minDays: 61, maxDays: 90, qty: 0, value: 0 },
      { label: ">90 hr", minDays: 91, maxDays: Infinity, qty: 0, value: 0 },
    ];
    let old90Qty = 0;
    let oldestBatchAt: number | null = null;
    for (const b of open) {
      const age = Math.floor((now - b.receivedAt) / DAY);
      if (oldestBatchAt === null || b.receivedAt < oldestBatchAt) oldestBatchAt = b.receivedAt;
      const val = b.quantity * (b.unitCost ?? p.defaultCost ?? 0);
      const bucket =
        aging.find((x) => age >= x.minDays && age <= Math.min(x.maxDays, Number.isFinite(x.maxDays) ? x.maxDays : 1e12));
      if (bucket) {
        bucket.qty += b.quantity;
        bucket.value += val;
      }
      if (age > 90) old90Qty += b.quantity;
    }
    void totalStockAll;

    const dailyRateOut = div(outQty, periodDays);
    const meanDaily = div(sum(dailyOut), periodDays);
    const variance = meanDaily === null
      ? null
      : sum(dailyOut.map((x) => (x - meanDaily) ** 2)) / periodDays;
    const stdDaily = variance === null ? null : Math.sqrt(variance);
    const cv = meanDaily !== null && meanDaily > 0 && stdDaily !== null ? stdDaily / meanDaily : null;

    // Out days = hari dengan transaksi keluar
    const outDays = dailyOut.filter((q) => q > 0).length;

    const xyz: XyzClass | null = outQty > 0 && cv !== null ? (cv < 0.5 ? "X" : cv <= 1 ? "Y" : "Z") : null;

    const outValue = sum(outRows.map((m) => m.quantity * (productById.get(m.productId)?.sellingPrice ?? 0)));
    const grossMargin = sum(
      outRows.map((m) => {
        const price = productById.get(m.productId)?.sellingPrice ?? 0;
        const cost =
          m.totalHpp !== undefined && m.totalHpp !== null
            ? m.totalHpp
            : m.quantity * (m.unitCost ?? productById.get(m.productId)?.defaultCost ?? 0);
        return m.quantity * price - cost;
      }),
    );

    const avgDaily = meanDaily ?? 0;
    const hasEnoughData = outDays >= 8;
    const maxDailyOut = Math.max(...dailyOut);
    const safetyStock = Math.max(
      0,
      hasEnoughData
        ? maxDailyOut * params.leadTimeMaxDays - avgDaily * params.leadTimeDays
        : avgDaily * params.safetyDays,
    );
    const rop = avgDaily * params.leadTimeDays + safetyStock;
    const daysOfStock = outQty > 0 && avgDaily > 0 ? div(stock, avgDaily) : null;
    const suggestQty = Math.max(
      0,
      Math.round(
        avgDaily * (params.leadTimeDays + params.reviewPeriodDays) + safetyStock - stock,
      ),
    );
    const D = avgDaily * 365; // kebutuhan tahunan
    const Hcost = avgHpp * (params.biayaSimpanPct / 100);
    const eoq =
      params.biayaOrder > 0 && Hcost > 0 ? Math.round(Math.sqrt((2 * D * params.biayaOrder) / Hcost)) : null;

    const overstock = daysOfStock !== null && daysOfStock > params.ambangOverstockDays;
    const stockoutRisk = daysOfStock !== null && daysOfStock < params.leadTimeDays && stock > 0;
    const fifoCompliance = fifoTotal > 0 ? round1(pct(fifoOk, fifoTotal)) : null;

    const avgStock = (stockStart + stock) / 2;
    const turnover = div(outQty, avgStock);
    const turnoverAnnual = turnover === null ? null : turnover * (365 / periodDays);
    const dio = turnover === null || turnover <= 0 ? null : periodDays / turnover;
    const sellThrough = pct(outQty, outQty + stock);
    const stockToSales = div(stock, outQty);

    /* Opname terakhir SKU ini */
    const skuOpnames = bundle.opnames.filter((o) => o.productId === p._id);
    const latestOp = skuOpnames[0];
    const opnameAcc =
      latestOp && latestOp.systemQty > 0
        ? Math.max(0, 1 - Math.abs(latestOp.countedQty - latestOp.systemQty) / latestOp.systemQty) * 100
        : null;

    const row: SkuRow = {
      productId: p._id,
      code: p.code,
      name: p.name,
      color: p.color,
      size: p.size,
      stock,
      stockValue,
      avgHpp,
      inQty,
      outQty,
      returCustomerQty,
      returSupplierQty,
      netFlow: inQty - outQty,
      daysIdle,
      isNew,
      velocity: "medium",
      dailyRateOut,
      maxDailyOut,
      outDays,
      cv: cv === null ? null : Math.round(cv * 100) / 100,
      xyz,
      abc: null,
      outValue,
      grossMargin,
      daysOfStock: daysOfStock === null ? null : Math.round(daysOfStock * 10) / 10,
      safetyStock: Math.round(safetyStock),
      rop: Math.round(rop),
      suggestQty,
      eoq,
      overstock,
      stockoutRisk,
      stockStart,
      avgStock,
      turnover: round1(turnover),
      turnoverAnnual: round1(turnoverAnnual),
      dio: dio === null ? null : Math.round(dio),
      sellThrough: sellThrough === null ? null : Math.round(sellThrough * 10) / 10,
      stockToSales: stockToSales === null ? null : Math.round(stockToSales * 100) / 100,
      stockoutDays,
      stockoutRate: round1(pct(stockoutDays, periodDays)),
      fifoCompliance,
      aging,
      old90Pct: round1(pct(old90Qty, stock)),
      oldestBatchAt,
      returRatio: outQty + returCustomerQty > 0 ? round1(pct(returCustomerQty, outQty + returCustomerQty)) : null,
      opnameAccuracy: opnameAcc === null ? null : Math.round(opnameAcc * 10) / 10,
      opnameDiff: latestOp ? latestOp.countedQty - latestOp.systemQty : null,
    };

    return {
      row,
      outRows,
      inRows,
      dailyOut,
      dailyIn,
      returnRows,
    };
  });

  /* ---------- Kuartil velocity (fast/medium berdasarkan rata-rata keluar) ---------- */
  const movers = rows0
    .map((r) => r.row)
    .filter((r) => r.outQty > 0 && r.dailyRateOut !== null);
  const rates = movers.map((r) => r.dailyRateOut as number).sort((a, b) => a - b);
  const q1 = quantile(rates, 0.25);
  const q3 = quantile(rates, 0.75);
  for (const { row } of rows0) {
    if (row.outQty > 0) {
      row.velocity = row.dailyRateOut !== null && row.dailyRateOut >= q3 ? "fast" : row.dailyRateOut !== null && row.dailyRateOut <= q1 ? "slow" : "medium";
    } else if (row.isNew) {
      row.velocity = "new";
    } else {
      // Belum pernah keluar dalam periode ini: klasifikasi dari days idle.
      const idle = row.daysIdle ?? Infinity;
      row.velocity =
        idle >= params.ambangDeadStock
          ? "dead"
          : idle >= params.ambangSlowMoving
            ? "slow"
            : row.daysIdle !== null
              ? "medium"
              : "new";
    }
  }
  // SKU yang keluar tapi sudah lama tidak keluar lagi → slow
  for (const { row } of rows0) {
    const idle = row.daysIdle;
    if (
      idle !== null &&
      idle >= params.ambangSlowMoving &&
      idle < params.ambangDeadStock &&
      row.velocity !== "dead"
    ) {
      row.velocity = "slow";
    }
  }

  /* ---------- Klasifikasi ABC ---------- */
  const sortedByOutValue = [...rows0.map((r) => r.row)]
    .filter((r) => r.outQty > 0)
    .sort((a, b) => b.outValue - a.outValue);
  const totalOutValue = sum(sortedByOutValue.map((r) => r.outValue));
  {
    let cum = 0;
    for (const r of sortedByOutValue) {
      const share = totalOutValue > 0 ? cum / totalOutValue : 0;
      cum += r.outValue;
      r.abc = share < 0.8 ? "A" : share < 0.95 ? "B" : "C";
    }
  }

  const rows = rows0.map((r) => r.row);

  /* ---------- Kartu ringkasan (C) ---------- */
  const inRangeSum = (rowsL: BundleMovement[], type: "in" | "out", a: number, b: number, includeReturns: boolean) =>
    sum(
      rowsL
        .filter(
          (m) =>
            m.type === type &&
            m.toDefect !== true &&
            (includeReturns || m.isReturn !== true) &&
            m.movedAt >= a &&
            m.movedAt < b,
        )
        .map((m) => m.quantity),
    );
  const allPeriodMovements = bundle.movements;
  const inToday = inRangeSum(allPeriodMovements, "in", todayRange.start, todayRange.end, false);
  const outToday = inRangeSum(allPeriodMovements, "out", todayRange.start, todayRange.end, false);
  const inWeek = inRangeSum(allPeriodMovements, "in", weekStart, now + 60_000, false);
  const outWeek = inRangeSum(allPeriodMovements, "out", weekStart, now + 60_000, false);
  const inMonth = inRangeSum(allPeriodMovements, "in", monthStart, now + 60_000, false);
  const outMonth = inRangeSum(allPeriodMovements, "out", monthStart, now + 60_000, false);

  const totalStock = sum(rows.map((r) => r.stock));
  const stockValue = sum(rows.map((r) => r.stockValue));
  const deadRows = rows.filter((r) => r.velocity === "dead" && r.stock > 0);
  const deadQty = sum(deadRows.map((r) => r.stock));
  const deadValue = sum(deadRows.map((r) => r.stockValue));
  const restockRows = rows.filter((r) => r.stock <= r.rop && r.rop > 0);
  const emptyRows = rows.filter((r) => r.stock === 0);

  /* Akurasi stok (opname terakhir per SKU) */
  const latestPerProduct = new Map<string, BundleOpname>();
  for (const o of bundle.opnames) {
    if (!latestPerProduct.has(o.productId)) latestPerProduct.set(o.productId, o);
  }
  const accRows = Array.from(latestPerProduct.values());
  const accSku =
    accRows.length > 0
      ? sum(
          accRows.map((o) =>
            o.systemQty > 0
              ? Math.max(0, 1 - Math.abs(o.countedQty - o.systemQty) / o.systemQty)
              : o.countedQty === o.systemQty
                ? 1
                : 0,
          ),
        ) / accRows.length
      : null;
  const totalSystem = sum(accRows.map((o) => o.systemQty));
  const totalDiff = sum(accRows.map((o) => Math.abs(o.countedQty - o.systemQty)));
  const accTotal = totalSystem > 0 ? (1 - totalDiff / totalSystem) * 100 : null;

  /* Retur total */
  const returCustomerTotal = sum(rows.map((r) => r.returCustomerQty));
  const outTotal = sum(rows.map((r) => r.outQty));

  /* Margin & biaya penyimpanan */
  const grossMargin = sum(rows.map((r) => r.grossMargin));

  /* ---------- Flow harian / mingguan / bulanan ---------- */
  const daily: FlowPoint[] = dayStarts.map((s, i) => ({
    key: localDateKey(s),
    label: new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short" }).format(s),
    inQty: sum(rows0.map((r) => r.dailyIn[i])),
    outQty: sum(rows0.map((r) => r.dailyOut[i])),
  }));
  const weekly: FlowPoint[] = [];
  const monthly: FlowPoint[] = [];
  {
    const weekMap = new Map<string, FlowPoint>();
    const monthMap = new Map<string, FlowPoint>();
    for (const d of daily) {
      // Minggu ISO: label "W##" per Senin setempat (apak/#). Cukup grup 7-hari berjalan.
      const [y, m, dd] = d.key.split("-").map(Number);
      const dt = new Date(Date.UTC(y, m - 1, dd));
      const monday = new Date(dt);
      monday.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
      const wk = localDateKey(monday.getTime() + 7 * 3_600_000);
      let w = weekMap.get(wk);
      if (!w) {
        w = { key: wk, label: `S-${wk.slice(8)}`, inQty: 0, outQty: 0 };
        weekMap.set(wk, w);
      }
      w.inQty += d.inQty;
      w.outQty += d.outQty;

      const mk = d.key.slice(0, 7);
      let mm = monthMap.get(mk);
      if (!mm) {
        mm = { key: mk, label: new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", month: "short", year: "2-digit" }).format(new Date(d.key + "T00:00:00+07:00")), inQty: 0, outQty: 0 };
        monthMap.set(mk, mm);
      }
      mm.inQty += d.inQty;
      mm.outQty += d.outQty;
    }
    weekly.push(...Array.from(weekMap.values()));
    monthly.push(...Array.from(monthMap.values()));
  }

  /* Hari puncak keluar */
  const peakDay =
    daily.length > 0
      ? daily.reduce(
          (best, d) =>
            d.outQty > (best?.qty ?? 0) ? { label: d.label, qty: d.outQty } : best,
          { label: "", qty: 0 } as { label: string; qty: number } | null,
        )
      : null;

  /* Rata-rata item per pesanan: no_pesanan unik */
  const outRowsAll = allPeriodMovements.filter(
    (m) => m.type === "out" && m.isReturn !== true && m.toDefect !== true,
  );
  const uniqueRefs = new Set(outRowsAll.map((m) => (m.reference ?? "").trim()).filter(Boolean));
  const orderCount = uniqueRefs.size > 0 ? uniqueRefs.size : outRowsAll.length;
  const avgItemsPerOrder = div(outTotal, orderCount);

  const prevGrowthPct =
    bundle.prev.outQty > 0 ? round1(((outTotal - bundle.prev.outQty) / bundle.prev.outQty) * 100) : bundle.prev.outQty === 0 && outTotal > 0 ? 100 : null;

  /* Rata-rata keluar per hari kerja (hari dengan transaksi keluar) */
  const daysWithOut = daily.filter((d) => d.outQty > 0).length;
  const avgOutPerWorkingDay = round1(div(outTotal, daysWithOut));

  /* ---------- Retur ---------- */
  const reasonMap = new Map<string, number>();
  for (const m of allPeriodMovements.filter((m) => m.isReturn === true && m.type === "in" && m.returnReason)) {
    const key = (m.returnReason ?? "").trim() || "(tanpa alasan)";
    reasonMap.set(key, (reasonMap.get(key) ?? 0) + m.quantity);
  }
  const returByReason = Array.from(reasonMap.entries())
    .map(([reason, qty]) => ({ reason, qty, pct: round1(pct(qty, returCustomerTotal)) }))
    .sort((a, b) => b.qty - a.qty);

  const seriesMap = new Map<string, number>();
  const platMap = new Map<string, number>();
  for (const m of allPeriodMovements.filter((m) => m.isReturn === true && m.type === "in")) {
    const p = productById.get(m.productId);
    const sname = p?.name ?? "(dihapus)";
    seriesMap.set(sname, (seriesMap.get(sname) ?? 0) + m.quantity);
    const plat = (m.reference ?? "").trim();
    if (plat) platMap.set(plat, (platMap.get(plat) ?? 0) + m.quantity);
  }
  const returValue = sum(
    allPeriodMovements
      .filter((m) => m.isReturn === true && m.type === "in")
      .map((m) => m.quantity * (productById.get(m.productId)?.defaultCost ?? 0)),
  );

  /* ---------- Opname detail ---------- */
  const shrinkageRows = accRows.filter((o) => o.countedQty - o.systemQty < 0);
  const shrinkageValue = sum(
    shrinkageRows.map((o) => Math.abs(o.countedQty - o.systemQty) * (productById.get(o.productId)?.defaultCost ?? 0)),
  );
  const opnameLatest = accRows
    .map((o) => {
      const p = productById.get(o.productId);
      return {
        productId: o.productId,
        label: p ? [p.name, p.color !== "-" ? p.color : "", p.size !== "-" ? p.size : ""].filter(Boolean).join(" · ") : "(dihapus)",
        systemQty: o.systemQty,
        countedQty: o.countedQty,
        diff: o.countedQty - o.systemQty,
        accuracy:
          o.systemQty > 0
            ? Math.round(Math.max(0, 1 - Math.abs(o.countedQty - o.systemQty) / o.systemQty) * 1000) / 10
            : null,
        countedAt: o.countedAt,
      };
    })
    .sort((a, b) => b.countedAt - a.countedAt)
    .slice(0, 50);

  /* SKU dengan selisih berulang (≥3 opname terakhir ada selisih) */
  const diffHistory = new Map<string, number[]>();
  for (const o of bundle.opnames.slice(0, 200)) {
    const arr = diffHistory.get(o.productId) ?? [];
    arr.push(o.countedQty - o.systemQty);
    diffHistory.set(o.productId, arr);
  }
  const repeatCount = Math.max(1, Math.floor(params.opnameRepeatCount || 3));
  const repeatOffenders = Array.from(diffHistory.entries())
    .filter(
      ([_, diffs]) =>
        diffs.slice(0, repeatCount).filter((d) => d !== 0).length >= repeatCount,
    )
    .map(([pid, diffs]) => {
      const p = productById.get(pid);
      return {
        productId: pid,
        label: p
          ? [p.name, p.color !== "-" ? p.color : "", p.size !== "-" ? p.size : ""]
              .filter(Boolean)
              .join(" · ")
          : "(dihapus)",
        diffs: diffs.slice(0, repeatCount),
      };
    });

  /* ---------- Operasional gudang (D10) ---------- */
  const perHour = new Map<number, { txns: number; qty: number }>();
  const platAgg = new Map<string, { qty: number; txns: number }>();
  const expAgg = new Map<string, { qty: number; txns: number }>();
  const userAgg = new Map<string, { txns: number; qty: number; days: Set<string> }>();
  for (const m of outRowsAll) {
    const hour = Number(
      new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", hour12: false }).format(m.movedAt),
    );
    const h = perHour.get(hour) ?? { txns: 0, qty: 0 };
    h.txns += 1;
    h.qty += m.quantity;
    perHour.set(hour, h);
    const p = productById.get(m.productId);
    const plat = m.platform?.trim() || "(tanpa platform)";
    const p2 = platAgg.get(plat) ?? { qty: 0, txns: 0 };
    p2.qty += m.quantity;
    p2.txns += 1;
    platAgg.set(plat, p2);
    const exp = m.expedition?.trim() || "(tanpa ekspedisi)";
    const e2 = expAgg.get(exp) ?? { qty: 0, txns: 0 };
    e2.qty += m.quantity;
    e2.txns += 1;
    expAgg.set(exp, e2);
    const uname = m.createdByName?.trim() || "(tanpa nama)";
    const u = userAgg.get(uname) ?? { txns: 0, qty: 0, days: new Set<string>() };
    u.txns += 1;
    u.qty += m.quantity;
    u.days.add(localDateKey(m.movedAt));
    userAgg.set(uname, u);
  }
  const busiest = Array.from(perHour.entries()).sort((a, b) => b[1].txns - a[1].txns)[0];
  const activeHours = perHour.size;
  const txnTotal = outRowsAll.length;

  /* ---------- D10: waktu pemrosesan & SLA (dari tanggal order) ---------- */
  const slaJam = params.slaJam;
  const procHours: number[] = [];
  const lateOrders: Array<{
    reference: string;
    platform: string;
    qty: number;
    hours: number;
    orderAt: number;
    movedAt: number;
  }> = [];
  const SANE_WINDOW_MS = 21 * DAY; // toleransi resi terlambat dipindai
  for (const m of outRowsAll) {
    if (m.orderAt === undefined || !Number.isFinite(m.orderAt)) continue;
    const diff = m.movedAt - m.orderAt;
    if (diff < 0 || diff > SANE_WINDOW_MS) continue; // data waktu tidak masuk akal
    const h = diff / 3_600_000;
    procHours.push(h);
    if (h > slaJam) {
      lateOrders.push({
        reference: m.reference?.trim() || "(tanpa resi)",
        platform: m.platform?.trim() || "(tanpa platform)",
        qty: m.quantity,
        hours: Math.round(h * 10) / 10,
        orderAt: m.orderAt,
        movedAt: m.movedAt,
      });
    }
  }
  const measured = procHours.length;
  const avgProcHours = measured > 0 ? sum(procHours) / measured : null;
  const maxProcHours = measured > 0 ? Math.max(...procHours) : null;
  const onTimePct = measured > 0
    ? round1(pct(procHours.filter((h) => h <= slaJam).length, measured))
    : null;
  lateOrders.sort((a, b) => b.hours - a.hours);

  /* ---------- D12: performa supplier ---------- */
  const supplierName = new Map<string, string>();
  for (const s of bundle.suppliers ?? []) supplierName.set(s._id, s.name);
  const supplierAgg = new Map<
    string,
    { shipments: number; qty: number; leadDays: number[]; products: Set<string> }
  >();
  for (const b of bundle.batches) {
    if (!b.supplierId || b.orderedAt === undefined) continue;
    const lead = Math.floor((b.receivedAt - b.orderedAt) / DAY);
    if (lead < 0) continue; // tanggal order dibalik — lewati
    let a = supplierAgg.get(b.supplierId);
    if (!a) {
      a = { shipments: 0, qty: 0, leadDays: [], products: new Set() };
      supplierAgg.set(b.supplierId, a);
    }
    a.shipments += 1;
    a.qty += b.initialQuantity;
    a.leadDays.push(lead);
    a.products.add(b.productId);
  }
  const defectManual = bundle.defectManualQtyByProduct ?? {};
  const supplierRows = Array.from(supplierAgg.entries())
    .map(([sid, a]) => {
      const avgLead = sum(a.leadDays) / a.leadDays.length;
      const onTime = pct(
        a.leadDays.filter((d) => d <= params.leadTimeDays).length,
        a.leadDays.length,
      );
      // Reject% (aproksimasi): qty defect masuk manual pada periode ini atas
      // produk yang dikirim supplier itu ÷ total qty diterima supplier itu.
      let denom = 0;
      let reject = 0;
      for (const pid of a.products) {
        denom += defectManual[pid] ?? 0;
      }
      reject = denom;
      const rejectPct = a.qty > 0 && reject > 0 ? round1((reject / a.qty) * 100) : null;
      return {
        supplierId: sid,
        name: supplierName.get(sid) || "(supplier dihapus)",
        shipments: a.shipments,
        qtyReceived: a.qty,
        avgLeadDays: Math.round(avgLead * 10) / 10,
        maxLeadDays: Math.max(...a.leadDays),
        onTimePct:
          onTime === null ? null : Math.round(onTime * 10) / 10,
        rejectPct,
      };
    })
    .sort((a, b) => b.qtyReceived - a.qtyReceived);

  /* ---------- Fashion (D11): size curve per series + ketidakseimbangan ---------- */
  const seriesAgg = new Map<
    string,
    {
      soldQty: number;
      stockQty: number;
      sizes: Map<string, { soldQty: number; stockQty: number }>;
      colors: Map<string, number>;
    }
  >();
  const seriesOf = (name: string) => {
    let s = seriesAgg.get(name);
    if (!s) {
      s = { soldQty: 0, stockQty: 0, sizes: new Map(), colors: new Map() };
      seriesAgg.set(name, s);
    }
    return s;
  };
  for (const p of products) {
    const s = seriesOf(p.name);
    s.stockQty += rows.find((r) => r.productId === p._id)?.stock ?? 0;
  }
  for (const m of outRowsAll) {
    const p = productById.get(m.productId);
    if (!p) continue;
    const s = seriesOf(p.name);
    s.soldQty += m.quantity;
    const sizeKey = p.size?.trim() || "All Size";
    const sz = s.sizes.get(sizeKey) ?? { soldQty: 0, stockQty: 0 };
    sz.soldQty += m.quantity;
    s.sizes.set(sizeKey, sz);
    const colorKey = p.color?.trim() || "(tanpa warna)";
    s.colors.set(colorKey, (s.colors.get(colorKey) ?? 0) + m.quantity);
  }
  // stok per size juga diisi:
  for (const r of rows) {
    const p = productById.get(r.productId);
    if (!p) continue;
    const s = seriesAgg.get(p.name);
    if (!s) continue;
    const sizeKey = p.size?.trim() || "All Size";
    const sz = s.sizes.get(sizeKey) ?? { soldQty: 0, stockQty: 0 };
    sz.stockQty += r.stock;
    s.sizes.set(sizeKey, sz);
  }
  const fashion = {
    perSeries: Array.from(seriesAgg.entries())
      .map(([name, s]) => {
        const totalSold = s.soldQty;
        const totalStock = s.stockQty;
        const sizes = Array.from(s.sizes.entries())
          .map(([size, v]) => ({
            size,
            soldQty: v.soldQty,
            soldPct: round1(pct(v.soldQty, totalSold)),
            stockQty: v.stockQty,
            stockPct: round1(pct(v.stockQty, totalStock)),
          }))
          .sort((a, b) => sizeRank(a.size) - sizeRank(b.size) || a.size.localeCompare(b.size));
        const imbalance = sizes
          .filter((sz) => sz.stockQty > 0 && (sz.soldPct ?? 0) < 5 && (sz.stockPct ?? 0) >= 20)
          .map((sz) => ({
            size: sz.size,
            note: `stok ${sz.stockQty} pcs tapi baru terjual ${(sz.soldPct ?? 0)}% dari total seri`,
          }));
        const colors = Array.from(s.colors.entries())
          .map(([color, qty]) => ({ color, qty, pct: round1(pct(qty, totalSold)) }))
          .sort((a, b) => b.qty - a.qty)
          .slice(0, 12);
        return { name, soldQty: totalSold, stockQty: totalStock, sizes, colors, imbalance };
      })
      .sort((a, b) => b.soldQty - a.soldQty),
  };

  /* ---------- Rata-rata nilai persediaan & GMROI ---------- */
  const startValue = sum(rows.map((r) => r.stockStart * r.avgHpp));
  const avgInvValue = (startValue + stockValue) / 2;
  const gmroiPct = avgInvValue > 0 ? round1((grossMargin / avgInvValue) * 100) : null;
  const carryingCost = avgInvValue * (params.biayaSimpanPct / 100) * (periodDays / 365);
  const totalSelling = sum(rows.map((r) => r.outValue));
  const totalCostOfGoods = sum(
    outRowsAll.map((m) =>
      m.totalHpp !== undefined && m.totalHpp !== null
        ? m.totalHpp
        : m.quantity * (m.unitCost ?? productById.get(m.productId)?.defaultCost ?? 0),
    ),
  );
  const avgMarginPct =
    totalSelling > 0 ? round1(((totalSelling - totalCostOfGoods) / totalSelling) * 100) : null;

  /* ---------- Notifikasi (F) ---------- */
  const notifications: NotificationItem[] = [];
  for (const r of rows) {
    const label = [r.name, r.color !== "-" ? r.color : "", r.size !== "-" ? r.size : ""].filter(Boolean).join(" · ");
    if (r.stock === 0 && r.outQty > 0 && r.daysIdle !== null && r.daysIdle < params.ambangDeadStock) {
      notifications.push({
        level: "danger",
        type: "stok habis",
        message: `${label}: stok habis${r.daysOfStock !== null ? "" : ""} — perlu restock segera.`,
        productId: r.productId,
      });
    }
    if (r.stock > 0 && r.stock <= r.rop && r.rop > 0) {
      notifications.push({
        level: "warn",
        type: "perlu restock",
        message: `${label}: stok ${r.stock} pcs ≤ ROP ${r.rop} — saran order ${r.suggestQty} pcs.`,
        productId: r.productId,
      });
    }
    if (r.daysIdle !== null && r.daysIdle >= params.ambangSlowMoving && r.daysIdle < params.ambangDeadStock && r.stock > 0) {
      notifications.push({
        level: "info",
        type: "mendekati dead stock",
        message: `${label}: tidak bergerak ${r.daysIdle} hari (ambang slow ${params.ambangSlowMoving} hr).`,
        productId: r.productId,
      });
    }
    if (r.velocity === "dead" && r.stock > 0) {
      notifications.push({
        level: "danger",
        type: "dead stock",
        message: `${label}: dead stock — ${r.stock} pcs (${Math.round(r.stockValue).toLocaleString("id-ID")}) tidak bergerak ≥ ${params.ambangDeadStock} hari.`,
        productId: r.productId,
      });
    }
    if (r.overstock) {
      notifications.push({
        level: "info",
        type: "overstock",
        message: `${label}: days of stock ${r.daysOfStock as number} hari > ${params.ambangOverstockDays} hari.`,
        productId: r.productId,
      });
    }
  }
  for (const item of repeatOffenders) {
    notifications.push({
      level: "warn",
      type: "selisih opname berulang",
      message: `${item.label}: ${repeatCount} opname terakhir selalu selisih (${item.diffs.map((d) => (d > 0 ? `+${d}` : d)).join(", ")}).`,
      productId: item.productId,
    });
  }
  // Pesanan lolos SLA (bila tanggal order terekam dari resi).
  for (const o of lateOrders.slice(0, 5)) {
    notifications.push({
      level: "warn",
      type: "melewati SLA",
      message: `Resi ${o.reference} (${o.platform}): scan ${o.hours > 24 ? Math.round(o.hours / 24) + " hari" : o.hours + " jam"} setelah order — melewati SLA ${slaJam} jam.`,
    });
  }
  const bigDiffRows = opnameLatest.filter((o) => {
    const threshold = Math.max(3, Math.ceil(o.systemQty * 0.1));
    return Math.abs(o.diff) >= threshold;
  });
  for (const o of bigDiffRows.slice(0, 10)) {
    notifications.push({
      level: "warn",
      type: "selisih opname besar",
      message: `${o.label}: selisih ${o.diff > 0 ? "+" : ""}${o.diff} pcs (sistem ${o.systemQty} vs fisik ${o.countedQty}).`,
    });
  }
  // Pesanan melewati SLA: butuh tanggal order — data belum tersedia, tampil
  // sebagai catatan (lihat ops.specNote).

  return {
    params,
    periodDays,
    now,
    range: { start, end },
    cards: {
      totalStock,
      skuActive: rows.length,
      stockValue: Math.round(stockValue),
      inToday,
      inWeek,
      inMonth,
      outToday,
      outWeek,
      outMonth,
      avgInPerDay: round1(div(sum(rows.map((r) => r.inQty)), periodDays)) ?? 0,
      avgOutPerDay: round1(div(outTotal, periodDays)) ?? 0,
      avgOutPerWorkingDay,
      netFlow: sum(rows.map((r) => r.inQty)) - outTotal,
      deadSkuCount: deadRows.length,
      deadQty,
      deadValue: Math.round(deadValue),
      deadValuePct: round1(pct(deadValue, stockValue)),
      restockCount: restockRows.length,
      emptyCount: emptyRows.length,
      stockAccuracySku: accSku === null ? null : Math.round(accSku * 1000) / 10,
      stockAccuracyTotal: accTotal === null ? null : Math.round(accTotal * 10) / 10,
      returRatio: outTotal + returCustomerTotal > 0 ? round1(pct(returCustomerTotal, outTotal + returCustomerTotal)) : null,
      grossMargin: Math.round(grossMargin),
      gmroiPct,
      avgMarginPct,
      carryingCost: Math.round(carryingCost),
      fifoCompliance: allRowsFifo(rows),
      prevGrowthPct,
      peakDay,
      avgItemsPerOrder: avgItemsPerOrder === null ? null : Math.round(avgItemsPerOrder * 10) / 10,
      uniqueOrders: uniqueRefs.size,
      avgHpp: totalStock > 0 ? Math.round(stockValue / totalStock) : 0,
    },
    rows,
    daily,
    weekly,
    monthly,
    topOut: [...rows].filter((r) => r.outQty > 0).sort((a, b) => b.outQty - a.outQty).slice(0, 10),
    slowRows: rows.filter((r) => r.velocity === "slow" || r.velocity === "dead").sort((a, b) => (b.daysIdle ?? 0) - (a.daysIdle ?? 0)),
    deadRows,
    restockRows: restockRows.sort(
      (a, b) => (a.daysOfStock ?? 1e6) - (b.daysOfStock ?? 1e6),
    ),
    abcMatrix: buildMatrix(rows),
    retur: {
      byReason: returByReason,
      bySku: rows
        .filter((r) => r.returCustomerQty > 0)
        .map((r) => ({
          productId: r.productId,
          label: [r.name, r.color !== "-" ? r.color : "", r.size !== "-" ? r.size : ""].filter(Boolean).join(" · "),
          qty: r.returCustomerQty,
          outQty: r.outQty,
          pct: r.returRatio,
        }))
        .sort((a, b) => b.qty - a.qty)
        .slice(0, 30),
      bySeries: Array.from(seriesMap.entries())
        .map(([name, qty]) => ({ name, qty, pct: round1(pct(qty, returCustomerTotal)) }))
        .sort((a, b) => b.qty - a.qty),
      byPlatform: Array.from(platMap.entries())
        .map(([name, qty]) => ({ name, qty, pct: round1(pct(qty, returCustomerTotal)) }))
        .sort((a, b) => b.qty - a.qty),
      value: Math.round(returValue),
    },
    opname: {
      latest: opnameLatest,
      repeatOffenders,
      shrinkageValue: Math.round(shrinkageValue),
      shrinkagePct: stockValue > 0 ? round1((shrinkageValue / stockValue) * 100) : null,
    },
    ops: {
      perHour: Array.from(perHour.entries())
        .map(([hour, v]) => ({
          hour,
          label: `${String(hour).padStart(2, "0")}:00`,
          txns: v.txns,
          qty: v.qty,
        }))
        .sort((a, b) => a.hour - b.hour),
      busiestHour: busiest ? { hour: busiest[0], label: `${String(busiest[0]).padStart(2, "0")}:00`, txns: busiest[1].txns } : null,
      byPlatform: Array.from(platAgg.entries())
        .map(([name, v]) => ({ name, qty: v.qty, txns: v.txns, pct: round1(pct(v.qty, outTotal)) }))
        .sort((a, b) => b.qty - a.qty),
      byExpedition: Array.from(expAgg.entries())
        .map(([name, v]) => ({ name, qty: v.qty, txns: v.txns, pct: round1(pct(v.qty, outTotal)) }))
        .sort((a, b) => b.qty - a.qty),
      perUserPerDay: Array.from(userAgg.entries())
        .map(([name, v]) => ({
          name,
          txns: v.txns,
          qty: v.qty,
          days: v.days.size,
          perDay: round1(div(v.txns, Math.max(1, v.days.size))),
        }))
        .sort((a, b) => b.txns - a.txns),
      txnsPerDay: round1(div(txnTotal, periodDays)),
      txnsPerActiveHour: round1(div(txnTotal, Math.max(1, activeHours))),
      processing: {
        measured,
        avgHours: avgProcHours === null ? null : Math.round(avgProcHours * 10) / 10,
        maxHours: maxProcHours === null ? null : Math.round(maxProcHours * 10) / 10,
        onTimePct,
        lateOrders: lateOrders.slice(0, 20),
      },
      suppliers: supplierRows,
      specNote: measured === 0
        ? "Metrik waktu pemrosesan & SLA aktif setelah tanggal order terekam — cukup scan resi saat barang keluar (Scan → tanggal order) atau isi saat input barang masuk untuk lead time supplier."
        : supplierRows.length === 0
          ? "Tanggal order barang keluar sudah terekam. Tambahkan \"Tanggal order\" pada barang masuk agar lead time supplier juga terhitung."
          : "",
      },
    fashion,
    notifications,
  };
}

/* ------------------------ Bantu kecil ekstra ------------------------ */

function allRowsFifo(rows: SkuRow[]): number | null {
  const vals = rows.map((r) => r.fifoCompliance).filter((x): x is number => x !== null);
  return vals.length ? Math.round(sum(vals) / vals.length * 10) / 10 : null;
}
function buildMatrix(rows: SkuRow[]): Record<string, SkuRow[]> {
  const m: Record<string, SkuRow[]> = {};
  for (const a of ["A", "B", "C"] as const)
    for (const z of ["X", "Y", "Z"] as const) m[`${a}${z}`] = [];
  for (const r of rows) {
    if (r.abc && r.xyz) m[`${r.abc}${r.xyz}`].push(r);
  }
  for (const key of Object.keys(m)) m[key].sort((x, y) => y.outQty - x.outQty);
  return m;
}

/* --------------------------- Ekspor CSV --------------------------- */

export function exportCsv(
  filename: string,
  columns: Array<{ key: string; label: string }>,
  rows: Array<Record<string, unknown>>,
): void {
  const esc = (v: unknown): string => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.map((c) => esc(c.label)).join(";")];
  for (const r of rows) {
    lines.push(columns.map((c) => esc(r[c.key])).join(";"));
  }
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
