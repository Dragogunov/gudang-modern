/**
 * Pengaturan R&D (revisi) — parameter KPI + kelola izin tim dengan PIN
 * (hanya atasan; pola sama dengan Pengaturan → Tim di dashboard gudang).
 */
import { api } from "@/convex/_generated/api";
import { useRndAkses } from "./RndShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Cog, ShieldCheck, Users } from "lucide-react";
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
  hariSinkronMundur: "Hari sinkron mundur (ERP, Fase 2)",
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
  const tim = useQuery((api as any).rnd.pengaturan.listTim, {}) as any[] | undefined;
  const simpanP = useMutation((api as any).rnd.pengaturan.simpanPengaturan);
  const setIzin = useMutation((api as any).rnd.pengaturan.setRndIzin);

  const [form, setForm] = useState<Record<string, string>>({ ...DEFAULT } as any);
  const [menyimpan, setMenyimpan] = useState(false);
  const [izinTarget, setIzinTarget] = useState<{ id: string; nama: string; nilai: string } | null>(null);
  const [pin, setPin] = useState("");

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

  async function jalankanSetIzin() {
    if (!izinTarget) return;
    try {
      await setIzin({ userId: izinTarget.id, rndIzin: izinTarget.nilai, pin });
      toast.success(`Izin ${izinTarget.nama} → ${izinTarget.nilai}.`);
      setIzinTarget(null);
      setPin("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal mengubah izin.");
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Pengaturan R&amp;D
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Parameter KPI R&amp;D dan izin akses tim (peran gudang tidak berubah).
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

      {/* Izin tim */}
      <Card className="card-soft">
        <CardContent className="p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Users className="size-4 text-primary" /> Izin akses R&amp;D tim
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            "tanpa" = tidak melihat R&amp;D · "lihat" = hanya melihat · "edit" =
            input proyek/sampel/costing. Atasan otomatis akses penuh. Perubahan
            izin memakai PIN atasan ({atasan ? "Anda atasan" : "hanya atasan"}).
            Default semua akun lama: tanpa.
          </p>
          <div className="mt-3 space-y-2">
            {(tim ?? []).map((u) => (
              <div
                key={u._id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 p-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {u.name || u.email || "Tanpa nama"}{" "}
                    {u.warehouseRole === "supervisor" && (
                      <Badge variant="secondary" className="ml-1 text-[10px]">Atasan</Badge>
                    )}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant="outline"
                    className={
                      u.rndIzin === "edit"
                        ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                        : u.rndIzin === "lihat"
                          ? ""
                          : "text-muted-foreground"
                    }
                  >
                    {u.warehouseRole === "supervisor" ? "penuh (atasan)" : u.rndIzin}
                  </Badge>
                  {atasan && u.warehouseRole !== "supervisor" && (
                    <Select
                      value={u.rndIzin}
                      onValueChange={(v) =>
                        setIzinTarget({ id: u._id, nama: u.name || u.email || "anggota", nilai: v })
                      }
                    >
                      <SelectTrigger className="h-8 w-28 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {["tanpa", "lihat", "edit"].map((r) => (
                          <SelectItem key={r} value={r}>{r}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl border-border/70 bg-muted/40 card-soft">
        <CardContent className="flex items-start gap-3 p-4 text-sm">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
          <p className="text-muted-foreground">
            Izin R&amp;D disimpan di akun (users.rndIzin) tanpa mengubah arti
            peran gudang. Karyawan yang diblokir atasan otomatis kehilangan
            akses R&amp;D juga.
          </p>
        </CardContent>
      </Card>

      {/* Dialog konfirmasi izin dengan PIN */}
      <Dialog
        open={izinTarget !== null}
        onOpenChange={(o) => {
          if (!o) {
            setIzinTarget(null);
            setPin("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Konfirmasi PIN atasan</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Ubah izin <strong>{izinTarget?.nama}</strong> →{" "}
            <strong>{izinTarget?.nilai}</strong>. Masukkan PIN atasan.
          </p>
          <Input
            type="password"
            inputMode="numeric"
            placeholder="PIN atasan"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => { setIzinTarget(null); setPin(""); }}>
              Batal
            </Button>
            <Button disabled={pin.length < 4} onClick={() => void jalankanSetIzin()}>
              Konfirmasi
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
