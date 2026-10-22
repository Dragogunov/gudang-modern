/**
 * Pengaturan R&D (revisi satu login) — hanya Parameter KPI.
 * Gerbang kode (login kedua) dan kelola izin tim (rndIzin) dihapus:
 * semua akun aktif langsung bisa masuk & mengisi R&D lewat login utama.
 * Aksi khusus atasan (persetujuan gate dkk.) tetap dijaga peran gudang —
 * tidak berkaitan dengan login.
 */
import { api } from "@/convex/_generated/api";
import { useRndAkses } from "./RndShell";
import { panduanNonaktif, setPanduanAktif, togglePanduan } from "./Panduan";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { CircleHelp, Cog, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useMutation, useQuery } from "convex/react";

const LABEL_PARAM: Record<string, string> = {
  targetMarginPersen: "Target margin (%)",
  targetSellThrough14Hari: "Target sell-through 14 hari (%)",
  targetSellThrough30Hari: "Target sell-through 30 hari (%)",
  batasRasioRetur: "Batas rasio retur (%)",
  batasRejectRate: "Batas reject rate (%)",
  batasRevisiSampel: "Batas revisi sampel (versi)",
  batasHariMacetPerTahap: "Batas hari macet per tahap",
  toleransiSelisihHPP: "Toleransi selisih HPP (%)",
  batasSkorIde: "Batas skor ide (Gate 1)",
  toleransiRilis: "Toleransi rilis (hari)",
  hariSinkronMundur: "Hari sinkron mundur (ERP)",
};

const DEFAULT = {
  targetMarginPersen: 55, targetSellThrough14Hari: 30,
  targetSellThrough30Hari: 55, batasRasioRetur: 8,
  batasRejectRate: 3, batasRevisiSampel: 3,
  batasHariMacetPerTahap: 14, toleransiSelisihHPP: 5,
  bobotDampak: 40, bobotKelayakan: 35, bobotBiaya: 25,
  batasSkorIde: 3, toleransiRilis: 3, hariSinkronMundur: 90,
};

export default function Pengaturan() {
  const { atasan } = useRndAkses();
  const pengaturan = useQuery((api as any).rnd.pengaturan.getPengaturan, {}) as any;
  const simpanP = useMutation((api as any).rnd.pengaturan.simpanPengaturan);

  const [form, setForm] = useState<Record<string, string>>({ ...DEFAULT } as any);
  const [menyimpan, setMenyimpan] = useState(false);
  // Status panduan (localStorage perangkat) — ikut berubah saat diubah
  // dari panel/tombol "?" lewat event shared.
  const [panduanMati, setPanduanMati] = useState(() => panduanNonaktif());
  useEffect(() => {
    const f = () => setPanduanMati(panduanNonaktif());
    window.addEventListener("azane:panduan", f);
    return () => window.removeEventListener("azane:panduan", f);
  }, []);

  useEffect(() => {
    if (pengaturan?.targetMarginPersen !== undefined) {
      const next: Record<string, string> = {};
      for (const k of Object.keys(LABEL_PARAM)) {
        next[k] = String(pengaturan[k] ?? (DEFAULT as any)[k]);
      }
      setForm(next);
    }
  }, [pengaturan]);

  async function simpan() {
    setMenyimpan(true);
    try {
      await simpanP({
        ...DEFAULT,
        ...Object.fromEntries(Object.entries(form).map(([k, v]) => [k, Number(v)])),
      });
      toast.success("Parameter tersimpan.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setMenyimpan(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Pengaturan R&amp;D
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Parameter KPI R&amp;D. Akses area ini ikut login utama — tidak ada
          kode/login kedua lagi.
        </p>
      </div>

      {/* Parameter */}
      <Card className="card-soft">
        <CardContent className="p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Cog className="size-4 text-primary" /> Parameter KPI
          </p>
          {pengaturan === undefined ? (
            <Skeleton className="mt-3 h-40 rounded-xl" />
          ) : (
            <>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {Object.keys(LABEL_PARAM).map((k) => (
                  <label key={k} className="text-xs">
                    <span className="text-muted-foreground">{LABEL_PARAM[k]}</span>
                    <Input
                      className="mt-1 h-9"
                      type="number"
                      disabled={!atasan}
                      value={form[k] ?? ""}
                      onChange={(e) => setForm({ ...form, [k]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
              {atasan ? (
                <Button size="sm" className="mt-3" disabled={menyimpan} onClick={() => void simpan()}>
                  {menyimpan ? "Menyimpan..." : "Simpan parameter"}
                </Button>
              ) : (
                <p className="mt-3 text-xs text-muted-foreground">
                  Hanya atasan yang bisa mengubah parameter.
                </p>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Saklar panduan penggunaan */}
      <Card className="card-soft">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-start gap-3">
            <CircleHelp className="mt-0.5 size-4 shrink-0 text-primary" />
            <div>
              <p className="text-sm font-semibold">Panduan penggunaan R&amp;D</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Tutorial langkah-per-langkah tiap halaman. Status tersimpan di
                perangkat ini (tidak di server), dan bisa juga dibuka lewat
                tombol ? di header.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={panduanMati ? "outline" : "secondary"}>
              {panduanMati ? "Nonaktif" : "Aktif"}
            </Badge>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={() => {
                setPanduanAktif(false); // pastikan status beres lalu buka panel
                setPanduanAktif(true);
                togglePanduan();
              }}
            >
              Buka panduan
            </Button>
            <Button
              size="sm"
              variant={panduanMati ? "default" : "ghost"}
              className="gap-1.5"
              onClick={() => {
                setPanduanAktif(!panduanMati);
                setPanduanMati(!panduanMati);
              }}
            >
              {panduanMati ? "Aktifkan" : "Nonaktifkan"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl border-border/70 bg-muted/40 card-soft">
        <CardContent className="flex items-start gap-3 p-4 text-sm">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
          <p className="text-muted-foreground">
            Satu login untuk semua dashboard: akun aktif bisa masuk &amp; mengisi
            R&amp;D langsung. Aksi keputusan (persetujuan gate, parameter) tetap
            milik atasan, dan akun yang diblokir atasan otomatis kehilangan
            akses, termasuk R&amp;D.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
