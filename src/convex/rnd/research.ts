/**
 * Gudang ide & riset (Fase 3) — backlog sumber penambahan proyek R&D.
 * Alur: Ide → Riset → (layak) jadikan proyek melalui jalur `insertProyekCore`
 * yang sama dengan buatProyek → status "Dipakai" + proyekId terisi.
 * Ide yang tidak layak → "Dibuang" (tetap riwayat, tidak dihapus).
 */
import { v } from "convex/values";
import { mutation, query } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import {
  requireRndEdit,
  requireRndAtasan,
  requireRndLihat,
  catatLog,
  type Ctx,
} from "./auth";
import { insertProyekCore } from "./proyek";

const STATUS = ["Ide", "Riset", "Dipakai", "Dibuang"] as const;
export type StatusIde = (typeof STATUS)[number];

/** Daftar ide (maks 200 terakhir) — kosong-lain di database tidak berubah. */
export const listIde = query({
  args: {},
  handler: async (ctx: Ctx) => {
    await requireRndLihat(ctx);
    const rows = (await ctx.db
      .query("rnd_research")
      .withIndex("by_status", (q: any) => q.gte("status", ""))
      .collect()) as Doc<"rnd_research">[];
    return rows
      .sort((x, y) => y.tanggalUpdate - x.tanggalUpdate)
      .slice(0, 200);
  },
});

/** Tambah ide baru (izin edit). */
export const tambahIde = mutation({
  args: {
    judul: v.string(),
    catatan: v.optional(v.string()),
    sumber: v.optional(
      v.union(
        v.literal("internal"),
        v.literal("retur"),
        v.literal("ulasan"),
        v.literal("tren"),
        v.literal("lainnya"),
      ),
    ),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndEdit(ctx);
    const judul = a.judul.trim();
    if (!judul) throw new Error("Judul ide wajib diisi.");
    if (judul.length > 160) throw new Error("Judul ide maksimal 160 karakter.");
    const id = await ctx.db.insert("rnd_research", {
      judul,
      catatan: a.catatan?.trim() || undefined,
      sumber: a.sumber,
      status: "Ide",
      tanggalUpdate: Date.now(),
      createdBy: user._id as any,
    });
    await catatLog(ctx, user, "tambah", "rnd_research", String(id), judul);
    return id;
  },
});

/** Ubah status ide: Ide / Riset / Dipakai / Dibuang (izin edit). */
export const ubahStatusIde = mutation({
  args: {
    ideId: v.id("rnd_research"),
    status: v.union(
      v.literal("Ide"),
      v.literal("Riset"),
      v.literal("Dipakai"),
      v.literal("Dibuang"),
    ),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndEdit(ctx);
    const row = (await ctx.db.get(a.ideId)) as Doc<"rnd_research"> | null;
    if (!row) throw new Error("Ide tidak ditemukan.");
    if (row.status === "Dipakai" && a.status !== "Dipakai")
      throw new Error("Ide sudah dipakai jadi proyek — status tidak bisa diturunkan.");
    await ctx.db.patch(a.ideId, { status: a.status, tanggalUpdate: Date.now() });
    await catatLog(ctx, user, "ubah_status", "rnd_research", String(a.ideId), a.status);
  },
});

/**
 * Jadikan proyek dari ide — memakai jalur `insertProyekCore` yang sama
 * dengan tombol "Proyek baru". Ide ditandai Dipakai + proyekId.
 */
export const jadikanProyek = mutation({
  args: {
    ideId: v.id("rnd_research"),
    series: v.string(),
    kategori: v.union(
      v.literal("Dress"),
      v.literal("One Set"),
      v.literal("Pashmina"),
      v.literal("Khiban"),
      v.literal("Lainnya"),
    ),
    prioritas: v.union(
      v.literal("Tinggi"),
      v.literal("Sedang"),
      v.literal("Rendah"),
    ),
    pic: v.optional(v.string()),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndEdit(ctx);
    const ide = (await ctx.db.get(a.ideId)) as Doc<"rnd_research"> | null;
    if (!ide) throw new Error("Ide tidak ditemukan.");
    if (ide.status === "Dipakai")
      throw new Error("Ide ini sudah dipakai jadi proyek.");
    const proyekId = await insertProyekCore(ctx, user, {
      nama: ide.judul,
      series: a.series,
      kategori: a.kategori,
      prioritas: a.prioritas,
      pic: a.pic,
      deskripsi: ide.catatan,
    });
    await ctx.db.patch(a.ideId, {
      status: "Dipakai",
      proyekId,
      tanggalUpdate: Date.now(),
    });
    await catatLog(ctx, user, "jadikan_proyek", "rnd_research", String(a.ideId), `${ide.judul} → proyek`);
    return proyekId;
  },
});

/** Hapus permanen ide yang tersasar — atasan saja (biasanya ide salah situs). */
export const hapusIde = mutation({
  args: { ideId: v.id("rnd_research") },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndAtasan(ctx);
    const ide = (await ctx.db.get(a.ideId)) as Doc<"rnd_research"> | null;
    if (!ide) throw new Error("Ide tidak ditemukan.");
    if (ide.status === "Dipakai")
      throw new Error("Ide sudah dipakai jadi proyek — tandai Dibuang, jangan dihapus.");
    await ctx.db.delete(a.ideId);
    await catatLog(ctx, user, "hapus", "rnd_research", String(a.ideId), ide.judul);
  },
});
