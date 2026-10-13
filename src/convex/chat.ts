import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { query, mutation } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";

/** Masih dianggap online kalau heartbeat terakhir ≤ 1 menit. */
const ONLINE_WINDOW_MS = 60_000;
const PAGE_SIZE = 40;

type Ctx = { db: any };

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

async function requireActiveUser(ctx: Ctx): Promise<Id<"users">> {
  const userId = await getAuthUserId(ctx as any);
  if (userId === null) throw new Error("Harus masuk terlebih dahulu.");
  const user = await ctx.db.get(userId);
  if (user?.blocked) {
    throw new Error("Akun Anda diblokir. Hubungi atasan.");
  }
  return userId;
}

type Member = {
  userId: string;
  name: string;
  image?: string;
  online: boolean;
  lastActive?: number;
  isMe: boolean;
  role?: string;
};

async function buildMembers(
  ctx: Ctx,
  currentId: Id<"users">,
): Promise<Member[]> {
  const users = await ctx.db.query("users").collect();
  const presences = await ctx.db.query("chatPresence").collect();
  const byUser = new Map<string, number>();
  for (const p of presences as Doc<"chatPresence">[]) {
    byUser.set(String(p.userId), p.lastActive);
  }

  const now = Date.now();
  const members: Member[] = [];
  for (const u of users) {
    if (u.blocked) continue; // akun diblokir tidak muncul di chat
    const lastActive = byUser.get(String(u._id));
    const online =
      String(u._id) === String(currentId) ||
      (lastActive !== undefined && now - lastActive <= ONLINE_WINDOW_MS);
    members.push({
      userId: String(u._id),
      name: u.name || u.email || "Tanpa Nama",
      image: u.image,
      online,
      lastActive,
      isMe: String(u._id) === String(currentId),
      role: u.warehouseRole,
    });
  }
  // Online dulu, lalu terbaru aktif, lalu nama.
  members.sort((a, b) => {
    if (a.online !== b.online) return a.online ? -1 : 1;
    if ((b.lastActive ?? 0) !== (a.lastActive ?? 0)) {
      return (b.lastActive ?? 0) - (a.lastActive ?? 0);
    }
    return a.name.localeCompare(b.name);
  });
  return members;
}

type ChatMessage = {
  _id: string;
  body: string;
  createdAt: number;
  isMine: boolean;
  author: { userId: string; name: string; image?: string; role?: string };
  mentionedMe: boolean;
  mentions: { userId: string; name: string }[];
};

async function buildMessages(
  ctx: Ctx,
  currentId: Id<"users">,
  before: number | undefined,
): Promise<{ messages: ChatMessage[]; hasMore: boolean }> {
  let rows: Doc<"chatMessages">[];
  if (before !== undefined) {
    rows = await ctx.db
      .query("chatMessages")
      .withIndex("by_created", (q: any) => q.lt("createdAt", before))
      .order("desc")
      .take(PAGE_SIZE + 1);
  } else {
    rows = await ctx.db
      .query("chatMessages")
      .withIndex("by_created", (q: any) => q.gte("createdAt", 0))
      .order("desc")
      .take(PAGE_SIZE + 1);
  }

  const hasMore = rows.length > PAGE_SIZE;
  rows = rows.slice(0, PAGE_SIZE);
  rows.reverse(); // terlama di atas, terbaru di bawah

  const messages = await Promise.all(
    rows.map(async (m) => {
      const author = await ctx.db.get(m.authorId);
      const mentions: { userId: string; name: string }[] = [];
      for (const mid of m.mentions ?? []) {
        const mu = await ctx.db.get(mid);
        if (mu) {
          mentions.push({
            userId: String(mu._id),
            name: mu.name || mu.email || "Tanpa Nama",
          });
        }
      }
      return {
        _id: String(m._id),
        body: m.body,
        createdAt: m.createdAt,
        isMine: String(m.authorId) === String(currentId),
        author: {
          userId: String(m.authorId),
          name: author?.name || author?.email || "Tanpa Nama",
          image: author?.image,
          role: author?.warehouseRole,
        },
        mentionedMe: (m.mentions ?? []).some(
          (mid: Id<"users">) => String(mid) === String(currentId),
        ),
        mentions,
      };
    }),
  );
  return { messages, hasMore };
}

async function getPresence(ctx: Ctx, userId: Id<"users">) {
  return await ctx.db
    .query("chatPresence")
    .withIndex("by_user", (q: any) => q.eq("userId", userId))
    .first();
}

/* ------------------------------------------------------------------ */
/* Queries                                                             */
/* ------------------------------------------------------------------ */

/** Daftar anggota tim + status online (untuk panel chat). */
export const listMembers = query({
  args: {},
  handler: async (ctx) => {
    const currentId = await requireActiveUser(ctx);
    return {
      me: String(currentId),
      members: await buildMembers(ctx, currentId),
    };
  },
});

/**
 * Pesan chat (40 terbaru, atau lebih lama via cursor `before`) — dipakai
 * subscribe langsung oleh panel chat.
 */
export const listMessages = query({
  args: { before: v.optional(v.number()) },
  handler: async (ctx, { before }) => {
    const currentId = await requireActiveUser(ctx);
    return await buildMessages(ctx, currentId, before);
  },
});

/** Badge: unread count + mentions saya sejak terakhir buka chat. */
export const unreadState = query({
  args: {},
  handler: async (ctx) => {
    const currentId = await requireActiveUser(ctx);
    const p = await getPresence(ctx, currentId);
    const lastRead = p?.lastRead ?? 0;
    const recent = await ctx.db
      .query("chatMessages")
      .withIndex("by_created", (q: any) => q.gt("createdAt", lastRead))
      .collect();
    const others = recent.filter(
      (m) => String(m.authorId) !== String(currentId),
    );
    const mentions = others.filter((m) =>
      (m.mentions ?? []).some(
        (mid: Id<"users">) => String(mid) === String(currentId),
      ),
    ).length;
    return { unread: others.length, mentions };
  },
});

/* ------------------------------------------------------------------ */
/* Mutations                                                           */
/* ------------------------------------------------------------------ */

/** Kirim pesan. Mentions dikirim sebagai array id user yang di-tag. */
export const sendMessage = mutation({
  args: {
    body: v.string(),
    mentions: v.optional(v.array(v.id("users"))),
  },
  handler: async (ctx, { body, mentions }) => {
    const currentId = await requireActiveUser(ctx);
    const text = body.trim();
    if (!text) throw new Error("Pesan tidak boleh kosong.");
    if (text.length > 2000) throw new Error("Pesan terlalu panjang.");
    const me = await ctx.db.get(currentId);
    if (me?.blocked) throw new Error("Akun Anda diblokir. Hubungi atasan.");

    const createdAt = Date.now();
    const uniqueMentions = Array.from(new Set(mentions ?? []));
    await ctx.db.insert("chatMessages", {
      authorId: currentId,
      body: text,
      mentions: uniqueMentions.length ? uniqueMentions : undefined,
      createdAt,
    });

    // Mengirim pesan juga berarti aktif (tetap online).
    const p = await getPresence(ctx, currentId);
    if (p) {
      await ctx.db.patch(p._id, { lastActive: createdAt });
    } else {
      await ctx.db.insert("chatPresence", {
        userId: currentId,
        lastActive: createdAt,
      });
    }
    return { ok: true as const };
  },
});

/** Heartbeat presence + tandai chat sudah dibaca (menghemat round-trip). */
export const heartbeat = mutation({
  args: { markRead: v.optional(v.boolean()) },
  handler: async (ctx, { markRead }) => {
    const currentId = await requireActiveUser(ctx);
    const now = Date.now();
    const p = await getPresence(ctx, currentId);
    if (p) {
      await ctx.db.patch(p._id, {
        lastActive: now,
        lastRead: markRead ? now : (p.lastRead ?? now),
      });
    } else {
      await ctx.db.insert("chatPresence", {
        userId: currentId,
        lastActive: now,
        lastRead: markRead ? now : undefined,
      });
    }
    return { ok: true as const };
  },
});

/**
 * Hapus SELURUH riwayat chat (semua pesan, semua orang).
 * Hanya atasan (supervisor) yang boleh — tidak bisa dibatalkan.
 */
export const clearHistory = mutation({
  args: {},
  handler: async (ctx) => {
    const currentId = await requireActiveUser(ctx);
    const me = await ctx.db.get(currentId);
    if (me?.warehouseRole !== "supervisor") {
      throw new Error("Hanya atasan yang dapat menghapus seluruh riwayat chat.");
    }
    const all = await ctx.db.query("chatMessages").collect();
    for (const m of all) {
      await ctx.db.delete(m._id);
    }
    return { deleted: all.length };
  },
});

/** Hapus pesan sendiri — hanya penulisnya yang boleh. */
export const deleteMessage = mutation({
  args: { messageId: v.id("chatMessages") },
  handler: async (ctx, { messageId }) => {
    const currentId = await requireActiveUser(ctx);
    const msg = await ctx.db.get(messageId);
    if (!msg) throw new Error("Pesan tidak ditemukan.");
    if (String(msg.authorId) !== String(currentId)) {
      throw new Error("Hanya pesan Anda sendiri yang bisa dihapus.");
    }
    await ctx.db.delete(messageId);
    return { ok: true as const };
  },
});
