/**
 * PO Konveksi (revisi satu login) — daftar PO produksi dengan matriks
 * ukuran × tahap per baris, pengganti sheet "LIST PO KONVEKSI" manual.
 *
 * Aturan:
 * - Baris boleh linked ke rnd_proyek atau berdiri sendiri (PO umum).
 * - Ukuran fleksibel per baris (S/M/L/XL/Khiban/Free, …); warna per baris
 *   juga boleh lebih dari satu (dipisah koma, disimpan bergabung ", ").
 * - Tahap jumlah: qtyPO (dipesan) → cutting → finishing → jadi;
 *   terkirim ditandai tanggalKirim di baris.
 * - Edit langsung (koreksi tinggal ganti angka); penyimpanan dicatat di
 *   rnd_log sebagai jejak audit.
 */
import { v } from "convex/values";
import { query, mutation } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { requireRndLihat, requireRndEdit, catatLog, namaUser, type Ctx } from "./auth";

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
      });
    }
    return hasil;
  },
});

const nonNeg = (n: number) => Number.isFinite(n) && n >= 0;

/**
 * Warna mendukung lebih dari satu: dipisah koma / titik koma / baris baru.
 * Hasilnya tetap SATU string bergabung ", " supaya format tampilan baris,
 * rekap, dan catatan log tidak berubah — hanya isinya yang bisa multi-warna.
 * Warna sama (huruf kecil vs besar) tidak digandakan.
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
    // Bisa berisi beberapa warna dipisah koma/titik koma/baris baru;
    // disimpan sebagai satu string bergabung ", ".
    warna: v.string(),
    konveksi: v.optional(v.string()),
    jenis: v.optional(v.union(v.literal("abaya"), v.literal("khimar"), v.literal("lainnya"))),
    ukuran: v.array(
      v.object({
        ukuran: v.string(),
        qtyPO: v.number(),
        cutting: v.number(),
        finishing: v.number(),
        jadi: v.number(),
      }),
    ),
    tanggalKirim: v.optional(v.number()),
    hppPerPcs: v.optional(v.number()),
    hargaJualPerPcs: v.optional(v.number()),
    catatan: v.optional(v.string()),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndEdit(ctx);
    const series = a.series.trim();
    const warna = normalisasiWarna(a.warna);
    if (!series) throw new Error("Series wajib diisi.");
    if (!warna) throw new Error("Warna wajib diisi.");
    if (a.ukuran.length === 0) throw new Error("Isi minimal satu ukuran.");
    const bersih = a.ukuran.map((u) => ({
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
    const tanggalKirim =
      a.tanggalKirim !== undefined && a.tanggalKirim < a.tanggalPO
        ? a.tanggalPO
        : a.tanggalKirim;
    const vals = {
      proyekId: a.proyekId,
      tanggalPO: a.tanggalPO,
      series,
      warna,
      konveksi: a.konveksi?.trim() || undefined,
      jenis: a.jenis,
      ukuran: bersih,
      tanggalKirim,
      hppPerPcs: a.hppPerPcs,
      hargaJualPerPcs: a.hargaJualPerPcs,
      catatan: a.catatan?.trim() || undefined,
      createdBy: user._id as any,
    };
    if (a.id) {
      await ctx.db.patch(a.id, vals);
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
