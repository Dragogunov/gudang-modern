/**
 * PO Konveksi (revisi satu login) — pengganti sheet "LIST PO KONVEKSI".
 * - Baris PO: tanggal, series, konveksi, jenis (Abaya/Khimar) + DAFTAR
 *   WARNA. Meniru sheet: satu baris PO dapat berisi beberapa warna, dan
 *   TIAP WARNA punya matriks ukuran × tahap sendiri dengan angka berbeda.
 * - Matriks per warna: List PO → Cutting → Finishing → Jadi, semua angka
 *   bisa diedit langsung di tempat (koreksi = edit ulang).
 * - Terkirim ditandai tanggal di baris; baris boleh linked ke Proyek R&D
 *   (HPP & harga jual disarankan dari target proyek) atau berdiri sendiri.
 * - Rekap di atas: jumlah PO, QTY dipesan/jadi, QTY Abaya/Khimar, total
 *   HPP & total harga jual (per qty jadi) — angka selalu terhitung ulang.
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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BarChart3, ChevronRight, ClipboardList, MoveRight, Plus, Trash2, Truck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { useMutation, useQuery } from "convex/react";

type BarisUkuran = {
  ukuran: string;
  qtyPO: number;
  cutting: number;
  finishing: number;
  jadi: number;
};

/** Satu warna di dalam baris PO + matriks ukurannya sendiri. */
type BarisWarna = {
  warna: string;
  ukuran: BarisUkuran[];
};

type RowPo = {
  _id: string;
  proyekId?: string;
  proyekNama?: string;
  proyekKategori?: string;
  tanggalPO: number;
  series: string;
  warna: string;
  konveksi?: string;
  jenis?: "abaya" | "khimar" | "lainnya";
  /** Baris lama (single warna) — tetap ada untuk kompatibilitas. */
  ukuran?: BarisUkuran[];
  /** Baris baru: tiap warna punya matriks ukuran × tahap sendiri. */
  warnaItems?: BarisWarna[];
  tanggalKirim?: number;
  hppPerPcs?: number;
  hargaJualPerPcs?: number;
  catatan?: string;
  hppEfektif?: number;
  hargaJualEfektif?: number;
};

/** View seragam: baris baru punya warnaItems; baris lama di-bungkus 1 warna. */
function itemsOf(row: RowPo): BarisWarna[] {
  if (row.warnaItems && row.warnaItems.length > 0) return row.warnaItems;
  return [{ warna: row.warna || "-", ukuran: row.ukuran ?? [] }];
}

/** Semua baris ukuran dari SEMUA warna (untuk total & rekap PO). */
function semuaUkuran(row: RowPo): BarisUkuran[] {
  return itemsOf(row).flatMap((w) => w.ukuran);
}

function tanggalIndo(ms: number): string {
  return new Date(ms).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}
function bulanLabel(ms: number): string {
  return new Date(ms).toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}
function rupiah(n?: number): string {
  if (!n) return "—";
  return "Rp" + Math.round(n).toLocaleString("id-ID");
}
/** Batas awal hari WIB untuk suatu bulan relatif dari sekarang (offset). */
function awalBulanWib(offset: number): number {
  const sekarang = Date.now() + 7 * 3600_000;
  const d = new Date(sekarang);
  d.setMonth(d.getMonth() + offset, 1);
  d.setHours(0, 0, 0, 0);
  return d.getTime() - 7 * 3600_000;
}
function akhirBulanWib(offset: number): number {
  return awalBulanWib(offset + 1);
}

/** Opsi filter bulan: bulan berjalan + 5 bulan ke belakang + "Semua". */
const OPSI_BULAN = [
  { offset: 0, label: "Bulan ini" },
  { offset: -1, label: "Bulan lalu" },
  { offset: -2, label: "" },
  { offset: -3, label: "" },
  { offset: -4, label: "" },
  { offset: -5, label: "" },
  { offset: null, label: "Semua" },
];

const UKURAN_DEFAULT = ["S", "M", "L", "XL", "Khiban"];

function barisKosong(): BarisUkuran {
  return { ukuran: "", qtyPO: 0, cutting: 0, finishing: 0, jadi: 0 };
}

const NAMA_TAHAP = ["List PO", "Cutting", "Finishing", "Jadi"] as const;

/**
 * Sisa qty yang belum maju ke tahap berikutnya: tahap pertama yang
 * "belum penuh" (mis. Cutting 0 dari List PO 100 → sisa 100 pcs).
 * null bila semua qty sudah sampai tahap Jadi.
 */
function sisaTahap(u: BarisUkuran): { dari: string; ke: string; jumlah: number } | null {
  const a = [u.qtyPO, u.cutting, u.finishing, u.jadi].map((n) => Number(n) || 0);
  for (let s = 0; s < 3; s++) {
    const sisa = a[s] - a[s + 1];
    if (sisa > 0)
      return { dari: NAMA_TAHAP[s], ke: NAMA_TAHAP[s + 1], jumlah: sisa };
  }
  return null;
}

/** Salinan baris ukuran dengan sisa tahap pertama dipindahkan penuh. */
function majuTahap(u: BarisUkuran): BarisUkuran | null {
  const info = sisaTahap(u);
  if (!info) return null;
  const a = [u.qtyPO, u.cutting, u.finishing, u.jadi].map((n) => Number(n) || 0);
  for (let s = 0; s < 3; s++) {
    const sisa = a[s] - a[s + 1];
    if (sisa > 0) {
      a[s + 1] += sisa;
      return { ukuran: u.ukuran, qtyPO: a[0], cutting: a[1], finishing: a[2], jadi: a[3] };
    }
  }
  return null; // tidak terjadi bila info ada
}

export default function Po() {
  const { bolehEdit } = useRndAkses();
  const [bulan, setBulan] = useState<string>("0");
  const dari = bulan === "semua" ? undefined : awalBulanWib(Number(bulan));
  const sampai = bulan === "semua" ? undefined : akhirBulanWib(Number(bulan));
  const data = useQuery((api as any).rnd.po.listPo as any, { dari, sampai }) as
    | RowPo[]
    | undefined;

  const simpanPo = useMutation((api as any).rnd.po.simpanPo as any);
  const hapusPo = useMutation((api as any).rnd.po.hapusPo as any);

  const proyekList = useQuery((api as any).rnd.proyek.listProyek, {}) as
    | any[]
    | undefined;

  // Draf edit per baris (matriks warna & tanggal kirim) — disimpan saat blur.
  const [draf, setDraf] = useState<
    Record<string, { warnaItems: BarisWarna[]; tanggalKirim?: number }>
  >({});
  const [formBaru, setFormBaru] = useState(false);
  const [targetHapus, setTargetHapus] = useState<RowPo | null>(null);
  const [tab, setTab] = useState<"po" | "laporan">("po");

  return (
    <div className="flex flex-col gap-5">
      {/* header + rekap */}
      <Rekap data={data} bulan={bulan} setBulan={setBulan} bolehEdit={bolehEdit} baru={() => setFormBaru(true)} />

      {/* Tab: Daftar PO / Laporan & KPI */}
      <div className="flex items-center gap-1.5">
        <Button
          size="sm"
          variant={tab === "po" ? "default" : "outline"}
          className="gap-1.5"
          onClick={() => setTab("po")}
        >
          <ClipboardList className="size-4" /> Daftar PO
        </Button>
        <Button
          size="sm"
          variant={tab === "laporan" ? "default" : "outline"}
          className="gap-1.5"
          onClick={() => setTab("laporan")}
        >
          <BarChart3 className="size-4" /> Laporan &amp; KPI
        </Button>
      </div>

      {tab === "laporan" ? (
        <LaporanPo data={data} />
      ) : data === undefined ? (
        <p className="text-sm text-muted-foreground">Memuat PO…</p>
      ) : data.length === 0 ? (
        <Card className="rounded-2xl border-dashed card-soft">
          <CardContent className="flex flex-col items-center gap-2 p-8 text-center">
            <ClipboardList className="size-8 text-muted-foreground" />
            <p className="text-sm font-medium">Belum ada PO di periode ini.</p>
            <p className="text-xs text-muted-foreground">
              Klik "PO Baru" untuk mencatat daftar PO konveksi pertama.
            </p>
            {bolehEdit && (
              <Button size="sm" className="mt-1 gap-1.5" onClick={() => setFormBaru(true)}>
                <Plus className="size-4" /> PO Baru
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {data.map((row) => (
            <BarisPo
              key={row._id}
              row={row}
              draf={draf}
              setDraf={setDraf}
              simpan={simpanPo}
              hapusMinta={() => setTargetHapus(row)}
              bolehEdit={bolehEdit}
            />
          ))}
        </div>
      )}

      {/* dialog PO baru */}
      {formBaru && (
        <FormPo
          tutup={() => setFormBaru(false)}
          simpan={simpanPo}
          proyekList={proyekList ?? []}
        />
      )}

      {/* dialog konfirmasi hapus */}
      <Dialog open={targetHapus !== null} onOpenChange={(o) => !o && setTargetHapus(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Hapus PO ini?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {targetHapus?.series} — {targetHapus?.warna} ({tanggalIndo(targetHapus?.tanggalPO ?? 0)}) akan
            dihapus dari daftar. Riwayatnya tetap tercatat di log R&D.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTargetHapus(null)}>Batal</Button>
            <Button
              variant="destructive"
              onClick={async () => {
                if (!targetHapus) return;
                try {
                  await hapusPo({ id: targetHapus._id } as any);
                  toast.success("PO dihapus.");
                  setTargetHapus(null);
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Gagal menghapus.");
                }
              }}
            >
              Hapus
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Rekap periode + filter bulan                                         */
/* ------------------------------------------------------------------ */

function Rekap({
  data,
  bulan,
  setBulan,
  bolehEdit,
  baru,
}: {
  data?: RowPo[];
  bulan: string;
  setBulan: (v: string) => void;
  bolehEdit: boolean;
  baru: () => void;
}) {
  const stat = useMemo(() => {
    let dipesan = 0, jadi = 0, abaya = 0, khimar = 0, hpp = 0, jual = 0;
    let terkirim = 0;
    for (const r of data ?? []) {
      for (const u of semuaUkuran(r)) {
        dipesan += u.qtyPO;
        jadi += u.jadi;
      }
      const qtyJadi = semuaUkuran(r).reduce((s, u) => s + u.jadi, 0);
      if (r.jenis === "abaya") abaya += qtyJadi;
      if (r.jenis === "khimar") khimar += qtyJadi;
      if (r.hppEfektif) hpp += r.hppEfektif * qtyJadi;
      if (r.hargaJualEfektif) jual += r.hargaJualEfektif * qtyJadi;
    }
    for (const r of data ?? []) if (r.tanggalKirim) terkirim += 1;
    return { dipesan, jadi, abaya, khimar, hpp, jual, total: (data ?? []).length, terkirim };
  }, [data]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">PO Konveksi</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Produksi per tahap (Cutting → Finishing → Jadi) per ukuran &per
            warna, angka bisa diedit langsung di barisnya.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={bulan} onValueChange={setBulan}>
            <SelectTrigger className="h-9 w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {OPSI_BULAN.map((o, i) => (
                <SelectItem key={i} value={o.offset === null ? "semua" : String(o.offset)}>
                  {o.offset === null ? "Semua periode" : o.label || bulanLabel(awalBulanWib(o.offset))}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {bolehEdit && (
            <Button size="sm" className="gap-1.5" onClick={baru}>
              <Plus className="size-4" /> PO Baru
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <RekapCard label="PO tercatat" nilai={String(stat.total)} sub={`${stat.terkirim} terkirim`} />
        <RekapCard label="Dipesan / Jadi" nilai={`${stat.dipesan} / ${stat.jadi}`} sub="pcs" />
        <RekapCard
          label="Jadi Abaya / Khimar"
          nilai={`${stat.abaya} / ${stat.khimar}`}
          sub="pcs"
        />
        <RekapCard
          label="HPP → Harga jual (jadi)"
          nilai={rupiah(stat.hpp)}
          sub={"Harga jual " + rupiah(stat.jual)}
        />
      </div>
    </div>
  );
}

function RekapCard({ label, nilai, sub }: { label: string; nilai: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-border/60 bg-card p-3">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-bold tabular-nums">{nilai}</p>
      {sub && <p className="text-[10px] text-muted-foreground">{sub}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Satu baris PO — blok per warna, matriks ukuran × tahap di dalamnya   */
/* ------------------------------------------------------------------ */

function BarisPo({
  row,
  draf,
  setDraf,
  simpan,
  hapusMinta,
  bolehEdit,
}: {
  row: RowPo;
  draf: Record<string, { warnaItems: BarisWarna[]; tanggalKirim?: number }>;
  setDraf: React.Dispatch<
    React.SetStateAction<Record<string, { warnaItems: BarisWarna[]; tanggalKirim?: number }>>
  >;
  simpan: (args: any) => Promise<any>;
  hapusMinta: () => void;
  bolehEdit: boolean;
}) {
  const d = draf[row._id];
  const items = d?.warnaItems ?? itemsOf(row);
  const tanggalKirimLive = d?.tanggalKirim ?? row.tanggalKirim;

  // Nilai live penuh untuk dikirim ke server (kolom tidak diedit di sini).
  function dataLengkap() {
    return {
      id: row._id as any,
      proyekId: row.proyekId as any,
      tanggalPO: row.tanggalPO,
      series: row.series,
      warna: items.map((w) => w.warna).join(", "),
      konveksi: row.konveksi,
      jenis: row.jenis,
      warnaItems: items.map((w) => ({
        warna: w.warna,
        ukuran: w.ukuran.map((u) => ({
          ukuran: u.ukuran,
          qtyPO: Number(u.qtyPO) || 0,
          cutting: Number(u.cutting) || 0,
          finishing: Number(u.finishing) || 0,
          jadi: Number(u.jadi) || 0,
        })),
      })) as any,
      tanggalKirim: tanggalKirimLive,
      hppPerPcs: row.hppPerPcs,
      hargaJualPerPcs: row.hargaJualPerPcs,
      catatan: row.catatan,
    };
  }

  async function simpanDraf() {
    if (!d) return; // tidak ada perubahan
    try {
      await simpan(dataLengkap());
      toast.success("Angka PO tersimpan.");
      setDraf((prev) => {
        const { [row._id]: _, ...rest } = prev;
        return rest;
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menyimpan.");
    }
  }

  function ubahAngka(wIdx: number, i: number, patch: Partial<BarisUkuran>) {
    const base = d?.warnaItems ?? itemsOf(row);
    const next = base.map((w, j) =>
      j === wIdx
        ? {
            ...w,
            ukuran: w.ukuran.map((u, k) => (k === i ? { ...u, ...patch } : u)),
          }
        : w,
    );
    setDraf((prev) => ({ ...prev, [row._id]: { warnaItems: next, tanggalKirim: d?.tanggalKirim ?? row.tanggalKirim } }));
  }

  function ubahKirim(nilai?: number) {
    const base = d?.warnaItems ?? itemsOf(row);
    setDraf((prev) => ({ ...prev, [row._id]: { warnaItems: base, tanggalKirim: nilai } }));
  }

  /** Simpan langsung dengan daftar warna (matriks) yang sudah dimajukan. */
  async function simpanItems(next: BarisWarna[]) {
    try {
      await simpan({ ...dataLengkap(), warnaItems: next } as any);
      toast.success("Qty berhasil dipindahkan.");
      setDraf((prev) => {
        const { [row._id]: _, ...rest } = prev;
        return rest;
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menyimpan.");
    }
  }

  /** Tombol ➜ satu ukuran: pindahkan sisa tahap pertama penuh. */
  async function majuSatu(wIdx: number, i: number, after: BarisUkuran, info: { dari: string; ke: string; jumlah: number }) {
    const next = items.map((w, j) =>
      j === wIdx
        ? { ...w, ukuran: w.ukuran.map((u, k) => (k === i ? after : u)) }
        : w,
    );
    await simpanItems(next);
    toast.info(`${items[wIdx].warna} · ${after.ukuran}: ${info.jumlah} pcs ${info.dari} → ${info.ke}.`);
  }

  /** Tombol +1 satu ukuran: pindahkan tepat 1 pcs ke tahap berikutnya. */
  async function majuSatuPcs(wIdx: number, i: number, u: BarisUkuran) {
    const a = [u.qtyPO, u.cutting, u.finishing, u.jadi].map((n) => Number(n) || 0);
    let pesan = "";
    for (let s = 0; s < 3; s++) {
      const sisa = a[s] - a[s + 1];
      if (sisa > 0) {
        a[s + 1] += 1;
        pesan = `${items[wIdx].warna} · ${u.ukuran}: 1 pcs ${NAMA_TAHAP[s]} → ${NAMA_TAHAP[s + 1]}.`;
        break;
      }
    }
    if (!pesan) return;
    const after = { ukuran: u.ukuran, qtyPO: a[0], cutting: a[1], finishing: a[2], jadi: a[3] };
    const next = items.map((w, j) =>
      j === wIdx
        ? { ...w, ukuran: w.ukuran.map((v, k) => (k === i ? after : v)) }
        : w,
    );
    await simpanItems(next);
    toast.info(pesan);
  }

  /** Tombol "Pindah tahap" kartu: majukan semua ukuran semua warna. */
  async function majuSemua() {
    let berubah = 0;
    const next = items.map((w) => ({
      ...w,
      ukuran: w.ukuran.map((u) => {
        const m = majuTahap(u);
        if (m) berubah++;
        return m ?? u;
      }),
    }));
    if (!berubah) {
      toast.info("Semua qty sudah sampai tahap Jadi.");
      return;
    }
    await simpanItems(next);
    toast.info(`${berubah} ukuran maju satu tahap.`);
  }

  async function toggleKirim() {
    const baru = tanggalKirimLive ? undefined : Date.now();
    ubahKirim(baru);
    try {
      await simpan({ ...dataLengkap(), tanggalKirim: baru });
      toast.success(
        baru ? "Ditandai terkirim." : "Penanda terkirim dihapus.",
      );
      setDraf((prev) => {
        const { [row._id]: _, ...rest } = prev;
        return rest;
      });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menyimpan.");
    }
  }

  // Total PO-wide (semua warna) untuk rekap bawah kartu.
  const ukuranAll = items.flatMap((w) => w.ukuran);
  const totalDipesan = ukuranAll.reduce((s, u) => s + (Number(u.qtyPO) || 0), 0);
  const totalCut = ukuranAll.reduce((s, u) => s + (Number(u.cutting) || 0), 0);
  const totalFin = ukuranAll.reduce((s, u) => s + (Number(u.finishing) || 0), 0);
  const totalJadi = ukuranAll.reduce((s, u) => s + (Number(u.jadi) || 0), 0);
  const totalHpp = row.hppEfektif ? totalJadi * row.hppEfektif : undefined;
  const totalJual = row.hargaJualEfektif ? totalJadi * row.hargaJualEfektif : undefined;
  // Total HPP & harga jual per tahap (qty tahap × harga per pcs).
  const hppTahap = (n: number) => (row.hppEfektif ? row.hppEfektif * n : undefined);
  const jualTahap = (n: number) => (row.hargaJualEfektif ? row.hargaJualEfektif * n : undefined);

  const labelJenis =
    row.jenis === "abaya" ? "Abaya" : row.jenis === "khimar" ? "Khimar" : "Lainnya";

  return (
    <Card className="rounded-2xl card-soft">
      <CardContent className="p-4">
        {/* Kepala baris */}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-sm font-bold">
              <span>{row.series}</span>
              <span className="text-muted-foreground">·</span>
              <span className="font-medium">{row.warna}</span>
              <Badge variant="outline" className="text-[10px]">{labelJenis}</Badge>
              {tanggalKirimLive ? (
                <Badge className="gap-1 bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 text-[10px]">
                  <Truck className="size-3" /> Terkirim {tanggalIndo(tanggalKirimLive)}
                </Badge>
              ) : null}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              PO {tanggalIndo(row.tanggalPO)}
              {row.konveksi ? ` · ${row.konveksi}` : ""}
              {row.proyekId && (
                <>
                  {" · "}
                  <Link to={`/rnd/proyek/${row.proyekId}`} className="text-primary hover:underline">
                    {row.proyekNama || "Detail proyek"}
                  </Link>
                </>
              )}
            </p>
          </div>
          {bolehEdit && (
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs"
                title="Pindahkan sisa qty tiap ukuran tiap warna ke tahap berikutnya (PO → Cutting → Finishing → Jadi)"
                onClick={() => void majuSemua()}
              >
                <MoveRight className="size-3.5" />
                Pindah tahap
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 text-xs"
                onClick={() => void toggleKirim()}
              >
                <Truck className="size-3.5" />
                {tanggalKirimLive ? "Batal kirim" : "Tandai terkirim"}
              </Button>
              <Button size="icon" variant="ghost" aria-label="Hapus PO" className="text-muted-foreground" onClick={hapusMinta}>
                <Trash2 className="size-4" />
              </Button>
            </div>
          )}
        </div>

        {/* Blok per warna: matriks ukuran × tahap */}
        {items.map((w, wIdx) => {
          const totalW = {
            dipesan: w.ukuran.reduce((s, u) => s + (Number(u.qtyPO) || 0), 0),
            cut: w.ukuran.reduce((s, u) => s + (Number(u.cutting) || 0), 0),
            fin: w.ukuran.reduce((s, u) => s + (Number(u.finishing) || 0), 0),
            jadi: w.ukuran.reduce((s, u) => s + (Number(u.jadi) || 0), 0),
          };
          return (
            <div key={wIdx} className="mt-3 rounded-xl border border-border/50 bg-muted/20 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-primary">
                  {w.warna}
                </span>
                <span className="text-[10px] text-muted-foreground tabular-nums">
                  {totalW.dipesan} pcs dipesan
                </span>
              </div>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-110 text-sm">
                  <thead>
                    <tr className="text-xs text-muted-foreground">
                      <th className="py-1.5 pr-3 text-left font-medium">Ukuran</th>
                      <th className="px-2 py-1.5 text-right font-medium">List PO</th>
                      <th className="px-2 py-1.5 text-right font-medium">Cutting</th>
                      <th className="px-2 py-1.5 text-right font-medium">Finishing</th>
                      <th className="px-2 py-1.5 text-right font-medium">Jadi</th>
                      <th className="w-8" />
                    </tr>
                  </thead>
                  <tbody>
                    {w.ukuran.map((u, i) => (
                      <tr key={i} className="border-t border-border/50">
                        <td className="py-1.5 pr-3 font-medium">{u.ukuran}</td>
                        {["qtyPO", "cutting", "finishing", "jadi"].map((k) => {
                          const kolom = k as keyof BarisUkuran;
                          return (
                            <td key={k} className="px-1 py-1">
                              {bolehEdit ? (
                                <Input
                                  type="number"
                                  inputMode="numeric"
                                  min={0}
                                  value={String(u[kolom] ?? 0)}
                                  onChange={(e) =>
                                    ubahAngka(wIdx, i, { [kolom]: Number(e.target.value) || 0 } as any)
                                  }
                                  onBlur={() => void simpanDraf()}
                                  className="h-8 w-16 justify-self-end text-right tabular-nums"
                                />
                              ) : (
                                <span className="block w-16 pr-2 text-right tabular-nums">{u[kolom]}</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="px-1 py-1 text-right">
                          {bolehEdit &&
                            (() => {
                              const info = sisaTahap(u);
                              return (
                                <div className="flex items-center justify-end gap-0.5">
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 w-8 px-0 text-[11px] font-semibold text-muted-foreground"
                                    disabled={!info}
                                    aria-label="Pindahkan 1 pcs ke tahap berikutnya"
                                    title={info ? "+1 pcs: " + info.dari + " → " + info.ke : "Semua qty sudah di tahap Jadi"}
                                    onClick={() => void majuSatuPcs(wIdx, i, u)}
                                  >
                                    +1
                                  </Button>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="size-7 text-muted-foreground"
                                    disabled={!info}
                                    aria-label="Pindahkan semua sisa ke tahap berikutnya"
                                    title={
                                      info
                                        ? `${info.jumlah} pcs ${info.dari} → ${info.ke}`
                                        : "Semua qty sudah di tahap Jadi"
                                    }
                                    onClick={() => {
                                      const m = majuTahap(u);
                                      if (m && info) void majuSatu(wIdx, i, m, info);
                                    }}
                                  >
                                    <ChevronRight className="size-4" />
                                  </Button>
                                </div>
                              );
                            })()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-border/70 text-xs font-semibold">
                      <td className="py-1.5 pr-3">Total {w.warna}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{totalW.dipesan}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{totalW.cut}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{totalW.fin}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums">{totalW.jadi}</td>
                      <td />
                    </tr>
                    <tr className="text-[11px] text-muted-foreground">
                      <td className="py-1 pr-3">Total HPP</td>
                      {[totalW.dipesan, totalW.cut, totalW.fin, totalW.jadi].map((n, k) => (
                        <td key={k} className="px-2 py-1 text-right tabular-nums">
                          {rupiah(hppTahap(n))}
                        </td>
                      ))}
                      <td />
                    </tr>
                    <tr className="text-[11px] text-muted-foreground">
                      <td className="py-1 pr-3">Total harga jual</td>
                      {[totalW.dipesan, totalW.cut, totalW.fin, totalW.jadi].map((n, k) => (
                        <td key={k} className="px-2 py-1 text-right tabular-nums">
                          {rupiah(jualTahap(n))}
                        </td>
                      ))}
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          );
        })}

        {/* Rekap harga per baris (semua warna) */}
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-border/50 pt-2 text-xs text-muted-foreground">
          {items.length > 1 && (
            <>
              <span>
                Total semua warna: <strong className="text-foreground">{totalDipesan} pcs</strong>
              </span>
              <span>
                Jadi semua warna: <strong className="text-foreground">{totalJadi} pcs</strong>
              </span>
            </>
          )}
          <span>
            HPP/pcs: <strong className="text-foreground">{rupiah(row.hppEfektif)}</strong>
          </span>
          <span>
            Harga jual/pcs: <strong className="text-foreground">{rupiah(row.hargaJualEfektif)}</strong>
          </span>
          <span>
            Total HPP: <strong className="text-foreground">{rupiah(totalHpp)}</strong>
          </span>
          <span>
            Total harga jual: <strong className="text-foreground">{rupiah(totalJual)}</strong>
          </span>
          {row.catatan && <span>“{row.catatan}”</span>}
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Dialog PO baru — baris PO lengkap dengan daftar warna                */
/* ------------------------------------------------------------------ */

function FormPo({
  tutup,
  simpan,
  proyekList,
}: {
  tutup: () => void;
  simpan: (args: any) => Promise<any>;
  proyekList: any[];
}) {
  const [tanggalPO, setTanggalPO] = useState(() => {
    const sekarang = Date.now() + 7 * 3600_000;
    const d = new Date(sekarang).toISOString().slice(0, 10);
    return d;
  });
  const [series, setSeries] = useState("");
  // Daftar warna — tiap warna punya matriks ukuran × tahap sendiri.
  const [warnaItems, setWarnaItems] = useState<BarisWarna[]>(() => [
    { warna: "", ukuran: UKURAN_DEFAULT.map((u) => ({ ukuran: u, qtyPO: 0, cutting: 0, finishing: 0, jadi: 0 })) },
  ]);
  const [konveksi, setKonveksi] = useState("");
  const [jenis, setJenis] = useState<"abaya" | "khimar" | "lainnya">("lainnya");
  const [proyekId, setProyekId] = useState<string>("tanpa");
  const [hpp, setHpp] = useState(0);
  const [jual, setJual] = useState(0);
  const [catatan, setCatatan] = useState("");
  const [menyimpan, setMenyimpan] = useState(false);

  function pilihProyek(id: string) {
    setProyekId(id);
    const p = proyekList.find((x) => String(x._id) === id);
    if (p) {
      if (!series && p.series) setSeries(p.series);
      setHpp(p.targetHPP ?? 0);
      setJual(p.targetHargaJual ?? 0);
      if (p.kategori === "Khiban" && jenis === "lainnya") setJenis("khimar");
    }
  }

  function ubahNamaWarna(i: number, nama: string) {
    setWarnaItems((prev) => prev.map((w, j) => (j === i ? { ...w, warna: nama } : w)));
  }

  function ubahUkuran(wIdx: number, i: number, patch: Partial<BarisUkuran>) {
    setWarnaItems((prev) =>
      prev.map((w, j) =>
        j === wIdx
          ? { ...w, ukuran: w.ukuran.map((u, k) => (k === i ? { ...u, ...patch } : u)) }
          : w,
      ),
    );
  }

  function tambahUkuran(wIdx: number) {
    setWarnaItems((prev) =>
      prev.map((w, j) => (j === wIdx ? { ...w, ukuran: [...w.ukuran, barisKosong()] } : w)),
    );
  }

  function hapusUkuran(wIdx: number, i: number) {
    setWarnaItems((prev) =>
      prev.map((w, j) =>
        j === wIdx ? { ...w, ukuran: w.ukuran.filter((_, k) => k !== i) } : w,
      ),
    );
  }

  function tambahWarna() {
    setWarnaItems((prev) => [
      ...prev,
      { warna: "", ukuran: UKURAN_DEFAULT.map((u) => ({ ukuran: u, qtyPO: 0, cutting: 0, finishing: 0, jadi: 0 })) },
    ]);
  }

  function hapusWarna(i: number) {
    setWarnaItems((prev) => (prev.length > 1 ? prev.filter((_, j) => j !== i) : prev));
  }

  async function kirim() {
    setMenyimpan(true);
    try {
      await simpan({
        tanggalPO: new Date(`${tanggalPO}T00:00:00+07:00`).getTime(),
        series,
        // Label legacy (server memvalidasi & menyimpan dari warnaItems).
        warna: warnaItems.map((w) => w.warna.trim()).join(", "),
        warnaItems,
        konveksi: konveksi || undefined,
        jenis,
        proyekId: proyekId === "tanpa" ? undefined : (proyekId as any),
        hppPerPcs: hpp > 0 ? hpp : undefined,
        hargaJualPerPcs: jual > 0 ? jual : undefined,
        catatan: catatan || undefined,
      });
      toast.success("PO tersimpan.");
      tutup();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menyimpan PO.");
    } finally {
      setMenyimpan(false);
    }
  }

  const totalDipesan = warnaItems.reduce(
    (s, w) => s + w.ukuran.reduce((a, u) => a + (Number(u.qtyPO) || 0), 0),
    0,
  );
  const warnaKosong = warnaItems.some((w) => w.warna.trim() === "");
  const sah = series.trim() !== "" && !warnaKosong && totalDipesan > 0;

  return (
    <Dialog open onOpenChange={(o) => !o && tutup()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-2xl sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>PO Konveksi Baru</DialogTitle>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs">
            <span className="text-muted-foreground">Tanggal PO</span>
            <Input type="date" className="mt-1 h-9" value={tanggalPO} onChange={(e) => setTanggalPO(e.target.value)} />
          </label>
          <label className="text-xs">
            <span className="text-muted-foreground">Konveksi (opsional)</span>
            <Input className="mt-1 h-9" placeholder="mis. Konveksi A" value={konveksi} onChange={(e) => setKonveksi(e.target.value)} />
          </label>
          <label className="text-xs">
            <span className="text-muted-foreground">Series *</span>
            <Input className="mt-1 h-9" placeholder="mis. Zayna" value={series} onChange={(e) => setSeries(e.target.value)} />
          </label>
          <label className="text-xs">
            <span className="text-muted-foreground">Jenis (rekap)</span>
            <Select value={jenis} onValueChange={(v) => setJenis(v as any)}>
              <SelectTrigger className="mt-1 h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="lainnya">Lainnya</SelectItem>
                <SelectItem value="abaya">Abaya</SelectItem>
                <SelectItem value="khimar">Khimar</SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="text-xs">
            <span className="text-muted-foreground">Proyek R&D (opsional)</span>
            <Select value={proyekId} onValueChange={pilihProyek}>
              <SelectTrigger className="mt-1 h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="tanpa">Tanpa proyek (PO umum)</SelectItem>
                {proyekList.map((p) => (
                  <SelectItem key={String(p._id)} value={String(p._id)}>
                    {p.nama || p.series}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-1 text-[10px] text-muted-foreground">
              Kalau linked, HPP & harga jual disarankan dari target proyek.
            </p>
          </label>
          <label className="text-xs">
            <span className="text-muted-foreground">HPP per pcs (manual, opsional)</span>
            <Input type="number" min={0} className="mt-1 h-9" value={hpp || ""} onChange={(e) => setHpp(Number(e.target.value) || 0)} />
          </label>
          <label className="text-xs">
            <span className="text-muted-foreground">Harga jual per pcs (opsional)</span>
            <Input type="number" min={0} className="mt-1 h-9" value={jual || ""} onChange={(e) => setJual(Number(e.target.value) || 0)} />
          </label>
        </div>

        {/* Daftar warna — matriks ukuran per warna */}
        <div className="flex flex-col gap-3">
          {warnaItems.map((w, j) => (
            <div key={j} className="rounded-xl border border-border/60 p-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold">Warna {j + 1}</span>
                <Input
                  className="h-8 w-44"
                  placeholder="mis. Black"
                  value={w.warna}
                  onChange={(e) => ubahNamaWarna(j, e.target.value)}
                />
                {warnaItems.length > 1 && (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Hapus warna"
                    className="text-muted-foreground"
                    onClick={() => hapusWarna(j)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                )}
              </div>
              <table className="mt-2 w-full text-sm">
                <thead>
                  <tr className="text-xs text-muted-foreground">
                    <th className="py-1 text-left font-medium">Ukuran</th>
                    <th className="px-2 text-right font-medium">List PO</th>
                    <th className="px-2 text-right font-medium">Cutting</th>
                    <th className="px-2 text-right font-medium">Finishing</th>
                    <th className="px-2 text-right font-medium">Jadi</th>
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {w.ukuran.map((u, i) => (
                    <tr key={i}>
                      <td className="py-1 pr-2">
                        <Input
                          className="h-8 w-24"
                          placeholder="mis. S"
                          value={u.ukuran}
                          onChange={(e) => ubahUkuran(j, i, { ukuran: e.target.value })}
                        />
                      </td>
                      {["qtyPO", "cutting", "finishing", "jadi"].map((k) => (
                        <td key={k} className="px-1 py-1">
                          <Input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            className="h-8 w-16 justify-self-end text-right tabular-nums"
                            value={String((u as any)[k] ?? 0)}
                            onChange={(e) =>
                              ubahUkuran(j, i, { [k]: Number(e.target.value) || 0 } as any)
                            }
                          />
                        </td>
                      ))}
                      <td>
                        {w.ukuran.length > 1 && (
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Hapus ukuran"
                            className="text-muted-foreground"
                            onClick={() => hapusUkuran(j, i)}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex items-center justify-between gap-2">
                <Button size="sm" variant="outline" className="mt-2 gap-1" onClick={() => tambahUkuran(j)}>
                  <Plus className="size-3.5" /> Tambah ukuran
                </Button>
                <Button size="sm" variant="outline" className="mt-2 gap-1" onClick={tambahWarna}>
                  <Plus className="size-3.5" /> Tambah warna
                </Button>
              </div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            Ukuran fleksibel — nama bisa bebas (S/M/L/XL/Khiban/Free...). Tiap
            warna punya angka masing-masing. Kolom Cutting/Finishing/Jadi bisa
            dikosongkan dulu (0) dan diisi belakangan langsung di baris PO.
          </p>
        </div>

        <Label className="text-xs">
          <span className="text-muted-foreground">Catatan (opsional)</span>
          <Input className="mt-1 h-9" value={catatan} onChange={(e) => setCatatan(e.target.value)} />
        </Label>

        <DialogFooter>
          <Button variant="outline" onClick={tutup}>Batal</Button>
          <Button disabled={menyimpan || !sah} onClick={() => void kirim()}>
            {menyimpan ? "Menyimpan…" : "Simpan PO"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* Laporan & KPI PO — dihitung dari data periode terpilih (klien)        */
/* ------------------------------------------------------------------ */

type RekapSeries = {
  series: string;
  baris: number;
  dipesan: number;
  cutting: number;
  finishing: number;
  jadi: number;
  poTerkirim: number;
  hppTotal: number;
  jualTotal: number;
  hargaLengkap: boolean;
};

function LaporanPo({ data }: { data?: RowPo[] }) {
  const rep = useMemo(() => {
    const rows = data ?? [];
    let dipesan = 0, cutting = 0, finishing = 0, jadi = 0;
    let hppTotal = 0, jualTotal = 0, hargaLengkap = true;
    let poTerkirim = 0;
    // Nilai per tahap: qty tahap × HPP/harga jual per pcs.
    let hppDipesan = 0, jualDipesan = 0;
    let hppCutting = 0, jualCutting = 0;
    let hppFinishing = 0, jualFinishing = 0;
    const perSeries = new Map<string, RekapSeries>();
    for (const r of rows) {
      if (r.tanggalKirim) poTerkirim += 1;
      const uk = semuaUkuran(r);
      const dipesanBaris = uk.reduce((s, u) => s + (Number(u.qtyPO) || 0), 0);
      const jadiBaris = uk.reduce((s, u) => s + (Number(u.jadi) || 0), 0);
      const cuttingBaris = uk.reduce((s, u) => s + (Number(u.cutting) || 0), 0);
      const finishingBaris = uk.reduce((s, u) => s + (Number(u.finishing) || 0), 0);
      const hppBaris = (r.hppEfektif ?? 0) * jadiBaris;
      const jualBaris = (r.hargaJualEfektif ?? 0) * jadiBaris;
      if (r.hppEfektif === undefined || r.hargaJualEfektif === undefined) hargaLengkap = false;
      hppTotal += hppBaris;
      jualTotal += jualBaris;
      hppDipesan += dipesanBaris * (r.hppEfektif ?? 0);
      jualDipesan += dipesanBaris * (r.hargaJualEfektif ?? 0);
      hppCutting += cuttingBaris * (r.hppEfektif ?? 0);
      jualCutting += cuttingBaris * (r.hargaJualEfektif ?? 0);
      hppFinishing += finishingBaris * (r.hppEfektif ?? 0);
      jualFinishing += finishingBaris * (r.hargaJualEfektif ?? 0);
      dipesan += dipesanBaris;
      cutting += cuttingBaris;
      finishing += finishingBaris;
      jadi += jadiBaris;
      const k = r.series;
      const g =
        perSeries.get(k) ??
        { series: k, baris: 0, dipesan: 0, cutting: 0, finishing: 0, jadi: 0, poTerkirim: 0, hppTotal: 0, jualTotal: 0, hargaLengkap: true };
      g.baris += 1;
      g.dipesan += dipesanBaris;
      g.cutting += cuttingBaris;
      g.finishing += finishingBaris;
      g.jadi += jadiBaris;
      if (r.tanggalKirim) g.poTerkirim += 1;
      g.hppTotal += hppBaris;
      g.jualTotal += jualBaris;
      if (r.hppEfektif === undefined || r.hargaJualEfektif === undefined) g.hargaLengkap = false;
      perSeries.set(k, g);
    }
    const marginRp = jualTotal - hppTotal;
    const marginPct = jualTotal > 0 ? (marginRp / jualTotal) * 100 : undefined;
    const progres = dipesan > 0 ? (jadi / dipesan) * 100 : undefined;
    const nilaiBerjalan =
      rows.reduce((s, r) => {
        const sisa =
          semuaUkuran(r).reduce((a, u) => a + (Number(u.qtyPO) || 0), 0) -
          semuaUkuran(r).reduce((a, u) => a + (Number(u.jadi) || 0), 0);
        return s + Math.max(0, sisa) * (r.hppEfektif ?? 0);
      }, 0);
    const list = [...perSeries.values()].sort((a, b) => b.jadi - a.jadi);
    return { dipesan, cutting, finishing, jadi, poTerkirim, hppTotal, jualTotal, marginRp, marginPct, progres, nilaiBerjalan, list, hargaLengkap, total: rows.length, hppDipesan, jualDipesan, hppCutting, jualCutting, hppFinishing, jualFinishing };
  }, [data]);

  if ((data ?? []).length === 0) {
    return (
      <Card className="rounded-2xl border-dashed card-soft">
        <CardContent className="flex flex-col items-center gap-2 p-8 text-center">
          <BarChart3 className="size-8 text-muted-foreground" />
          <p className="text-sm font-medium">Belum ada PO di periode ini.</p>
          <p className="text-xs text-muted-foreground">
            Laporan mengikuti filter bulan yang dipilih di atas.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* KPI utama */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <RekapCard
          label="Progres produksi (jadi ÷ dipesan)"
          nilai={rep.progres !== undefined ? `${rep.progres.toFixed(0)}%` : "—"}
          sub={`${rep.jadi} dari ${rep.dipesan} pcs`}
        />
        <RekapCard
          label="PO terkirim"
          nilai={`${rep.poTerkirim} / ${rep.total}`}
          sub="baris PO"
        />
        <RekapCard
          label="Margin PO"
          nilai={rep.marginPct !== undefined ? `${rep.marginPct.toFixed(1)}%` : "—"}
          sub={"Rp " + rupiah(rep.marginRp)}
        />
        <RekapCard
          label="Nilai produksi berjalan"
          nilai={rupiah(rep.nilaiBerjalan)}
          sub="sisa dipesan belum jadi × HPP"
        />
      </div>

      {/* Progress bar Tahap */}
      <Card className="rounded-2xl card-soft">
        <CardContent className="p-4">
          <p className="text-sm font-semibold">Posisi tahap produksi</p>
          <div className="mt-2 space-y-2">
            {
              [
                { label: "List PO (dipesan)", n: rep.dipesan, hpp: rep.hppDipesan, jual: rep.jualDipesan },
                { label: "Cutting", n: rep.cutting, hpp: rep.hppCutting, jual: rep.jualCutting },
                { label: "Finishing", n: rep.finishing, hpp: rep.hppFinishing, jual: rep.jualFinishing },
                { label: "Sudah jadi", n: rep.jadi, hpp: rep.hppTotal, jual: rep.jualTotal },
              ].map((t) => {
                const pct = rep.dipesan > 0 ? Math.min(100, (t.n / rep.dipesan) * 100) : 0;
                return (
                  <div key={t.label}>
                    <div className="flex justify-between text-xs">
                      <span className="font-medium">{t.label}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {t.n} / {rep.dipesan} pcs
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary/70" style={{ width: `${pct}%` }} />
                    </div>
                    <p className="mt-0.5 text-[10px] tabular-nums text-muted-foreground">
                      Total HPP {rupiah(t.hpp)} · Total harga jual {rupiah(t.jual)}
                    </p>
                  </div>
                );
              })
            }
          </div>
        </CardContent>
      </Card>

      {/* Rincian per series */}
      <Card className="rounded-2xl card-soft">
        <CardContent className="p-4">
          <p className="text-sm font-semibold">Rincian per series</p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-120 text-sm">
              <thead>
                <tr className="text-xs text-muted-foreground">
                  <th className="py-1.5 pr-3 text-left font-medium">Series</th>
                  <th className="px-2 text-right font-medium">PO</th>
                  <th className="px-2 text-right font-medium">Dipesan</th>
                  <th className="px-2 text-right font-medium">Cutting</th>
                  <th className="px-2 text-right font-medium">Finishing</th>
                  <th className="px-2 text-right font-medium">Jadi</th>
                  <th className="px-2 text-right font-medium">Terkirim</th>
                  <th className="px-2 text-right font-medium">Total HPP</th>
                  <th className="px-2 text-left font-medium pl-3">Harga jual</th>
                  <th className="px-2 text-right font-medium">Margin</th>
                </tr>
              </thead>
              <tbody>
                {rep.list.map((g) => {
                  const margin = g.jualTotal > 0 && g.hppTotal > 0 ? ((g.jualTotal - g.hppTotal) / g.jualTotal) * 100 : undefined;
                  return (
                    <tr key={g.series} className="border-t border-border/50">
                      <td className="py-1.5 pr-3 font-medium">{g.series}</td>
                      <td className="px-2 text-right tabular-nums">{g.baris}</td>
                      <td className="px-2 text-right tabular-nums">{g.dipesan}</td>
                      <td className="px-2 text-right tabular-nums">{g.cutting}</td>
                      <td className="px-2 text-right tabular-nums">{g.finishing}</td>
                      <td className="px-2 text-right tabular-nums font-semibold">{g.jadi}</td>
                      <td className="px-2 text-right tabular-nums">{g.poTerkirim}/{g.baris}</td>
                      <td className="px-2 text-right tabular-nums">{g.hppTotal > 0 ? rupiah(g.hppTotal) : "—"}</td>
                      <td className="pl-3 text-left tabular-nums">{g.jualTotal > 0 ? rupiah(g.jualTotal) : "—"}</td>
                      <td className="px-2 text-right tabular-nums">
                        {margin !== undefined ? `${margin.toFixed(0)}%` : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-border/70 text-xs font-semibold">
                  <td className="py-1.5 pr-3">Total</td>
                  <td className="px-2 text-right tabular-nums">{rep.total}</td>
                  <td className="px-2 text-right tabular-nums">{rep.dipesan}</td>
                  <td className="px-2 text-right tabular-nums">{rep.cutting}</td>
                  <td className="px-2 text-right tabular-nums">{rep.finishing}</td>
                  <td className="px-2 text-right tabular-nums">{rep.jadi}</td>
                  <td className="px-2 text-right tabular-nums">{rep.poTerkirim}/{rep.total}</td>
                  <td className="px-2 text-right tabular-nums">{rep.hppTotal > 0 ? rupiah(rep.hppTotal) : "—"}</td>
                  <td className="px-2 text-left tabular-nums">{rep.jualTotal > 0 ? rupiah(rep.jualTotal) : "—"}</td>
                  <td className="px-2 text-right tabular-nums">{rep.marginPct !== undefined ? `${rep.marginPct.toFixed(0)}%` : "—"}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          {!rep.hargaLengkap && (
            <p className="mt-2 text-xs text-muted-foreground">
              Ada baris PO tanpa HPP/harga jual — margin hanya dihitung dari
              baris yang harganya lengkap (isi harga di dialog/PO-nya bila kamu
              ingin margin seluruhnya terhitung).
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
