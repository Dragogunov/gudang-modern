/**
 * Dashboard R&D — Halaman Detail Proyek (Fase 1).
 * Linimasa riwayat tahap + daftar sampel (tambah/ubah status) + tabel
 * costing versi dengan perhitungan HPP/margin/harga minimum/BEP.
 */
import { api } from "@/convex/_generated/api";
import { useAuth } from "@/hooks/use-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  FlaskConical,
  History,
  Microscope,
  Plus,
  Timer,
} from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { toast } from "sonner";
import { useMutation, useQuery } from "convex/react";
import { hitungCosting } from "@/convex/lib/kpi";

function rupiah(n: number | undefined | null): string {
  if (n === undefined || n === null) return "-";
  return "Rp " + Math.round(n).toLocaleString("id-ID");
}

function tanggalIndo(ms: number | undefined): string {
  if (!ms) return "-";
  return new Date(ms).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

const SEMUA_TAHAP = [
  "Ide","Riset","Desain","Sampel","Revisi","Approval",
  "Produksi","QC","Rilis","Evaluasi","Dibatalkan",
];

export default function RndProyek() {
  const { productId } = useParams();
  const { user } = useAuth();
  const peran = (user?.rndRole ?? "viewer") as string;
  const bolehEdit = peran === "admin" || peran === "rnd";

  const data = useQuery(api.rnd.getProyek, {
    id: productId as any,
  });
  const pindahTahap = useMutation(api.rnd.pindahTahap);
  const tambahSampel = useMutation(api.rnd.tambahSampel);
  const ubahStatusSampel = useMutation(api.rnd.ubahStatusSampel);
  const simpanCosting = useMutation(api.rnd.simpanCosting);

  const [tahapTujuan, setTahapTujuan] = useState("");
  const [sKonveksi, setSKonveksi] = useState("");
  const [sStatus, setSStatus] = useState("Dikerjakan");
  const [sBiaya, setSBiaya] = useState("");
  const [cTerbuka, setCTerbuka] = useState(false);
  const [c, setC] = useState({
    kodeProduk: "KRN-BSM-L",
    konsumsi: "1.7",
    hpm: "38000",
    jahit: "32000",
    aksesori: "8000",
    packaging: "3000",
    qc: "2000",
    lain: "0",
    hargaJual: "259000",
  });

  if (data === undefined) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-8 w-2/3 rounded-xl" />
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }
  if (data === null) {
    return (
      <Card className="card-soft">
        <CardContent className="p-8 text-center">
          <p className="text-sm font-semibold">Proyek tidak ditemukan.</p>
          <Link
            to="/dashboard/rnd-pipeline"
            className="mt-2 inline-block text-sm text-primary hover:underline"
          >
            ← Kembali ke pipeline
          </Link>
        </CardContent>
      </Card>
    );
  }

  const { proyek, riwayat, sampel, costing } = data;
  const paramRingkasan = useQuery(api.rnd.getPengaturan, {});
  const targetMargin = paramRingkasan?.targetMarginPersen ?? 55;

  // Kalkulator costing (pratinjau live di dialog).
  const cVal = {
    konsumsiKainMeter: Number(c.konsumsi) || 0,
    hargaPerMeter: Number(c.hpm) || 0,
    biayaJahit: Number(c.jahit) || 0,
    biayaAksesori: Number(c.aksesori) || 0,
    biayaPackaging: Number(c.packaging) || 0,
    biayaQC: Number(c.qc) || 0,
    biayaLain: Number(c.lain) || 0,
    hargaJual: Number(c.hargaJual) || 0,
  };
  const hasil = hitungCosting(
    cVal,
    targetMargin,
    proyek.targetHPP ?? undefined,
  );

  const costingUnggulan = costing[0]; // terbaru

  async function goTransfer() {
    if (!tahapTujuan) return;
    try {
      await pindahTahap({ proyekId: proyek._id, keTahap: tahapTujuan });
      toast.success(`Pindah ke tahap ${tahapTujuan}.`);
      setTahapTujuan("");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.startsWith("Gate") && peran === "admin") {
        const alasan = window.prompt(msg + "\n\nAlasan paksa lanjut (wajib):");
        if (alasan) {
          try {
            await pindahTahap({
              proyekId: proyek._id,
              keTahap: tahapTujuan,
              paksaLanjut: true,
              alasanPaksa: alasan,
            });
            toast.success(`Paksa lanjut ke ${tahapTujuan}.`);
            setTahapTujuan("");
          } catch (e2) {
            toast.error(e2 instanceof Error ? e2.message : "Gagal.");
          }
        }
      } else {
        toast.error(msg);
      }
    }
  }

  async function simpanSampelBaru() {
    try {
      await tambahSampel({
        proyekId: proyek._id,
        konveksi: sKonveksi.trim() || undefined,
        status: sStatus as "Dikerjakan",
        biayaSampel: sBiaya ? Number(sBiaya) : undefined,
      } as any);
      toast.success("Sampel versi baru dicatat.");
      setSKonveksi("");
      setSBiaya("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal.");
    }
  }

  async function simpanCostingBaru() {
    try {
      await simpanCosting({
        proyekId: proyek._id,
        kodeProduk: c.kodeProduk || undefined,
        konsumsiKainMeter: Number(c.konsumsi) || undefined,
        hargaPerMeter: Number(c.hpm) || undefined,
        biayaJahit: Number(c.jahit) || undefined,
        biayaAksesori: Number(c.aksesori) || undefined,
        biayaPackaging: Number(c.packaging) || undefined,
        biayaQC: Number(c.qc) || undefined,
        biayaLain: Number(c.lain) || undefined,
        hargaJual: Number(c.hargaJual) || undefined,
      } as any);
      toast.success("Costing versi baru tersimpan.");
      setCTerbuka(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal.");
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div>
        <Link
          to="/dashboard/rnd-pipeline"
          className="text-xs text-primary hover:underline"
        >
          ← Pipeline
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight">{proyek.nama}</h1>
          <Badge variant="secondary">{proyek.tahap}</Badge>
          <Badge variant="outline">{proyek.prioritas}</Badge>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {proyek.series} · {proyek.kategori} · PIC {proyek.pic || "-"} · mulai{" "}
          {tanggalIndo(proyek.tanggalMulai)}
          {proyek.targetRilis
            ? ` · target rilis ${tanggalIndo(proyek.targetRilis)}`
            : ""}
        </p>
      </div>

      {/* Pindah tahap */}
      {bolehEdit && (
        <Card className="card-soft">
          <CardContent className="flex flex-wrap items-center gap-2 p-3">
            <span className="text-sm font-medium">Pindah tahap ke:</span>
            <Select value={tahapTujuan} onValueChange={setTahapTujuan}>
              <SelectTrigger className="w-44">
                <SelectValue placeholder="Pilih tahap" />
              </SelectTrigger>
              <SelectContent>
                {SEMUA_TAHAP.filter((t) => t !== proyek.tahap).map((t) => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button size="sm" onClick={() => void goTransfer()} disabled={!tahapTujuan}>
              Pindah
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Sampel */}
      <Card className="card-soft">
        <CardContent className="p-4">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Microscope className="size-4 text-primary" />
              Sampel ({sampel.length} versi)
            </p>
            {bolehEdit && (sampel.length > 0 && (
              <Badge variant="outline" className="text-xs">
                {sampel.length <= 1 ? "" : `± ${sampel.length - 1} revisi`}
              </Badge>
            ))}
          </div>
          <div className="mt-3 space-y-2">
            {sampel.length === 0 && (
              <p className="text-xs text-muted-foreground">Belum ada sampel.</p>
            )}
            {sampel
              .slice()
              .sort((a: any, b: any) => b.versi - a.versi)
              .map((s: any) => (
                <div
                  key={s._id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 p-2.5"
                >
                  <div>
                    <p className="text-sm font-medium">
                      Versi {s.versi} · {s.konveksi || "konveksi belum diisi"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      kirim {tanggalIndo(s.tanggalKirim)} · terima{" "}
                      {tanggalIndo(s.tanggalTerima)}
                      {s.biayaSampel ? ` · ${rupiah(s.biayaSampel)}` : ""}
                    </p>
                    {s.catatanRevisi && (
                      <p className="mt-1 text-xs italic text-muted-foreground">
                        "{s.catatanRevisi}"
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        s.status === "Disetujui"
                          ? "default"
                          : s.status === "Ditolak"
                            ? "destructive"
                            : "secondary"
                      }
                    >
                      {s.status}
                    </Badge>
                    {bolehEdit && (
                      <Select
                        value={s.status}
                        onValueChange={(v) =>
                          void ubahStatusSampel({
                            sampelId: s._id,
                            status: v as "Disetujui",
                          } as any)
                        }
                      >
                        <SelectTrigger className="h-8 w-36 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {["Dikerjakan","Diterima","Revisi","Disetujui","Ditolak"].map((k) => (
                            <SelectItem key={k} value={k}>{k}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>
              ))}
            {bolehEdit && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-muted/40 p-2.5">
                <FlaskConical className="size-4 text-muted-foreground" />
                <Input
                  className="h-8 w-40"
                  placeholder="Konveksi"
                  value={sKonveksi}
                  onChange={(e) => setSKonveksi(e.target.value)}
                />
                <Input
                  className="h-8 w-32"
                  type="number"
                  placeholder="Biaya (Rp)"
                  value={sBiaya}
                  onChange={(e) => setSBiaya(e.target.value)}
                />
                <Select value={sStatus} onValueChange={setSStatus}>
                  <SelectTrigger className="h-8 w-36 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["Dikerjakan","Diterima","Revisi","Disetujui","Ditolak"].map((k) => (
                      <SelectItem key={k} value={k}>{k}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button size="sm" variant="outline" className="gap-1" onClick={() => void simpanSampelBaru()}>
                  <Plus className="size-3" /> Tambah
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Costing */}
      <Card className="card-soft">
        <CardContent className="p-4">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Timer className="size-4 text-primary" />
              Costing ({costing.length} versi)
            </p>
            {bolehEdit && (
              <Dialog open={cTerbuka} onOpenChange={setCTerbuka}>
                <DialogTrigger asChild>
                  <Button size="sm" variant="outline" className="gap-1">
                    <Plus className="size-3" /> Kalkulator costing
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-h-[85vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>Kalkulator costing baru</DialogTitle>
                  </DialogHeader>
                  <div className="grid grid-cols-2 gap-3">
                    <Input placeholder="Kode produk" value={c.kodeProduk}
                      onChange={(e) => setC({ ...c, kodeProduk: e.target.value })} />
                    <Input type="number" placeholder="Konsumsi kain (m)" value={c.konsumsi}
                      onChange={(e) => setC({ ...c, konsumsi: e.target.value })} />
                    <Input type="number" placeholder="Harga kain /m" value={c.hpm}
                      onChange={(e) => setC({ ...c, hpm: e.target.value })} />
                    <Input type="number" placeholder="Biaya jahit" value={c.jahit}
                      onChange={(e) => setC({ ...c, jahit: e.target.value })} />
                    <Input type="number" placeholder="Aksesori" value={c.aksesori}
                      onChange={(e) => setC({ ...c, aksesori: e.target.value })} />
                    <Input type="number" placeholder="Packaging" value={c.packaging}
                      onChange={(e) => setC({ ...c, packaging: e.target.value })} />
                    <Input type="number" placeholder="QC" value={c.qc}
                      onChange={(e) => setC({ ...c, qc: e.target.value })} />
                    <Input type="number" placeholder="Lain-lain" value={c.lain}
                      onChange={(e) => setC({ ...c, lain: e.target.value })} />
                    <Input type="number" placeholder="Harga jual" value={c.hargaJual}
                      onChange={(e) => setC({ ...c, hargaJual: e.target.value })} />
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl bg-muted/40 p-3 text-sm">
                    <div>
                      <p className="text-xs text-muted-foreground">HPP total</p>
                      <p className="font-bold tabular-nums">{rupiah(hasil.hppTotal)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Margin</p>
                      <p className={"font-bold tabular-nums " + (hasil.marginPersen < targetMargin ? "text-destructive" : "text-emerald-600")}>
                        {rupiah(hasil.marginRp)} ({hasil.marginPersen.toFixed(1)}%)
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Harga jual minimum ({targetMargin}%)</p>
                      <p className="font-bold tabular-nums">{rupiah(hasil.hargaJualMinimum)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Selisih vs target HPP</p>
                      <p className="font-bold tabular-nums">
                        {hasil.selisihHppVsTargetPersen === null
                          ? "-"
                          : `${hasil.selisihHppVsTargetPersen.toFixed(1)}%`}
                      </p>
                    </div>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setCTerbuka(false)}>
                      Batal
                    </Button>
                    <Button onClick={() => void simpanCostingBaru()}>
                      Simpan versi {costing.length + 1}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            )}
          </div>

          {costing.length === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Belum ada costing.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {costing.map((v: any) => {
                const h = hitungCosting(
                  v as any,
                  targetMargin,
                  proyek.targetHPP ?? undefined,
                );
                return (
                  <div
                    key={v._id}
                    className="rounded-xl border border-border/60 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold">
                        Versi {v.versiCosting} · {v.kodeProduk || "tanpa kode"}
                      </p>
                      <Badge
                        variant="outline"
                        className={
                          h.marginPersen < targetMargin
                            ? "border-destructive/40 text-destructive"
                            : "border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                        }
                      >
                        margin {h.marginPersen.toFixed(1)}%
                      </Badge>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
                      <span className="text-muted-foreground">HPP</span>
                      <span className="font-medium tabular-nums">{rupiah(h.hppTotal)}</span>
                      <span className="text-muted-foreground">Margin Rp</span>
                      <span className="font-medium tabular-nums">{rupiah(h.marginRp)}</span>
                      <span className="text-muted-foreground">Harga min ({targetMargin}%)</span>
                      <span className="font-medium tabular-nums">{rupiah(h.hargaJualMinimum)}</span>
                      <span className="text-muted-foreground">vs target HPP</span>
                      <span className="font-medium tabular-nums">
                        {h.selisihHppVsTargetPersen === null
                          ? "-"
                          : `${h.selisihHppVsTargetPersen.toFixed(1)}%`}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {tanggalIndo(v.tanggal)}
                    </p>
                  </div>
                );
              })}
              {costingUnggulan && (
                <p className="text-[11px] text-muted-foreground">
                  Versi terbaru dipakai untuk cek Gate 2 (margin ≥ {targetMargin}%).
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Riwayat tahap */}
      <Card className="card-soft">
        <CardContent className="p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <History className="size-4 text-primary" />
            Riwayat tahap
          </p>
          <div className="mt-3 space-y-2 border-l-2 border-border pl-4">
            {riwayat.map((r: any) => (
              <div key={r._id} className="relative text-sm">
                <span className="absolute -left-[21px] top-1 size-2.5 rounded-full bg-primary" />
                <p className="font-medium">
                  {r.dariTahap || "mulai"} → {r.keTahap}
                </p>
                <p className="text-xs text-muted-foreground">
                  {tanggalIndo(r.tanggal)} · oleh {r.oleh || "-"}
                  {r.alasanPaksaLanjut
                    ? ` · paksa lanjut: "${r.alasanPaksaLanjut}"`
                    : ""}
                </p>
              </div>
            ))}
            {riwayat.length === 0 && (
              <p className="text-xs text-muted-foreground">Belum ada riwayat.</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
