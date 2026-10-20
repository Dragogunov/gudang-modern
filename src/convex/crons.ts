/**
 * Cron Dashboard R&D (spesifikasi bagian E.3):
 * - Sinkron inkremental tiap 30 menit (hariSinkronMundur hari terakhir).
 * - Sinkron penuh sehari sekali pada dini hari WIB (02:00 UTC = 09:00 WIB
 *   untuk deploy bersama; ERP hanya mengirim data, jadi "penuh" = sejak
 *   sangat jauh).
 * Cron ini otomatis terdaftar saat convex dev/deploy (file crons.ts).
 */
import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Inkremental tiap 30 menit.
crons.interval(
  "sinkron-erp-inkremental",
  { minutes: 30 },
  internal.erpSync.syncErpInternal,
  { dipicuOleh: "cron" },
);

// Sinkron penuh dini hari WIB (18:00 UTC = 01:00 WIB) — sejak 3 tahun.
crons.cron(
  "sinkron-erp-penuh-dinihari",
  "0 18 * * *",
  internal.erpSync.syncErpInternal,
  { dipicuOleh: "cron", sejakHari: 1095 },
);

export default crons;
