import { api } from "@/convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  formatDateTime,
  relativeDayLabel,
  formatRupiahShort,
} from "@/lib/warehouse";
import { Store, Truck } from "lucide-react";
import { useQuery } from "convex/react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ClipboardList,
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
  source?: "manual" | "scan" | "opname";
  totalHpp?: number;
  platform?: string;
  expedition?: string;
  isReturn?: boolean;
  returnReason?: string;
  unitCost?: number;
  allocations?: Array<{ batchId: string; quantity: number }>;
};

export default function Riwayat() {
  const { user } = useAuth();
  const isSupervisor = user?.warehouseRole === "supervisor";
  const [type, setType] = useState<"all" | "in" | "out">("all");
  const [rangeKey, setRangeKey] = useState<string>("month");
  const range = useMemo(() => periodRangeFromKey(rangeKey), [rangeKey]);
  const movements = useQuery(api.warehouse.listMovements, {
    type: type === "all" ? undefined : type,
    startDate: range.start,
    endDate: range.end,
    limit: 500,
  });

  const [editing, setEditing] = useState<Movement | null>(null);
  const [deleting, setDeleting] = useState<Movement | null>(null);

  const grouped = useMemo(() => {
    const map = new Map<string, Movement[]>();
    for (const m of movements ?? []) {
      const key = relativeDayLabel(m.movedAt);
      const arr = map.get(key) ?? [];
      arr.push(m);
      map.set(key, arr);
    }
    return Array.from(map.entries());
  }, [movements]);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Riwayat
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Kartu stok: semua barang masuk &amp; keluar.
          {isSupervisor
            ? " Sebagai atasan, Anda dapat mengubah atau menghapus transaksi."
            : ""}
        </p>
      </div>

      {/* Filter periode + jenis transaksi */}
      <div className="flex flex-col gap-3">
        <PeriodFilter value={rangeKey} onChange={setRangeKey} showAll />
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
      ) : (
        <div className="flex flex-col gap-5">
          {grouped.map(([label, items]) => (
            <div key={label}>
              <div className="mb-2 flex items-center gap-3">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  {label}
                </span>
                <span className="h-px flex-1 bg-border/70" />
                <span className="text-xs text-muted-foreground">
                  {items.length} transaksi
                </span>
              </div>
              <Card className="rounded-2xl border-border/70 card-soft">
                <CardContent className="divide-y divide-border/60 p-0">
                  {items.map((m) => (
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
                          {m.reference && <span>· {m.reference}</span>}
                          {m.source === "scan" && <span>· via scan</span>}
                          {m.platform && (
                            <span className="inline-flex items-center gap-0.5">
                              <Store className="size-3" />
                              {m.platform}
                            </span>
                          )}
                          {m.expedition && (
                            <span className="inline-flex items-center gap-0.5">
                              <Truck className="size-3" />
                              {m.expedition}
                            </span>
                          )}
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
                          onEdit={() => setEditing(m)}
                          onDelete={() => setDeleting(m)}
                        />
                      )}
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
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
