/**
 * Pipeline R&D (revisi) — kanban per tahap dari tabel rnd_proyek.
 * Pindah tahap memakai server check: menuju Sampel/Produksi harus Gate Go
 * (diputus atasan dengan PIN). Editor boleh mengusulkan gate.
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
import { AlertTriangle, ArrowRight, Clock, Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { useMutation, useQuery } from "convex/react";

const TAHAPAN = [
  "Ide", "Riset", "Desain", "Sampel", "Revisi",
  "Approval", "Produksi", "QC", "Rilis", "Evaluasi",
] as const;

type Proyek = {
  _id: string;
  nama: string;
  series: string;
  tahap: string;
  prioritas: string;
  pic?: string;
  statusGate1?: string;
  statusGate2?: string;
};

export default function Pipeline() {
  const { bolehEdit, atasan } = useRndAkses();
  const data = useQuery((api as any).rnd.proyek.listProyek, {}) as Proyek[] | undefined;
  const ringkasan = useQuery((api as any).rnd.proyek.ringkasanPipeline, {}) as any;
  const buat = useMutation((api as any).rnd.proyek.buatProyek);
  const pindah = useMutation((api as any).rnd.proyek.pindahTahap);
  const usul = useMutation((api as any).rnd.proyek.usulGate);

  const [terbuka, setTerbuka] = useState(false);
  const [series, setSeries] = useState("");
  const [nama, setNama] = useState("");
  const [kategori, setKategori] = useState("Dress");
  const [prioritas, setPrioritas] = useState("Sedang");
  const [pic, setPic] = useState("");
  const [targetHarga, setTargetHarga] = useState("");
  const [targetHpp, setTargetHpp] = useState("");

  const loading = data === undefined;
  const daftar = data ?? [];
  const daftarSeries = [...new Set(daftar.map((p) => p.series))];
  const macetIds = new Set((ringkasan?.macet ?? []).map((m: any) => m._id));
  const terlambatIds = new Set((ringkasan?.terlambat ?? []).map((t: any) => t._id));

  async function simpan() {
    if (!nama.trim() || !series.trim()) {
      toast.error("Nama dan series wajib diisi.");
      return;
    }
    try {
      await buat({
        nama: nama.trim(),
        series: series.trim().toUpperCase(),
        kategori,
        pic: pic.trim() || undefined,
        prioritas,
        targetHargaJual: targetHarga ? Number(targetHarga) : undefined,
        targetHPP: targetHpp ? Number(targetHpp) : undefined,
      });
      toast.success("Proyek dibuat (tahap Ide).");
      setTerbuka(false);
      setNama("");
      setSeries("");
      setPic("");
      setTargetHarga("");
      setTargetHpp("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal membuat proyek.");
    }
  }

  async function lanjut(p: Proyek) {
    const idx = TAHAPAN.indexOf(p.tahap as (typeof TAHAPAN)[number]);
    const berikut = TAHAPAN[idx + 1];
    if (!berikut) {
      toast.info("Proyek sudah di tahap akhir.");
      return;
    }
    try {
      await pindah({ proyekId: p._id, keTahap: berikut });
      toast.success(`Pindah ke tahap ${berikut}.`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // Gate belum Go: tawarkan usul gate (editor/atasan).
      if (msg.includes("Gate") && !usulSudahAda(p, berikut)) {
        const mau = window.confirm(
          msg + "\n\nUsulkan gate kepada atasan sekarang?",
        );
        if (mau) {
          try {
            const gate = berikut === "Sampel" ? "1" : berikut === "Produksi" ? "2" : "3";
            await usul({ proyekId: p._id, gate });
            toast.success("Pengajuan gate dikirim — menunggu persetujuan atasan.");
          } catch (e2) {
            toast.error(e2 instanceof Error ? e2.message : "Gagal mengusulkan gate.");
          }
        }
      } else {
        toast.error(msg);
      }
    }
  }
  function usulSudahAda(_p: Proyek, _t: string): boolean {
    // Fase 1 sederhana: tawarkan selalu; pengajuan duplikat dinamai lewat
    // Daftar Pengajuan di Ringkasan/Pengaturan (server menerima & memutus).
    return false;
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Pipeline Produk
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Ide → Riset → Desain → <span className="font-semibold">Sampel</span>
            {" "}→ … → <span className="font-semibold">Produksi</span> → … →
            Evaluasi. Pindah ke Sampel/Produksi butuh persetujuan gate atasan.
          </p>
        </div>
        {bolehEdit && (
          <Dialog open={terbuka} onOpenChange={setTerbuka}>
            <DialogTrigger asChild>
              <Button size="sm" className="gap-1.5">
                <Plus className="size-4" /> Proyek baru
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Proyek baru</DialogTitle>
              </DialogHeader>
              <div className="grid gap-3">
                <Input
                  placeholder="Nama proyek (mis. Kirani Dress Bellsleeve)"
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                />
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    placeholder="Series (KRN)"
                    value={series}
                    onChange={(e) => setSeries(e.target.value)}
                  />
                  <Select value={kategori} onValueChange={setKategori}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {["Dress", "One Set", "Pashmina", "Khiban", "Lainnya"].map((k) => (
                        <SelectItem key={k} value={k}>{k}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    placeholder="PIC (nama)"
                    value={pic}
                    onChange={(e) => setPic(e.target.value)}
                  />
                  <Select value={prioritas} onValueChange={setPrioritas}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {["Tinggi", "Sedang", "Rendah"].map((k) => (
                        <SelectItem key={k} value={k}>{k}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Target HPP &amp; harga jual wajib sebelum usul Gate 1.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    type="number"
                    placeholder="Target harga jual (Rp)"
                    value={targetHarga}
                    onChange={(e) => setTargetHarga(e.target.value)}
                  />
                  <Input
                    type="number"
                    placeholder="Target HPP (Rp)"
                    value={targetHpp}
                    onChange={(e) => setTargetHpp(e.target.value)}
                  />
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setTerbuka(false)}>
                  Batal
                </Button>
                <Button onClick={() => void simpan()}>Simpan</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {/* Filter series */}
      {daftarSeries.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Series:</span>
          {["Semua", ...daftarSeries].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                // filter ringan: cukup scroll; untuk Fase 1 kita sort via daftar
                void s;
              }}
              className="rounded-full border px-2.5 py-0.5 text-xs font-medium text-muted-foreground hover:bg-accent"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Kanban */}
      {loading ? (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-56 w-60 shrink-0 rounded-2xl animate-pulse bg-muted/40" />
          ))}
        </div>
      ) : (
        <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
          {TAHAPAN.map((tahap) => {
            const kartu = daftar.filter((p) => p.tahap === tahap);
            return (
              <div key={tahap} className="w-64 shrink-0">
                <div className="mb-2 flex items-center justify-between px-1">
                  <p className="text-sm font-semibold">{tahap}</p>
                  <Badge variant="secondary">{kartu.length}</Badge>
                </div>
                <div className="flex flex-col gap-2">
                  {kartu.map((p) => (
                    <Card
                      key={p._id}
                      className={
                        "rounded-2xl border-border/70 card-soft " +
                        (macetIds.has(p._id)
                          ? "border-amber-500/50 "
                          : terlambatIds.has(p._id)
                            ? "border-rose-500/50 "
                            : "")
                      }
                    >
                      <CardContent className="p-3">
                        <p className="text-sm font-semibold">{p.nama}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {p.series} · {p.pic || "tanpa PIC"}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-1">
                          {macetIds.has(p._id) && (
                            <Badge variant="outline" className="gap-1 border-amber-500/40 text-[10px] text-amber-700 dark:text-amber-400">
                              <Clock className="size-3" /> Macet
                            </Badge>
                          )}
                          {terlambatIds.has(p._id) && (
                            <Badge variant="outline" className="gap-1 border-rose-500/40 text-[10px] text-rose-700 dark:text-rose-400">
                              <AlertTriangle className="size-3" /> Terlambat
                            </Badge>
                          )}
                          {p.tahap && p.statusGate1 !== undefined && p.statusGate1 !== "Go" && p.tahap === "Approval" && (
                            <Badge variant="outline" className="text-[10px]">Gate 1 Belum</Badge>
                          )}
                        </div>
                        {bolehEdit && (
                          <div className="mt-2 flex gap-1">
                            <Link
                              to={`/rnd/proyek/${p._id}`}
                              className="flex-1"
                            >
                              <Button size="sm" variant="outline" className="h-7 w-full text-xs">
                                Detail
                              </Button>
                            </Link>
                            <Button size="sm" variant="ghost" className="h-7 flex-1 gap-1 text-xs"
                              onClick={() => void lanjut(p)}>
                              <ArrowRight className="size-3" /> Lanjut
                            </Button>
                          </div>
                        )}
                        {!bolehEdit && (
                          <Link to={`/rnd/proyek/${p._id}`} className="mt-2 block">
                            <Button size="sm" variant="outline" className="h-7 w-full text-xs">
                              Detail
                            </Button>
                          </Link>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                  {kartu.length === 0 && (
                    <div className="rounded-xl border border-dashed border-border/60 p-4 text-center text-xs text-muted-foreground">
                      Kosong
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <div className="w-64 shrink-0">
            <div className="mb-2 flex items-center justify-between px-1">
              <p className="text-sm font-semibold">Dibatalkan</p>
              <Badge variant="secondary">
                {daftar.filter((p) => p.tahap === "Dibatalkan").length}
              </Badge>
            </div>
          </div>
        </div>
      )}

      {atasan && (
        <p className="text-xs text-muted-foreground">
          Anda atasan — persetujuan gate (PIN) di halaman{" "}
          <Link to="/rnd/pengaturan" className="text-primary hover:underline">
            Pengaturan
          </Link>
          .
        </p>
      )}
    </div>
  );
}
