/**
 * PO Konveksi (revisi satu login) — daftar PO produksi dengan matriks
 * ukuran × tahap per baris, pengganti sheet "LIST PO KONVEKSI" manual.
 *
 * Aturan:
 * - Baris boleh linked ke rnd_proyek atau berdiri sendiri (PO umum).
 * - Ukuran fleksibel per baris (S/M/L/XL/Khiban/Free, …).
 * - MULTI-WARNA (meniru sheet "LIST PO"): satu baris PO (tanggal + series)
 *   bisa memuat beberapa warna, dan TIAP WARNA punya matriks ukuran × tahap
 *   sendiri (angka berbeda per warna).
 *   - Baris baru disimpan di `warnaItems: [{ warna, ukuran: [...] }]`.
 *   - Baris lama (single warna) tetap terbaca: `ukuran` flat dijadikan
 *     satu item warna oleh helper warnaItemsOf() — tanpa data migration.
 * - Tahap jumlah: qtyPO (dipesan) → cutting → finishing → jadi;
 *   terkirim ditandai tanggalKirim di baris.
 * - Edit langsung (koreksi tinggal ganti angka); penyimpanan dicatat di
 *   rnd_log sebagai jejak audit.
 */
import { v } from "convex/values";
import { query, mutation } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { requireRndLihat, requireRndEdit, catatLog, namaUser, type Ctx } from "./auth";

const objUkuran = v.object({
  ukuran: v.string(),
  qtyPO: v.number(),
  cutting: v.number(),
  finishing: v.number(),
  jadi: v.number(),
});

/** View seragam: warnaItems baris, atau fallback dari kolom lama (1 warna). */
function warnaItemsOf(
  r: Doc<"rnd_po">,
): Array<{ warna: string; ukuran: Array<{ ukuran: string; qtyPO: number; cutting: number; finishing: number; jadi: number }> }> {
  if (r.warnaItems && r.warnaItems.length > 0) return r.warnaItems;
  return [{ warna: r.warna, ukuran: (r.ukuran ?? []) as any }];
}

/**
 * Daftar PO pada rentang tanggal (ms, opsional — kosong = semua) beserta
 * info proyek tautan + HPP/harga jual yang efektif (manual, atau dari
 * target proyek bila baris tidak mengisinya).
 */
export const listPo = query({
  args: {
    dari: v.optional(v.number()),
    sampai: v.optional(v.number()),
  },
  handler: async (ctx: Ctx, a) => {
    await requireRndLihat(ctx);
    let rows = (await ctx.db.query("rnd_po").collect()) as Doc<"rnd_po">[];
    rows = rows.filter((r) => !r.dihapus);
    if (a.dari !== undefined) rows = rows.filter((r) => r.tanggalPO >= a.dari!);
    if (a.sampai !== undefined) rows = rows.filter((r) => r.tanggalPO <= a.sampai!);
    rows.sort((x, y) => y.tanggalPO - x.tanggalPO);

    const cacheProyek = new Map<string, Doc<"rnd_proyek"> | null>();
    const ambilProyek = async (id?: string) => {
      if (!id) return null;
      if (!cacheProyek.has(id)) {
        const p = (await ctx.db.get(id as any)) as Doc<"rnd_proyek"> | null;
        cacheProyek.set(id, p && !p.dihapus ? p : null);
      }
      return cacheProyek.get(id) ?? null;
    };

    const hasil = [];
    for (const r of rows) {
      const proyek = await ambilProyek(r.proyekId ? String(r.proyekId) : undefined);
      hasil.push({
        ...r,
        _id: String(r._id),
        proyekId: r.proyekId ? String(r.proyekId) : undefined,
        proyekNama: proyek?.nama,
        proyekKategori: proyek?.kategori,
        // Saran harga dari proyek bila baris tidak mengisi manual.
        hppEfektif: r.hppPerPcs ?? proyek?.targetHPP,
        hargaJualEfektif: r.hargaJualPerPcs ?? proyek?.targetHargaJual,
        // View multi-warna seragam (baris lama → 1 item warna).
        warnaItems: warnaItemsOf(r),
      });
    }
    return hasil;
  },
});

const nonNeg = (n: number) => Number.isFinite(n) && n >= 0;

/**
 * Warna mendukung lebih dari satu (paths legacy): dipisah koma / titik koma /
 * baris baru. Hasilnya tetap SATU string bergabung ", ".
 */
function normalisasiWarna(raw: string): string {
  const unik = new Set<string>();
  const daftar: string[] = [];
  for (const potongan of raw.split(/[;,/\n]+/)) {
    const warna = potongan.trim();
    if (!warna) continue;
    const kunci = warna.toLowerCase();
    if (unik.has(kunci)) continue;
    unik.add(kunci);
    daftar.push(warna);
  }
  return daftar.join(", ");
}

/** Simpan baris PO — buat baru atau perbarui (edit langsung id sama). */
export const simpanPo = mutation({
  args: {
    id: v.optional(v.id("rnd_po")),
    proyekId: v.optional(v.id("rnd_proyek")),
    tanggalPO: v.number(),
    series: v.string(),
    // Label warna bebas (dipakai rekap/log). Untuk PO multi-warna,
    // nama per warna diambil dari warnaItems; teks ini diabaikan.
    warna: v.string(),
    konveksi: v.optional(v.string()),
    jenis: v.optional(v.union(v.literal("abaya"), v.literal("khimar"), v.literal("lainnya"))),
    // Mode 1 — multi-warna (paket uji utama): tiap warna punya matriks sendiri.
    warnaItems: v.optional(
      v.array(
        v.object({
          warna: v.string(),
          ukuran: v.array(objUkuran),
        }),
      ),
    ),
    // Mode 2 — single warna legacy (dipakai jalur lama).
    ukuran: v.optional(v.array(objUkuran)),
    tanggalKirim: v.optional(v.number()),
    hppPerPcs: v.optional(v.number()),
    hargaJualPerPcs: v.optional(v.number()),
    catatan: v.optional(v.string()),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndEdit(ctx);
    const series = a.series.trim();
    if (!series) throw new Error("Series wajib diisi.");

    let warna: string;
    let vals: Record<string, unknown>;
    if (a.warnaItems !== undefined) {
      // ---------- Mode multi-warna ----------
      const items = a.warnaItems.map((w, i) => {
        const nama = w.warna.trim();
        if (!nama) throw new Error(`Nama warna #${i + 1} wajib diisi.`);
        const ukuran = w.ukuran.map((u) => ({
          ukuran: u.ukuran.trim() || "Free",
          qtyPO: u.qtyPO,
          cutting: u.cutting,
          finishing: u.finishing,
          jadi: u.jadi,
        }));
        if (ukuran.length === 0)
          throw new Error(`Warna "${nama}" perlu minimal satu ukuran.`);
        for (const u of ukuran) {
          if (![u.qtyPO, u.cutting, u.finishing, u.jadi].every(nonNeg))
            throw new Error(`Jumlah tahap "${u.ukuran}" (${nama}) tidak boleh negatif.`);
        }
        return { warna: nama, ukuran };
      });
      if (items.length === 0) throw new Error("Isi minimal satu warna.");
      // Nama warna unik (huruf besar/kecil dianggap sama).
      const seen = new Set<string>();
      for (const it of items) {
        const k = it.warna.toLowerCase();
        if (seen.has(k)) throw new Error(`Warna "${it.warna}" muncul dua kali.`);
        seen.add(k);
      }
      warna = items.map((w) => w.warna).join(", ");
      vals = {
        proyekId: a.proyekId,
        tanggalPO: a.tanggalPO,
        series,
        warna,
        konveksi: a.konveksi?.trim() || undefined,
        jenis: a.jenis,
        warnaItems: items,
        // Matriks flat legacy tidak berlaku untuk baris multi-warna — hapus.
        ukuran: undefined,
        tanggalKirim:
          a.tanggalKirim !== undefined && a.tanggalKirim < a.tanggalPO
            ? a.tanggalPO
            : a.tanggalKirim,
        hppPerPcs: a.hppPerPcs,
        hargaJualPerPcs: a.hargaJualPerPcs,
        catatan: a.catatan?.trim() || undefined,
        createdBy: user._id as any,
      };
    } else {
      // ---------- Mode single warna legacy ----------
      warna = normalisasiWarna(a.warna);
      if (!warna) throw new Error("Warna wajib diisi.");
      const ukuran = a.ukuran ?? [];
      if (ukuran.length === 0) throw new Error("Isi minimal satu ukuran.");
      const bersih = ukuran.map((u) => ({
        ukuran: u.ukuran.trim() || "Free",
        qtyPO: u.qtyPO,
        cutting: u.cutting,
        finishing: u.finishing,
        jadi: u.jadi,
      }));
      for (const u of bersih) {
        if (![u.qtyPO, u.cutting, u.finishing, u.jadi].every(nonNeg))
          throw new Error(`Jumlah tahap "${u.ukuran}" tidak boleh negatif.`);
      }
      vals = {
        proyekId: a.proyekId,
        tanggalPO: a.tanggalPO,
        series,
        warna,
        konveksi: a.konveksi?.trim() || undefined,
        jenis: a.jenis,
        ukuran: bersih,
        tanggalKirim:
          a.tanggalKirim !== undefined && a.tanggalKirim < a.tanggalPO
            ? a.tanggalPO
            : a.tanggalKirim,
        hppPerPcs: a.hppPerPcs,
        hargaJualPerPcs: a.hargaJualPerPcs,
        catatan: a.catatan?.trim() || undefined,
        createdBy: user._id as any,
      };
    }

    if (a.id) {
      await ctx.db.patch(a.id, vals as any);
      await catatLog(ctx, user, "ubah_po", "rnd_po", String(a.id), `${series} ${warna}`);
      return { id: a.id };
    }
    const id = await ctx.db.insert("rnd_po", vals as any);
    await catatLog(ctx, user, "buat_po", "rnd_po", String(id), `${series} ${warna} — ${namaUser(user)}`);
    return { id };
  },
});

/** Hapus baris PO (soft delete — bisa diaudit di rnd_log). */
export const hapusPo = mutation({
  args: { id: v.id("rnd_po") },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndEdit(ctx);
    const row = await ctx.db.get(a.id);
    if (!row) throw new Error("PO tidak ditemukan.");
    await ctx.db.patch(a.id, { dihapus: true });
    await catatLog(ctx, user, "hapus_po", "rnd_po", String(a.id));
    return { ok: true as const };
  },
});
