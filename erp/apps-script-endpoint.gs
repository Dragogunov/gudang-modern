/**
 * Google Apps Script — endpoint ERP untuk Dashboard R&D Azane (Fase 1).
 *
 * CARA PASANG DI SPREADSHEET ERP:
 * 1. Buka spreadsheet ERP (Google Sheets) yang dipakai Azane.
 * 2. Menu Extensions → Apps Script — hapus isi Code.gs, tempel file ini.
 * 3. Project Settings → centang "Show appsscript.json manifest file".
 * 4. Project Settings → Script Properties → tambah properti:
 *      ERP_TOKEN = (token rahasia min. 32 karakter unik)
 * 5. Deploy → New deployment → type "Web app":
 *      Execute as: Me. Who has access: Anyone.
 * 6. Salin Web app URL → isi sebagai env Convex "ERP_URL",
 *    token → env "ERP_TOKEN" (tab Keys Freebuff; jangan pernah di kode).
 *
 * Perilaku:
 *   GET ?token=...&sejak=yyyy-MM-dd → {"baris":[...]} dari sheet
 *   "DATA PENJUALAN" (header baris 3, data mulai baris 4).
 *   Salah/tanpa token → HTTP 401.
 */

const SHEET_PENJUALAN = "DATA PENJUALAN";
const DATA_START = 4; // data mulai baris 4 (header baris 3)

// Pemetaan kolom (huruf → field JSON). Ubah di sini kalau sheet berubah.
const KOLOM = {
  tanggal: "B",
  idTransaksi: "C",
  platform: "E",
  noPesanan: "F",
  kodeProduk: "L",
  namaProduk: "M",
  warna: "N",
  size: "O",
  qty: "P",
  hargaJual: "Q",
  subtotal: "R",
  ongkir: "S",
  diskon: "T",
  totalPenjualan: "W",
  hpp: "AA",
  status: "AB",
};

function doGet(e) {
  const token = (e && e.parameter && e.parameter.token) || "";
  const benar = PropertiesService.getScriptProperties().getProperty("ERP_TOKEN");
  if (!benar || token !== benar) {
    return kirimJson({ error: "Token tidak valid" }, 401);
  }
  const sejak = (e && e.parameter && e.parameter.sejak) || "";

  const sheet = SpreadsheetApp.getActive().getSheetByName(SHEET_PENJUALAN);
  if (!sheet) return kirimJson({ error: "Sheet DATA PENJUALAN tidak ditemukan" }, 500);

  const last = sheet.getLastRow();
  const baris = [];
  for (let r = DATA_START; r <= last; r++) {
    const tgl = nilaiTanggal(sheet, KOLOM.tanggal, r);
    if (!tgl) continue; // baris tanpa tanggal valid → lewati
    if (sejak && tgl < sejak) continue; // filter inkremental
    baris.push({
      sumberBaris: r, // nomor baris sheet = kunci upsert unik
      tanggal: tgl,
      idTransaksi: str(sheet, KOLOM.idTransaksi, r),
      platform: str(sheet, KOLOM.platform, r),
      noPesanan: str(sheet, KOLOM.noPesanan, r),
      kodeProduk: str(sheet, KOLOM.kodeProduk, r),
      namaProduk: str(sheet, KOLOM.namaProduk, r),
      warna: str(sheet, KOLOM.warna, r),
      size: str(sheet, KOLOM.size, r),
      qty: num(sheet, KOLOM.qty, r),
      hargaJual: num(sheet, KOLOM.hargaJual, r),
      subtotal: num(sheet, KOLOM.subtotal, r),
      ongkir: num(sheet, KOLOM.ongkir, r),
      diskon: num(sheet, KOLOM.diskon, r),
      totalPenjualan: num(sheet, KOLOM.totalPenjualan, r),
      hpp: num(sheet, KOLOM.hpp, r),
      status: str(sheet, KOLOM.status, r),
    });
  }
  return kirimJson({ baris }, 200);
}

/** Format sel tanggal → "yyyy-MM-dd" zona Asia/Jakarta (WIB). */
function nilaiTanggal(sheet, kol, r) {
  const v = sheet.getRange(kol + r).getValue();
  if (v instanceof Date) {
    return Utilities.formatDate(v, "Asia/Jakarta", "yyyy-MM-dd");
  }
  if (typeof v === "string") {
    const m = v.match(/(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[0] : null;
  }
  if (typeof v === "number") {
    // Serial date Google Sheets (hari sejak 1899-12-30).
    const d = new Date(Math.round((v - 25569) * 86400 * 1000));
    return Utilities.formatDate(d, "Asia/Jakarta", "yyyy-MM-dd");
  }
  return null;
}

function str(sheet, kol, r) {
  const v = sheet.getRange(kol + r).getValue();
  return v === null || v === undefined ? "" : String(v).trim();
}

function num(sheet, kol, r) {
  const v = sheet.getRange(kol + r).getValue();
  return typeof v === "number" && isFinite(v) ? v : 0;
}

function kirimJson(obj, status) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON)
    .setHttpStatusCode(status);
}
