/**
 * Dashboard R&D — Halaman Pengaturan (Fase 1).
 * - Parameter KPI (khusus admin R&D) dengan validasi rentang.
 * - Manajemen peran R&D pengguna (admin).
 * - Riwayat erpSyncLog + tombol "Sinkron sekarang" (admin/rnd).
 */
import { api } from "@/convex/_generated/api";
import { useAuth } from "@/hooks/use-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
  Cog,
  RefreshCw,
  Users,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAction, useMutation, useQuery } from "convex/react";

function fmtWaktu(ms: number | undefined): string {
  if (!ms) return "-";
  return new Date(ms).toLocaleString("id-ID", {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

type ParamKey =
  | "targetMarginPersen"
  | "targetSellThrough14Hari"
  | "targetSellThrough30Hari"
  | "batasRasioRetur"
  | "batasRejectRate"
  | "batasRevisiSampel"
  | "batasHariMacetPerTahap"
  | "toleransiSelisihHPP"
  | "batasSkorIde"
  | "toleransiRilis"
  | "hariSinkronMundur";

const LABEL_PARAM: Record<ParamKey, string> = {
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

export default function RndPengaturan() {
  const { user } = useAuth();
  const isAdmin = (user?.rndRole ?? "viewer") === "admin";
  const isRnd = isAdmin || (user?.rndRole ?? "viewer") === "rnd";

  const pengaturan = useQuery(api.rnd.getPengaturan, {});
  const simpanPengaturan = useMutation(api.rnd.simpanPengaturan);
  const users = useQuery(api.rnd.listUsersRnd, {});
  const setRndRole = useMutation(api.rnd.setRndRole);
  const logSync = useQuery(api.erpSync.listSyncLog, {});
  const syncSekarang = useAction(api.erpSync.syncSekarang);

  const defaultP = {
    targetMarginPersen: 55, targetSellThrough14Hari: 30,
    targetSellThrough30Hari: 55, batasRasioRetur: 8,
    batasRejectRate: 3, batasRevisiSampel: 3,
    batasHariMacetPerTahap: 14, toleransiSelisihHPP: 5,
    batasSkorIde: 3, toleransiRilis: 3, hariSinkronMundur: 90,
  };
  const [form, setForm] = useState<Record<string, string>>(defaultP as any);
  const [menyimpan, setMenyimpan] = useState(false);
  const [syncJalan, setSyncJalan] = useState(false);
  // Bobot skor ditampilkan tapi tidak diubah di Fase 1 (total harus 100);
  const [bobot, setBobot] = useState({ dampak: "40", kelayakan: "35", biaya: "25" });

  useEffect(() => {
    if (pengaturan) {
      setForm({
        targetMarginPersen: String(pengaturan.targetMarginPersen),
        targetSellThrough14Hari: String(pengaturan.targetSellThrough14Hari),
        targetSellThrough30Hari: String(pengaturan.targetSellThrough30Hari),
        batasRasioRetur: String(pengaturan.batasRasioRetur),
        batasRejectRate: String(pengaturan.batasRejectRate),
        batasRevisiSampel: String(pengaturan.batasRevisiSampel),
        batasHariMacetPerTahap: String(pengaturan.batasHariMacetPerTahap),
        toleransiSelisihHPP: String(pengaturan.toleransiSelisihHPP),
        batasSkorIde: String(pengaturan.batasSkorIde),
        toleransiRilis: String(pengaturan.toleransiRilis),
        hariSinkronMundur: String(pengaturan.hariSinkronMundur),
      });
    }
  }, [pengaturan]);

  async function simpan() {
    setMenyimpan(true);
    try {
      await simpanPengaturan({
        ...defaultP,
        ...Object.fromEntries(
          Object.entries(form).map(([k, v]) => [k, Number(v) || 0]),
        ),
        bobotDampak: Number(bobot.dampak),
        bobotKelayakan: Number(bobot.kelayakan),
        bobotBiaya: Number(bobot.biaya),
      } as any);
      toast.success("Parameter tersimpan.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setMenyimpan(false);
    }
  }

  async function jalankanSinkron() {
    setSyncJalan(true);
    try {
      await syncSekarang({});
      toast.success("Sinkronisasi selesai.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Sinkronisasi gagal.");
    } finally {
      setSyncJalan(false);
    }
  }

  const logRows = logSync ?? [];
  const terakhir = logRows[0];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Pengaturan R&amp;D
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Parameter KPI, peran tim R&amp;D, dan kesehatan sinkronisasi ERP.
        </p>
      </div>

      {/* Sinkron ERP */}
      <Card className="card-soft">
        <CardContent className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              {terakhir?.status === "berhasil" ? (
                <Wifi className="size-4 text-emerald-600" />
              ) : (
                <WifiOff className="size-4 text-amber-600" />
              )}
              Sinkronisasi ERP
            </p>
            {isRnd && (
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                disabled={syncJalan}
                onClick={() => void jalankanSinkron()}
              >
                <RefreshCw className={"size-4" + (syncJalan ? " animate-spin" : "")} />
                Sinkron sekarang
              </Button>
            )}
          </div>
          {terakhir && (
            <p className="mt-2 text-xs text-muted-foreground">
              Terakhir: {fmtWaktu(terakhir.waktuMulai)} ·{" "}
              <Badge
                variant={
                  terakhir.status === "berhasil" ? "default" : "destructive"
                }
                className="mx-1 text-[10px]"
              >
                {terakhir.status}
              </Badge>
              {terakhir.jumlahBaris !== undefined
                ? `${terakhir.jumlahBaris} baris`
                : ""}
              {terakhir.pesanError ? ` · ${terakhir.pesanError}` : ""}
            </p>
          )}
          <div className="mt-3 space-y-1">
            {logRows.slice(1, 6).map((r: any) => (
              <p key={r._id} className="text-[11px] text-muted-foreground">
                {fmtWaktu(r.waktuMulai)} · {r.status} ·{" "}
                {r.jumlahBaris ?? "-"} baris · {r.dipicuOleh}
                {r.pesanError ? ` · ${r.pesanError}` : ""}
              </p>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Parameter */}
      <Card className="card-soft">
        <CardContent className="p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Cog className="size-4 text-primary" />
            Parameter KPI
          </p>
          {pengaturan === undefined ? (
            <Skeleton className="mt-3 h-40 rounded-xl" />
          ) : (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {(Object.keys(LABEL_PARAM) as ParamKey[]).map((k) => (
                <label key={k} className="text-xs">
                  <span className="text-muted-foreground">{LABEL_PARAM[k]}</span>
                  <Input
                    className="mt-1 h-9"
                    type="number"
                    disabled={!isAdmin}
                    value={form[k] ?? ""}
                    onChange={(e) =>
                      setForm({ ...form, [k]: e.target.value })
                    }
                  />
                </label>
              ))}
              <div className="text-xs sm:col-span-2">
                <span className="text-muted-foreground">
                  Bobot skor ide (total 100): dampak + kelayakan + biaya
                </span>
                <div className="mt-1 flex gap-2">
                  <Input
                    className="h-9 w-20" type="number" disabled={!isAdmin}
                    value={bobot.dampak}
                    onChange={(e) => setBobot({ ...bobot, dampak: e.target.value })}
                  />
                  <Input
                    className="h-9 w-20" type="number" disabled={!isAdmin}
                    value={bobot.kelayakan}
                    onChange={(e) => setBobot({ ...bobot, kelayakan: e.target.value })}
                  />
                  <Input
                    className="h-9 w-20" type="number" disabled={!isAdmin}
                    value={bobot.biaya}
                    onChange={(e) => setBobot({ ...bobot, biaya: e.target.value })}
                  />
                </div>
              </div>
              {isAdmin && (
                <div className="sm:col-span-2">
                  <Button size="sm" disabled={menyimpan} onClick={() => void simpan()}>
                    {menyimpan ? "Menyimpan..." : "Simpan parameter"}
                  </Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Peran tim */}
      <Card className="card-soft">
        <CardContent className="p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Users className="size-4 text-primary" />
            Peran tim R&amp;D
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            admin = akses penuh · rnd = input proyek/sampel/costing · produksi =
            input produksi/QC · viewer = hanya lihat. Ubah peran hanya oleh
            admin R&amp;D.
          </p>
          <div className="mt-3 space-y-2">
            {(users ?? []).map((u: any) => (
              <div
                key={u._id}
                className="flex items-center justify-between gap-3 rounded-xl border border-border/60 p-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {u.name || u.email || "Tanpa nama"}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {u.email}
                  </p>
                </div>
                <Select
                  value={u.rndRole}
                  disabled={!isAdmin}
                  onValueChange={(v) =>
                    void setRndRole({ userId: u._id as any, rndRole: v as "admin" } as any)
                      .then(() => toast.success("Peran diubah."))
                      .catch((e) =>
                        toast.error(e instanceof Error ? e.message : "Gagal."),
                      )
                  }
                >
                  <SelectTrigger className="h-8 w-32 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {["admin", "rnd", "produksi", "viewer"].map((r) => (
                      <SelectItem key={r} value={r}>{r}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
