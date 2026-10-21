import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Sinkron omzet ERP harian — 23:15 WIB (16:15 UTC). Log kegagalan
// dilihat di halaman ERP R&D (rnd_erpSyncLog), tidak memunculkan pesan.
crons.daily(
  "sinkron-erp-harian",
  { hourUTC: 16, minuteUTC: 15 },
  internal.rnd.erp.sinkronCron,
);

export default crons;
