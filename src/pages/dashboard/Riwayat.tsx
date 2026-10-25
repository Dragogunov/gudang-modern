import { api } from "@/convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDateTime, formatRupiahShort, localDateKey } from "@/lib/warehouse";
import { Store, Truck } from "lucide-react";
import { useQuery } from "convex/react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ClipboardList,
  Search,
  SearchX,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "@/hooks/use-auth";
import { PeriodFilter } from "@/components/PeriodFilter";
import {
  DeleteMovementDialog,
  EditMovementDialog,
  MovementRowActions,
} from "@/components/MovementDialogs";
import {
  periodLabelFromKey,
  periodRangeFromKey,
} from "@/lib/warehouse";

type Movement = {
  _id: string;
  type: "in" | "out";
  quantity: number;
  movedAt: number;
  productName: string;
  productCode: string;
  productColor: string;
  productSize: string;
  unit: string;
  reference?: string;
  note?: string;
  createdByName?: string;
  createdBy?: string;
  source?: "manual" | "scan" | "opname";
  totalHpp?: number;
  platform?: string;
  expedition?: string;
  isReturn?: boolean;
  returnReason?: string;
  unitCost?: number;
  allocations?: Array<{ batchId: string; quantity: number }>;
  supplierId?: string;
  supplierName?: string;
};

/* ==========================================================
 * Pengelompokan transaksi (murni tampilan — stok, FIFO & HPP
 * tidak diubah):
 *  - Barang KELUAR dikelompokkan berdasarkan No. resi; bila
 *    tidak ada resi, diberi No. Pesanan otomatis sesuai
 *    platform: AZ-{SP|TP|TT|WA|WB|…}-{YYYYMMDD}-{nomor urut}.
 *  - Barang MASUK dikelompokkan berdasarkan supplier; bila
 *    tidak ada supplier, diberi kode otomatis BM-{YYYYMMDD}-{n}.
 * ========================================================== */

const SESSION_GAP_MS = 10 * 60_000; // baris tanpa resi/supplier dalam ≤10 menit + petugas sama = 1 pesanan

/** Kode platform No. Pesanan: SP, TP, TT, WA, WB, IG, TG, AO; LN = lainnya. */
function kodePlatform(p?: string): string {
  const s = (p ?? "").trim();
  if (!s) return "LN";
  const rules: Array<[RegExp, string]> = [
    [/shopee/i, "SP"],
    [/tokopedia/i, "TP"],
    [/tiktok/i, "TT"],
    [/whatsapp/i, "WA"],
    [/^wa$/i, "WA"],
    [/web( ?site)?|toko/i, "WB"],
    [/instagram/i, "IG"],
    [/telegram/i, "TG"],
    [/ambil\s*sendiri|offline|manual/i, "AO"],
  ];
  for (const [re, code] of rules) if (re.test(s)) return code;
  const m = s.match(/[a-z]{1,2}/i); // fallback: dua huruf pertama, mis. "Zalora" → ZA
  return m ? m[0].toUpperCase() : "LN";
}

/** Label singkat tanggal WIB: "25 Okt 2026". */
function tanggalPendek(ms: number): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(ms);
}

type Group = {
  key: string;
  kind: "out" | "in";
  /** Tampil di kartu: no. resi, No. Pesanan AZ-…, nama supplier, atau kode BM-…. */
  title: string;
  /** True bila title berupa kode otomatis/kode resi (ditampilkan font-mono). */
  isCode: boolean;
  /** Subjudul: tanggal, platform, ekspedisi, alasan. */
  parts: string[];
  platform?: string;
  expedition?: string;
  supplierName?: string;
  /** Waktu event terakhir — dipakai untuk urutan tampil. */
  movedAt: number;
  items: Movement[];
  totalQty: number;
  totalHpp: number;
  mixedUnit: boolean;
};

function urutNaik(items: Movement[]): Movement[] {
  return [...items].sort((a, b) => a.movedAt - b.movedAt);
}

/** Kelompokkan baris kronologis yang "satu sesi input": petugas + hari WIB
 *  sama dan jeda antar baris ≤ SESSION_GAP_MS. Sesi berbeda tidak digabung. */
function clusterSesi(items: Movement[]): Movement[][] {
  const sorted = urutNaik(items);
  const clusters: Movement[][] = [];
  for (const m of sorted) {
    const last = clusters[clusters.length - 1];
    const tail = last?.[last.length - 1];
    if (
      last &&
      tail &&
      localDateKey(tail.movedAt) === localDateKey(m.movedAt) &&
      (tail.createdBy ?? "") === (m.createdBy ?? "") &&
      m.movedAt - tail.movedAt <= SESSION_GAP_MS
    ) {
      last.push(m);
    } else {
      clusters.push([m]);
    }
  }
  return clusters;
}

export default function Riwayat() {
  const { user } = useAuth();
  const isSupervisor = user?.warehouseRole === "supervisor";
  const [type, setType] = useState<"all" | "in" | "out">("all");
  const [rangeKey, setRangeKey] = useState<string>("month");
  const [cari, setCari] = useState("");
  const [terbuka, setTerbuka] = useState<string | null>(null);
  const range = useMemo(() => periodRangeFromKey(rangeKey), [rangeKey]);
  const movements = useQuery(api.warehouse.listMovements, {
    type: type === "all" ? undefined : type,
    startDate: range.start,
    endDate: range.end,
    limit: 500,
  });

  const [editing, setEditing] = useState<Movement | null>(null);
  const [deleting, setDeleting] = useState<Movement | null>(null);

  /* ---------------------- Bangun kelompok ---------------------- */
  const groups = useMemo<Group[]>(() => {
    const ms = movements ?? [];
    const out = ms.filter((m) => m.type === "out");
    const ins = ms.filter((m) => m.type === "in");
    return [...bangunKeluar(out), ...bangunMasuk(ins)].sort(
      (a, b) => b.movedAt - a.movedAt,
    );
  }, [movements]);

  /* Terapkan pencarian: kelompok tampil bila judulnya atau salah satu
   * barisnya cocok; nomor urutan AZ/BM tetap stabil dari data penuh. */
  const tampak = useMemo<Group[]>(() => {
    const q = cari.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter((g) => {
      if (g.title.toLowerCase().includes(q)) return true;
      if (g.platform?.toLowerCase().includes(q)) return true;
      if (g.expedition?.toLowerCase().includes(q)) return true;
      if (g.supplierName?.toLowerCase().includes(q)) return true;
      return g.items.some(matchBaris);
    });
  }, [groups, cari]);

  function matchBaris(m: Movement): boolean {
    const q = cari.trim().toLowerCase();
    const gabung = [
      m.productName,
      m.productCode,
      m.productColor,
      m.productSize,
      m.reference,
      m.platform,
      m.expedition,
      m.note,
      m.createdByName,
      m.supplierName,
      m.returnReason,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return gabung.includes(q);
  }

  const pilih = type === "all" ? tampak : tampak.filter((g) => g.kind === type);

  /* ---------------------- Render ---------------------- */
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Riwayat
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Kartu stok: barang keluar dikelompokkan per No. Pesanan (resi), barang
          masuk per supplier — klik kartu untuk rincian.
          {isSupervisor
            ? " Sebagai atasan, Anda dapat mengubah atau menghapus transaksi."
            : ""}
        </p>
      </div>

      {/* Filter periode + jenis transaksi + pencarian */}
      <div className="flex flex-col gap-3">
        <PeriodFilter value={rangeKey} onChange={setRangeKey} showAll />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Tabs
            value={type}
            onValueChange={(v) => setType(v as "all" | "in" | "out")}
          >
            <TabsList className="h-10 w-full sm:w-auto">
              <TabsTrigger value="all" className="flex-1 sm:flex-none">
                Semua
              </TabsTrigger>
              <TabsTrigger value="in" className="flex-1 sm:flex-none">
                Masuk
              </TabsTrigger>
              <TabsTrigger value="out" className="flex-1 sm:flex-none">
                Keluar
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={cari}
              onChange={(e) => setCari(e.target.value)}
              className="pl-8"
              placeholder="Cari produk, resi, platform, supplier…"
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Periode aktif:{" "}
          <span className="font-medium text-foreground">
            {periodLabelFromKey(rangeKey)}
          </span>
        </p>
      </div>

      {movements === undefined ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-2xl" />
          ))}
        </div>
      ) : movements.length === 0 ? (
        <Card className="rounded-2xl border-dashed border-border/70 card-soft">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <ClipboardList className="size-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm font-semibold">Belum ada transaksi</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Riwayat akan muncul setelah ada barang masuk atau keluar.
              </p>
            </div>
            <Link to="/dashboard/stok">
              <Button size="sm">Ke menu Stok</Button>
            </Link>
          </CardContent>
        </Card>
      ) : pilih.length === 0 ? (
        <Card className="rounded-2xl border-dashed border-border/70 card-soft">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <SearchX className="size-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm font-semibold">Tidak ada yang cocok</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Coba kata kunci lain: nama produk, no. resi, platform, atau
                nama supplier.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {pilih.map((g) => (
            <GroupCard
              key={g.key}
              group={g}
              terbuka={terbuka === g.key}
              onToggle={() => setTerbuka(terbuka === g.key ? null : g.key)}
              isSupervisor={isSupervisor}
              onEdit={setEditing}
              onDelete={setDeleting}
            />
          ))}
        </div>
      )}

      <EditMovementDialog
        movement={editing}
        onClose={() => setEditing(null)}
      />
      <DeleteMovementDialog
        movement={deleting}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}

/* ==================== Kartu kelompok transaksi ==================== */

function GroupCard({
  group: g,
  terbuka,
  onToggle,
  isSupervisor,
  onEdit,
  onDelete,
}: {
  group: Group;
  terbuka: boolean;
  onToggle: () => void;
  isSupervisor: boolean;
  onEdit: (m: Movement) => void;
  onDelete: (m: Movement) => void;
}) {
  const satuanTunggal = !g.mixedUnit;
  return (
    <Card className="rounded-2xl border-border/70 card-soft">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/40"
      >
        <div
          className={
            "flex size-9 shrink-0 items-center justify-center rounded-lg " +
            (g.kind === "in"
              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              : "bg-rose-500/10 text-rose-600 dark:text-rose-400")
          }
        >
          {g.kind === "in" ? (
            <ArrowDownLeft className="size-5" />
          ) : (
            <ArrowUpRight className="size-5" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p
            className={
              "truncate text-sm font-semibold " +
              (g.isCode ? "font-mono tracking-tight" : "")
            }
          >
            {g.title}
          </p>
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
            {g.parts.filter(Boolean).join(" · ")}
            {g.items.length > 1 && <span>· {g.items.length} baris</span>}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p
            className={
              "text-sm font-bold tabular-nums " +
              (g.kind === "in"
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400")
            }
          >
            {g.kind === "in" ? "+" : "−"}
            {g.totalQty}
            {satuanTunggal && g.items[0] ? ` ${g.items[0].unit}` : ""}
          </p>
        </div>
        <ChevronDown
          className={
            "size-4 shrink-0 text-muted-foreground transition-transform " +
            (terbuka ? "rotate-180" : "")
          }
        />
      </button>

      {terbuka && (
        <CardContent className="divide-y divide-border/60 border-t border-border/60 p-0">
          {g.items.map((m) => (
            <div key={m._id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {[
                    m.productName,
                    m.productColor !== "-" ? m.productColor : "",
                    m.productSize !== "-" ? m.productSize : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                  {formatDateTime(m.movedAt)}
                  {m.isReturn && (
                    <Badge
                      variant="outline"
                      className="border-amber-500/40 px-1.5 py-0 text-[10px] font-semibold text-amber-700 dark:text-amber-400"
                    >
                      RETUR{m.returnReason ? ` · ${m.returnReason}` : ""}
                    </Badge>
                  )}
                  {m.source === "scan" && <span>· via scan</span>}
                  {m.note && <span>· {m.note}</span>}
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm font-bold tabular-nums">
                  {m.type === "in" ? "+" : "−"}
                  {m.quantity} {m.unit}
                </p>
                {m.totalHpp !== undefined && m.totalHpp > 0 ? (
                  <p className="text-[11px] font-medium text-muted-foreground">
                    HPP {formatRupiahShort(m.totalHpp)}
                  </p>
                ) : m.createdByName ? (
                  <p className="text-[11px] text-muted-foreground">
                    {m.createdByName}
                  </p>
                ) : null}
              </div>
              {isSupervisor && (
                <MovementRowActions
                  onEdit={() => onEdit(m)}
                  onDelete={() => onDelete(m)}
                />
              )}
            </div>
          ))}
          <div className="flex items-center justify-between px-4 py-2.5 text-xs text-muted-foreground">
            <span>
              {satuanTunggal && g.items[0]
                ? `Total ${g.totalQty} ${g.items[0].unit}`
                : `${g.items.length} baris transaksi`}
              {g.platform && (
                <span className="ml-1.5 inline-flex items-center gap-0.5">
                  <Store className="size-3" />
                  {g.platform}
                </span>
              )}
              {g.expedition && (
                <span className="ml-1.5 inline-flex items-center gap-0.5">
                  <Truck className="size-3" />
                  {g.expedition}
                </span>
              )}
            </span>
            {g.totalHpp > 0 && (
              <span className="font-semibold tabular-nums text-foreground">
                Total HPP {formatRupiahShort(g.totalHpp)}
              </span>
            )}
          </div>
        </CardContent>
      )}
    </Card>
  );
}

/* ==================== Builder kelompok ==================== */

function ringkas(
  key: string,
  kind: "out" | "in",
  title: string,
  isCode: boolean,
  items: Movement[],
  extraParts: string[] = [],
  opt?: { platform?: string; expedition?: string; supplierName?: string },
): Group {
  const urut = urutNaik(items);
  const units = new Set(urut.map((m) => m.unit));
  const platform = opt?.platform ?? urut.find((m) => m.platform)?.platform;
  const expedition =
    opt?.expedition ?? urut.find((m) => m.expedition)?.expedition;
  const parts = [
    tanggalPendek(urut[0].movedAt),
    platform,
    expedition,
    ...extraParts,
  ].filter((x): x is string => Boolean(x));
  return {
    key,
    kind,
    title,
    isCode,
    parts,
    platform,
    expedition,
    supplierName: opt?.supplierName,
    movedAt: urut[urut.length - 1].movedAt,
    items: urut,
    totalQty: urut.reduce((s, m) => s + m.quantity, 0),
    totalHpp: urut.reduce((s, m) => s + (m.totalHpp ?? 0), 0),
    mixedUnit: units.size > 1,
  };
}

/** Barang keluar → per resi, atau No. Pesanan AZ-{kode}-{tanggal}-{n}. */
function bangunKeluar(rows: Movement[]): Group[] {
  const resi = new Map<string, Movement[]>();
  const manual: Movement[] = [];
  const opnameHari = new Map<string, Movement[]>();
  const returHari = new Map<string, Movement[]>();

  for (const m of rows) {
    const ref = m.reference?.trim();
    if (ref) {
      const k = ref.toLowerCase();
      const arr = resi.get(k) ?? [];
      arr.push(m);
      resi.set(k, arr);
    } else if (m.source === "opname") {
      pushKe(opnameHari, localDateKey(m.movedAt), m);
    } else if (m.isReturn) {
      // retur ke supplier (arah keluar) tanpa resi
      pushKe(returHari, localDateKey(m.movedAt), m);
    } else {
      manual.push(m);
    }
  }

  const groups: Group[] = [];
  // Pesanan berresi: nomor pesanan = resi-nya.
  for (const [k, items] of resi) {
    groups.push(ringkas(`resi:${k}`, "out", items[0].reference!.trim(), true, items));
  }
  // Opname & retur: sekali per hari.
  for (const [day, items] of opnameHari)
    groups.push(
      ringkas(`out-opname:${day}`, "out", "Opname stok", false, items),
    );
  for (const [day, items] of returHari)
    groups.push(
      ringkas(
        `out-retur:${day}`,
        "out",
        "Retur ke supplier",
        false,
        items,
        ["retur"],
      ),
    );
  // Tanpa resi: sesi sama = satu pesanan, hitung nomor AZ per platform+tanggal.
  const sesi = clusterSesi(manual).map((items) => {
    const platform = items.find((m) => m.platform)?.platform;
    return { items, kode: kodePlatform(platform), day: localDateKey(items[0].movedAt) };
  });
  sesi.sort((a, b) => a.items[0].movedAt - b.items[0].movedAt);
  const nomorUrut = new Map<string, number>();
  for (const s of sesi) {
    const nk = `${s.kode}:${s.day}`;
    const n = (nomorUrut.get(nk) ?? 0) + 1;
    nomorUrut.set(nk, n);
    const kode = `AZ-${s.kode}-${s.day.replace(/-/g, "")}-${String(n).padStart(3, "0")}`;
    groups.push(ringkas(`az:${nk}:${n}`, "out", kode, true, s.items));
  }
  return groups;
}

/** Barang masuk → per supplier, atau kode BM-{tanggal}-{n} bila tanpa supplier. */
function bangunMasuk(rows: Movement[]): Group[] {
  const supplier = new Map<string, Movement[]>();
  const manual: Movement[] = [];
  const opnameHari = new Map<string, Movement[]>();
  const returHari = new Map<string, Movement[]>();
  const returResi = new Map<string, Movement[]>();

  for (const m of rows) {
    if (m.isReturn) {
      const ref = m.reference?.trim();
      if (ref) {
        const k = ref.toLowerCase();
        const arr = returResi.get(k) ?? [];
        arr.push(m);
        returResi.set(k, arr);
      } else {
        pushKe(returHari, localDateKey(m.movedAt), m);
      }
    } else if (m.source === "opname") {
      pushKe(opnameHari, localDateKey(m.movedAt), m);
    } else if (m.supplierId) {
      pushKe(supplier, m.supplierId, m);
    } else {
      manual.push(m);
    }
  }

  const groups: Group[] = [];
  // Kelompok supplier: judul = nama supplier.
  for (const [sid, items] of supplier) {
    groups.push(
      ringkas(
        `sup:${sid}`,
        "in",
        items.find((m) => m.supplierName)?.supplierName ?? "(supplier tanpa nama)",
        false,
        items,
        [],
        { supplierName: items.find((m) => m.supplierName)?.supplierName },
      ),
    );
  }
  // Retur pelanggan.
  for (const [k, items] of returResi)
    groups.push(
      ringkas(
        `in-retur-resi:${k}`,
        "in",
        items[0].reference!.trim(),
        true,
        items,
        ["retur pelanggan"],
      ),
    );
  for (const [day, items] of returHari)
    groups.push(
      ringkas(
        `in-retur:${day}`,
        "in",
        "Retur pelanggan",
        false,
        items,
        ["retur pelanggan"],
      ),
    );
  for (const [day, items] of opnameHari)
    groups.push(
      ringkas(`in-opname:${day}`, "in", "Opname stok", false, items),
    );
  // Tanpa supplier: sesi sama = satu penerimaan, kode BM per tanggal.
  const sesi = clusterSesi(manual).map((items) => ({
    items,
    day: localDateKey(items[0].movedAt),
  }));
  sesi.sort((a, b) => a.items[0].movedAt - b.items[0].movedAt);
  const nomorUrut = new Map<string, number>();
  for (const s of sesi) {
    const n = (nomorUrut.get(s.day) ?? 0) + 1;
    nomorUrut.set(s.day, n);
    const kode = `BM-${s.day.replace(/-/g, "")}-${String(n).padStart(3, "0")}`;
    groups.push(ringkas(`bm:${s.day}:${n}`, "in", kode, true, s.items));
  }
  return groups;
}

function pushKe(
  map: Map<string, Movement[]>,
  key: string,
  m: Movement,
): void {
  const arr = map.get(key) ?? [];
  arr.push(m);
  map.set(key, arr);
}
