/**
 * Performa Produk (Fase 2) — angka yang dipakai evaluasi Gate 3.
 * Periode: sejak tanggal rilis (atau 30 hari terakhir) tapi bisa diganti
 * preset 7/14/30/90 hari. Semua perhitungan di server (mesin yang sama
 * dengan evaluasi gate), halaman ini hanya menampilkan.
 */
import { api } from "@/convex/_generated/api";
import { useRndAkses } from "./RndShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BarChart3,
  Boxes,
  CircleOff,
  Coins,
  RotateCcw,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "convex/react";

function pct(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v.toFixed(digits)}%`;
}
function rupiah(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return "Rp " + Math.round(n).toLocaleString("id-ID");
}

const DAY = 24 * 60 * 60 * 1000;
const PRESET_HARI = [7, 14, 30, 90];

export default function Performa() {
  const { atasan } = useRndAkses();
  const proyekList = useQuery((api as any).rnd.proyek.listProyek, {}) as
    | { _id: string; nama: string; series: string; tahap: string }[]
    | undefined;
  const pengaturan = useQuery((api as any).rnd.pengaturan.getPengaturan, {}) as any;

  const defaultId = proyekList?.[0]?._id;
  const [proyekId, setProyekId] = useState("");
  useEffect(() => {
    if (!proyekId && defaultId) setProyekId(defaultId);
  }, [proyekId, defaultId]);

  const [hari, setHari] = useState(30);
  const periode = useMemo(
    () => ({ start: Date.now() - hari * DAY, end: Date.now() }),
    [hari],
  );

  const data = useQuery(
    (api as any).rnd.performa.performaProyek,
    proyekId && periode ? { proyekId, ...periode } : "skip",
  ) as any;

  const pengajuanUsul = (
    useQuery((api as any).rnd.proyek.listProyek, {}) ?? []
  ).filter(() => false);
  void pengajuanUsul; // tidak dipakai; pengajuan gate ada di Ringkasan

  const selected = proyekList?.find((p) => String(p._id) === String(proyekId));
  const loading = proyekList === undefined || data === undefined;

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Performa Produk
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          HPP aktual batch FIFO vs costing, sell-through penjualan normal,
          defect, retur, omzet ERP, dan kualitas konveksi — per proyek.
        </p>
      </div>

      {/* Filter: proyek + periode */}
      <div className="flex flex-wrap items-center gap-2">
        <Select value={proyekId} onValueChange={setProyekId}>
          <SelectTrigger className="w-64">
            <SelectValue placeholder="Pilih proyek" />
          </SelectTrigger>
          <SelectContent>
            {(proyekList ?? []).map((p) => (
              <SelectItem key={p._id} value={String(p._id)}>
                {p.nama} ({p.series})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex gap-1.5">
          {PRESET_HARI.map((h) => (
            <Button
              key={h}
              size="sm"
              variant={hari === h ? "default" : "outline"}
              className="h-8 px-2.5 text-xs"
              onClick={() => setHari(h)}
            >
              {h} hr
            </Button>
          ))}
        </div>
        {data?.periode && (
          <span className="text-xs text-muted-foreground">
            {new Date(data.periode.start).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" })}
            {" – "}
            {new Date(data.periode.end).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" })}
          </span>
        )}
      </div>

      {loading ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-28 rounded-2xl" />
            ))}
          </div>
          <Skeleton className="h-48 rounded-2xl" />
        </div>
      ) : data === null ? (
        <Card className="rounded-2xl card-soft">
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            Pilih proyek untuk melihat performa.
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {data.kosongProduk && (
            <Card className="rounded-2xl border-amber-500/40 bg-amber-500/5 card-soft">
              <CardContent className="p-4 text-sm">
                Belum ada produk gudang dengan series{" "}
                <span className="font-mono font-semibold">{data.proyek.series}</span>{" "}
                — data performa muncul setelah barang hasil proyek ini masuk
                gudang (kode produk berawalan series, mis.{" "}
                <span className="font-mono">{data.proyek.series}-BSM-L</span>).
              </CardContent>
            </Card>
          )}

          {/* KPI utama */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Kpi
              icon={<BarChart3 className="size-5" />}
              warna="bg-primary/10 text-primary"
              nilai={pct(data.kpi.sellThrough, 1)}
              label={`Sell-through ${hari} hr`}
              sub={`masuk ${data.kuantitas.qtyMasuk} · keluar sale ${data.kuantitas.qtyKeluarSale}`}
              target={
                pengaturan?.targetSellThrough30Hari
                  ? `target ≥ ${pengaturan.targetSellThrough30Hari}%`
                  : undefined
              }
              lulus={
                data.kpi.sellThrough !== null &&
                pengaturan?.targetSellThrough30Hari !== undefined
                  ? data.kpi.sellThrough >= pengaturan.targetSellThrough30Hari
                  : undefined
              }
            />
            <Kpi
              icon={<CircleOff className="size-5" />}
              warna="bg-rose-500/10 text-rose-600 dark:text-rose-400"
              nilai={pct(data.kpi.defectPct)}
              label="Persentase defect"
              sub={`defect masuk ${data.kuantitas.qtyDefect} unit`}
              target={`${pengaturan?.batasRejectRate ?? 3}% batas`}
              lulus={
                data.kpi.defectPct !== null && pengaturan?.batasRejectRate !== undefined
                  ? data.kpi.defectPct <= pengaturan.batasRejectRate
                  : undefined
              }
            />
            <Kpi
              icon={<RotateCcw className="size-5" />}
              warna="bg-amber-500/10 text-amber-600 dark:text-amber-400"
              nilai={pct(data.kpi.returPct)}
              label="Rasio retur pelanggan"
              sub={`retur ${data.kuantitas.returCustomer} · ke supplier ${data.kuantitas.returSupplier}`}
              target={`${pengaturan?.batasRasioRetur ?? 8}% batas`}
              lulus={
                data.kpi.returPct !== null && pengaturan?.batasRasioRetur !== undefined
                  ? data.kpi.returPct <= pengaturan.batasRasioRetur
                  : undefined
              }
            />
            <Kpi
              icon={<Coins className="size-5" />}
              warna="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              nilai={rupiah(rataHppAktual(data))}
              label="HPP aktual (FIFO)"
              sub={
                data.cost.hppCosting !== null
                  ? `costing ${rupiah(data.cost.hppCosting)}`
                  : "costing belum ada"
              }
              target={
                data.selisihHpp.persen !== null
                  ? `selisih ${data.selisihHpp.persen > 0 ? "+" : ""}${data.selisihHpp.persen.toFixed(1)}%`
                  : undefined
              }
              lulus={data.selisihHpp.dalamToleransi}
            />
          </div>

          {/* Kuantitas + omzet ERP */}
          <div className="grid gap-3 lg:grid-cols-2">
            <Card className="rounded-2xl border-border/70 card-soft">
              <CardContent className="p-4">
                <p className="text-sm font-semibold">Kuantitas periode ini</p>
                <div className="mt-3 space-y-2 text-sm">
                  <BarisBar
                    label="Masuk gudang (non-retur)"
                    nilai={`${data.kuantitas.qtyMasuk} unit`}
                  />
                  <BarisBar
                    label="Keluar penjualan (sale)"
                    nilai={`${data.kuantitas.qtyKeluarSale} unit`}
                  />
                  <BarisBar
                    label="Keluar non-penjualan (kol/sample/konten)"
                    nilai={`${data.kuantitas.qtyKeluarNonSale} unit`}
                  />
                  <BarisBar
                    label="Retur pelanggan masuk"
                    nilai={`${data.kuantitas.returCustomer} unit`}
                  />
                  <BarisBar
                    label="Retur ke supplier (keluar)"
                    nilai={`${data.kuantitas.returSupplier} unit`}
                  />
                </div>
              </CardContent>
            </Card>
            <Card className="rounded-2xl border-border/70 card-soft">
              <CardContent className="p-4">
                <p className="text-sm font-semibold">Omzet ERP (satu-satunya data eksternal)</p>
                <div className="mt-3 space-y-2 text-sm">
                  <BarisBar label="Qty ERP" nilai={`${data.omzet.q} unit`} />
                  <BarisBar label="Total penjualan ERP" nilai={rupiah(data.omzet.total)} />
                  <BarisBar
                    label="Perbandingan keluar gudang vs ERP"
                    nilai={
                      data.kuantitas.qtyKeluarSale - data.omzet.q === 0
                        ? "selaras"
                        : `selisih ${data.kuantitas.qtyKeluarSale - data.omzet.q} unit`
                    }
                  />
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Rekonsiliasi detail per series ada di halaman{" "}
                    <Link to="/rnd/erp" className="text-primary hover:underline">
                      ERP
                    </Link>
                    .
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* HPP per kode produk */}
          {data.hppAktualList?.length > 0 && (
            <Card className="rounded-2xl border-border/70 card-soft">
              <CardContent className="p-4">
                <p className="text-sm font-semibold">
                  HPP aktual per kode produk (stok open {_judulStok(data.hppAktual)})
                </p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {data.hppAktualList.map((h: any) => (
                    <div
                      key={h.kode}
                      className="flex items-center justify-between rounded-xl border border-border/60 px-3 py-2 text-sm"
                    >
                      <span className="font-mono text-xs">{h.kode}</span>
                      <span className="font-semibold tabular-nums">{rupiah(h.hppAktual)}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Kualitas konveksi/supplier */}
          {data.suppliers?.length > 0 && (
            <Card className="rounded-2xl border-border/70 card-soft">
              <CardContent className="p-4">
                <p className="flex items-center gap-1.5 text-sm font-semibold">
                  <Users className="size-4 text-primary" />
                  Kualitas konveksi / supplier (dari batch series ini)
                </p>
                <div className="mt-3 space-y-2">
                  {data.suppliers.map((s: any) => (
                    <div
                      key={s.nama}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 px-3 py-2 text-sm"
                    >
                      <span className="font-medium">{s.nama}</span>
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        <span>{s.qty} unit</span>
                        <span>lead time rata {s.leadTimeRata !== null ? `${s.leadTimeRata.toFixed(1)} hr` : "—"}</span>
                        <Badge
                          variant="outline"
                          className={
                            s.persenOnTime !== null && s.persenOnTime >= 80
                              ? "border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                              : "border-amber-500/40 text-amber-700 dark:text-amber-400"
                          }
                        >
                          on-time {pct(s.persenOnTime, 0)}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Nilai yang dipakai gate 3 */}
          <Card className="rounded-2xl border-primary/30 bg-primary/5 card-soft">
            <CardContent className="p-4 text-sm">
              <p className="font-semibold">Dipakai evaluasi Gate 3</p>
              <p className="mt-1 text-muted-foreground">
                Saat atasan menerima pengajuan Gate 3, server memeriksa angka di
                atas terhadap parameter Pengaturan (sell-through ≥ 55%/30 hr,
                defect ≤ batas reject, retur ≤ batas, selisih HPP ≤ toleransi).
                Keputusan tetap milik atasan dengan PIN.
              </p>
            </CardContent>
          </Card>

          {!atasan && (
            <p className="text-xs text-muted-foreground">
              Anda melihat data ini dengan izin R&amp;D; parameter disusun
              atasan.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function rataHppAktual(data: any): number | null {
  const rata = data?.hppAktual?.rata;
  return rata === null || rata === undefined ? null : Math.round(rata);
}

function _judulStok(h: any): string {
  const total = h?.stokOpen;
  return total ? `${total} unit` : "";
}

function Kpi({
  icon, warna, nilai, label, sub, target, lulus,
}: {
  icon: React.ReactNode;
  warna: string;
  nilai: string;
  label: string;
  sub?: string;
  target?: string;
  lulus?: boolean | undefined;
}) {
  return (
    <Card className="rounded-2xl border-border/70 card-soft">
      <CardContent className="p-4">
        <div className={`flex size-9 items-center justify-center rounded-lg ${warna}`}>
          {icon}
        </div>
        <p className="mt-3 text-xl font-bold leading-none tabular-nums">{nilai}</p>
        <div className="mt-1 flex items-center gap-1.5">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          {lulus !== undefined && (
            <Badge
              variant="outline"
              className={
                "px-1 py-0 text-[9px] " +
                (lulus
                  ? "border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                  : "border-destructive/40 text-destructive")
              }
            >
              {lulus ? "lulus" : "belum"}
            </Badge>
          )}
        </div>
        {sub && <p className="mt-0.5 text-[10px] text-muted-foreground/80">{sub}</p>}
        {target && <p className="text-[10px] text-muted-foreground/80">{target}</p>}
      </CardContent>
    </Card>
  );
}

function BarisBar({ label, nilai }: { label: string; nilai: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2">
      <span className="min-w-0 truncate text-muted-foreground">{label}</span>
      <span className="shrink-0 font-semibold tabular-nums">{nilai}</span>
    </div>
  );
}

void Boxes;
