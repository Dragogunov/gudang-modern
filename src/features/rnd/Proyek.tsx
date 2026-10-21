/**
 * Detail Proyek R&D (revisi) — dari tabel rnd_*.
 * Editor: tambah sampel, ubah status, costing baru, usul gate.
 * Atasan: pindah tahap (cek gate di server) & putus gate dengan PIN.
 */
import { api } from "@/convex/_generated/api";
import { useRndAkses } from "./RndShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
import { Factory, FlaskConical, History, Link2, Microscope, Plus, Timer } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { toast } from "sonner";
import { useMutation, useQuery } from "convex/react";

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
  "Ide", "Riset", "Desain", "Sampel", "Revisi", "Approval",
  "Produksi", "QC", "Rilis", "Evaluasi", "Dibatalkan",
];

/** HPP margin pada costing (dipakai UI) — konsisten server. */
function hitungCostingHpp(v: any): { hppTotal: number; marginPersen: number } {
  const kain = v.biayaKain ?? (v.konsumsiKainMeter ?? 0) * (v.hargaPerMeter ?? 0);
  const hpp =
    kain + (v.biayaJahit ?? 0) + (v.biayaAksesori ?? 0) +
    (v.biayaPackaging ?? 0) + (v.biayaQC ?? 0) + (v.biayaLain ?? 0);
  const marginPersen =
    v.hargaJual && v.hargaJual > 0 ? ((v.hargaJual - hpp) / v.hargaJual) * 100 : 0;
  return { hppTotal: hpp, marginPersen };
}

export default function Proyek() {
  const { proyekId } = useParams();
  const { bolehEdit, atasan } = useRndAkses();

  const data = useQuery((api as any).rnd.proyek.getProyek, {
    id: proyekId as any,
  }) as any;
  const pindah = useMutation((api as any).rnd.proyek.pindahTahap);
  const usul = useMutation((api as any).rnd.proyek.usulGate);
  const putus = useMutation((api as any).rnd.proyek.putusGate);
  const tambahSampel = useMutation((api as any).rnd.proyek.tambahSampel);
  const ubahStatus = useMutation((api as any).rnd.proyek.ubahStatusSampel);
  const simpanCosting = useMutation((api as any).rnd.proyek.simpanCosting);

  // Produksi & QC (Fase 2) + tautan batch gudang (PIN atasan).
  const tambahProduksi = useMutation((api as any).rnd.produksi.tambahProduksi);
  const ubahProduksi = useMutation((api as any).rnd.produksi.ubahProduksi);
  const hapusProduksi = useMutation((api as any).rnd.produksi.hapusProduksi);
  const tautkanBatch = useMutation((api as any).rnd.produksi.tautkanBatch);
  const [pTerbuka, setPTerbuka] = useState(false);
  const [pBaru, setPBaru] = useState({ konveksi: "", qty: "", tanggalKirim: "", biaya: "", catatan: "" });
  const [tautUntuk, setTautUntuk] = useState<{ produksiId: string } | null>(null);
  const [pinTaut, setPinTaut] = useState("");
  const kandidatTerbuka = tautUntuk !== null;
  const kandidat = useQuery(
    (api as any).rnd.produksi.batchKandidat,
    proyekId && kandidatTerbuka ? { proyekId } : "skip",
  ) as any;

  const [tahapTujuan, setTahapTujuan] = useState("");
  const [sKonveksi, setSKonveksi] = useState("");
  const [sStatus, setSStatus] = useState("Dikerjakan");
  const [sBiaya, setSBiaya] = useState("");
  const [cTerbuka, setCTerbuka] = useState(false);
  const [c, setC] = useState({
    kodeProduk: "", konsumsi: "1.7", hpm: "38000", jahit: "32000",
    aksesori: "8000", packaging: "3000", qc: "2000", lain: "0", hargaJual: "",
  });
  const [pin, setPin] = useState("");
  const [putusData, setPutusData] = useState<{ id: string; setuju: boolean; gate: string } | null>(null);
  // Evaluasi gate (server) — hanya ditarik saat dialog putusan terbuka.
  const evaluasi = useQuery(
    (api as any).rnd.proyek.evaluasiGate,
    putusData ? { proyekId: proyekId as any, gate: putusData.gate } : "skip",
  ) as { lulus: boolean; itemKurang: string[] } | undefined;

  if (data === undefined) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-8 w-2/3 rounded-xl" />
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }
  if (!data?.proyek) {
    return (
      <Card className="card-soft">
        <CardContent className="p-8 text-center">
          <p className="text-sm font-semibold">Proyek tidak ditemukan.</p>
          <Link to="/rnd/pipeline" className="mt-2 inline-block text-sm text-primary hover:underline">
            ← Kembali ke pipeline
          </Link>
        </CardContent>
      </Card>
    );
  }

  const { proyek, riwayat, gate, sampel, costing, produksi, batchMeta } = data;

  // Pratinjau kalkulator costing (live).
  const cVal: any = {
    biayaKain: undefined,
    konsumsiKainMeter: Number(c.konsumsi) || 0,
    hargaPerMeter: Number(c.hpm) || 0,
    biayaJahit: Number(c.jahit) || 0,
    biayaAksesori: Number(c.aksesori) || 0,
    biayaPackaging: Number(c.packaging) || 0,
    biayaQC: Number(c.qc) || 0,
    biayaLain: Number(c.lain) || 0,
    hargaJual: Number(c.hargaJual) || 0,
  };
  const hasil = hitungCostingHpp(cVal);

  async function goTransfer() {
    if (!tahapTujuan) return;
    try {
      await pindah({ proyekId: proyek._id, keTahap: tahapTujuan });
      toast.success(`Pindah ke tahap ${tahapTujuan}.`);
      setTahapTujuan("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal.");
    }
  }

  async function simpanSampelBaru() {
    try {
      await tambahSampel({
        proyekId: proyek._id,
        konveksi: sKonveksi.trim() || undefined,
        status: sStatus,
        biayaSampel: sBiaya ? Number(sBiaya) : undefined,
      });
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
      });
      toast.success("Costing versi baru tersimpan.");
      setCTerbuka(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal.");
    }
  }

  function rupiahFormParseNil(s: string): number | undefined {
    const n = Number(s);
    return s.trim() && Number.isFinite(n) && n > 0 ? n : undefined;
  }

  async function simpanProduksiBaru() {
    const qty = Number(pBaru.qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      toast.error("Jumlah produksi wajib diisi (lebih dari 0).");
      return;
    }
    try {
      await tambahProduksi({
        proyekId: proyek._id,
        konveksi: pBaru.konveksi.trim() || undefined,
        qty,
        tanggalKirim: pBaru.tanggalKirim ? new Date(pBaru.tanggalKirim).getTime() : undefined,
        biayaProduksi: rupiahFormParseNil(pBaru.biaya),
        catatan: pBaru.catatan.trim() || undefined,
      });
      toast.success("Rencana produksi dicatat.");
      setPTerbuka(false);
      setPBaru({ konveksi: "", qty: "", tanggalKirim: "", biaya: "", catatan: "" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal mencatat produksi.");
    }
  }

  async function jalankanTautkan(batchId: string) {
    if (!tautUntuk) return;
    try {
      await tautkanBatch({ produksiId: tautUntuk.produksiId, batchId, pin: pinTaut });
      toast.success("Batch gudang ditautkan — status produksi menjadi Diterima.");
      setTautUntuk(null);
      setPinTaut("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menautkan batch.");
    }
  }

  async function jalankanPutus() {
    if (!putusData) return;
    try {
      await putus({
        pengajuanId: putusData.id,
        setuju: putusData.setuju,
        pin,
      });
      toast.success(putusData.setuju ? "Gate disetujui (Go)." : "Pengajuan ditolak.");
      setPutusData(null);
      setPin("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal memutus gate.");
    }
  }

  const pengajuanUsul = (gate ?? []).filter((g: any) => g.status === "Usul");

  return (
    <div className="flex flex-col gap-5">
      <div>
        <Link to="/rnd/pipeline" className="text-xs text-primary hover:underline">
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
          {proyek.targetRilis ? ` · target rilis ${tanggalIndo(proyek.targetRilis)}` : ""}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Gate 1 ({proyek.statusGate1 ?? "Belum"}) · Gate 2 ({proyek.statusGate2 ?? "Belum"}){" "}
          — disetujui atasan dengan PIN.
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
            <Button size="sm" disabled={!tahapTujuan} onClick={() => void goTransfer()}>
              Pindah
            </Button>
            <span className="text-xs text-muted-foreground">
              Menuju Sampel/Produksi hanya lulus bila gate sudah Go.
            </span>
          </CardContent>
        </Card>
      )}

      {/* Pengajuan gate (untuk atasan) */}
      {atasan && pengajuanUsul.length > 0 && (
        <Card className="rounded-2xl border-primary/40 bg-primary/5 card-soft">
          <CardContent className="p-4">
            <p className="text-sm font-semibold">
              Pengajuan gate menunggu ({pengajuanUsul.length})
            </p>
            <div className="mt-2 space-y-2">
              {pengajuanUsul.map((g: any) => (
                <div key={g._id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-background p-2.5">
                  <div>
                    <p className="text-sm font-medium">Gate {g.gate} · oleh {g.diusulkanNama}</p>
                    <p className="text-xs text-muted-foreground">{tanggalIndo(g.usulWaktu)}</p>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => setPutusData({ id: g._id, setuju: false, gate: g.gate })}>
                      Tolak
                    </Button>
                    <Button size="sm" onClick={() => setPutusData({ id: g._id, setuju: true, gate: g.gate })}>
                      Setuju (PIN)
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Sampel */}
      <Card className="card-soft">
        <CardContent className="p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Microscope className="size-4 text-primary" />
            Sampel ({sampel.length} versi)
          </p>
          <div className="mt-3 space-y-2">
            {sampel.length === 0 && (
              <p className="text-xs text-muted-foreground">Belum ada sampel.</p>
            )}
            {sampel
              .slice()
              .sort((a: any, b: any) => b.versi - a.versi)
              .map((s: any) => (
                <div key={s._id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 p-2.5">
                  <div>
                    <p className="text-sm font-medium">
                      Versi {s.versi} · {s.konveksi || "konveksi belum diisi"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      kirim {tanggalIndo(s.tanggalKirim)} · ter{" "}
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
                    <Badge variant={s.status === "Disetujui" ? "default" : s.status === "Ditolak" ? "destructive" : "secondary"}>
                      {s.status}
                    </Badge>
                    {bolehEdit && (
                      <Select
                        value={s.status}
                        onValueChange={(v) =>
                          void (ubahStatus({ sampelId: s._id, status: v }) as Promise<any>)
                            .then(() => toast.success("Status diperbarui."))
                            .catch((e: any) => toast.error(e instanceof Error ? e.message : "Gagal."))
                        }
                      >
                        <SelectTrigger className="h-8 w-36 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {["Dikerjakan", "Diterima", "Revisi", "Disetujui", "Ditolak"].map((k) => (
                            <SelectItem key={k} value={k}>{k}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>
              ))}
          </div>
          {bolehEdit && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-muted/40 p-2.5">
              <FlaskConical className="size-4 text-muted-foreground" />
              <Input className="h-8 w-40" placeholder="Konveksi" value={sKonveksi} onChange={(e) => setSKonveksi(e.target.value)} />
              <Input className="h-8 w-32" type="number" placeholder="Biaya (Rp)" value={sBiaya} onChange={(e) => setSBiaya(e.target.value)} />
              <Select value={sStatus} onValueChange={setSStatus}>
                <SelectTrigger className="h-8 w-36 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["Dikerjakan", "Diterima", "Revisi", "Disetujui", "Ditolak"].map((k) => (
                    <SelectItem key={k} value={k}>{k}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button size="sm" variant="outline" className="gap-1" onClick={() => void simpanSampelBaru()}>
                <Plus className="size-3" /> Tambah
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Produksi & QC (Fase 2) — koneksi ke batch gudang via batchId */}
      <Card className="card-soft">
        <CardContent className="p-4">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Factory className="size-4 text-primary" />
              Produksi &amp; QC ({(produksi ?? []).length} catatan)
            </p>
            {bolehEdit && (
              <Button size="sm" variant="outline" className="gap-1" onClick={() => setPTerbuka(true)}>
                <Plus className="size-3" /> Rencana
              </Button>
            )}
          </div>
          {(produksi ?? []).length === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              Belum ada rencana produksi. Tambahkan setelah Gate 2 (Produksi) Go.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {produksi.map((x: any) => {
                const meta = (batchMeta ?? []).find((b: any) => b.produksiId === String(x._id));
                return (
                  <div key={x._id} className="rounded-xl border border-border/60 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold">
                        {x.qty} pcs · {x.konveksi || "konveksi belum diisi"}
                      </p>
                      <div className="flex items-center gap-1.5">
                        <Badge
                          variant={
                            x.status === "QC Lulus"
                              ? "default"
                              : x.status === "Ada Reject"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {x.status}
                        </Badge>
                        {bolehEdit && (
                          <Select
                            value={x.status}
                            onValueChange={(v: string) =>
                              void ubahProduksi({ produksiId: x._id, status: v })
                                .then(() => toast.success("Status diperbarui."))
                                .catch((e: any) => toast.error(e instanceof Error ? e.message : "Gagal."))
                            }
                          >
                            <SelectTrigger className="h-8 w-32 text-xs"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {["Rencana", "Diproduksi", "Diterima", "QC Lulus", "Ada Reject"].map((k) => (
                                <SelectItem key={k} value={k}>{k}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </div>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>kirim {tanggalIndo(x.tanggalKirim)}</span>
                      <span>terima {tanggalIndo(x.tanggalTerima)}</span>
                      {x.biayaProduksi ? <span>biaya {rupiah(x.biayaProduksi)}</span> : null}
                      {x.catatan && <span className="italic">"{x.catatan}"</span>}
                    </div>
                    {/* Tautan batch gudang (koneksi dua arah) */}
                    {meta ? (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-500/5 px-2.5 py-2 text-xs">
                        <span>
                          <Link
                            to={`/dashboard/stok/${meta.productId}`}
                            className="font-mono font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                          >
                            {meta.kode}
                          </Link>{" "}
                          · batch masuk {tanggalIndo(meta.receivedAt)} · sisa{" "}
                          <span className="font-semibold tabular-nums">{meta.sisa}</span>/{meta.awal} {meta.unit}
                          {meta.unitCost ? ` · HPP ${rupiah(meta.unitCost)}` : ""}
                        </span>
                        {atasan && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 gap-1 px-2 text-[11px] text-muted-foreground"
                            onClick={() => {
                              setTautUntuk({ produksiId: x._id });
                              setPinTaut("");
                            }}
                          >
                            Ganti batch
                          </Button>
                        )}
                      </div>
                    ) : bolehEdit ? (
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <p className="text-[11px] text-muted-foreground">
                          Belum ditautkan ke batch gudang — stok &amp; HPP aktual
                          belum terhubung.
                        </p>
                        {atasan && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 px-2 text-[11px]"
                            onClick={() => {
                              setTautUntuk({ produksiId: x._id });
                              setPinTaut("");
                            }}
                          >
                            <Link2 className="size-3" /> Tautkan batch (PIN)
                          </Button>
                        )}
                      </div>
                    ) : (
                      <p className="mt-2 text-[11px] text-muted-foreground">
                        Belum ditautkan ke batch gudang.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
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
              <Button size="sm" variant="outline" className="gap-1" onClick={() => setCTerbuka(true)}>
                <Plus className="size-3" /> Kalkulator
              </Button>
            )}
          </div>
          {costing.length === 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">Belum ada costing.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {costing.map((v: any) => {
                const h = hitungCostingHpp(v);
                return (
                  <div key={v._id} className="rounded-xl border border-border/60 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold">
                        Versi {v.versiCosting} · {v.kodeProduk || "tanpa kode"}
                      </p>
                      <Badge
                        variant="outline"
                        className={
                          h.marginPersen < 55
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
                      <span className="text-muted-foreground">Harga jual</span>
                      <span className="font-medium tabular-nums">{rupiah(v.hargaJual)}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">{tanggalIndo(v.tanggal)}</p>
                  </div>
                );
              })}
              <p className="text-[11px] text-muted-foreground">
                Fase 2: dibandingkan dengan HPP aktual batch FIFO dari gudang.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Riwayat */}
      <Card className="card-soft">
        <CardContent className="p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <History className="size-4 text-primary" />
            Riwayat tahap &amp; gate
          </p>
          <div className="mt-3 space-y-2 border-l-2 border-border pl-4">
            {[...riwayat, ...(gate ?? [])]
              .sort((a: any, b: any) => (b.tanggal ?? b.usulWaktu) - (a.tanggal ?? a.usulWaktu))
              .map((r: any) => (
                <div key={r._id} className="relative text-sm">
                  <span className="absolute -left-[21px] top-1 size-2.5 rounded-full bg-primary" />
                  {"dariTahap" in r ? (
                    <>
                      <p className="font-medium">{r.dariTahap || "mulai"} → {r.keTahap}</p>
                      <p className="text-xs text-muted-foreground">
                        {tanggalIndo(r.tanggal)} · oleh {r.oleh || "-"}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-medium">Gate {r.gate}: {r.status}</p>
                      <p className="text-xs text-muted-foreground">
                        usul {tanggalIndo(r.usulWaktu)} · oleh {r.diusulkanNama}
                        {r.diputusNama ? ` · putusan ${r.diputusNama}` : ""}
                      </p>
                    </>
                  )}
                </div>
              ))}
            {riwayat.length === 0 && (gate ?? []).length === 0 && (
              <p className="text-xs text-muted-foreground">Belum ada riwayat.</p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Dialog kalkulator costing */}
      <Dialog open={cTerbuka} onOpenChange={setCTerbuka}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Kalkulator costing baru</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <Input placeholder="Kode produk" value={c.kodeProduk} onChange={(e) => setC({ ...c, kodeProduk: e.target.value })} />
            <Input type="number" placeholder="Konsumsi kain (m)" value={c.konsumsi} onChange={(e) => setC({ ...c, konsumsi: e.target.value })} />
            <Input type="number" placeholder="Harga kain /m" value={c.hpm} onChange={(e) => setC({ ...c, hpm: e.target.value })} />
            <Input type="number" placeholder="Biaya jahit" value={c.jahit} onChange={(e) => setC({ ...c, jahit: e.target.value })} />
            <Input type="number" placeholder="Aksesori" value={c.aksesori} onChange={(e) => setC({ ...c, aksesori: e.target.value })} />
            <Input type="number" placeholder="Packaging" value={c.packaging} onChange={(e) => setC({ ...c, packaging: e.target.value })} />
            <Input type="number" placeholder="QC" value={c.qc} onChange={(e) => setC({ ...c, qc: e.target.value })} />
            <Input type="number" placeholder="Lain-lain" value={c.lain} onChange={(e) => setC({ ...c, lain: e.target.value })} />
            <Input type="number" placeholder="Harga jual" value={c.hargaJual} onChange={(e) => setC({ ...c, hargaJual: e.target.value })} />
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl bg-muted/40 p-3 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">HPP total</p>
              <p className="font-bold tabular-nums">{rupiah(hasil.hppTotal)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Margin</p>
              <p className={"font-bold tabular-nums " + (hasil.marginPersen < 55 ? "text-destructive" : "text-emerald-600")}>
                {rupiah((cVal.hargaJual ?? 0) - hasil.hppTotal)} ({hasil.marginPersen.toFixed(1)}%)
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCTerbuka(false)}>Batal</Button>
            <Button onClick={() => void simpanCostingBaru()}>Simpan versi {costing.length + 1}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog rencana produksi baru */}
      <Dialog open={pTerbuka} onOpenChange={setPTerbuka}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rencana produksi baru</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <Input placeholder="Konveksi (nama supplier)" value={pBaru.konveksi} onChange={(e) => setPBaru({ ...pBaru, konveksi: e.target.value })} />
            <Input type="number" min={1} placeholder="Jumlah (pcs)" value={pBaru.qty} onChange={(e) => setPBaru({ ...pBaru, qty: e.target.value })} />
            <Input type="date" value={pBaru.tanggalKirim} onChange={(e) => setPBaru({ ...pBaru, tanggalKirim: e.target.value })} />
            <Input type="number" min={0} placeholder="Biaya produksi (Rp)" value={pBaru.biaya} onChange={(e) => setPBaru({ ...pBaru, biaya: e.target.value })} />
            <Input className="col-span-2" placeholder="Catatan (mis. versi keenel 2)" value={pBaru.catatan} onChange={(e) => setPBaru({ ...pBaru, catatan: e.target.value })} />
          </div>
          <p className="text-[11px] text-muted-foreground">
            Status mulai Rencana; setelah barang diterima gudang, tautan batch
            (dengan PIN atasan) otomatis menaikkan status menjadi Diterima.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPTerbuka(false)}>Batal</Button>
            <Button onClick={() => void simpanProduksiBaru()}>Simpan</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog tautkan batch gudang (atasan + PIN) */}
      <Dialog
        open={tautUntuk !== null}
        onOpenChange={(o) => {
          if (!o) {
            setTautUntuk(null);
            setPinTaut("");
          }
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Tautkan batch gudang</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Pilih batch FIFO gudang milik produk dengan series yang sama.
            Batch ini menautkan hasil produksi ke stok resmi — butuh PIN
            atasan.
          </p>
          {kandidat === undefined ? (
            <Skeleton className="h-24 w-full rounded-xl" />
          ) : kandidat.length === 0 ? (
            <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
              Belum ada batch gudang dengan series ini. Pastikan barang telah
              diterima gudang di Dashboard Gudang (kode produk berawalan series
              proyek).
            </p>
          ) : (
            <div className="flex max-h-56 flex-col gap-1.5 overflow-y-auto">
              {kandidat.map((k: any) => (
                <button
                  key={k.batchId}
                  type="button"
                  onClick={() => void jalankanTautkan(k.batchId)}
                  disabled={pinTaut.length < 4}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border/60 px-3 py-2 text-left text-sm transition-colors hover:bg-accent disabled:opacity-50"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-semibold">{k.kode}</p>
                    <p className="text-[11px] text-muted-foreground">
                      masuk {tanggalIndo(k.receivedAt)} · sisa {k.qty}/{k.initialQty} {k.unit}
                      {k.unitCost ? ` · HPP ${rupiah(k.unitCost)}` : ""}
                    </p>
                  </div>
                  <Badge variant="secondary" className="shrink-0">pilih</Badge>
                </button>
              ))}
            </div>
          )}
          <Input
            type="password"
            inputMode="numeric"
            placeholder="PIN atasan"
            value={pinTaut}
            onChange={(e) => setPinTaut(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => { setTautUntuk(null); setPinTaut(""); }}>
              Batal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog putus gate (PIN atasan) */}
      <Dialog
        open={putusData !== null}
        onOpenChange={(o) => {
          if (!o) {
            setPutusData(null);
            setPin("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {putusData?.setuju ? "Setujui gate" : "Tolak pengajuan"} {putusData?.gate}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Masukkan PIN atasan untuk konfirmasi ( sama seperti Pengaturan → Tim ).
          </p>
          {/* Evaluasi gate — angka dihitung server (mesin Performa Fase 2) */}
          {evaluasi === undefined ? (
            <Skeleton className="h-20 w-full rounded-xl" />
          ) : (
            <div
              className={
                "rounded-xl border px-3 py-2.5 text-xs " +
                (evaluasi.lulus
                  ? "border-emerald-500/40 bg-emerald-500/5"
                  : "border-amber-500/40 bg-amber-500/5")
              }
            >
              <p className="font-semibold">
                Evaluasi gate {putusData?.gate}: {" "}
                {evaluasi.lulus ? (
                  <span className="text-emerald-600 dark:text-emerald-400">semua metrik lulus</span>
                ) : (
                  <span className="text-amber-700 dark:text-amber-400">
                    {evaluasi.itemKurang.length} metrik belum memenuhi
                  </span>
                )}
              </p>
              {!evaluasi.lulus && (
                <ul className="mt-1 list-disc pl-4 text-muted-foreground">
                  {evaluasi.itemKurang.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              )}
              {putusData?.gate === "3" && !evaluasi.lulus && (
                <p className="mt-1 text-muted-foreground">
                  Keputusan tetap milik Anda sebagai atasan — evaluasi hanya
                  angka pembantu dari halaman Performa.
                </p>
              )}
            </div>
          )}
          <Input
            type="password"
            inputMode="numeric"
            placeholder="PIN atasan"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => { setPutusData(null); setPin(""); }}>
              Batal
            </Button>
            <Button
              variant={putusData?.setuju ? "default" : "destructive"}
              disabled={pin.length < 4}
              onClick={() => void jalankanPutus()}
            >
              {putusData?.setuju ? "Setujui" : "Tolak"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
