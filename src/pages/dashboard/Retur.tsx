import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDateTime, productLabel } from "@/lib/warehouse";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Loader2,
  RotateCcw,
  Search,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

type ProductOption = {
  _id: Id<"products">;
  code: string;
  name: string;
  color: string;
  size: string;
  unit: string;
  stock: number;
};

type ReturnRow = {
  _id: string;
  type: "in" | "out";
  quantity: number;
  movedAt: number;
  productName: string;
  productCode: string;
  unit: string;
  returnReason?: string;
  reference?: string;
  createdByName?: string;
};

const REASONS = [
  "Barang rusak",
  "Salah kirim / salah varian",
  "Batal pesanan",
  "Kualitas tidak sesuai",
  "Lainnya",
];

export default function Retur() {
  const [tab, setTab] = useState<"catat" | "riwayat">("catat");

  const products = useQuery(api.warehouse.listProducts, {});
  const returns = useQuery(api.warehouse.listMovements, {
    limit: 300,
  });
  const recordReturn = useMutation(api.warehouse.recordReturn);

  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<ProductOption | null>(null);
  const [direction, setDirection] = useState<"customer" | "supplier">(
    "customer",
  );
  const [qty, setQty] = useState("1");
  const [reason, setReason] = useState(REASONS[0]);
  const [reference, setReference] = useState("");
  const [saving, setSaving] = useState(false);

  const returnRows = useMemo(
    () => (returns ?? []).filter((m) => m.isReturn),
    [returns],
  );

  const filtered = useMemo(() => {
    const list = products ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list.slice(0, 8);
    return list
      .filter((p) =>
        [p.name, p.code, p.color, p.size].join(" ").toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [products, search]);

  const handleSubmit = async () => {
    if (!selected) {
      toast.error("Pilih produk yang diretur dulu.");
      return;
    }
    const n = parseInt(qty, 10);
    if (!Number.isFinite(n) || n <= 0) {
      toast.error("Jumlah harus lebih dari 0.");
      return;
    }
    if (direction === "supplier" && n > selected.stock) {
      toast.error(
        `Stok tidak cukup untuk retur ke supplier. Sisa: ${selected.stock}.`,
      );
      return;
    }
    setSaving(true);
    try {
      await recordReturn({
        productId: selected._id,
        quantity: n,
        direction,
        reason,
        reference: reference || undefined,
      });
      toast.success(
        direction === "customer"
          ? `Retur pelanggan tercatat: ${n} ${selected.unit} masuk kembali ke stok.`
          : `Retur ke supplier tercatat: ${n} ${selected.unit} dikeluarkan dari stok.`,
      );
      setSelected(null);
      setQty("1");
      setReference("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal mencatat retur.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Retur Barang
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Rekap barang yang kembali dari pelanggan atau dikembalikan ke
          supplier — stok dan HPP ikut menyesuaikan otomatis.
        </p>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as "catat" | "riwayat")}>
        <TabsList className="h-10 w-full sm:w-auto">
          <TabsTrigger value="catat" className="flex-1 gap-1.5 sm:flex-none">
            <RotateCcw className="size-4" />
            Catat Retur
          </TabsTrigger>
          <TabsTrigger value="riwayat" className="flex-1 gap-1.5 sm:flex-none">
            Riwayat Retur
            {returnRows.length > 0 && (
              <Badge variant="secondary" className="ml-1">
                {returnRows.length}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === "catat" ? (
        <div className="flex flex-col gap-4">
          {/* Step 1: arah retur */}
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <p className="text-sm font-semibold">
                1. Arah retur — barang masuk atau keluar?
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setDirection("customer")}
                  className={
                    "flex items-start gap-3 rounded-xl border p-3 text-left transition-colors " +
                    (direction === "customer"
                      ? "border-primary bg-primary/5"
                      : "border-border hover:bg-muted/40")
                  }
                >
                  <ArrowDownLeft className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    <span className="block text-sm font-semibold">
                      Dari pelanggan
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Barang kembali ke gudang — stok bertambah, dikembalikan
                      ke batch asal (FIFO).
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setDirection("supplier")}
                  className={
                    "flex items-start gap-3 rounded-xl border p-3 text-left transition-colors " +
                    (direction === "supplier"
                      ? "border-primary bg-primary/5"
                      : "border-border hover:bg-muted/40")
                  }
                >
                  <ArrowUpRight className="mt-0.5 size-5 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span>
                    <span className="block text-sm font-semibold">
                      Ke supplier
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Barang rusak/cacat dikembalikan — stok berkurang, HPP
                      ikut batch yang ditarik.
                    </span>
                  </span>
                </button>
              </div>
            </CardContent>
          </Card>

          {/* Step 2: pilih produk */}
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <p className="text-sm font-semibold">2. Pilih produk</p>
              <div className="relative mt-3">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama atau kode produk…"
                  className="h-11 pl-9"
                />
              </div>
              {products === undefined ? (
                <Skeleton className="mt-3 h-20 rounded-xl" />
              ) : (
                <div className="mt-3 flex flex-col gap-1.5">
                  {filtered.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                      Tidak ada produk yang cocok.
                    </p>
                  )}
                  {filtered.map((p) => (
                    <button
                      key={p._id}
                      type="button"
                      onClick={() => setSelected(p)}
                      className={
                        "flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors " +
                        (selected?._id === p._id
                          ? "border-primary bg-primary/5"
                          : "border-border/70 hover:bg-muted/40")
                      }
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {productLabel({
                            name: p.name,
                            color: p.color,
                            size: p.size,
                          })}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          <span className="font-mono">{p.code}</span> · stok{" "}
                          {p.stock} {p.unit}
                        </p>
                      </div>
                      {selected?._id === p._id && (
                        <Badge className="bg-primary text-primary-foreground">
                          dipilih
                        </Badge>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Step 3: detail */}
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="p-4">
              <p className="text-sm font-semibold">3. Detail retur</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="ret-qty">Jumlah</Label>
                  <Input
                    id="ret-qty"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="ret-reason">Alasan</Label>
                  <select
                    id="ret-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  >
                    {REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="ret-ref">Referensi (opsional)</Label>
                  <Input
                    id="ret-ref"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="No. pesanan / resi"
                  />
                </div>
              </div>
              <Button
                className="mt-4 gap-2"
                onClick={handleSubmit}
                disabled={saving || !selected}
              >
                {saving && <Loader2 className="size-4 animate-spin" />}
                {direction === "customer"
                  ? "Catat Retur Masuk"
                  : "Catat Retur ke Supplier"}
              </Button>
            </CardContent>
          </Card>
        </div>
      ) : (
        <>
          {returns === undefined ? (
            <Skeleton className="h-40 rounded-2xl" />
          ) : returnRows.length === 0 ? (
            <Card className="rounded-2xl border-dashed border-border/70 card-soft">
              <CardContent className="flex flex-col items-center gap-2 p-10 text-center">
                <RotateCcw className="size-6 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  Belum ada retur yang tercatat.
                </p>
              </CardContent>
            </Card>
          ) : (
            <Card className="rounded-2xl border-border/70 card-soft">
              <CardContent className="divide-y divide-border/60 p-0">
                {returnRows.map((m) => (
                  <div key={m._id} className="flex items-center gap-3 px-4 py-3">
                    <div
                      className={
                        "flex size-9 shrink-0 items-center justify-center rounded-lg " +
                        (m.type === "in"
                          ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : "bg-rose-500/10 text-rose-600 dark:text-rose-400")
                      }
                    >
                      {m.type === "in" ? (
                        <ArrowDownLeft className="size-5" />
                      ) : (
                        <ArrowUpRight className="size-5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {m.productName}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(m.movedAt)}
                        {m.returnReason && ` · ${m.returnReason}`}
                        {m.reference && ` · ${m.reference}`}
                        {m.createdByName && ` · oleh ${m.createdByName}`}
                      </p>
                    </div>
                    <div className="text-right">
                      <p
                        className={
                          "text-sm font-bold tabular-nums " +
                          (m.type === "in"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400")
                        }
                      >
                        {m.type === "in" ? "+" : "−"}
                        {m.quantity} {m.unit}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {m.type === "in" ? "dari pelanggan" : "ke supplier"}
                      </p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
