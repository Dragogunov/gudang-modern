import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PeriodFilter } from "@/components/PeriodFilter";
import {
  formatDateTime,
  periodLabelFromKey,
  periodRangeFromKey,
} from "@/lib/warehouse";
import { useMutation, useQuery } from "convex/react";
import {
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  PackageSearch,
  RotateCcw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { toast } from "sonner";

type OpnameRow = {
  _id: Id<"stockOpnames">;
  productId: Id<"products">;
  productName: string;
  productCode: string;
  systemQty: number;
  countedQty?: number;
  status: "draft" | "submitted" | "applied" | "cancelled";
  note?: string;
  startedByName?: string;
  countedByName?: string;
  countedAt?: number;
  appliedByName?: string;
  appliedAt?: number;
};

const STATUS_LABEL: Record<OpnameRow["status"], string> = {
  draft: "Draf",
  submitted: "Menunggu Persetujuan",
  applied: "Diterapkan",
  cancelled: "Dibatalkan",
};

export default function Opname() {
  const { user } = useAuth();
  const isSupervisor = user?.warehouseRole === "supervisor";
  const [tab, setTab] = useState<"hitung" | "riwayat">("hitung");
  const [search, setSearch] = useState("");

  const sheet = useQuery(api.opname.listOpnameSheet, {});
  const opnames = useQuery(api.opname.listOpnames, {});
  const startOpname = useMutation(api.opname.startOpname);

  const [countDialog, setCountDialog] = useState<OpnameRow | null>(null);
  const [applyDialog, setApplyDialog] = useState<OpnameRow | null>(null);

  const filteredSheet = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sheet ?? [];
    return (sheet ?? []).filter((s) =>
      [s.name, s.code].join(" ").toLowerCase().includes(q),
    );
  }, [sheet, search]);

  const activeOpnames = useMemo(
    () =>
      (opnames ?? []).filter(
        (o) => o.status === "draft" || o.status === "submitted",
      ),
    [opnames],
  );

  const [histRangeKey, setHistRangeKey] = useState<string>("all");
  const histRange = useMemo(
    () => periodRangeFromKey(histRangeKey),
    [histRangeKey],
  );
  const historyOpnames = useMemo(
    () =>
      (opnames ?? [])
        .filter((o) => o.status === "applied" || o.status === "cancelled")
        .filter((o) => {
          const t = o.appliedAt ?? o._creationTime ?? 0;
          return t >= histRange.start && t < histRange.end;
        })
        .sort((a, b) => (b.appliedAt ?? 0) - (a.appliedAt ?? 0)),
    [opnames, histRange],
  );

  const handleStart = async (productId: Id<"products">) => {
    try {
      await startOpname({ productId });
      toast.success("Sesi opname dibuka. Hitung stok fisiknya.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal membuka sesi.");
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Stock Opname
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Bandingkan stok fisik dengan catatan sistem. Penyesuaian disetujui
          atasan dengan PIN supaya ada jejak auditnya.
        </p>
      </div>

      {/* Sesi berjalan */}
      {activeOpnames.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
            Sesi berjalan ({activeOpnames.length})
          </h2>
          {activeOpnames.map((o) => (
            <OpnameCard
              key={o._id}
              row={o}
              isSupervisor={isSupervisor}
              onCount={() => setCountDialog(o)}
              onApply={() => setApplyDialog(o)}
            />
          ))}
        </div>
      )}

      <Tabs value={tab} onValueChange={(v) => setTab(v as "hitung" | "riwayat")}>
        <TabsList className="h-10 w-full sm:w-auto">
          <TabsTrigger value="hitung" className="flex-1 gap-1.5 sm:flex-none">
            <ClipboardCheck className="size-4" />
            Lembar Hitung
          </TabsTrigger>
          <TabsTrigger value="riwayat" className="flex-1 gap-1.5 sm:flex-none">
            <RotateCcw className="size-4" />
            Riwayat
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === "hitung" ? (
        <>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari produk untuk dihitung…"
              className="h-11 pl-9"
            />
          </div>

          {sheet === undefined ? (
            <div className="flex flex-col gap-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-16 rounded-2xl" />
              ))}
            </div>
          ) : filteredSheet.length === 0 ? (
            <Card className="rounded-2xl border-dashed border-border/70 card-soft">
              <CardContent className="p-10 text-center text-sm text-muted-foreground">
                Tidak ada produk yang cocok.
              </CardContent>
            </Card>
          ) : (
            <Card className="rounded-2xl border-border/70 card-soft">
              <CardContent className="divide-y divide-border/60 p-0">
                {filteredSheet.map((s) => {
                  const active = activeOpnames.find(
                    (o) => o.productId === s.productId,
                  );
                  return (
                    <div
                      key={s.productId}
                      className="flex flex-wrap items-center gap-3 px-4 py-3"
                    >
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <PackageSearch className="size-4.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{s.name}</p>
                        <p className="text-xs text-muted-foreground">
                          <span className="font-mono">{s.code}</span> · stok
                          sistem: {s.systemQty} {s.unit}
                        </p>
                      </div>
                      {active ? (
                        <Badge
                          variant="outline"
                          className={
                            active.status === "draft"
                              ? "border-primary/40 text-primary"
                              : "border-amber-500/40 text-amber-700 dark:text-amber-400"
                          }
                        >
                          {STATUS_LABEL[active.status]}
                        </Badge>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs"
                          onClick={() => handleStart(s.productId)}
                        >
                          Mulai Hitung
                        </Button>
                      )}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <PeriodFilter value={histRangeKey} onChange={setHistRangeKey} />
            <p className="text-xs text-muted-foreground">
              Periode aktif:{" "}
              <span className="font-medium text-foreground">
                {periodLabelFromKey(histRangeKey)}
              </span>
            </p>
          </div>
          {opnames === undefined ? (
            <Skeleton className="h-40 rounded-2xl" />
          ) : historyOpnames.length === 0 ? (
            <Card className="rounded-2xl border-dashed border-border/70 card-soft">
              <CardContent className="p-10 text-center text-sm text-muted-foreground">
                Belum ada riwayat opname pada periode ini.
              </CardContent>
            </Card>
          ) : (
            <Card className="rounded-2xl border-border/70 card-soft">
              <CardContent className="divide-y divide-border/60 p-0">
                {historyOpnames.map((o) => {
                  const diff = (o.countedQty ?? 0) - o.systemQty;
                  return (
                    <div key={o._id} className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="min-w-0 flex-1 truncate text-sm font-medium">
                          {o.productName}
                        </p>
                        <Badge
                          variant="outline"
                          className={
                            o.status === "applied"
                              ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-400"
                              : "text-muted-foreground"
                          }
                        >
                          {STATUS_LABEL[o.status]}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Sistem {o.systemQty} → fisik {o.countedQty ?? "—"} ·
                        selisih{" "}
                        <span
                          className={
                            diff === 0
                              ? ""
                              : diff > 0
                                ? "font-semibold text-emerald-600 dark:text-emerald-400"
                                : "font-semibold text-rose-600 dark:text-rose-400"
                          }
                        >
                          {diff > 0 ? "+" : ""}
                          {diff}
                        </span>
                        {o.appliedAt && ` · ${formatDateTime(o.appliedAt)}`}
                        {o.appliedByName && ` · disetujui ${o.appliedByName}`}
                      </p>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}
        </>
      )}

      {/* Dialog hitung fisik */}
      <CountDialog
        row={countDialog}
        onClose={() => setCountDialog(null)}
      />

      {/* Dialog persetujuan atasan */}
      {applyDialog && (
        <ApplyDialog
          row={applyDialog}
          onClose={() => setApplyDialog(null)}
        />
      )}
    </div>
  );
}

/* ------------------------- Kartu sesi berjalan ------------------------- */

function OpnameCard({
  row,
  isSupervisor,
  onCount,
  onApply,
}: {
  row: OpnameRow;
  isSupervisor: boolean;
  onCount: () => void;
  onApply: () => void;
}) {
  const cancelOpname = useMutation(api.opname.cancelOpname);
  const diff = row.countedQty !== undefined ? row.countedQty - row.systemQty : null;

  return (
    <Card className="rounded-2xl border-border/70 card-soft">
      <CardContent className="flex flex-wrap items-center gap-3 p-4">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <ClipboardCheck className="size-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{row.productName}</p>
          <p className="text-xs text-muted-foreground">
            <span className="font-mono">{row.productCode}</span> · sistem{" "}
            {row.systemQty}
            {row.countedQty !== undefined && (
              <>
                {" "}
                → fisik {row.countedQty} · selisih{" "}
                <span
                  className={
                    diff === 0
                      ? ""
                      : diff! > 0
                        ? "font-semibold text-emerald-600 dark:text-emerald-400"
                        : "font-semibold text-rose-600 dark:text-rose-400"
                  }
                >
                  {diff! > 0 ? "+" : ""}
                  {diff}
                </span>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {row.status === "draft" && (
            <Button size="sm" className="h-8 gap-1.5 text-xs" onClick={onCount}>
              <CheckCircle2 className="size-3.5" />
              Input Hasil Hitung
            </Button>
          )}
          {row.status === "submitted" && isSupervisor && (
            <Button
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={onApply}
            >
              <ShieldCheck className="size-3.5" />
              Setujui Penyesuaian
            </Button>
          )}
          {row.status === "submitted" && !isSupervisor && (
            <Badge
              variant="outline"
              className="border-amber-500/40 text-amber-700 dark:text-amber-400"
            >
              Menunggu atasan
            </Badge>
          )}
          {row.status !== "applied" && (
            <Button
              size="sm"
              variant="ghost"
              className="h-8 text-xs text-muted-foreground"
              onClick={async () => {
                try {
                  await cancelOpname({ opnameId: row._id });
                  toast.success("Sesi opname dibatalkan.");
                } catch (err) {
                  toast.error(
                    err instanceof Error ? err.message : "Gagal membatalkan.",
                  );
                }
              }}
            >
              Batalkan
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/* --------------------------- Dialog hitung --------------------------- */

function CountDialog({
  row,
  onClose,
}: {
  row: OpnameRow | null;
  onClose: () => void;
}) {
  const submitCount = useMutation(api.opname.submitCount);
  const [qty, setQty] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!row) return;
    const n = parseInt(qty, 10);
    if (!Number.isFinite(n) || n < 0) {
      toast.error("Jumlah fisik tidak valid.");
      return;
    }
    setSaving(true);
    try {
      await submitCount({ opnameId: row._id, countedQty: n });
      toast.success(
        n === row.systemQty
          ? "Hasil cocok dengan sistem."
          : `Selisih ${n - row.systemQty > 0 ? "+" : ""}${n - row.systemQty} — menunggu persetujuan atasan.`,
      );
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={row !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Input Hasil Hitung</DialogTitle>
          <DialogDescription>
            {row?.productName} · stok sistem: {row?.systemQty} unit. Isi jumlah
            hasil hitung fisik di gudang.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="op-qty">Jumlah fisik</Label>
          <Input
            id="op-qty"
            type="number"
            inputMode="numeric"
            min={0}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            placeholder="mis. 38"
            autoFocus
          />
          {qty !== "" && Number(qty) !== row?.systemQty && (
            <p className="text-xs text-amber-600 dark:text-amber-400">
              Selisih {Number(qty) - (row?.systemQty ?? 0) > 0 ? "+" : ""}
              {Number(qty) - (row?.systemQty ?? 0)} dari stok sistem.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Batal
          </Button>
          <Button
            onClick={handleSave}
            disabled={saving || qty === ""}
            className="gap-2"
          >
            {saving && <Loader2 className="size-4 animate-spin" />}
            Simpan Hasil
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------ Dialog persetujuan ------------------------ */

function ApplyDialog({
  row,
  onClose,
}: {
  row: OpnameRow;
  onClose: () => void;
}) {
  const applyOpname = useMutation(api.opname.applyOpname);
  const [pin, setPin] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const diff = (row.countedQty ?? 0) - row.systemQty;

  const handleApply = async () => {
    setSaving(true);
    try {
      const res = await applyOpname({
        opnameId: row._id,
        pin,
        note: note || undefined,
      });
      toast.success(
        res.diff === 0
          ? "Stok sudah sesuai — tidak ada penyesuaian."
          : `Penyesuaian diterapkan (${res.diff > 0 ? "+" : ""}${res.diff}).`,
      );
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyetujui.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Setujui Penyesuaian Stok</DialogTitle>
          <DialogDescription>
            {row.productName}: sistem {row.systemQty} → fisik{" "}
            {row.countedQty} (selisih {diff > 0 ? "+" : ""}
            {diff}). Stok akan dikoreksi mengikuti hitungan fisik.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="ap-pin">PIN atasan</Label>
            <Input
              id="ap-pin"
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              autoFocus
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ap-note">Catatan (opsional)</Label>
            <Input
              id="ap-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="mis. barang rusak / hilang"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Batal
          </Button>
          <Button
            onClick={handleApply}
            disabled={saving || !pin}
            className="gap-2"
          >
            {saving && <Loader2 className="size-4 animate-spin" />}
            Terapkan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
