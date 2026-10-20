/**
 * Ringkasan R&D (revisi) — kartu KPI + peringatan macet/terlambat +
 * pengajuan gate yang menunggu persetujuan atasan.
 */
import { api } from "@/convex/_generated/api";
import { useRndAkses } from "./RndShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Clock,
  Inbox,
  Layers,
  Timer,
} from "lucide-react";
import { Link } from "react-router";
import { useQuery } from "convex/react";

export default function Ringkasan() {
  const { bolehEdit } = useRndAkses();
  const ringkasan = useQuery(api.rnd.pengaturan.getPengaturan, {});
  void ringkasan;
  const data = useQuery((api as any).rnd.proyek.ringkasanPipeline, {});

  const loading = data === undefined;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Ringkasan R&amp;D
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Pipeline pengembangan produk Azane — dari ide sampai rilis.
        </p>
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
                {data.aktif}
              </p>
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                Proyek aktif ({data.totalProyek} total)
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <div className="flex size-9 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <Clock className="size-5" />
              </div>
              <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
                {data.macet.length} / {data.terlambat.length}
              </p>
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                Macet / terlambat
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <BadgeCheck className="size-5" />
              </div>
              <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
                {data.persenTepatWaktu === null
                  ? "-"
                  : `${Math.round(data.persenTepatWaktu)}%`}
              </p>
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                Tepat waktu rilis
                {data.sudahRilis > 0
                  ? ` (${data.tepatWaktu}/${data.sudahRilis})`
                  : ""}
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <div className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                <Inbox className="size-5" />
              </div>
              <p className="mt-3 text-2xl font-bold leading-none tabular-nums">
                {data.pengajuanMenunggu}
              </p>
              <p className="mt-1 text-xs font-medium text-muted-foreground">
                Pengajuan gate menunggu
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Peringatan */}
      {!loading &&
        (data.macet.length > 0 || data.terlambat.length > 0) && (
          <Card className="rounded-2xl border-amber-500/30 bg-amber-500/5 card-soft">
            <CardContent className="p-4">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-700 dark:text-amber-400">
                <AlertTriangle className="size-4" />
                Perlu perhatian
              </p>
              <div className="mt-2 space-y-1.5">
                {data.macet.map((m: any) => (
                  <Link
                    key={"m-" + m._id}
                    to={`/rnd/pipeline`}
                    className="block"
                  >
                    <Badge variant="outline" className="border-amber-500/40 text-amber-700 hover:bg-amber-500/10 dark:text-amber-400">
                      Macet {m.hariDiTahap} hari · {m.nama} ({m.tahap})
                    </Badge>
                  </Link>
                ))}
                {data.terlambat.map((t: any) => (
                  <Link key={"t-" + t._id} to="/rnd/pipeline" className="block">
                    <Badge variant="outline" className="border-rose-500/40 text-rose-700 hover:bg-rose-500/10 dark:text-rose-400">
                      Terlambat {t.sisaHari} hari · {t.nama}
                    </Badge>
                  </Link>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

      {/* Aksi cepat */}
      <div className="grid grid-cols-2 gap-3">
        <Link to="/rnd/pipeline">
          <Button size="lg" className="h-16 w-full flex-col gap-1 rounded-2xl text-sm font-semibold shadow-lg shadow-primary/20">
            <Layers className="size-5" />
            Buka Pipeline
          </Button>
        </Link>
        {bolehEdit && (
          <Link to="/rnd/pipeline">
            <Button
              size="lg"
              variant="outline"
              className="h-16 w-full flex-col gap-1 rounded-2xl border-border bg-card text-sm font-semibold card-soft"
            >
              <Timer className="size-5 text-primary" />
              Proyek baru
            </Button>
          </Link>
        )}
      </div>

      <Card className="rounded-2xl border-border/70 bg-muted/40 card-soft">
        <CardContent className="flex items-start gap-3 p-4 text-sm">
          <ArrowRight className="mt-0.5 size-4 shrink-0 text-primary" />
          <div>
            <p className="font-semibold">Fase berikutnya</p>
            <p className="mt-0.5 text-muted-foreground">
              Fase 2: sinkron omzet ERP (satu-satunya data eksternal), tautan
              produksi ke batch gudang, Performa Produk (HPP aktual batch FIFO
              vs costing), Evaluasi gate 3, dan halaman rekonsiliasi.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
