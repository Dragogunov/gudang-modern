/**
 * Utas chat per proyek R&D (Fase 3) — tabel sendiri `rnd_chat`, BUKAN
 * menambah kolom ke chatMessages gudang (keputusan lampiran §5.7).
 * Komponen UI memakai pola serupa ChatSidebar tetapi sumber data terpisah.
 * Gerbang kode R&D ikut dijunjung lewat requireRndEdit untuk penulisan.
 */
import { v } from "convex/values";
import { mutation, query } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import {
  requireRndEdit,
  requireRndLihat,
  catatLog,
  namaUser,
  type Ctx,
} from "./auth";

/** Daftar pesan utas proyek (maks 200 terakhir, urut lama → baru). */
export const listChat = query({
  args: { proyekId: v.id("rnd_proyek") },
  handler: async (ctx: Ctx, a) => {
    await requireRndLihat(ctx);
    const rows = (await ctx.db
      .query("rnd_chat")
      .withIndex("by_proyek", (q: any) => q.eq("proyekId", a.proyekId))
      .order("desc")
      .take(200)) as Doc<"rnd_chat">[];
    return rows.reverse(); // lama di atas → baru di bawah (gaya chat)
  },
});

/** Kirim pesan ke utas proyek (izin edit; gerbang aktif → harus terbuka). */
export const kirimChat = mutation({
  args: {
    proyekId: v.id("rnd_proyek"),
    body: v.string(),
    mentions: v.optional(v.array(v.id("users"))),
  },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndEdit(ctx);
    const body = a.body.trim();
    if (!body) throw new Error("Pesan tidak boleh kosong.");
    if (body.length > 2000) throw new Error("Pesan maksimal 2000 karakter.");
    const proyek = await ctx.db.get(a.proyekId);
    if (!proyek || (proyek as Doc<"rnd_proyek">).dihapus)
      throw new Error("Proyek tidak ditemukan.");
    const id = await ctx.db.insert("rnd_chat", {
      proyekId: a.proyekId,
      authorId: user._id as any,
      authorNama: namaUser(user),
      body,
      mentions: a.mentions?.length ? a.mentions : undefined,
      createdAt: Date.now(),
    });
    await catatLog(ctx, user, "chat_kirim", "rnd_chat", String(id), `proyek ${(proyek as Doc<"rnd_proyek">).nama}`);
    return id;
  },
});

/** Hapus pesan sendiri, atau atasan menghapus pesan siapa pun. */
export const hapusChat = mutation({
  args: { chatId: v.id("rnd_chat") },
  handler: async (ctx: Ctx, a) => {
    const user = await requireRndEdit(ctx);
    const row = (await ctx.db.get(a.chatId)) as Doc<"rnd_chat"> | null;
    if (!row) throw new Error("Pesan tidak ditemukan.");
    if (row.authorId !== user._id && user.warehouseRole !== "supervisor")
      throw new Error("Hanya penulis atau atasan yang bisa menghapus pesan.");
    await ctx.db.delete(a.chatId);
    await catatLog(ctx, user, "chat_hapus", "rnd_chat", String(a.chatId));
  },
});
