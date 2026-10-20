/**
 * Dashboard R&D — Halaman Ringkasan (Fase 1).
 * Kartu KPI pipeline + daftar peringatan (macet/terlambat) + aksi cepat
 * sinkron ERP & seed contoh.
 */
import { api } from "@/convex/_generated/api";
import { useAuth } from "@/hooks/use-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertTriangle,
  Clock,
  FlaskConical,
  Layers,
  RefreshCw,
  Sprout,
  Target,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { useAction, useMutation, useQuery } from "convex/react";

function rupiah(n: number | undefined): string {
  if (n === undefined) return "-";
  return "Rp " + Math.round(n).toLocaleString("id-ID");
}

export default function RndRingkasan() {
  const { user } = useAuth();
  const isAdmin = (user?.rndRole ?? "viewer") === "admin";
  const ringkasan = useQuery(api.rnd.ringkasanPipeline, {});
  const [syncJalan, setSyncJalan] = useState(false);
  const [seedTerbuka, setSeedTerbuka] = useState(false);
  const syncSekarang = useAction(api.erpSync.syncSekarang);
  const seedRnd = useMutation(api.rndSeed.seedRnd);

  const loading = ringkasan === undefined;
  const kpi = ringkasan?.kpi;
  const proyek = ringkasan?.proyek ?? [];

  async function jalankanSinkron() {
    setSyncJalan(true);
    try {
      await syncSekarang();
      toast.success("Sinkronisasi ERP selesai.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Sinkronisasi gagal.");
    } finally {
      setSyncJalan(false);
    }
  }

  async function jalankanSeed() {
    try {
      const r = await seedRnd({});
      toast.success(
        `Seed dibuat: ${r.proyek} proyek, ${r.barisErp} baris ERP palsu.`,
      );
      setSeedTerbuka(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Seed gagal.");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Ringkasan R&amp;D
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Pipeline pengembangan produk Azane — dari ide sampai rilis.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={syncJalan}
            onClick={() => void jalankanSinkron()}
          >
            <RefreshCw
              className={"size-4" + (syncJalan ? " animate-spin" : "")}
            />
            Sinkron ERP
          </Button>
          {isAdmin && (
            <Dialog open={seedTerbuka} onOpenChange={setSeedTerbuka}>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1.5">
                  <Sprout className="size-4" />
                  Isi data contoh
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Isi data contoh (seed)?</DialogTitle>
                </DialogHeader>
                <p className="text-sm text-muted-foreground">
                  Menambahkan 2 proyek contoh ([SEED]) beserta sampel,
                  costing, dan data ERP palsu 30 hari untuk menguji dashboard
                  tanpa menunggu ERP asli. Data asli tidak tersentuh.
                </p>
                <DialogFooter>
                  <Button
                    variant="outline"
                    onClick={() => setSeedTerbuka(false)}
                  >
                    Batal
                  </Button>
                  <Button onClick={() => void jalankanSeed()}>Isi sekarang</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </div>
      </div>

      {/* KPI */}
      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="h-28 rounded-2xl animate-pulse bg-muted/40" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Layers className="size-5" />
              </div>
              <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
                {kpi?.aktif ?? 0}
              </p>
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                Proyek aktif
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <div className="flex size-9 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <Clock className="size-5" />
              </div>
              <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
                {kpi?.macet.length ?? 0} / {kpi?.terlambat.length ?? 0}
              </p>
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                Macet / terlambat
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Target className="size-5" />
              </div>
              <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
                {kpi && kpi.sudahRilis > 0
                  ? `${Math.round(kpi.persenTepatWaktu)}%`
                  : "-"}
              </p>
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                Tepat waktu rilis
                {kpi && kpi.sudahRilis > 0
                  ? ` (${kpi.tepatWaktuRilis}/${kpi.sudahRilis})`
                  : ""}
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <div className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                <FlaskConical className="size-5" />
              </div>
              <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
                {proyek.length}
              </p>
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                Total proyek
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Peringatan macet & terlambat */}
      {!loading && kpi && (kpi.macet.length > 0 || kpi.terlambat.length > 0) && (
        <Card className="rounded-2xl border-amber-500/30 bg-amber-500/5 card-soft">
          <CardContent className="p-4">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-700 dark:text-amber-400">
              <AlertTriangle className="size-4" />
              Perlu perhatian
            </p>
            <div className="mt-2 space-y-1.5">
              {kpi.macet.map((m) => (
                <Link
                  key={"m-" + m._id}
                  to={`/dashboard/rnd/${m._id}`}
                  className="block"
                >
                  <Badge
                    variant="outline"
                    className="border-amber-500/40 text-amber-700 hover:bg-amber-500/10 dark:text-amber-400"
                  >
                    Macet {m.hariDiTahap} hari di tahap {m.tahap}
                  </Badge>
                </Link>
              ))}
              {kpi.terlambat.map((t) => (
                <Link
                  key={"t-" + t._id}
                  to={`/dashboard/rnd/${t._id}`}
                  className="block"
                >
                  <Badge
                    variant="outline"
                    className="border-rose-500/40 text-rose-700 hover:bg-rose-500/10 dark:text-rose-400"
                  >
                    Terlambat {t.sisaHari} hari (tahap {t.tahap})
                  </Badge>
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Proyek aktif ringkas */}
      <div>
        <h2 className="mb-3 text-base font-semibold tracking-tight">
          Proyek terbaru
        </h2>
        {!loading && proyek.length === 0 ? (
          <Card className="rounded-2xl border-dashed card-soft">
            <CardContent className="p-8 text-center">
              <p className="text-sm font-semibold">Belum ada proyek R&D</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {isAdmin
                  ? "Mulai dengan isi data contoh atau buat proyek di halaman Pipeline."
                  : "Minta admin mengisi proyek pertama, atau lihat halaman Pipeline."}
              </p>
              <div className="mt-3 flex justify-center gap-2">
                <Link to="/dashboard/rnd-pipeline">
                  <Button size="sm" variant="outline">
                    Buka Pipeline
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="divide-y divide-border/60 p-0">
              {proyek.slice(0, 6).map((p) => (
                <Link
                  key={p._id}
                  to={`/dashboard/rnd/${p._id}`}
                  className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/40"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{p.nama}</p>
                    <p className="text-xs text-muted-foreground">
                      {p.series} · {p.kategori} · PIC {p.pic || "-"}
                    </p>
                  </div>
                  <Badge variant="secondary">{p.tahap}</Badge>
                </Link>
              ))}
            </CardContent>
          </Card>
        )}
      </div>

      <Card className="rounded-2xl border-border/70 bg-muted/40 card-soft">
        <CardContent className="p-4 text-sm">
          <p className="font-semibold">Cara data penjualan masuk</p>
          <p className="mt-1 text-muted-foreground">
            Dashboard membaca ERP Google Sheets lewat Apps Script (baca saja,
            dilindungi token). Cron sinkron tiap 30 menit; isi
            <span className="font-mono text-xs"> ERP_URL </span> dan
            <span className="font-mono text-xs"> ERP_TOKEN </span>
            di tab Keys untuk mengaktifkan. File panduan:
            <span className="font-mono text-xs"> erp/apps-script-endpoint.gs</span>.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
