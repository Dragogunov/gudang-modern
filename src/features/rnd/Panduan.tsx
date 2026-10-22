/**
 * Panduan Dashboard R&D (revisi satu login) — tutorial ringkas yang bisa
 * dibuka/ditutup:
 * - Tampil otomatis saat pengguna PERTAMA kali membuka area R&D.
 * - Bisa dibuka lagi kapan saja dari tombol "?" di header R&D, atau lewat
 *   saklar di Pengaturan R&D (event "azane:panduan").
 * - Bisa dinonaktifkan permanen ("Nonaktifkan") — status disimpan di
 *   localStorage perangkat ini, tidak dikelola server.
 */
import {
  ChartColumnBig,
  ClipboardList,
  FlaskConical,
  Gauge,
  LayoutDashboard,
  RefreshCw,
  Settings,
  Users,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";

const FLAG = "azane_panduan_rnd"; // null=belum, "seen"=pernah, "off"=nonaktif

type Langkah = {
  to?: string; // halaman terkait (kosong = instruksi umum)
  ikon: LucideIcon;
  judul: string;
  isi: string;
};

const LANGKAH: Langkah[] = [
  {
    ikon: FlaskConical,
    judul: "Selamat datang di Dashboard R&D",
    isi: "Cukup satu kali login (akun utama) untuk masuk sini. Ikuti 7 langkah singkat ini, atau tutup dulu dan buka lagi lewat tombol ? di header kapan saja.",
  },
  {
    to: "/rnd",
    ikon: LayoutDashboard,
    judul: "Ringkasan",
    isi: "Gambaran umum: proyek aktif, pengajuan gate menunggu putusan, proyek telat, dan status sinkron omzet terakhir. Mulai dari sini setiap pagi.",
  },
  {
    to: "/rnd/pipeline",
    ikon: ChartColumnBig,
    judul: "Pipeline proyek",
    isi: "Kanban Ide → Riset → … → Rilis. Klik kartu untuk Detail Proyek (sampel, costing, produksi, chat & label QR sampel). Gudang Ide di bagian bawah menyimpan ide yang belum jadi proyek.",
  },
  {
    to: "/rnd/po",
    ikon: ClipboardList,
    judul: "PO Konveksi",
    isi: "Pengganti sheet LIST PO: satu baris per PO, matriks ukuran × tahap (Cutting → Finishing → Jadi). Angka diedit langsung di baris, tandai \"Terkirim\" saat barang jalan. Lihat tab Laporan & KPI untuk rekap margin per series.",
  },
  {
    to: "/rnd/performa",
    ikon: Gauge,
    judul: "Performa produk",
    isi: "HPP aktual dari batch gudang vs costing, sell-through, retur, dan omzet — untuk menilai apakah series laku dan margin terjaga.",
  },
  {
    to: "/rnd/erp",
    ikon: RefreshCw,
    judul: "ERP (omzet)",
    isi: "Satu-satunya koneksi eksternal: omzet dari Google Sheets. Sinkron dijalankan otomatis (cron) atau manual di halaman ini — dibaca saja, tidak mengubah stok gudang.",
  },
  {
    to: "/rnd/pengaturan",
    ikon: Settings,
    judul: "Pengaturan",
    isi: "Parameter KPI (target margin, batas revisi sampel, bobot skor ide) — diubah atasan. Halaman ini juga tempat menyalakan/mematikan panduan ini.",
  },
  {
    ikon: Users,
    judul: "Selesai — rangkuman singkat",
    isi: "Alur: ide masuk Gudang Ide → jadi Proyek di Pipeline → PO Konveksi saat produksi → barang masuk gudang (alokasi FIFO di Dashboard Gudang) → Performa menilai hasil. Aksi keputusan tetap milik atasan.",
  },
];

export function panduanNonaktif(): boolean {
  return localStorage.getItem(FLAG) === "off";
}

export function setPanduanAktif(on: boolean): void {
  if (on) localStorage.removeItem(FLAG);
  else localStorage.setItem(FLAG, "off");
  window.dispatchEvent(new CustomEvent("azane:panduan"));
}

/** Toggle panel dari luar (tombol "?" di header/saklar). */
export function togglePanduan(): void {
  window.dispatchEvent(new CustomEvent("azane:panduan"));
}

export default function Panduan() {
  const navigate = useNavigate();
  const [buka, setBuka] = useState(false);
  const [i, setI] = useState(0);

  // Tampil otomatis hanya pada kunjungan PERTAMA (belum pernah ditandai).
  useEffect(() => {
    const flag = localStorage.getItem(FLAG);
    if (flag === null) {
      setBuka(true);
      localStorage.setItem(FLAG, "seen");
    }
  }, []);

  // Toggle dari tombol "?" header / saklar Pengaturan.
  useEffect(() => {
    const f = () => setBuka((v) => !v);
    window.addEventListener("azane:panduan", f);
    return () => window.removeEventListener("azane:panduan", f);
  }, []);

  if (!buka) return null;
  const l = LANGKAH[Math.min(i, LANGKAH.length - 1)];
  const terakhir = i >= LANGKAH.length - 1;

  function tutup() {
    setBuka(false);
  }
  function matikanPermanen() {
    setPanduanAktif(false);
    setBuka(false);
  }
  function keHalaman(to?: string) {
    if (to) {
      navigate(to);
      setBuka(false);
    }
  }

  return (
    <div className="fixed bottom-24 right-3 z-50 w-[min(92vw,22rem)] sm:right-6">
      <div className="rounded-2xl border border-border/70 bg-card/95 p-4 shadow-xl card-soft backdrop-blur-md">
        <div className="flex items-start justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-bold">
            <l.ikon className="size-4 text-primary" />
            {l.judul}
          </p>
          <button
            type="button"
            aria-label="Tutup panduan"
            onClick={tutup}
            className="text-muted-foreground transition-colors hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">{l.isi}</p>

        {/* Navigasi langkah */}
        <div className="mt-3 flex items-center justify-between gap-2">
          <Button
            size="sm"
            variant="ghost"
            className="gap-1 px-2 text-xs"
            disabled={i === 0}
            onClick={() => setI((v) => Math.max(0, v - 1))}
          >
            ← Sebelumnya
          </Button>
          {/* Indikator langkah — klik titik untuk melompat */}
          <div className="flex items-center gap-1">
            {LANGKAH.map((_, j) => (
              <button
                key={j}
                type="button"
                aria-label={`Langkah ${j + 1}`}
                onClick={() => setI(j)}
                className={`size-1.5 rounded-full transition-colors ${
                  j === i ? "bg-primary" : "bg-muted-foreground/40"
                }`}
              />
            ))}
          </div>
          {terakhir ? (
            <Button size="sm" className="px-3 text-xs" onClick={tutup}>
              Selesai
            </Button>
          ) : (
            <div className="flex items-center gap-1">
              {l.to && (
                <Button size="sm" variant="outline" className="px-2 text-xs" onClick={() => keHalaman(l.to)}>
                  Buka
                </Button>
              )}
              <Button size="sm" className="px-2 text-xs" onClick={() => setI((v) => v + 1)}>
                Berikutnya →
              </Button>
            </div>
          )}
        </div>

        <div className="mt-2 flex items-center justify-end border-t border-border/50 pt-2">
          <button
            type="button"
            onClick={matikanPermanen}
            className="text-[10px] text-muted-foreground underline-offset-2 hover:underline"
          >
            Nonaktifkan panduan
          </button>
        </div>
      </div>
    </div>
  );
}
