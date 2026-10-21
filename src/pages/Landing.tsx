import { api } from "@/convex/_generated/api";
import { useAuth } from "@/hooks/use-auth";
import { Logo } from "@/components/Logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Boxes,
  CheckCircle2,
  FlaskConical,
  Layers,
  LogOut,
  ScrollText,
} from "lucide-react";
import { motion } from "framer-motion";
import { Link } from "react-router";
import { useQuery } from "convex/react";

function rupiah(n: number): string {
  return "Rp " + Math.round(n).toLocaleString("id-ID");
}

function tanggalIndo(ms: number): string {
  return new Date(ms).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

export default function Landing() {
  const { isLoading, isAuthenticated, user, signOut } = useAuth();
  const gudangStats = useQuery(api.menu.gudangStats, {});
  const rndStats = useQuery(api.menu.rndStats, {});

  const sudahMasuk = !isLoading && isAuthenticated;
  const rndIzin = user?.rndIzin ?? "tanpa";
  const atasan = user?.warehouseRole === "supervisor";
  const bolehRnd = atasan || rndIzin === "lihat" || rndIzin === "edit";

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.35 }}
      className="relative flex min-h-screen flex-col bg-background text-foreground"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_45%_at_50%_0%,oklch(0.46_0.23_273/0.10),transparent_70%)]"
      />
      {/* Nav */}
      <header className="relative z-40">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl bg-foreground text-background shadow-md">
              <Logo className="size-6" />
            </div>
            <span className="text-lg font-bold tracking-tight">Azane</span>
          </div>
          {sudahMasuk ? (
            <div className="flex items-center gap-2">
              <Badge variant="secondary" className="bg-accent text-accent-foreground">
                {user?.name || user?.email || "Pengguna"}
              </Badge>
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5 text-muted-foreground"
                onClick={() => void signOut()}
              >
                <LogOut className="size-4" /> Keluar
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/auth?returnTo=%2F"
                className="rounded-lg px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                Masuk
              </Link>
              <Link
                to="/auth?mode=signUp&returnTo=%2F"
                className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
              >
                Daftar
              </Link>
            </div>
          )}
        </div>
      </header>

      {/* Pemilih dashboard — fokus utama halaman */}
      <main className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pb-16 sm:px-6">
        <div className="mx-auto mt-6 max-w-2xl text-center sm:mt-10">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-muted-foreground card-soft">
            <Layers className="size-3.5 text-primary" />
            Satu akun tim — dua workspace
          </span>
          <h1 className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl">
            Pilih <span className="text-primary">Dashboard</span>
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground sm:text-base">
            Gudang dan R&amp;D berjalan sebagai aplikasi terpisah dengan sistem
            dan alurnya sendiri — satu akun untuk keduanya. Statistik di bawah
            ikut berubah seiring aktivitas tim, dan dashboard baru dapat
            ditambahkan di sini nanti.
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:mt-10 sm:grid-cols-2">
          {/* Dashboard Gudang */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08, duration: 0.4 }}
            whileHover={{ y: -3 }}
          >
            <Link
              to="/dashboard"
              className="group flex h-full flex-col rounded-3xl border border-border bg-card p-6 shadow-sm transition-shadow hover:shadow-lg card-soft"
            >
              <div className="flex items-start justify-between">
                <div className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <Boxes className="size-6" />
                </div>
                <Badge variant="outline">Operasional harian</Badge>
              </div>
              <h2 className="mt-4 text-xl font-bold tracking-tight">
                Dashboard Gudang
              </h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                Untuk pegawai &amp; atasan gudang: barang masuk–keluar, pindai
                laminate, stok FIFO beserta HPP-nya, defect &amp; retur, sampai
                laporan.
              </p>

              {/* Statistik (bila sudah masuk) */}
              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                {sudahMasuk && gudangStats === undefined ? (
                  <>
                    <Skeleton className="h-16 rounded-xl" />
                    <Skeleton className="h-16 rounded-xl" />
                    <Skeleton className="h-16 rounded-xl" />
                  </>
                ) : sudahMasuk && gudangStats ? (
                  <>
                    <MiniStat nilai={String(gudangStats.produkAktif)} label="Produk" />
                    <MiniStat nilai={String(gudangStats.stok)} label="Stok unit" />
                    <MiniStat nilai={rupiah(gudangStats.nilai)} label="Nilai stok" />
                  </>
                ) : (
                  <AkunPerlu label="Statistik tampil setelah masuk" />
                )}
              </div>

              <div className="mt-4 flex items-center gap-1.5 text-sm font-semibold text-primary">
                Buka Dashboard Gudang
                <span className="transition-transform group-hover:translate-x-1">→</span>
              </div>
            </Link>
          </motion.div>

          {/* Dashboard R&D */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.16, duration: 0.4 }}
            whileHover={{ y: -3 }}
          >
            <Link
              to="/rnd"
              className={
                "group flex h-full flex-col rounded-3xl border bg-card p-6 shadow-sm transition-shadow hover:shadow-lg card-soft " +
                (bolehRnd ? "border-border" : "border-dashed border-border/70")
              }
            >
              <div className="flex items-start justify-between">
                <div className="flex size-12 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                  <FlaskConical className="size-6" />
                </div>
                <Badge variant="outline">
                  Pengembangan produk
                </Badge>
              </div>
              <h2 className="mt-4 text-xl font-bold tracking-tight">
                Dashboard R&amp;D
              </h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                Untuk tim pengembangan produk: pipeline Ide→Rilis, sampel &amp;
                costing, gate berizin atasan, produksi tertaut batch gudang,
                dan omzet ERP. Membukanya butuh{" "}
                <span className="font-medium text-foreground">kode gerbang R&amp;D</span>{" "}
                terpisah dari login utama.
              </p>

              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                {sudahMasuk && rndStats === undefined ? (
                  <>
                    <Skeleton className="h-16 rounded-xl" />
                    <Skeleton className="h-16 rounded-xl" />
                    <Skeleton className="h-16 rounded-xl" />
                  </>
                ) : sudahMasuk && rndStats ? (
                  <>
                    <MiniStat nilai={String(rndStats.proyekAktif)} label="Proyek aktif" />
                    <MiniStat
                      nilai={String(rndStats.menungguPutusan)}
                      label="Gate menunggu"
                    />
                    <MiniStat
                      nilai={
                        rndStats.sinkronTerakhir
                          ? tanggalIndo(rndStats.sinkronTerakhir)
                          : "—"
                      }
                      label="Sinkron ERP"
                    />
                  </>
                ) : sudahMasuk && !bolehRnd ? (
                  <div className="col-span-3 rounded-xl border border-dashed border-border/60 bg-muted/30 px-3 py-3 text-xs text-muted-foreground">
                    <p className="flex items-center justify-center gap-1.5">
                      <ScrollText className="size-3.5" />
                      Anda belum punya izin R&amp;D.
                    </p>
                    <p className="mt-0.5">
                      Minta atasan memberikan izin (Pengaturan → Tim, dengan PIN).
                    </p>
                  </div>
                ) : (
                  <AkunPerlu label="Izin ditentukan atasan setelah masuk" />
                )}
              </div>

              <div
                className={
                  "mt-4 flex items-center gap-1.5 text-sm font-semibold " +
                  (bolehRnd ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")
                }
              >
                {bolehRnd ? "Buka Dashboard R&D" : "Cek izin R&D saya"}
                <span className="transition-transform group-hover:translate-x-1">→</span>
              </div>
            </Link>
          </motion.div>
        </div>

        {/* Bata koneksi antar dashboard */}
        {sudahMasuk && (
          <div className="mx-auto mt-8 w-full max-w-3xl">
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 rounded-2xl border border-border/60 bg-muted/40 px-5 py-3 text-xs text-muted-foreground card-soft">
              <span className="font-semibold text-foreground">Terhubung satu ekosistem:</span>
              {[
                "Produksi R&D ↔ batch FIFO gudang",
                "Omzet ERP → Performa R&D",
                "Izin diatur atasan dengan PIN",
                "Akun & login yang sama",
              ].map((t) => (
                <span key={t} className="flex items-center gap-1.5">
                  <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                  {t}
                </span>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="relative border-t border-border/70 py-6">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-2 px-4 text-sm text-muted-foreground sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <Logo className="size-5" />
            <span className="font-medium">Azane Warehouse &amp; R&amp;D</span>
          </div>
          <span>Stok FIFO, HPP, &amp; pengembangan produk · tim internal</span>
        </div>
      </footer>
    </motion.div>
  );
}

function MiniStat({ nilai, label }: { nilai: string; label: string }) {
  return (
    <div className="rounded-xl bg-muted/50 px-2 py-2.5">
      <p className="truncate text-sm font-bold tabular-nums" title={nilai}>
        {nilai}
      </p>
      <p className="mt-0.5 text-[10px] leading-tight text-muted-foreground">{label}</p>
    </div>
  );
}

function AkunPerlu({ label }: { label: string }) {
  return (
    <div className="col-span-3 rounded-xl bg-muted/50 px-3 py-3 text-xs text-muted-foreground">
      {label}
    </div>
  );
}
