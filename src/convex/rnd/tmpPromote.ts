import { internalQuery, internalMutation } from "../_generated/server";
import { v } from "convex/values";

// LIHAT: daftar semua akun (email, nama, peran gudang).
export const daftarAkun = internalQuery({
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db.query("users").collect();
    return users.map((u) => ({
      id: u._id,
      email: u.email,
      name: u.name,
      warehouseRole: u.warehouseRole ?? "staff",
    }));
  },
});

// ANGKAT: ubah warehouseRole jadi "supervisor" berdasarkan email.
export const naikkan = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const target = email.trim().toLowerCase();
    const users = await ctx.db.query("users").collect();
    const found = users.find(
      (u) => (u.email ?? "").trim().toLowerCase() === target,
    );
    if (!found) throw new Error(`Akun dengan email ${email} tidak ditemukan`);
    await ctx.db.patch(found._id, { warehouseRole: "supervisor" });
    return { id: found._id, email: found.email, warehouseRole: "supervisor" };
  },
});
