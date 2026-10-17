import { authTables } from "@convex-dev/auth/server";
import { defineSchema, defineTable } from "convex/server";
import { Infer, v } from "convex/values";

// default user roles. can add / remove based on the project as needed
export const analyticsParams = v.object({
  periodeAnalisis: v.number(), // periode analisis (hari)
  ambangSlowMoving: v.number(), // hari tidak bergerak → slow moving
  ambangDeadStock: v.number(), // hari tidak bergerak → dead stock
  safetyDays: v.number(), // fallback safety stock (hari)
  ambangOverstockDays: v.number(), // days of stock dianggap overstock
  biayaSimpanPct: v.number(), // % biaya penyimpanan / tahun dari nilai persediaan
  biayaOrder: v.number(), // biaya sekali pesan ke supplier (Rp)
  leadTimeDays: v.number(), // lead time rata-rata supplier (hari)
  leadTimeMaxDays: v.number(), // lead time maksimum (hari)
  reviewPeriodDays: v.number(), // periode review (hari)
  slaJam: v.number(), // SLA pemrosesan pesanan (jam)
  opnameRepeatCount: v.number(), // jumlah opname terakhir untuk deteksi selisih berulang
});

export const ROLES = {
  ADMIN: "admin",
  USER: "user",
  MEMBER: "member",
} as const;

export const roleValidator = v.union(
  v.literal(ROLES.ADMIN),
  v.literal(ROLES.USER),
  v.literal(ROLES.MEMBER),
);
export type Role = Infer<typeof roleValidator>;

// Warehouse roles for the app experience
export const WAREHOUSE_ROLES = {
  STAFF: "staff", // pegawai gudang: input barang masuk / keluar + scan
  SUPERVISOR: "supervisor", // atasan: semua akses + laporan
} as const;

export const warehouseRoleValidator = v.union(
  v.literal(WAREHOUSE_ROLES.STAFF),
  v.literal(WAREHOUSE_ROLES.SUPERVISOR),
);

const schema = defineSchema(
  {
    // default auth tables using convex auth.
    ...authTables, // do not remove or modify

    // the users table is the default users table that is brought in by the authTables
    users: defineTable({
      name: v.optional(v.string()), // name of the user. do not remove
      image: v.optional(v.string()), // image of the user. do not remove
      email: v.optional(v.string()), // email of the user. do not remove
      emailVerificationTime: v.optional(v.number()), // email verification time. do not remove
      isAnonymous: v.optional(v.boolean()), // is the user anonymous. do not remove

      role: v.optional(roleValidator), // role of the user. do not remove
      warehouseRole: v.optional(warehouseRoleValidator), // pegawai / atasan (default staff saat daftar)
      pinHash: v.optional(v.string()), // hash password/PIN konfirmasi aksi sensitif
      pinSalt: v.optional(v.string()),
      // Diblokir oleh atasan: tidak bisa login & sesi aktif ditendang keluar.
      blocked: v.optional(v.boolean()),
      blockedAt: v.optional(v.number()),
    }).index("email", ["email"]), // index for the email. do not remove or modify

    // Katalog produk. Kode ini adalah isi barcode/QR dari dashboard cetak resi.
    products: defineTable({
      code: v.string(), // kode produk (isi barcode) — unik
      name: v.string(), // nama produk
      color: v.string(), // warna
      size: v.string(), // size
      unit: v.string(), // satuan (pcs, lusin, dsb)
      defaultCost: v.optional(v.number()), // HPP default per unit untuk pengisian cepat
      sellingPrice: v.optional(v.number()), // harga jual per unit (opsional)
      defectSellingPrice: v.optional(v.number()), // harga jual khusus barang defect (dipisah)
      archived: v.optional(v.boolean()),
      // Produk mati: tidak dilanjutkan — dikecualikan dari seluruh stok,
      // nilai persediaan, KPI & pemindaian, tapi bisa diaktifkan kembali.
      dead: v.optional(v.boolean()),
      deadAt: v.optional(v.number()),
      deadNote: v.optional(v.string()),
      // Foto produk (URL dari Convex file storage) — tampil di katalog & detail.
      imageUrl: v.optional(v.string()),
    })
      .index("code", ["code"])
      .index("name", ["name"]),

    // Batch barang masuk. FIFO: barang keluar selalu dari batch dengan
    // receivedAt paling lama (dan _creationTime paling kecil) yang masih
    // punya sisa stok.
    stockBatches: defineTable({
      productId: v.id("products"),
      quantity: v.number(), // sisa stok di batch ini
      initialQuantity: v.number(), // jumlah saat barang masuk
      unitCost: v.optional(v.number()), // HPP per unit pada batch ini
      supplierId: v.optional(v.id("suppliers")),
      receivedAt: v.number(), // tanggal masuk (ms)
      // Tanggal order ke supplier — untuk metrik lead time aktual (D12).
      orderedAt: v.optional(v.number()),
      note: v.optional(v.string()),
      createdBy: v.optional(v.id("users")),
    }).index("by_product", ["productId", "receivedAt"]),

    // Kartu stok: riwayat barang masuk & keluar
    movements: defineTable({
      productId: v.id("products"),
      type: v.union(v.literal("in"), v.literal("out")),
      quantity: v.number(),
      unitCost: v.optional(v.number()), // HPP per unit (untuk type "in")
      // FIFO allocation (hanya untuk type "out"): batchId -> qty diambil
      allocations: v.optional(
        v.array(v.object({ batchId: v.id("stockBatches"), quantity: v.number() })),
      ),
      totalHpp: v.optional(v.number()), // total HPP alokasi FIFO (untuk type "out")
      // Kanal & logistik (opsional, diisi saat barang keluar)
      platform: v.optional(v.string()), // mis. "Shopee", "WA", "Website"
      expedition: v.optional(v.string()), // mis. "JNE", "J&T", "Ambil Sendiri"
      // Kategori kebutuhan barang keluar: "sale" (penjualan normal) atau
      // kebutuhan khusus non-penjualan (KOL, sample/konten, dll) yang tetap
      // mengurangi stok tetapi direkap terpisah.
      outCategory: v.optional(
        v.union(
          v.literal("sale"),
          v.literal("kol"),
          v.literal("sample"),
          v.literal("konten"),
          v.literal("lainnya"),
        ),
      ),
      // Retur
      isReturn: v.optional(v.boolean()), // penanda transaksi retur
      returnReason: v.optional(v.string()), // alasan retur
      toDefect: v.optional(v.boolean()), // retur yang langsung masuk stok defect
      returnDirection: v.optional(
        v.union(v.literal("customer"), v.literal("supplier")),
      ), // arah retur (mengisi data lama dari note)
      // Link batch (untuk type "in" baru) supaya edit/hapus riwayat
      // tahu batch mana yang harus disesuaikan.
      batchId: v.optional(v.id("stockBatches")),
      reference: v.optional(v.string()), // no. referensi / resi
      // Tanggal order dari resi (mis. tanggal pesanan dibuat di Shopee /
      // Plugo) — untuk metrik waktu pemrosesan & SLA. Ditangkap saat scan
      // resi atau diisi manual.
      orderAt: v.optional(v.number()),
      note: v.optional(v.string()),
      movedAt: v.number(), // tanggal transaksi (ms)
      createdBy: v.optional(v.id("users")),
      createdByName: v.optional(v.string()),
      source: v.optional(
        v.union(
          v.literal("manual"),
          v.literal("scan"),
          v.literal("opname"),
        ),
      ),
    })
      .index("by_product", ["productId", "movedAt"])
      .index("by_date", ["movedAt"]),

    // Batch stok BARANG DEFECT — dipisah total dari stok normal: nilai HPP
    // sendiri, kartu stok sendiri, dan tidak ikut nilai persediaan biasa.
    defectBatches: defineTable({
      productId: v.id("products"),
      quantity: v.number(), // sisa stok defect di batch ini
      initialQuantity: v.number(),
      unitCost: v.optional(v.number()), // HPP defect per unit (dipisah)
      source: v.optional(
        v.union(v.literal("return"), v.literal("manual"), v.literal("opname")),
      ), // asal barang defect
      receivedAt: v.number(),
      note: v.optional(v.string()),
      // Keterangan defect (ditampilkan di stiker QR & detail batch) —
      // bisa diubah kapan saja lewat updateDefectBatchInfo.
      keterangan: v.optional(v.string()),
      // Tingkat kerusakan: minor (cacat ringan, masih layak jual defect) /
      // major (cacat berat).
      severity: v.optional(
        v.union(v.literal("minor"), v.literal("major")),
      ),
      // Foto bagian yang terkena defect (Convex storage ids, max 3).
      photos: v.optional(v.array(v.id("_storage"))),
      createdBy: v.optional(v.id("users")),
    }).index("by_product", ["productId", "receivedAt"]),

    // Kartu stok barang defect: riwayat defect masuk & keluar.
    defectMovements: defineTable({
      productId: v.id("products"),
      type: v.union(v.literal("in"), v.literal("out")),
      quantity: v.number(),
      unitCost: v.optional(v.number()), // HPP defect per unit (untuk type "in")
      allocations: v.optional(
        v.array(v.object({ batchId: v.id("defectBatches"), quantity: v.number() })),
      ),
      totalHpp: v.optional(v.number()),
      sellingPrice: v.optional(v.number()), // harga jual defect saat keluar (snapshot)
      // Link batch (untuk type "in") supaya hapus/ubah bisa menyesuaikan stok.
      batchId: v.optional(v.id("defectBatches")),
      origin: v.optional(
        v.union(v.literal("return"), v.literal("manual"), v.literal("opname")),
      ),
      originMovementId: v.optional(v.id("movements")), // retur asal (jika dialihkan)
      reference: v.optional(v.string()),
      note: v.optional(v.string()),
      movedAt: v.number(),
      createdBy: v.optional(v.id("users")),
      createdByName: v.optional(v.string()),
    })
      .index("by_product", ["productId", "movedAt"])
      .index("by_date", ["movedAt"]),

    // Pengaturan aplikasi (satu dokumen, key "main")
    appSettings: defineTable({
      key: v.string(),
      platforms: v.optional(v.array(v.string())), // pilihan kanal penjualan
      expeditions: v.optional(v.array(v.string())), // pilihan ekspedisi
      lowStockThreshold: v.optional(v.number()), // batas minimum stok per varian
      // Parameter dashboard analitik (diubah lewat Pengaturan, halaman Analitik).
      analyticsParams: v.optional(analyticsParams),
    }).index("key", ["key"]),

    // Daftar supplier untuk barang masuk
    suppliers: defineTable({
      name: v.string(),
      phone: v.optional(v.string()),
      note: v.optional(v.string()),
      archived: v.optional(v.boolean()),
    }),

    // Chat antar karyawan: pesan satu ruangan (group chat gudang).
    chatMessages: defineTable({
      authorId: v.id("users"),
      body: v.string(),
      mentions: v.optional(v.array(v.id("users"))), // id user di-tag (@Nama)
      createdAt: v.number(),
    }).index("by_created", ["createdAt"]),

    // Presence karyawan untuk indikator online di chat.
    chatPresence: defineTable({
      userId: v.id("users"),
      lastActive: v.number(),
      lastRead: v.optional(v.number()), // waktu terakhir buka chat
    }).index("by_user", ["userId"]),

    // Stock opname: perbandingan stok sistem vs fisik
    stockOpnames: defineTable({
      productId: v.id("products"),
      systemQty: v.number(), // stok sistem saat mulai opname
      countedQty: v.optional(v.number()), // hasil hitung fisik
      status: v.union(
        v.literal("draft"),
        v.literal("submitted"),
        v.literal("applied"),
        v.literal("cancelled"),
      ),
      note: v.optional(v.string()),
      startedByName: v.optional(v.string()),
      countedByName: v.optional(v.string()),
      countedAt: v.optional(v.number()),
      appliedByName: v.optional(v.string()),
      appliedAt: v.optional(v.number()),
    }).index("by_status", ["status"]),
  },
  {
    schemaValidation: false,
  },
);

export default schema;
