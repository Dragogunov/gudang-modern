import { motion } from "framer-motion";
import {
  ArrowRight,
  Boxes,
  ClipboardList,
  LayoutDashboard,
  QrCode,
  ScanLine,
  Warehouse,
} from "lucide-react";
import { Link } from "react-router";

const features = [
  {
    icon: ScanLine,
    title: "Scan Barcode / QR",
    desc: "Arahkan kamera HP ke barcode produk — kode, nama, warna, dan size terisi otomatis.",
  },
  {
    icon: Boxes,
    title: "Stok Masuk & Keluar",
    desc: "Catat barang masuk per batch dan barang keluar cukup dengan dua ketukan jari.",
  },
  {
    icon: ClipboardList,
    title: "FIFO Otomatis",
    desc: "Barang keluar selalu diambil dari batch paling tua. Tidak ada stok menginap terlalu lama.",
  },
  {
    icon: LayoutDashboard,
    title: "Laporan Atasan",
    desc: "Pegawai input, atasan memantau rekap harian dan kartu stok dalam satu dashboard.",
  },
];

const steps = [
  {
    n: "1",
    title: "Scan",
    desc: "Pegawai memindai barcode dari aplikasi cetak resi Anda.",
  },
  {
    n: "2",
    title: "FIFO jalan sendiri",
    desc: "Sistem memilih batch tertua yang masih ada stoknya.",
  },
  {
    n: "3",
    title: "Terkonfirmasi",
    desc: "Barang keluar hari itu langsung terekap di laporan.",
  },
];

export default function Landing() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
      className="min-h-screen bg-background text-foreground"
    >
      {/* Nav */}
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Warehouse className="size-5" />
            </div>
            <span className="text-lg font-bold tracking-tight">GudangKu</span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/auth"
              className="hidden rounded-lg px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:block"
            >
              Masuk
            </Link>
            <Link
              to="/auth"
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
            >
              Buka Dashboard
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_0%,oklch(0.5_0.19_268/0.08),transparent_70%)]"
        />
        <div className="relative mx-auto flex w-full max-w-6xl flex-col items-center px-4 pt-16 pb-20 text-center sm:px-6 sm:pt-24">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground card-soft">
            <QrCode className="size-3.5 text-primary" />
            Sistem FIFO otomatis untuk gudang Anda
          </span>
          <h1 className="mt-6 max-w-3xl text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-6xl">
            Dashboard gudang yang enak dipakai{" "}
            <span className="text-primary">dari HP</span>
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
            Pegawai cukup scan barcode — nama produk, warna, dan size langsung
            terisi otomatis. Barang keluar dihitung FIFO, rekap harian jadi
            sendiri. Versi 1: stok masuk &amp; keluar, siap dipakai hari ini.
          </p>
          <div className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
            <Link
              to="/auth"
              className="group inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-7 text-base font-semibold text-primary-foreground shadow-lg shadow-primary/25 transition-all hover:bg-primary/90 hover:shadow-primary/30 sm:w-auto"
            >
              Mulai Sekarang
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <Link
              to="/auth"
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-border bg-card px-7 text-base font-semibold text-foreground transition-colors hover:bg-accent sm:w-auto card-soft"
            >
              Masuk sebagai Pegawai
            </Link>
          </div>

          {/* Mock scan card */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15, duration: 0.5 }}
            className="mt-14 w-full max-w-md rounded-2xl border border-border bg-card p-5 text-left card-soft"
          >
            <div className="flex items-center justify-between border-b border-border/70 pb-3">
              <span className="text-sm font-semibold">Barang Keluar</span>
              <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-semibold text-accent-foreground">
                FIFO
              </span>
            </div>
            <div className="mt-3 flex items-center gap-3">
              <div className="flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <ScanLine className="size-6" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">
                  Kemeja Flanel · Biru Navy · M
                </p>
                <p className="text-xs text-muted-foreground">
                  KBL-001 · diambil dari batch 30 hari lalu
                </p>
              </div>
              <div className="ml-auto text-right">
                <p className="text-lg font-bold leading-none">2</p>
                <p className="text-xs text-muted-foreground">pcs</p>
              </div>
            </div>
            <div className="mt-3 rounded-lg bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              ✓ Terinput otomatis ke rekap hari ini
            </div>
          </motion.div>
        </div>
      </section>

      {/* Features */}
      <section className="border-t border-border/70 bg-muted/40 py-20">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Semua yang gudang butuhkan, di versi pertama
            </h2>
            <p className="mt-3 text-muted-foreground">
              Sederhana, cepat, dan fokus pada alur kerja pegawai gudang.
            </p>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2">
            {features.map((f, i) => (
              <motion.div
                key={f.title}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ delay: i * 0.06, duration: 0.4 }}
                className="rounded-2xl border border-border bg-card p-6 card-soft"
              >
                <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <f.icon className="size-5" />
                </div>
                <h3 className="mt-4 text-lg font-semibold tracking-tight">
                  {f.title}
                </h3>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                  {f.desc}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Flow */}
      <section className="py-20">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Alurnya cuma tiga langkah
            </h2>
          </div>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {steps.map((s, i) => (
              <motion.div
                key={s.n}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ delay: i * 0.08, duration: 0.4 }}
                className="relative rounded-2xl border border-border bg-card p-6 card-soft"
              >
                <span className="flex size-9 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                  {s.n}
                </span>
                <h3 className="mt-4 text-lg font-semibold tracking-tight">
                  {s.title}
                </h3>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                  {s.desc}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="pb-20">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <div className="relative overflow-hidden rounded-3xl bg-primary px-6 py-14 text-center text-primary-foreground sm:px-12">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(50%_60%_at_80%_10%,oklch(1_0_0/0.14),transparent_70%)]"
            />
            <h2 className="relative text-3xl font-bold tracking-tight sm:text-4xl">
              Mulai kelola gudang hari ini
            </h2>
            <p className="relative mx-auto mt-3 max-w-xl text-primary-foreground/80">
              Buka dashboard dari HP atau tablet, pilih peran Anda, dan mulai
              catat stok dalam hitungan menit.
            </p>
            <Link
              to="/auth"
              className="relative mt-8 inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-white px-7 text-base font-semibold text-gray-900 shadow-lg transition-transform hover:scale-[1.02]"
            >
              Buka Dashboard
              <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-border/70 py-8">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-3 px-4 text-sm text-muted-foreground sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <Warehouse className="size-4" />
            <span className="font-medium">GudangKu</span>
          </div>
          <span>Dashboard gudang FIFO · Versi 1</span>
        </div>
      </footer>
    </motion.div>
  );
}
