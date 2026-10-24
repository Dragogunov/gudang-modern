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

      // IZIN akses Dashboard R&D (terpisah dari peran gudang di atas).
      // "tanpa" / undefined = tidak melihat halaman R&D sama sekali;
      // "lihat" = hanya melihat; "edit" = input proyek/sampel/costing.
      // Atasan (warehouseRole "supervisor") SELALU akses penuh R&D.
      // Diubah atasan lewat Pengaturan → Tim dengan PIN (pola setUserRoleWithPin).
      rndIzin: v.optional(
        v.union(v.literal("tanpa"), v.literal("lihat"), v.literal("edit")),
      ),
    }).index("email", ["email"]), // index for the email. do not remove or modify

    // Katalog produk. Kode ini adalah isi barcode/QR dari dashboard cetak resi.
    products: defineTable({
      code: v.string(), // kode produk (isi barcode) — unik
      name: v.string(), // nama produk
      color: v.string(), // warna
      size: v.string(), // size
      unit: v.string(), // satuan (pcs, lusin, dsb)
      // Kategori produk (mis. "Dress", "Khimar") — pengelompokan Stock List
      // & laporan chat WhatsApp. Optional: produk lama tanpa kategori tetap
      // tampil di grup "Tanpa Kategori" sampai diisi.
      category: v.optional(v.string()),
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

    // Daftar kategori produk (Dress, Khimar, …) — dikelola lewat
    // Pengaturan → Katalog. Produk memakai nama (string `category`); daftar
    // ini adalah "whitelist" agar form cukup pilih dropdown.
    productCategories: defineTable({
      name: v.string(),
    }).index("by_name", ["name"]),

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

    /* ---------------------------------------------------------------- */
    /* DASHBOARD R&D — tabel dengan awalan rnd_ (revisi lampiran)        */
    /* R&D hanya MEMBACA data gudang; tidak ada referensi mengubah.      */
    /* ---------------------------------------------------------------- */

    // Proyek pengembangan produk (series Azane).
    rnd_proyek: defineTable({
      nama: v.string(),
      series: v.string(),
      kategori: v.union(
        v.literal("Dress"),
        v.literal("One Set"),
        v.literal("Pashmina"),
        v.literal("Khiban"),
        v.literal("Lainnya"),
      ),
      deskripsi: v.optional(v.string()),
      pic: v.optional(v.string()), // nama PIC
      tanggalMulai: v.number(),
      targetRilis: v.optional(v.number()),
      tahap: v.union(
        v.literal("Ide"),
        v.literal("Riset"),
        v.literal("Desain"),
        v.literal("Sampel"),
        v.literal("Revisi"),
        v.literal("Approval"),
        v.literal("Produksi"),
        v.literal("QC"),
        v.literal("Rilis"),
        v.literal("Evaluasi"),
        v.literal("Selesai"),
        v.literal("Dibatalkan"),
      ),
      prioritas: v.union(
        v.literal("Tinggi"),
        v.literal("Sedang"),
        v.literal("Rendah"),
      ),
      // Skor ide (input saat pembuatan proyek).
      skorDampak: v.optional(v.number()), // 1-5
      skorKelayakan: v.optional(v.number()), // 1-5
      skorBiaya: v.optional(v.number()), // 1-5
      targetHargaJual: v.optional(v.number()),
      targetHPP: v.optional(v.number()),
      targetQtyProduksi: v.optional(v.number()),
      statusGate1: v.optional(
        v.union(v.literal("Belum"), v.literal("Go"), v.literal("No-Go")),
      ),
      statusGate2: v.optional(
        v.union(v.literal("Belum"), v.literal("Go"), v.literal("No-Go")),
      ),
      statusGate3: v.optional(
        v.union(v.literal("Belum"), v.literal("Go"), v.literal("No-Go")),
      ),
      tanggalRilis: v.optional(v.number()),
      catatan: v.optional(v.string()),
      tanggalUpdateTahap: v.number(),
      // Soft delete — proyek tidak benar-benar dihapus.
      dihapus: v.optional(v.boolean()),
      createdBy: v.optional(v.id("users")),
    })
      .index("by_tahap", ["tahap"])
      .index("by_series", ["series"])
      .index("by_pic", ["pic"]),

    // Riwayat perpindahan tahap proyek (audit trail + durasi per tahap).
    rnd_riwayatTahap: defineTable({
      proyekId: v.id("rnd_proyek"),
      dariTahap: v.string(),
      keTahap: v.string(),
      tanggal: v.number(),
      oleh: v.optional(v.string()), // nama user
      olehId: v.optional(v.id("users")),
      alasanPaksaLanjut: v.optional(v.string()),
    }).index("by_proyek", ["proyekId", "tanggal"]),

    // Pengajuan & persetujuan gate — pola audit trail stock opname:
    // catat siapa mengusulkan, siapa menyetujui (verifikasi PIN di server),
    // kapan, dan alasan. PIN tidak pernah disimpan di tabel ini.
    rnd_gatePengajuan: defineTable({
      proyekId: v.id("rnd_proyek"),
      gate: v.union(v.literal("1"), v.literal("2"), v.literal("3")),
      status: v.union(v.literal("Usul"), v.literal("Setuju"), v.literal("Tolak")),
      diusulkanNama: v.optional(v.string()),
      usulWaktu: v.number(),
      catatanUsul: v.optional(v.string()),
      diputusNama: v.optional(v.string()), // atasan penyetuju (PIN terverifikasi)
      putusWaktu: v.optional(v.number()),
    }).index("by_proyek", ["proyekId", "usulWaktu"]),

    // Sampel fisik per proyek (versi/revisi).
    rnd_sampel: defineTable({
      proyekId: v.id("rnd_proyek"),
      versi: v.number(),
      konveksi: v.optional(v.string()), // cocok dengan daftar suppliers
      tanggalKirim: v.optional(v.number()),
      tanggalTerima: v.optional(v.number()),
      biayaSampel: v.optional(v.number()),
      status: v.union(
        v.literal("Dikerjakan"),
        v.literal("Diterima"),
        v.literal("Revisi"),
        v.literal("Disetujui"),
        v.literal("Ditolak"),
      ),
      catatanRevisi: v.optional(v.string()),
      // Foto lampiran sampel (Convex storage, maks 3) — Fase 3,
      // memakai mekanisme upload + kompresi yang sama dengan foto gudang.
      photos: v.optional(v.array(v.id("_storage"))),
      createdBy: v.optional(v.id("users")),
    }).index("by_proyek", ["proyekId", "versi"]),

    // Versi costing per proyek (HPP dihitung di lib/kpi.ts, tidak disimpan).
    // HPP AKTUAL dibaca dari stockBatches (FIFO) — bukan dari ERP.
    rnd_costing: defineTable({
      proyekId: v.id("rnd_proyek"),
      kodeProduk: v.optional(v.string()),
      konsumsiKainMeter: v.optional(v.number()),
      hargaPerMeter: v.optional(v.number()),
      biayaKain: v.optional(v.number()),
      biayaJahit: v.optional(v.number()),
      biayaAksesori: v.optional(v.number()),
      biayaPackaging: v.optional(v.number()),
      biayaQC: v.optional(v.number()),
      biayaLain: v.optional(v.number()),
      hargaJual: v.optional(v.number()),
      versiCosting: v.number(),
      tanggal: v.number(),
      catatan: v.optional(v.string()),
      createdBy: v.optional(v.id("users")),
    }).index("by_proyek", ["proyekId", "versiCosting"]),

    // Rencana produksi per proyek — KONEKSI dua arah dengan gudang melalui
    // batchId: produksi R&D yang telah diterima gudang ditautkan ke batch
    // FIFO stockBatches (nilai unitCost batch dipakai sebagai HPP aktual).
    // Server memvalidasi series batch = series proyek saat menautkan.
    rnd_produksi: defineTable({
      proyekId: v.id("rnd_proyek"),
      konveksi: v.optional(v.string()), // cocok dengan daftar suppliers
      qty: v.number(), // jumlah pcs yang dikerjakan
      tanggalKirim: v.optional(v.number()),
      tanggalTerima: v.optional(v.number()),
      biayaProduksi: v.optional(v.number()),
      status: v.union(
        v.literal("Rencana"),
        v.literal("Diproduksi"),
        v.literal("Diterima"),
        v.literal("QC Lulus"),
        v.literal("Ada Reject"),
      ),
      // Batch gudang hasil produksi ini (stockBatches) — kosong bila barang
      // belum masuk gudang atau belum ditautkan atasan/editor.
      batchId: v.optional(v.id("stockBatches")),
      catatan: v.optional(v.string()),
      createdBy: v.optional(v.id("users")),
    }).index("by_proyek", ["proyekId"]),

    /* PO KONVEKSI (revisi satu login) — daftar PO produksi dengan matriks
       ukuran × tahap per baris, seperti sheet "LIST PO KONVEKSI" yang
       selama ini manual di Google Sheets.
       - Baris boleh linked ke rnd_proyek (untuk rekap HPP/harga jual dari
         costing) atau berdiri sendiri (PO umum tanpa proyek).
       - Breakdown per ukuran fleksibel (nama ukuran bebas per baris):
         qtyPO (jumlah dipesan) → cutting → finishing → jadi (sudah jadi).
       - Tahap berupa jumlah (bukan buffer/lock): editor mengisi angka langsung;
         koreksi tinggal edit inline, riwayat tetap tercatat di rnd_log.
       - Terkirim ditandai tanggal di baris (bukan per ukuran) — praktis,
         cocok dengan pembelian yang biasanya dikirim bersamaan. */
    rnd_po: defineTable({
      proyekId: v.optional(v.id("rnd_proyek")),
      tanggalPO: v.number(), // tanggal PO (ms)
      series: v.string(),
      warna: v.string(),
      konveksi: v.optional(v.string()),
      // jenis untuk rekap QTY Abaya/Khimar (default "lainnya").
      jenis: v.optional(
        v.union(v.literal("abaya"), v.literal("khimar"), v.literal("lainnya")),
      ),
      // Matriks ukuran × tahap (kolom list PO/jadi dst fleksibel per baris).
      ukuran: v.optional(
        v.array(
          v.object({
            ukuran: v.string(), // "S", "M", "L", "XL", "Khiban", "Free", …
            qtyPO: v.number(), // jumlah pcs dipesan (kolom LIST PO)
            cutting: v.number(),
            finishing: v.number(),
            jadi: v.number(), // sudah jadi (siap kirim/diterima gudang)
          }),
        ),
      ),
      /* PO multi-warna (meniru sheet "LIST PO"): satu baris PO (tanggal +
         series) bisa memuat beberapa warna, dan TIAP WARNA punya matriks
         ukuran × tahap sendiri dengan angka yang berbeda.
         - Baris baru: warnaItems terisi, kolom `ukuran` flat tidak dipakai.
         - Baris lama (single warna): fallback dibaca dari warna + ukuran
           lama oleh listPo, jadi tanpa migration data. */
      warnaItems: v.optional(
        v.array(
          v.object({
            warna: v.string(),
            ukuran: v.array(
              v.object({
                ukuran: v.string(),
                qtyPO: v.number(),
                cutting: v.number(),
                finishing: v.number(),
                jadi: v.number(),
              }),
            ),
          }),
        ),
      ),
      tanggalKirim: v.optional(v.number()), // terkirim dari konveksi (ms)
      // Harga opsional per pcs: otomatis disarankan dari costing proyek
      // saat linked, tapi boleh ditimpa manual untuk PO tanpa proyek.
      hppPerPcs: v.optional(v.number()),
      hargaJualPerPcs: v.optional(v.number()),
      catatan: v.optional(v.string()),
      dihapus: v.optional(v.boolean()),
      createdBy: v.optional(v.id("users")),
    }).index("by_tanggal", ["tanggalPO"]),

    /* GERBANG R&D — login kedua yang terpisah dari akun gudang.
       Satu dokumen (key "rnd") menyimpan hash Kode Masuk R&D (PBKDF2,
       algoritma yg sama dengan PIN atasan), pembatas percobaan, dan
       info perubahan. Bila aktif=true, semua pengguna (termasuk atasan)
       harus membuka gerbang dengan kode ini sebelum menulis di R&D. */
    rnd_kunci: defineTable({
      key: v.string(), // "rnd"
      aktif: v.boolean(),
      kodeHash: v.optional(v.string()), // PBKDF2 (settings.hashPin)
      kodeSalt: v.optional(v.string()),
      percobaan: v.number(), // gagal beruntun sejak sukses terakhir
      blokSampai: v.optional(v.number()), // kunci sementara usai 5 gagal
      diubahNama: v.optional(v.string()),
      diubahWaktu: v.optional(v.number()),
    }).index("by_key", ["key"]),

    // Sesi gerbang: satu baris per pembukaan kode (kedaluarsa 12 jam).
    // Tidak menyimpan kode — hanya fakta bahwa sesi valid per user.
    rnd_sesiLogin: defineTable({
      userId: v.id("users"),
      waktuBuka: v.number(),
      kadaluarsaWaktu: v.number(),
    }).index("by_user", ["userId"]),

    /* FASE 3 — kolaborasi & riset */

    // Utas chat per proyek — tabel sendiri (bukan menambah kolom ke
    // chatMessages gudang, sesi keputusan §5.7): komponen UI menyusul.
    rnd_chat: defineTable({
      proyekId: v.id("rnd_proyek"),
      authorId: v.id("users"),
      authorNama: v.optional(v.string()),
      body: v.string(),
      mentions: v.optional(v.array(v.id("users"))), // id user yang di-tag
      createdAt: v.number(),
    }).index("by_proyek", ["proyekId", "createdAt"]),

    // Gudang ide & riset (Fase 3): backlog sumber penambahan proyek.
    // Ide layak jadi proyek → status "Dipakai" + proyekId terisi.
    rnd_research: defineTable({
      judul: v.string(),
      catatan: v.optional(v.string()),
      sumber: v.optional(
        v.union(
          v.literal("internal"),
          v.literal("retur"), // masukan dari riwayat retur gudang
          v.literal("ulasan"),
          v.literal("tren"),
          v.literal("lainnya"),
        ),
      ),
      status: v.union(
        v.literal("Ide"),
        v.literal("Riset"),
        v.literal("Dipakai"),
        v.literal("Dibuang"),
      ),
      proyekId: v.optional(v.id("rnd_proyek")), // terisi saat dipadankan
      tanggalUpdate: v.number(),
      createdBy: v.optional(v.id("users")),
    }).index("by_status", ["status"]),

    // Log aktivitas R&D (helper di setiap mutation penting).
    rnd_log: defineTable({
      waktu: v.number(),
      userId: v.optional(v.id("users")),
      userName: v.optional(v.string()),
      aksi: v.string(),
      tabel: v.string(),
      dokumenId: v.optional(v.string()),
      detail: v.optional(v.string()),
    }).index("by_waktu", ["waktu"]),

    /* Cache omzet ERP — satu-satunya sinkron eksternal (baca saja).
       Stok, retur, dan HPP TIDAK disinkronkan dari ERP (revisi lampiran).
       HANYA ditulis oleh fungsi internal sinkronisasi (Fase 2). */

    // Baris penjualan mentah dari ERP (Google Sheets) — hanya omzet.
    rnd_erpPenjualan: defineTable({
      sumberBaris: v.number(), // nomor baris di sheet (kunci upsert)
      tanggal: v.string(), // "yyyy-MM-dd" (WIB)
      idTransaksi: v.optional(v.string()),
      platform: v.optional(v.string()),
      noPesanan: v.optional(v.string()),
      kodeProduk: v.optional(v.string()),
      series: v.optional(v.string()),
      qty: v.optional(v.number()),
      totalPenjualan: v.optional(v.number()),
      status: v.optional(v.string()),
      dihitung: v.boolean(), // aturan hitung di src/convex/lib/erpRules.ts
    })
      .index("by_sumberBaris", ["sumberBaris"])
      .index("by_tanggal", ["tanggal"]),

    // Rekap harian untuk dashboard (dihitung dari baris dihitung=true).
    rnd_erpAgregatHarian: defineTable({
      tanggal: v.string(), // "yyyy-MM-dd" (WIB)
      platform: v.optional(v.string()),
      series: v.optional(v.string()),
      kodeProduk: v.optional(v.string()),
      qty: v.number(),
      totalPenjualan: v.number(),
    })
      .index("by_tanggal", ["tanggal"])
      .index("by_kodeProduk_tanggal", ["kodeProduk", "tanggal"]),

    // Log hasil sinkronisasi ERP.
    rnd_erpSyncLog: defineTable({
      waktuMulai: v.number(),
      waktuSelesai: v.optional(v.number()),
      status: v.union(v.literal("berhasil"), v.literal("gagal"), v.literal("jalan")),
      jumlahBaris: v.optional(v.number()),
      pesanError: v.optional(v.string()),
      dipicuOleh: v.union(v.literal("cron"), v.literal("manual")),
    }).index("by_waktuMulai", ["waktuMulai"]),

    // Parameter khusus R&D (satu dokumen, key "rnd") — parameter analytics
    // gudang TIDAK diduplikasi; dibaca dari appSettings.analyticsParams.
    rnd_pengaturan: defineTable({
      key: v.string(),
      targetMarginPersen: v.number(), // default 55
      targetSellThrough14Hari: v.number(), // % default 30
      targetSellThrough30Hari: v.number(), // % default 55
      batasRasioRetur: v.number(), // % default 8
      batasRejectRate: v.number(), // % default 3
      batasRevisiSampel: v.number(), // versi, default 3
      batasHariMacetPerTahap: v.number(), // hari, default 14
      toleransiSelisihHPP: v.number(), // % default 5 (aktual batch vs costing)
      bobotDampak: v.number(), // default 40
      bobotKelayakan: v.number(), // default 35
      bobotBiaya: v.number(), // default 25
      batasSkorIde: v.number(), // default 3 (Gate 1)
      toleransiRilis: v.number(), // hari, default 3
      hariSinkronMundur: v.number(), // hari, default 90 (Fase 2)

      // KONSI SPREADSHEET ERP (revisi: diisi lewat UI halaman ERP, bukan
      // hanya tab Keys). Token rahasia — tidak pernah dikirim ke klien;
      // koneksi di database dipakai dulu, env (tab Keys) menjadi fallback.
      erpUrl: v.optional(v.string()),
      erpToken: v.optional(v.string()),
    }).index("by_key", ["key"]),
  },
  {
    schemaValidation: false,
  },
);

export default schema;
