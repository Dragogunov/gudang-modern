/**
 * Dashboard R&D — Halaman Pipeline (Fase 1).
 * Papan kanban per tahap (scroll horizontal di HP). Drag-and-drop dnd-kit
 * menyusul (fase lanjut); saat ini pindah tahap lewat tombol dengan
 * validasi gate di server ================================.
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
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Plus,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { useMutation, useQuery } from "convex/react";

const TAHAPAN = [
  "Ide",
  "Riset",
  "Desain",
  "Sampel",
  "Revisi",
  "Approval",
  "Produksi",
  "QC",
  "Rilis",
  "Evaluasi",
] as const;

type Proyek = {
  _id: string;
  nama: string;
  series: string;
  tahap: string;
  prioritas: string;
  pic?: string;
  targetRilis?: number;
  tanggalUpdateTahap: number;
};

export default function RndPipeline() {
  const { user } = useAuth();
  const peran = (user?.rndRole ?? "viewer") as "admin" | "rnd" | "produksi" | "viewer";
  const bolehEdit = peran !== "viewer";
  const isAdmin = peran === "admin";

  const ringkasan = useQuery(api.rnd.ringkasanPipeline, {});
  const pindahTahap = useMutation(api.rnd.pindahTahap);
  const buatProyek = useMutation(api.rnd.buatProyek);

  const [formTerbuka, setFormTerbuka] = useState(false);
  const [filterSeries, setFilterSeries] = useState("");
  const [nama, setNama] = useState("");
  const [series, setSeries] = useState("");
  const [kategori, setKategori] = useState("Dress");
  const [prioritas, setPrioritas] = useState("Sedang");
  const [pic, setPic] = useState("");
  const [targetRilis, setTargetRilis] = useState(""); // yyyy-MM-dd dari input date
  const [targetHargaJual, setTargetHargaJual] = useState("");
  const [targetHPP, setTargetHPP] = useState("");
  const [sd, setSd] = useState("4"); // skor dampak
  const [sk, setSk] = useState("4");
  const [sb, setSb] = useState("3");

  const loading = ringkasan === undefined;
  const param = ringkasan?.param;
  const proyekAll = (ringkasan?.proyek ?? []) as Proyek[];
  const kpi = ringkasan?.kpi;

  const proyek = proyekAll.filter(
    (p) => !filterSeries || p.series === filterSeries,
  );
  const daftarSeries = [...new Set(proyekAll.map((p) => p.series))];

  const macetIds = new Set(kpi?.macet.map((m) => m._id) ?? []);
  const terlambatIds = new Set(kpi?.terlambat.map((t) => t._id) ?? []);

  async function simpanProyek() {
    if (!nama.trim() || !series.trim()) {
      toast.error("Nama dan series wajib diisi.");
      return;
    }
    try {
      await buatProyek({
        nama: nama.trim(),
        series: series.trim().toUpperCase(),
        kategori: kategori as "Dress",
        deskripsi: undefined,
        pic: pic.trim() || undefined,
        tanggalMulai: Date.now(),
        targetRilis: targetRilis
          ? new Date(targetRilis + "T00:00:00+07:00").getTime()
          : undefined,
        prioritas: prioritas as "Sedang",
        targetHargaJual: targetHargaJual ? Number(targetHargaJual) : undefined,
        targetHPP: targetHPP ? Number(targetHPP) : undefined,
        skorDampak: Number(sd),
        skorKelayakan: Number(sk),
        skorBiaya: Number(sb),
      } as any);
      toast.success("Proyek dibuat (tahap Ide).");
      setFormTerbuka(false);
      setNama("");
      setSeries("");
      setPic("");
      setTargetRilis("");
      setTargetHargaJual("");
      setTargetHPP("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal membuat proyek.");
    }
  }

  async function lanjutTahap(p: Proyek) {
    const idx = TAHAPAN.indexOf(p.tahap as (typeof TAHAPAN)[number]);
    const berikut = TAHAPAN[idx + 1];
    if (!berikut) {
      toast.info("Proyek sudah di tahap akhir.");
      return;
    }
    try {
      await pindahTahap({ proyekId: p._id as any, keTahap: berikut });
      toast.success(`Pindah ke tahap ${berikut}.`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // Tawarkan paksa lanjut bila ini gate (hanya admin).
      if (msg.startsWith("Gate") && isAdmin) {
        const alasan = window.prompt(
          msg + "\n\nTulis alasan paksa lanjut (wajib):",
        );
        if (alasan) {
          try {
            await pindahTahap({
              proyekId: p._id as any,
              keTahap: berikut,
              paksaLanjut: true,
              alasanPaksa: alasan,
            });
            toast.success(`Paksa lanjut — pindah ke ${berikut}.`);
          } catch (e2) {
            toast.error(e2 instanceof Error ? e2.message : "Gagal.");
          }
        }
      } else {
        toast.error(msg);
      }
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Pipeline Produk
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Ide → Riset → Desain → Sampel → Revisi → Approval → Produksi → QC →
            Rilis → Evaluasi.
          </p>
        </div>
        {bolehEdit && (
          <Dialog open={formTerbuka} onOpenChange={setFormTerbuka}>
            <DialogTrigger asChild>
              <Button size="sm" className="gap-1.5">
                <Plus className="size-4" />
                Proyek baru
              </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[85vh] overflow-y-auto">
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
                  <Input
                    type="date"
                    value={targetRilis}
                    onChange={(e) => setTargetRilis(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    type="number"
                    placeholder="Target harga jual (Rp)"
                    value={targetHargaJual}
                    onChange={(e) => setTargetHargaJual(e.target.value)}
                  />
                  <Input
                    type="number"
                    placeholder="Target HPP (Rp)"
                    value={targetHPP}
                    onChange={(e) => setTargetHPP(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <Select value={sd} onValueChange={setSd}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {[1,2,3,4,5].map((n)=>(<SelectItem key={n} value={String(n)}>Dampak {n}</SelectItem>))}
                    </SelectContent>
                  </Select>
                  <Select value={sk} onValueChange={setSk}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {[1,2,3,4,5].map((n)=>(<SelectItem key={n} value={String(n)}>Kelayakan {n}</SelectItem>))}
                    </SelectContent>
                  </Select>
                  <Select value={sb} onValueChange={setSb}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {[1,2,3,4,5].map((n)=>(<SelectItem key={n} value={String(n)}>Biaya {n}</SelectItem>))}
                    </SelectContent>
                  </Select>
                </div>
                <Select value={prioritas} onValueChange={setPrioritas}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {["Tinggi","Sedang","Rendah"].map((k) => (
                      <SelectItem key={k} value={k}>Prioritas {k}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setFormTerbuka(false)}>
                  Batal
                </Button>
                <Button onClick={() => void simpanProyek()}>Simpan</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>

      {/* Filter series */}
      {daftarSeries.length > 0 && (
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Filter series:</span>
          <button
            type="button"
            onClick={() => setFilterSeries("")}
            className={
              "rounded-full border px-2.5 py-0.5 text-xs font-medium " +
              (filterSeries === ""
                ? "border-primary bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-accent")
            }
          >
            Semua
          </button>
          {daftarSeries.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilterSeries(s)}
              className={
                "rounded-full border px-2.5 py-0.5 text-xs font-medium " +
                (filterSeries === s
                  ? "border-primary bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-accent")
              }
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
            <div
              key={i}
              className="h-56 w-60 shrink-0 rounded-2xl animate-pulse bg-muted/40"
            />
          ))}
        </div>
      ) : (
        <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
          {TAHAPAN.map((tahap) => {
            const kartu = proyek.filter((p) => p.tahap === tahap);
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
                          ? " border-amber-500/50 "
                          : terlambatIds.has(p._id)
                            ? " border-rose-500/50 "
                            : "")
                      }
                    >
                      <CardContent className="p-3">
                        <Link
                          to={`/dashboard/rnd/${p._id}`}
                          className="text-sm font-semibold hover:underline"
                        >
                          {p.nama}
                        </Link>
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
                          <Badge
                            variant="outline"
                            className={
                              "text-[10px] " +
                              (p.prioritas === "Tinggi"
                                ? "border-rose-500/40 text-rose-700 dark:text-rose-400"
                                : p.prioritas === "Rendah"
                                  ? "text-muted-foreground"
                                  : "")
                            }
                          >
                            {p.prioritas}
                          </Badge>
                        </div>
                        {bolehEdit && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="mt-2 h-7 w-full gap-1 text-xs"
                            onClick={() => void lanjutTahap(p)}
                          >
                            <ArrowRight className="size-3" />
                            Lanjut tahap
                          </Button>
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
          {/* Dibatalkan di luar urutan */}
          <div className="w-64 shrink-0">
            <div className="mb-2 flex items-center justify-between px-1">
              <p className="text-sm font-semibold">Dibatalkan</p>
              <Badge variant="secondary">
                {proyek.filter((p) => p.tahap === "Dibatalkan").length}
              </Badge>
            </div>
          </div>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Gate 1 dicek saat menuju tahap Sampel; Gate 2 saat menuju Produksi.
        Kegagalan gate menampilkan checklist — admin dapat paksa lanjut
        dengan alasan tertulis (tersimpan di riwayat).
        {param && (
          <span className="ml-1">
            Ambang macet: {param.batasHariMacetPerTahap} hari.
          </span>
        )}
      </p>
    </div>
  );
}
