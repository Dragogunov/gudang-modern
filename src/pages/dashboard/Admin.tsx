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
import { formatRupiah } from "@/lib/warehouse";
import { useMutation, useQuery } from "convex/react";
import {
  Archive,
  Boxes,
  Crown,
  DatabaseZap,
  Loader2,
  PackagePlus,
  Pencil,
  Search,
  Shield,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { Link } from "react-router";
import { toast } from "sonner";

type ProductRow = {
  _id: Id<"products">;
  code: string;
  name: string;
  color: string;
  size: string;
  unit: string;
  stock: number;
  batchCount: number;
  avgHpp: number;
  stockValue: number;
};

export default function Admin() {
  const { user, isLoading } = useAuth();
  const isSupervisor = user?.warehouseRole === "supervisor";
  const [tab, setTab] = useState<"katalog" | "tim">("katalog");

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-56 rounded-xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  if (!isSupervisor) {
    return (
      <div className="flex flex-col gap-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Pengaturan
          </h1>
        </div>
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <Shield className="size-5 text-muted-foreground" />
            </div>
            <div>
              <p className="text-sm font-semibold">Khusus atasan</p>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                Area ini untuk mengelola katalog, data, dan peran anggota tim.
                Minta atasan Anda mengaktifkan mode atasan pada akun Anda, atau
                pilih “Atasan” di menu profil.
              </p>
            </div>
            <Link to="/dashboard">
              <Button size="sm" variant="outline">
                Kembali ke Beranda
              </Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
          Pengaturan
          <Badge className="bg-primary/10 text-primary hover:bg-primary/10">
            <Crown className="size-3" />
            Admin
          </Badge>
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Kelola katalog produk, data awal, dan peran anggota tim — semua dari
          satu tempat.
        </p>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as "katalog" | "tim")}>
        <TabsList className="h-10 w-full sm:w-auto">
          <TabsTrigger value="katalog" className="flex-1 gap-1.5 sm:flex-none">
            <Boxes className="size-4" />
            Katalog
          </TabsTrigger>
          <TabsTrigger value="tim" className="flex-1 gap-1.5 sm:flex-none">
            <Users className="size-4" />
            Tim
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === "katalog" ? <CatalogManager /> : <TeamManager />}
    </div>
  );
}

/* ------------------------- Catalog manager ------------------------- */

function CatalogManager() {
  const [search, setSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [editFor, setEditFor] = useState<ProductRow | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const products = useQuery(api.warehouse.listProducts, {});
  const upsertProduct = useMutation(api.warehouse.upsertProduct);
  const archiveProduct = useMutation(api.warehouse.archiveProduct);
  const restoreProduct = useMutation(api.warehouse.restoreProduct);
  const seedDemoData = useMutation(api.warehouse.seedDemoData);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products ?? [];
    return (products ?? []).filter((p) =>
      [p.name, p.code, p.color, p.size].join(" ").toLowerCase().includes(q),
    );
  }, [products, search]);

  const totalValue = (products ?? []).reduce((s, p) => s + p.stockValue, 0);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      const res = await seedDemoData({});
      toast.success(
        res.seeded
          ? "Data contoh berhasil dibuat."
          : "Katalog tidak kosong — data contoh dilewati.",
      );
    } catch {
      toast.error("Gagal membuat data contoh.");
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari produk di katalog…"
            className="h-11 pl-9"
          />
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setAddOpen(true)} className="gap-1.5">
            <PackagePlus className="size-4" />
            Tambah
          </Button>
          <Button
            variant="outline"
            onClick={handleSeed}
            disabled={seeding}
            className="gap-1.5"
          >
            {seeding ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <DatabaseZap className="size-4" />
            )}
            Isi Data Contoh
          </Button>
        </div>
      </div>

      <div className="flex items-center justify-between px-1">
        <p className="text-sm text-muted-foreground">
          {filtered.length} produk aktif · nilai persediaan{" "}
          <span className="font-semibold text-foreground">
            {formatRupiah(totalValue)}
          </span>
        </p>
        <Button
          size="sm"
          variant="ghost"
          className="h-8 text-xs"
          onClick={() => setShowArchived((v) => !v)}
        >
          <Archive className="size-3.5" />
          {showArchived ? "Sembunyikan arsip" : "Tampilkan arsip"}
        </Button>
      </div>

      {products === undefined ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 rounded-2xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="rounded-2xl border-dashed border-border/70 card-soft">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <Boxes className="size-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              Katalog kosong. Tambah produk atau isi data contoh untuk
              memulai.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          {filtered.map((p) => (
            <Card key={p._id} className="rounded-2xl border-border/70 card-soft">
              <CardContent className="flex flex-wrap items-center gap-3 p-4">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Boxes className="size-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">
                    {p.name}
                    {p.color !== "-" && (
                      <span className="font-normal text-muted-foreground">
                        {" "}
                        · {p.color}
                      </span>
                    )}
                    {p.size !== "-" && (
                      <span className="font-normal text-muted-foreground">
                        {" "}
                        · {p.size}
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <span className="font-mono">{p.code}</span> · {p.stock}{" "}
                    {p.unit} · HPP rata-rata{" "}
                    {p.stock > 0 ? formatRupiah(Math.round(p.avgHpp)) : "—"}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Ubah produk"
                    className="size-8"
                    onClick={() => setEditFor(p)}
                  >
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Arsipkan produk"
                    className="size-8 text-muted-foreground"
                    onClick={async () => {
                      try {
                        await archiveProduct({ id: p._id });
                        toast.success("Produk diarsipkan.");
                      } catch {
                        toast.error("Gagal mengarsipkan produk.");
                      }
                    }}
                  >
                    <Archive className="size-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <ProductFormDialog open={addOpen} onClose={() => setAddOpen(false)} />
      {editFor && (
        <ProductFormDialog
          open
          existing={editFor}
          onClose={() => setEditFor(null)}
        />
      )}
      {/* Archived list hint */}
      {showArchived && (
        <p className="px-1 text-xs text-muted-foreground">
          Produk yang diarsipkan tidak muncul di daftar stok dan tidak bisa
          discan. Hubungi pengembang untuk mengaktifkannya kembali.
        </p>
      )}
    </div>
  );
}

/* ------------------------- Team manager ------------------------- */

function TeamManager() {
  const team = useQuery(api.warehouse.listTeam, {});
  const setUserRole = useMutation(api.warehouse.setUserRole);
  const { user } = useAuth();

  return (
    <div className="flex flex-col gap-4">
      <p className="px-1 text-sm text-muted-foreground">
        Pegawai bisa menginput stok dan memindai barang keluar. Atasan
        mendapat akses laporan dan area pengaturan ini.
      </p>
      {team === undefined ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-2xl" />
          ))}
        </div>
      ) : (
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="divide-y divide-border/60 p-0">
            {team.map((u) => (
              <div key={u._id} className="flex items-center gap-3 px-4 py-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                  <Users className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {u.name || u.email || "Pengguna tanpa nama"}
                    {u.isAnonymous && (
                      <span className="text-muted-foreground"> (tamu)</span>
                    )}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {u.email || "—"}
                  </p>
                </div>
                <div className="flex items-center gap-1 rounded-lg border border-border/70 p-0.5">
                  {(["staff", "supervisor"] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      disabled={u._id === user?._id}
                      className={
                        "rounded-md px-2.5 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 " +
                        (u.warehouseRole === r
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground")
                      }
                      onClick={async () => {
                        try {
                          await setUserRole({ userId: u._id, warehouseRole: r });
                          toast.success(
                            r === "supervisor"
                              ? "Peran diubah menjadi atasan."
                              : "Peran diubah menjadi pegawai.",
                          );
                        } catch {
                          toast.error("Gagal mengubah peran.");
                        }
                      }}
                    >
                      {r === "staff" ? "Pegawai" : "Atasan"}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/* --------------------- Product create/edit dialog --------------------- */

function ProductFormDialog({
  open,
  existing,
  onClose,
}: {
  open: boolean;
  existing?: ProductRow & { defaultCost?: number; sellingPrice?: number };
  onClose: () => void;
}) {
  const [code, setCode] = useState(existing?.code ?? "");
  const [name, setName] = useState(existing?.name ?? "");
  const [color, setColor] = useState(existing?.color ?? "");
  const [size, setSize] = useState(existing?.size ?? "");
  const [unit, setUnit] = useState(existing?.unit ?? "pcs");
  const [defaultCost, setDefaultCost] = useState(
    existing?.defaultCost ? String(existing.defaultCost) : "",
  );
  const [sellingPrice, setSellingPrice] = useState(
    existing?.sellingPrice ? String(existing.sellingPrice) : "",
  );
  const [saving, setSaving] = useState(false);

  const upsertProduct = useMutation(api.warehouse.upsertProduct);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await upsertProduct({
        id: existing?._id,
        code,
        name,
        color,
        size,
        unit,
        defaultCost: defaultCost ? Number(defaultCost) : undefined,
        sellingPrice: sellingPrice ? Number(sellingPrice) : undefined,
      });
      toast.success(
        existing ? "Perubahan produk tersimpan." : "Produk baru tersimpan.",
      );
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {existing ? "Ubah Produk" : "Tambah Produk"}
          </DialogTitle>
          <DialogDescription>
            Kode produk menjadi isi barcode/QR yang dipindai di menu Scan.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="a-code">Kode produk *</Label>
              <Input
                id="a-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="mis. AZN-001"
                required
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="a-name">Nama produk *</Label>
              <Input
                id="a-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="mis. Kemeja Flanel"
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="a-color">Warna</Label>
              <Input
                id="a-color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="Biru Navy"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="a-size">Size</Label>
              <Input
                id="a-size"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                placeholder="M"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="a-unit">Satuan</Label>
              <Input
                id="a-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="pcs"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="a-cost">HPP default (Rp/unit)</Label>
              <Input
                id="a-cost"
                type="number"
                inputMode="numeric"
                min={0}
                value={defaultCost}
                onChange={(e) => setDefaultCost(e.target.value)}
                placeholder="mis. 85000"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="a-price">Harga jual (Rp/unit)</Label>
              <Input
                id="a-price"
                type="number"
                inputMode="numeric"
                min={0}
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                placeholder="mis. 129000"
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            HPP default dipakai saat barang masuk (tetap bisa diubah per
            batch); harga jual untuk perhitungan margin.
          </p>
          <DialogFooter className="mt-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" disabled={saving} className="gap-2">
              {saving && <Loader2 className="size-4 animate-spin" />}
              Simpan
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
