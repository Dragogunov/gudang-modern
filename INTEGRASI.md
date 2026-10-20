# INTEGRASI.md — Dashboard R&D di dalam Azane Warehouse

> Fase 0 (lampiran revisi). Disusun dari **baca langsung kode yang ada**
> (schema.ts, analytics.ts engine + bundle, users.ts, settings.ts, opname.ts,
> chat.ts, index.css, warehouse.ts), bukan dari asumsi.
> **Menunggu persetujuan Anda sebelum Fase 1 ditulis.**

---

## 1. Tabel gudang yang ada & kolom pentingnya

| Tabel | Kolom penting | Dipakai R&D untuk |
|---|---|---|
| `users` | `name`, `email`, `image`, `warehouseRole` ("staff"/"supervisor"), `pinHash`/`pinSalt` (PIN atasan), `blocked`/`blockedAt`, `rndRole` (kolom Fase-1 kemarin, akan dinonaktifkan — lihat §6) | izin R&D baru ("tanpa"/"lihat"/"edit") di samping peran lama |
| `products` | `code` (isi barcode, unik), `name`, `color`, `size`, `unit`, `defaultCost`, `sellingPrice`, `defectSellingPrice`, `imageUrl`, `archived`, `dead`/`deadAt`/`deadNote` | tautan proyek R&D ↔ produk lewat `series` = bagian `code` sebelum `-` pertama; warna & size untuk size-curve |
| `stockBatches` | `productId`, `quantity`, `initialQuantity`, `unitCost` (HPP batch), `supplierId`, `receivedAt`, `orderedAt`, `note` | **HPP aktual FIFO** vs HPP costing; tautan batch hasil produksi ke `rnd_produksi`; lead time aktual (`orderedAt`→`receivedAt`) |
| `movements` | `type` in/out, `quantity`, `unitCost`, `allocations` (FIFO), `totalHpp`, `platform`, `expedition`, `outCategory` ("sale"/"kol"/"sample"/"konten"/"lainnya"), `isReturn`, `returnReason`, `toDefect`, `returnDirection` ("customer"/"supplier"), `reference`, `orderAt`, `movedAt`, `source` | qty terjual (hanya `outCategory="sale"`, non-retur); kategori non-penjualan direkap terpisah; retur customer/supplier + alasan; SLA dari `orderAt` |
| `defectBatches` + `defectMovements` | batch terpisah: `unitCost` HPP defect, `source` ("return"/"manual"/"opname"), `keterangan`, `severity` ("minor"/"major"), `photos`; movement pakai `origin` | persentase defect per series/warna/size/konveksi; distribusi jenis kerusakan (`keterangan`) & tingkat minor/major |
| `suppliers` | `name`, `phone`, `note`, `archived` | daftar konveksi/pemasok R&D (dipakai ulang, tidak diduplikasi) |
| `stockOpnames` | `systemQty`, `countedQty`, `status` draft→submitted→applied, `startedByName`, `countedByName`, `appliedByName`, audit trail lengkap | **pola audit-trail untuk persetujuan gate**; selisih opname berulang sebagai peringatan di Detail Proyek |
| `appSettings` | `platforms`, `expeditions`, `lowStockThreshold`, `analyticsParams` (12 parameter: ambang slow/dead, leadTimeDays/Max, biayaSimpanPct, slaJam, opnameRepeatCount, dll.) | **pilihan platform kanal penjualan** untuk filter per-platform; parameter analytics dibaca, TIDAK dibuat kembar |
| `chatMessages`, `chatPresence` | `authorId`, `body`, `mentions[]`, `createdAt`; presence `lastActive`/`lastRead` | utas diskusi per proyek (Fase 3) memakai komponen chat yang ada |
| `rndProyek`, `rndRiwayatTahap`, `rndSampel`, `rndCosting`, `rndLog`, `erpPenjualan`, `erpAgregatHarian`, `erpSyncLog`, `rndPengaturan` | tabel R&D Fase 1 kemarin | akan **dinamai ulang ke awalan `rnd_`** dan disesuaikan (lihat §6) |

## 2. Pemetaan kebutuhan R&D → data gudang (tanpa duplikasi)

| Kebutuhan R&D | Sumber | Cara |
|---|---|---|
| Produk & `kodeProduk`/series/warna/size | `products.code`, `name`, `color`, `size` | series = ekstraksi `code.split("-")[0]` (fungsi `ekstrakSeries` yang sudah dites dipertahankan); proyek menyimpan `series` + daftar `kodeProduk` |
| HPP aktual | `stockBatches.unitCost` (FIFO) | rata-rata tertimbang batch terbuka per kode produk; **selisih HPP (%) = (HPP aktual batch − hppTotal costing) / hppTotal costing × 100** — menggantikan pembanding HPP dari ERP |
| Qty terjual (sell-through) | `movements` type="out" | **hanya** `outCategory = "sale"` dan `isReturn ≠ true`; kategori kol/sample/konten/lainnya ditampilkan terpisah dan TIDAK masuk sell-through |
| Persentase defect | `defectMovements` (in) + `defectBatches.severity`/`keterangan` | defect% = qty defect masuk / qty barang masuk (`movements` type="in", non-retur, non-toDefect) per series/konveksi; distribusi by `severity` (minor/major) & `keterangan` |
| Rasio retur | `movements` `isReturn=true` | retur customer (type="in") ÷ qty keluar penjualan normal; alasan terbanyak dari `returnReason` → masukan ide produk; retur ke supplier (type="out") = indikator kualitas supplier |
| Lead time aktual | `stockBatches.orderedAt` → `receivedAt` per `supplierId` | sebagai "lead time aktual" (termasuk konveksi sampel jika konveksi = `suppliers.name`) |
| Kualitas supplier | gabungan 3 sumber | skor = f(on-time lead time, defect% per konveksi, retur-ke-supplier per supplier) |
| Opname berulang | `stockOpnames` | fungsi `repeatOffenders` analytics → peringatan di Detail Proyek produk terkait |
| Parameter analytics | `appSettings.analyticsParams` | dibaca langsung; R&D hanya menambah parameter khusus di `rnd_pengaturan` |
| Omzet & gross profit | **ERP saja** | satu-satunya sinkron eksternal; HPP/stok/retur TIDAK dari ERP ( sudah salah di desain kemarin — dikoreksi ) |

## 3. Fungsi analytics yang bisa dipakai ulang

Engine `src/lib/analytics.ts` (murni, mudah diimpor dari modul R&D):

| Fungsi/struktur | Isi | Pemanggilan R&D |
|---|---|---|
| `getAnalyticsBundle` (convex/analytics.ts, query) | products, batches, movements utuh, opnames, suppliers, defectMovements, history per produk (lastOutAt/firstInAt) | `useQuery(api.analytics.getAnalyticsBundle, { start, end })` dengan filter periode yang sama |
| `computeAnalytics(bundle, params)` | rows per SKU: `stock`, `stockValue`, `avgHpp`, `inQty`/`outQty`, `daysIdle`, `velocity` ("slow"/"dead"), `daysOfStock`, `rop`, `fifoCompliance` | dipanggil dengan params dari `appSettings.analyticsParams`; untuk status persediaan produk baru (aman/slow/dead) & days-of-stock |
| `result.rows` / `result.slowRows` / `result.deadRows` | per-SKU lengkap | dasar KPI "nilai persediaan produk baru" dan rekomendasi dari days-of-stock |
| `result.retur.byReason/bySku/bySeries` | agregat retur | alasan retur terbanyak → masukan ide; rasio retur per produk |
| `result.notifications` | daftar peringatan (stok habis, restock, dead stock, selisih opname berulang, SLA) | dipakai sebagai sumber peringatan di Ringkasan R&D untuk produk yang tertaut proyek |
| `localDateKey`, `localDayRange`, `lastNDaysRange` (src/lib/warehouse.ts) | util tanggal WIB | dipakai untuk bucketing harian konsisten dengan dashboard gudang |

Catatan: `computeAnalytics` menambahkan durasi O(jumlah sku × transaksi) per panggilan. Untuk R&D hanya butuh subset — saya akan **memanggil engine yang sama** (bukan menulis ulang logikanya) lalu memfilter rows ke kode produk yang tertaut proyek R&D, agar tidak ada duplikasi formula.

## 4. Peran & konfirmasi PIN yang sudah ada (dipakai apa adanya)

- **Peran gudang**: `warehouseRole` "staff"/"supervisor" — diubah HANYA lewat
  `settings.setUserRoleWithPin` (Pengaturan → Tim, wajib PIN atasan; pegawai
  tidak bisa mempromosikan diri; akun baru = staff).
- **PIN**: `pinHash`/`pinSalt` per user, hash PBKDF2-SHA256 100k iterasi;
  verifikasi lewat mutation `settings.verifyPin` (mengembalikan boolean di
  sisi server); atasan tanpa PIN ditolak dengan pesan jelas.
- **Blokir**: `users.blocked` → sesi dihapus (`users.ts:deleteUserSessions`,
  `blockUser`), AppShell menendang otomatis — R&D mewarisi ini tanpa kerja
  tambahan.
- **Izin R&D (baru, lampiran)**: kolom `users.rndIzin`: "tanpa" (default semua
  pengguna lama) / "lihat" / "edit". Atasan = selalu akses penuh R&D. Mengubah
  izin R&D juga lewat Pengaturan → Tim dengan PIN (mengikuti pola
  `setUserRoleWithPin`, bukan jalur baru tanpa PIN).
- **Gate**: pola audit-trail opname — `rnd_gatePengajuan` mencatat
  pengusul/waktu/status, dan persetujuan atasan mencatat penyetuju/waktu/PIN
  terverifikasi (PIN tidak disimpan, hanya fakta terverifikasi).

## 5. Yang kurang / tidak cocok + usulan

| # | Temuan | Usulan |
|---|---|---|
| 1 | **Sisa implementasi Fase-1 kemarin** memakai nama tanpa awalan (`rndProyek` dll.), peran `rndRole` 4 tingkat, dan HPP/performa dari ERP — bertentangan dengan revisi ini | Migrasi kecil sekali jalan: rename tabel ke `rnd_*` (tabel masih kecil, aman), ganti model izin ke `rndIzin` "tanpa/lihat/edit", perkecil ERP hanya ke omzet, hapus kolom hpp dari erp cache. Kerugian me-rebek-kan sedikit kode kemarin jauh lebih kecil daripada kompromi desain |
| 2 | Bottom-nav HP memakai grid 9 kolom & floating nav desktop — **tidak boleh nambah item** | Satu entri "R&D" (menggantikan slot lokal? tidak — nav saat ini tepat 9 item dengan 8 nav + 1 chat… lihat rincian di bawah) |
| 3 | Nav gudang saat ini: 8 halaman + 1 tombol Chat = **9 item persis** | Menambah "R&D" menyebabkan 10 → grid harus diubah ke `grid-cols-10` atau 2×5. Ini **perubahan tampilan nav** — perlu persetujuan Anda: (a) grid 10 kolom (item lebih rapat di HP kecil), atau (b) R&D hanya di floating nav desktop + kartu aksi cepat di Beranda untuk HP. Rekomendasi saya: **(b)** — tanpa merusak ergonomi nav |
| 4 | Barang keluar kategori "sample" (untuk konten/sampel brand) TIDAK terpisah dari sampel pengembangan R&D | Definisi KPI: sell-through hanya "sale"; sampel R&D dicatat sebagai proyek tersendiri dengan qty produksi rencana, bukan pergerakan stok; halaman rekonsiliasi menampilkan kategori non-sale terpisah |
| 5 | Tidak ada field "tgl target rilis aktual vs rencana" di batch (rilis produk gudang tidak diketahui dari batch) | Proyek R&D menyimpan `targetRilis` + `tanggalRilis` (input manual atasan, atau trigger saat produksi batch pertama masuk) |
| 6 | `defectBatches.keterangan` bebas teks — distribusi "jenis kerusakan" perlu klasifikasi | Validasi ringan: daftar klasifikasi disimpan di `rnd_pengaturan` (list master jenis kerusakan), input dipilih dari daftar (opsional teks);
   tiap update keterangan defect didefinisikan: baru = token fisik pilih dari daftar |
| 7 | Chat saat ini satu ruangan global | Utas per proyek = menambah field `rndProyekId` di `chatMessages`? **Tidak boleh ubah tabel gudang.** Usulan: chat proyek di tabel sendiri `rnd_chat` dengan komponen UI yang sama — komponen ChatSidebar difaktorkan agar bisa dipakai dengan sumber data berbeda (Fase 3) |
| 8 | Label QR saat ini untuk batch/defect, isi = kode produk | Label sampel R&D: QR berisi path `/dashboard/rnd/:id?sampel=versi`; komponen print QR yang ada dipakai ulang (Fase 3) |

## 6. Rencana utama perubahan (meminta persetujuan)

1. **Rename & rapikan tabel R&D** (sekali): `rndProyek → rnd_proyek`,
   `rndSampel → rnd_sampel`, dst.; tabel jadi: `rnd_proyek`, `rnd_riwayatTahap`,
   `rnd_gatePengajuan` (baru, pola opname), `rnd_sampel`, `rnd_costing`,
   `rnd_produksi` (dengan `batchId` referensi batch gudang),
   `rnd_research` (riset & ide — Fase 3),
   `rnd_pengaturan`, `rnd_log`, `rnd_erpPenjualan`, `rnd_erpAgregatHarian`,
   `rnd_erpSyncLog`. Hapus `rndRole` dari users; ganti `rndIzin`.
2. **ERP diperkecil** seperti lampiran: kolom `tanggal, idTransaksi, platform,
   noPesanan, kodeProduk, series, qty, totalPenjualan, status, dihitung`
   (tanpa ongkir/diskon/hpp). Apps Script dikoreksi sesuai kolom B,C,E,F,L,P,W,AB,
   aturan dihitung sama (dua contoh tes dipertahankan).
3. **Halaman baru `src/features/rnd/`** dan fungsi `convex/rnd/` —
   sesuai lampiran; halaman R&D kemarin dipindah/di-adjust ke sana dengan
   rute yang sama.
4. **Halaman rekonsiliasi** kecil (Fase 2): qty ERP vs qty barang keluar
   penjualan normal per series per periode (dipilih dari filter periode global).
5. INTEGRASI.md ini disimpan di root repo sebagai dokumen hidup dan diperbarui
   tiap fase.

---

**Tunggu persetujuan Anda** atas: poin §5.3 (pilihan tata letak nav (a) atau (b)),
§5.7 (chat proyek di tabel terpisah, bukan menambah kolom ke chatMessages gudang),
dan §6.1 (rename tabel R&D + ganti model izin). Setelah disetujui, saya lanjut
Fase 1 sesuai pembagian fase lampiran.
