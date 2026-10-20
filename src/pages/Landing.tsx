import { motion } from "framer-motion";
import {
  ArrowRight,
  Boxes,
  ClipboardList,
  Coins,
  FlaskConical,
  LayoutDashboard,
  QrCode,
  ScanLine,
} from "lucide-react";
import { Link } from "react-router";
import { Logo } from "@/components/Logo";

const features = [
  {
    icon: ScanLine,
    title: "Pindai Barcode & QR",
    desc: "Arahkan kamera HP ke label produk — kode, nama, warna, dan size terisi otomatis tanpa mengetik.",
  },
  {
    icon: Coins,
    title: "HPP Terhitung Sendiri",
    desc: "Setiap barang masuk membawa harga pokoknya. Barang keluar otomatis dihitung HPP-nya mengikuti batch FIFO.",
  },
  {
    icon: Boxes,
    title: "Stok Masuk & Keluar",
    desc: "Catat penerimaan per batch dengan tanggal dan catatan, lalu keluarkan stok dalam dua ketukan.",
  },
  {
    icon: ClipboardList,
    title: "Kartu Stok & Laporan",
    desc: "Riwayat lengkap per produk plus rekap periode untuk atasan — kapan masuk, kapan keluar, berapa nilainya.",
  },
];

const steps = [
  {
    n: "1",
    title: "Terima & Catat",
    desc: "Input barang masuk beserta HPP per unit; sistem membentuk batch FIFO.",
  },
  {
    n: "2",
    title: "Pindai saat Keluar",
    desc: "Pegawai memindai label barang; jumlah tinggal disesuaikan lalu dikonfirmasi.",
  },
  {
    n: "3",
    title: "Rekap Jalan Sendiri",
    desc: "Stok, nilai persediaan, dan HPP barang keluar terupdate seketika.",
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
            <div className="flex size-9 items-center justify-center rounded-xl bg-foreground text-background shadow-md">
              <Logo className="size-6" />
            </div>
            <span className="text-lg font-bold tracking-tight">
              Azane Warehouse
            </span>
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
            {/* Akses Dashboard R&D dari halaman utama (bukan dari dashboard gudang) */}
            <Link
              to="/rnd"
              className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-sm font-semibold text-primary transition-colors hover:bg-primary/10"
            >
              <FlaskConical className="size-4" />
              Dashboard R&D
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_0%,oklch(0.46_0.23_273/0.10),transparent_70%)]"
        />
        <div className="relative mx-auto flex w-full max-w-6xl flex-col items-center px-4 pt-16 pb-20 text-center sm:px-6 sm:pt-24">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-muted-foreground card-soft">
            <QrCode className="size-3.5 text-primary" />
            Internal tool untuk tim gudang Azane
          </span>
          <h1 className="mt-6 max-w-3xl text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-6xl">
            Stok tertata,{" "}
            <span className="text-primary">HPP terkendali</span> — dari HP
            Anda
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
            Azane Warehouse merapikan alur barang masuk dan keluar sekaligus
            menghitung HPP secara otomatis dengan metode FIFO. Pegawai cukup
            memindai barcode; atasan melihat rekap dan nilai persediaan
            langsung dari dashboard.
          </p>
          <div className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
            <Link
              to="/auth"
              className="group inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-7 text-base font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition-all hover:bg-primary/90 sm:w-auto"
            >
              Masuk ke Dashboard
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <Link
              to="/auth"
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-border bg-card px-7 text-base font-semibold text-foreground transition-colors hover:bg-accent sm:w-auto card-soft"
            >
              Daftar Akun Baru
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
                  AZN-001 · batch 30 hari lalu · HPP Rp68.000/unit
                </p>
              </div>
              <div className="ml-auto text-right">
                <p className="text-lg font-bold leading-none">2</p>
                <p className="text-xs text-muted-foreground">pcs</p>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between rounded-lg bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <span>✓ Tercatat ke rekap hari ini</span>
              <span>HPP keluar Rp136.000</span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Features */}
      <section className="border-t border-border/70 bg-muted/40 py-20">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
              Satu dashboard untuk stok dan biaya
            </h2>
            <p className="mt-3 text-muted-foreground">
              Dirancang untuk tim internal: cepat di HP, lengkap di layar
              besar.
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
              Alur kerja tiga langkah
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
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(50%_60%_at_80%_10%,oklch(1_0_0/0.16),transparent_70%)]"
            />
            <h2 className="relative text-3xl font-bold tracking-tight sm:text-4xl">
              Mulai kelola gudang Azane hari ini
            </h2>
            <p className="relative mx-auto mt-3 max-w-xl text-primary-foreground/85">
              Buka dari HP atau tablet, pilih peran Anda, dan catat transaksi
              pertama dalam hitungan menit.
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
            <Logo className="size-5" />
            <span className="font-medium">Azane Warehouse</span>
          </div>
          <span>Stok, FIFO &amp; HPP · Untuk tim internal</span>
        </div>
      </footer>
    </motion.div>
  );
}
