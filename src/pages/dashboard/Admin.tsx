import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
import { ImageUpload } from "@/components/ImageUpload";
import { KategoriSelect } from "@/components/KategoriSelect";
import { formatRupiah, friendlyErrorMessage } from "@/lib/warehouse";
import { useAction, useMutation, useQuery } from "convex/react";
import {
  AlertTriangle,
  Archive,
  Ban,
  BadgeCheck,
  Boxes,
  Crown,
  DatabaseZap,
  Flame,
  Gauge,
  KeyRound,
  Loader2,
  PackagePlus,
  RotateCcw,
  Pencil,
  PlugZap,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Store,
  Trash2,
  Truck,
  UserRound,
  Users,
  X,
} from "lucide-react";
import type { AnalyticsParams } from "@/lib/analytics";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { toast } from "sonner";

type ProductRow = {
  _id: Id<"products">;
  code: string;
  name: string;
  color: string;
  size: string;
  unit: string;
  imageUrl?: string;
  stock: number;
  batchCount: number;
  avgHpp: number;
  stockValue: number;
};

export default function Admin() {
  const { user, isLoading } = useAuth();
  const isSupervisor = user?.warehouseRole === "supervisor";
  const [tab, setTab] = useState<
    "akun" | "tim" | "kanal" | "supplier" | "katalog" | "parameter"
  >(window.location.hash === "#param-analitik" ? "parameter" : "akun");

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-56 rounded-xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl">
          Pengaturan
          {isSupervisor && (
            <Badge className="bg-primary/10 text-primary hover:bg-primary/10">
              <Crown className="size-3" />
              Admin
            </Badge>
          )}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Kelola akun, akses tim, pilihan ekspedisi, supplier, dan katalog —
          semuanya dari satu tempat.
        </p>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList className="h-auto w-full flex-wrap justify-start sm:w-auto">
          <TabsTrigger value="akun" className="gap-1.5">
            <UserRound className="size-4" />
            Akun
          </TabsTrigger>
          <TabsTrigger value="tim" className="gap-1.5">
            <Users className="size-4" />
            Tim
          </TabsTrigger>
          <TabsTrigger value="kanal" className="gap-1.5">
            <Truck className="size-4" />
            Kanal &amp; Preferensi
          </TabsTrigger>
          <TabsTrigger value="supplier" className="gap-1.5">
            <Store className="size-4" />
            Supplier
          </TabsTrigger>
          {isSupervisor && (
            <TabsTrigger value="katalog" className="gap-1.5">
              <Boxes className="size-4" />
              Katalog
            </TabsTrigger>
          )}
          {isSupervisor && (
            <TabsTrigger value="parameter" className="gap-1.5" id="param-analitik">
              <Gauge className="size-4" />
              Parameter Analitik
            </TabsTrigger>
          )}
        </TabsList>
      </Tabs>

      {tab === "akun" && <AccountTab />}
      {tab === "tim" && <TeamTab />}
      {tab === "kanal" && <ChannelTab />}
      {tab === "supplier" && <SupplierTab />}
      {tab === "katalog" && isSupervisor && <CatalogManager />}
      {tab === "parameter" && isSupervisor && <AnalyticsParamsTab />}

      {isSupervisor && <FirestoreSection />}
    </div>
  );
}

/* ====================== Integrasi Firestore ====================== */

function FirestoreSection() {
  const ping = useAction(api.firestore.ping);
  const syncStock = useAction(api.firestore.syncStock);

  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [status, setStatus] = useState<{
    ok: boolean;
    projectId?: string;
    checkedAt?: string;
  } | null>(null);
  const [syncResult, setSyncResult] = useState<{
    synced: number;
    collection: string;
  } | null>(null);

  const handlePing = async () => {
    setTesting(true);
    setStatus(null);
    try {
      const res = await ping({});
      setStatus(res);
      if (res.ok) {
        toast.success("Koneksi Firestore berhasil.");
      } else {
        toast.error("Firestore merespons tidak valid.");
      }
    } catch (err) {
      setStatus({ ok: false });
      toast.error(
        err instanceof Error ? err.message : "Gagal terhubung ke Firestore.",
      );
    } finally {
      setTesting(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setSyncResult(null);
    try {
      const res = await syncStock({});
      setSyncResult(res);
      toast.success(
        `${res.synced} produk tersinkron ke koleksi "${res.collection}".`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal sinkron ke Firestore.",
      );
    } finally {
      setSyncing(false);
    }
  };

  return (
    <Card className="rounded-2xl border-border/70 card-soft">
      <CardContent className="p-4">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <Flame className="size-4 text-orange-500" />
          Integrasi Google Firestore
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Sinkronkan ringkasan stok per produk ke koleksi{" "}
          <span className="font-mono">warehouse_stock</span> di proyek
          Firebase Anda — cocok untuk dashboard lain atau integrasi lanjutan.
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handlePing}
            disabled={testing}
            className="gap-1.5"
          >
            {testing ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <PlugZap className="size-4" />
            )}
            Tes Koneksi
          </Button>
          <Button
            size="sm"
            onClick={handleSync}
            disabled={syncing}
            className="gap-1.5"
          >
            {syncing ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            Sinkronkan Stok
          </Button>
        </div>

        {status && (
          <p
            className={
              "mt-3 text-xs font-medium " +
              (status.ok
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-destructive")
            }
          >
            {status.ok
              ? `Terhubung ke proyek "${status.projectId}" · ${status.checkedAt}`
              : "Koneksi gagal — periksa kredensial di tab Keys."}
          </p>
        )}
        {syncResult && (
          <p className="mt-1 text-xs text-muted-foreground">
            Sinkron terakhir: {syncResult.synced} produk →{" "}
            <span className="font-mono">{syncResult.collection}</span>
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/* ============================== Akun ============================== */

function AccountTab() {
  const { user } = useAuth();
  const hasPin = useQuery(api.settings.hasPin, {});
  const updateProfile = useMutation(api.settings.updateProfile);
  const setPin = useMutation(api.settings.setPin);
  const clearPin = useMutation(api.settings.clearPin);
  const verifyPin = useMutation(api.settings.verifyPin);
  const setProfileImage = useMutation(api.users.setProfileImage);
  const clearProfileImage = useMutation(api.users.clearProfileImage);

  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [newPin2, setNewPin2] = useState("");
  const [savingPin, setSavingPin] = useState(false);

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      await updateProfile({ name, email: email || undefined });
      toast.success("Profil tersimpan.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePin = async () => {
    if (newPin.length < 4) {
      toast.error("PIN minimal 4 karakter.");
      return;
    }
    if (newPin !== newPin2) {
      toast.error("Konfirmasi PIN tidak sama.");
      return;
    }
    setSavingPin(true);
    try {
      if (hasPin) {
        const ok = await verifyPin({ pin: currentPin });
        if (!ok) {
          toast.error("PIN saat ini salah.");
          setSavingPin(false);
          return;
        }
      }
      await setPin({ pin: newPin });
      toast.success("PIN tersimpan.");
      setCurrentPin("");
      setNewPin("");
      setNewPin2("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan PIN.");
    } finally {
      setSavingPin(false);
    }
  };

  const handleClearPin = async () => {
    try {
      await clearPin({});
      toast.success("PIN dihapus.");
    } catch {
      toast.error("Gagal menghapus PIN.");
    }
  };

  const initials = (user?.name || user?.email || "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <div className="flex flex-col gap-4">
      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="p-4">
          <p className="text-sm font-semibold">Profil &amp; foto akun</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Nama ini tampil di riwayat transaksi sebagai petugas yang
            mencatat. Foto profil langsung tersimpan saat dipilih.
          </p>

          <div className="mt-4 flex items-center gap-4">
            <Avatar className="size-14 border border-border/70">
              {user?.image ? (
                <AvatarImage src={user.image} alt="Foto profil" />
              ) : null}
              <AvatarFallback className="bg-accent text-accent-foreground">
                {initials || <UserRound className="size-5" />}
              </AvatarFallback>
            </Avatar>
            <ImageUpload
              label="foto profil"
              initialUrl={user?.image}
              onUploaded={async (storageId) => {
                try {
                  await setProfileImage({ storageId });
                  toast.success("Foto profil diperbarui.");
                } catch (err) {
                  toast.error(
                    err instanceof Error
                      ? err.message
                      : "Gagal menyimpan foto profil.",
                  );
                }
              }}
              onCleared={async () => {
                try {
                  await clearProfileImage({});
                  toast.success("Foto profil dihapus.");
                } catch {
                  toast.error("Gagal menghapus foto profil.");
                }
              }}
            />
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="acc-name">Nama tampilan</Label>
              <Input
                id="acc-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="mis. Budi Santoso"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="acc-email">Email</Label>
              <Input
                id="acc-email"
                value={email}
                disabled
                className="opacity-70"
              />
            </div>
          </div>
          <Button
            className="mt-3 gap-2"
            onClick={handleSaveProfile}
            disabled={savingProfile || !name.trim()}
          >
            {savingProfile && <Loader2 className="size-4 animate-spin" />}
            Simpan Profil
          </Button>
        </CardContent>
      </Card>

      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <KeyRound className="size-4 text-primary" />
            Password / PIN konfirmasi
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Dipakai untuk mengonfirmasi aksi sensitif: mengubah peran anggota
            tim dan menyetujui penyesuaian stock opname. PIN disimpan sebagai
            hash dan tidak bisa dibaca siapa pun.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {hasPin && (
              <div className="grid gap-1.5">
                <Label htmlFor="pin-now">PIN saat ini</Label>
                <Input
                  id="pin-now"
                  type="password"
                  inputMode="numeric"
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value)}
                />
              </div>
            )}
            <div className="grid gap-1.5">
              <Label htmlFor="pin-new">PIN baru</Label>
              <Input
                id="pin-new"
                type="password"
                inputMode="numeric"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                placeholder="min. 4 karakter"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="pin-new2">Ulangi PIN baru</Label>
              <Input
                id="pin-new2"
                type="password"
                inputMode="numeric"
                value={newPin2}
                onChange={(e) => setNewPin2(e.target.value)}
              />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              className="gap-2"
              onClick={handleSavePin}
              disabled={savingPin || !newPin}
            >
              {savingPin && <Loader2 className="size-4 animate-spin" />}
              {hasPin ? "Ganti PIN" : "Simpan PIN"}
            </Button>
            {hasPin && (
              <Button variant="ghost" onClick={handleClearPin}>
                Hapus PIN
              </Button>
            )}
          </div>
          {!hasPin && (
            <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">
              Anda belum punya PIN. Atasan wajib punya PIN untuk bisa
              menyetujui perubahan peran dan stock opname.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* ============================== Tim ============================== */

function TeamTab() {
  const team = useQuery(api.warehouse.listTeam, {});
  const setUserRoleWithPin = useMutation(api.settings.setUserRoleWithPin);
  const blockUser = useMutation(api.users.blockUser);
  const unblockUser = useMutation(api.users.unblockUser);
  const deleteUser = useMutation(api.users.deleteUser);
  const { user } = useAuth();

  const [pinDialog, setPinDialog] = useState<{
    userId: Id<"users">;
    userName: string;
    role: "staff" | "supervisor";
  } | null>(null);
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);

  const [blockTarget, setBlockTarget] = useState<{
    userId: Id<"users">;
    userName: string;
    blocked: boolean;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    userId: Id<"users">;
    userName: string;
  } | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [acting, setActing] = useState(false);

  const handleRoleChange = async () => {
    if (!pinDialog) return;
    setSaving(true);
    try {
      await setUserRoleWithPin({
        userId: pinDialog.userId,
        warehouseRole: pinDialog.role,
        pin,
      });
      toast.success(
        pinDialog.role === "supervisor"
          ? `${pinDialog.userName} sekarang atasan.`
          : `${pinDialog.userName} sekarang pegawai.`,
      );
      setPinDialog(null);
      setPin("");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal mengubah peran.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBlock = async () => {
    if (!blockTarget) return;
    setActing(true);
    try {
      if (blockTarget.blocked) {
        await unblockUser({ userId: blockTarget.userId });
        toast.success(`${blockTarget.userName} bisa masuk kembali.`);
      } else {
        await blockUser({ userId: blockTarget.userId });
        toast.success(
          `${blockTarget.userName} diblokir — sesinya ditendang & tidak bisa masuk.`,
        );
      }
      setBlockTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setActing(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget || confirmText !== "HAPUS") return;
    setActing(true);
    try {
      await deleteUser({ userId: deleteTarget.userId });
      toast.success(
        `Akun ${deleteTarget.userName} dihapus permanen beserta akses loginnya.`,
      );
      setDeleteTarget(null);
      setConfirmText("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus.");
    } finally {
      setActing(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="px-1 text-sm text-muted-foreground">
        Akun baru otomatis berperan <b>pegawai</b>. Hanya atasan yang bisa
        mengubah peran (wajib PIN), memblokir, atau menghapus akun. Pegawai
        yang diblokir langsung ditendang dari aplikasi.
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
            {team.map((u) => {
              const isSelf = u._id === user?._id;
              const initials = (u.name || u.email || "?")
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w[0]?.toUpperCase() ?? "")
                .join("");
              return (
                <div key={u._id} className="flex items-center gap-3 px-4 py-3">
                  <Avatar className="size-9 border border-border/60">
                    {u.image ? (
                      <AvatarImage src={u.image} alt={u.name ?? "anggota"} />
                    ) : null}
                    <AvatarFallback className="bg-accent text-[11px] font-semibold text-accent-foreground">
                      {initials || <Users className="size-4" />}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-sm font-medium">
                      {u.name || u.email || "Pengguna tanpa nama"}
                      {isSelf && (
                        <span className="text-xs font-normal text-muted-foreground">
                          (Anda)
                        </span>
                      )}
                      {u.warehouseRole === "supervisor" && (
                        <Badge className="bg-amber-500/15 text-amber-700 hover:bg-amber-500/15 dark:text-amber-400">
                          <Crown className="size-2.5" />
                          Atasan
                        </Badge>
                      )}
                      {u.blocked && (
                        <Badge variant="destructive" className="gap-1">
                          <Ban className="size-2.5" />
                          Diblokir
                        </Badge>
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
                        disabled={isSelf}
                        className={
                          "rounded-md px-2.5 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 " +
                          (u.warehouseRole === r
                            ? "bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:text-foreground")
                        }
                        onClick={() =>
                          setPinDialog({
                            userId: u._id,
                            userName: u.name || u.email || "anggota ini",
                            role: r,
                          })
                        }
                      >
                        {r === "staff" ? "Pegawai" : "Atasan"}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-0.5">
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={u.blocked ? "Buka blokir" : "Blokir akun"}
                      title={u.blocked ? "Buka blokir" : "Blokir akun"}
                      disabled={isSelf}
                      className={
                        "size-8 " +
                        (u.blocked
                          ? "text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
                          : "text-muted-foreground hover:text-amber-600 dark:hover:text-amber-400")
                      }
                      onClick={() =>
                        setBlockTarget({
                          userId: u._id,
                          userName: u.name || u.email || "akun ini",
                          blocked: u.blocked,
                        })
                      }
                    >
                      {u.blocked ? (
                        <ShieldCheck className="size-4" />
                      ) : (
                        <Ban className="size-4" />
                      )}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Hapus akun"
                      title="Hapus akun permanen"
                      disabled={isSelf}
                      className="size-8 text-muted-foreground hover:text-destructive disabled:opacity-50"
                      onClick={() => {
                        setConfirmText("");
                        setDeleteTarget({
                          userId: u._id,
                          userName: u.name || u.email || "akun ini",
                        });
                      }}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Dialog konfirmasi PIN perubahan peran */}
      <Dialog
        open={pinDialog !== null}
        onOpenChange={(o) => !o && setPinDialog(null)}
      >
        <DialogContent className="rounded-2xl sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Konfirmasi dengan PIN</DialogTitle>
            <DialogDescription>
              Ubah peran {pinDialog?.userName} menjadi{" "}
              {pinDialog?.role === "supervisor" ? "atasan" : "pegawai"}?
              Masukkan PIN atasan untuk melanjutkan.
            </DialogDescription>
          </DialogHeader>
          <Input
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="PIN atasan"
            autoFocus
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPinDialog(null)}>
              Batal
            </Button>
            <Button
              onClick={handleRoleChange}
              disabled={saving || !pin}
              className="gap-2"
            >
              {saving && <Loader2 className="size-4 animate-spin" />}
              Konfirmasi
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog blokir / buka blokir */}
      <AlertDialog
        open={blockTarget !== null}
        onOpenChange={(o) => !o && setBlockTarget(null)}
      >
        <AlertDialogContent className="rounded-2xl sm:max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              {blockTarget?.blocked ? (
                <>
                  <ShieldCheck className="size-4 text-emerald-600" />
                  Buka Blokir Akun?
                </>
              ) : (
                <>
                  <Ban className="size-4 text-amber-600" />
                  Blokir Akun Ini?
                </>
              )}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {blockTarget?.blocked
                ? `${blockTarget.userName} akan bisa masuk kembali dengan email & kata sandinya.`
                : `${blockTarget?.userName} akan langsung ditendang dari aplikasi dan tidak bisa masuk sampai blokirnya dibuka. Riwayat transaksinya tetap ada.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={acting}>Batal</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleToggleBlock();
              }}
              disabled={acting}
              className={
                blockTarget?.blocked
                  ? ""
                  : "bg-amber-600 text-white hover:bg-amber-700"
              }
            >
              {acting && <Loader2 className="size-4 animate-spin" />}
              {blockTarget?.blocked ? "Buka Blokir" : "Blokir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Dialog hapus akun (ketik HAPUS) */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(o) => {
          if (!o) {
            setDeleteTarget(null);
            setConfirmText("");
          }
        }}
      >
        <AlertDialogContent className="rounded-2xl sm:max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="size-4" />
              Hapus Akun Permanen?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Akun <b>{deleteTarget?.userName}</b> akan dihapus: ia tidak bisa
              masuk lagi dan emailnya tidak bisa dipakai daftar ulang. Riwayat
              transaksinya tetap tersimpan (tanpa nama petugas). Tindakan ini
              tidak bisa dibatalkan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="del-user-confirm">
              Ketik <span className="font-mono font-semibold">HAPUS</span>{" "}
              untuk konfirmasi
            </Label>
            <Input
              id="del-user-confirm"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="HAPUS"
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={acting}>Batal</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleDeleteUser();
              }}
              disabled={acting || confirmText !== "HAPUS"}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {acting && <Loader2 className="size-4 animate-spin" />}
              Hapus Permanen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* ========================= Kanal & Ekspedisi ========================= */

function ChannelTab() {
  const settings = useQuery(api.settings.getAppSettings, {});
  const saveChannelOptions = useMutation(api.settings.saveChannelOptions);

  const [platforms, setPlatforms] = useState<string[] | null>(null);
  const [expeditions, setExpeditions] = useState<string[] | null>(null);
  const [newPlatform, setNewPlatform] = useState("");
  const [newExpedition, setNewExpedition] = useState("");
  const [threshold, setThreshold] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const p = platforms ?? settings?.platforms ?? [];
  const e = expeditions ?? settings?.expeditions ?? [];
  const th =
    threshold !== null ? threshold : String(settings?.lowStockThreshold ?? 5);

  /**
   * Simpan langsung setiap perubahan (tambah/hapus chip, ubah batas stok).
   * Hanya field yang berubah yang dikirim — backend mempertahankan nilai
   * lain, sehingga perubahan tidak pernah hilang lagi setelah refresh.
   */
  const commit = async (
    patch:
      | { platforms: string[] }
      | { expeditions: string[] }
      | { lowStockThreshold: number },
  ) => {
    setSaving(true);
    try {
      await saveChannelOptions(patch);
      return true;
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyimpan preferensi.",
      );
      return false;
    } finally {
      setSaving(false);
    }
  };

  const addPlatform = async () => {
    const v = newPlatform.trim();
    if (!v || p.includes(v)) return;
    const next = [...p, v];
    setPlatforms(next);
    setNewPlatform("");
    if (await commit({ platforms: next })) {
      toast.success(`Platform "${v}" tersimpan.`);
    }
  };

  const removePlatform = async (item: string) => {
    const next = p.filter((x) => x !== item);
    setPlatforms(next);
    if (await commit({ platforms: next })) {
      toast.success(`Platform "${item}" dihapus.`);
    }
  };

  const addExpedition = async () => {
    const v = newExpedition.trim();
    if (!v || e.includes(v)) return;
    const next = [...e, v];
    setExpeditions(next);
    setNewExpedition("");
    if (await commit({ expeditions: next })) {
      toast.success(`Ekspedisi "${v}" tersimpan.`);
    }
  };

  const removeExpedition = async (item: string) => {
    const next = e.filter((x) => x !== item);
    setExpeditions(next);
    if (await commit({ expeditions: next })) {
      toast.success(`Ekspedisi "${item}" dihapus.`);
    }
  };

  const commitThreshold = async () => {
    const n = parseInt(th, 10);
    if (!Number.isFinite(n) || n < 0) return;
    if (n === (settings?.lowStockThreshold ?? 5)) return;
    if (await commit({ lowStockThreshold: n })) {
      toast.success("Batas minimum stok tersimpan.");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
        Daftar ini menjadi pilihan chip saat mencatat barang keluar via scan
        maupun manual.
        {saving && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
            <Loader2 className="size-3 animate-spin" />
            menyimpan…
          </span>
        )}
      </p>

      <ChipListEditor
        title="Platform / kanal penjualan"
        icon={<Store className="size-4 text-primary" />}
        items={p}
        onAdd={() => void addPlatform()}
        onRemove={(item) => void removePlatform(item)}
        newValue={newPlatform}
        onNewValue={setNewPlatform}
        placeholder="mis. Lazada"
      />
      <ChipListEditor
        title="Ekspedisi"
        icon={<Truck className="size-4 text-primary" />}
        items={e}
        onAdd={() => void addExpedition()}
        onRemove={(item) => void removeExpedition(item)}
        newValue={newExpedition}
        onNewValue={setNewExpedition}
        placeholder="mis. Ninja Van"
      />

      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <AlertTriangle className="size-4 text-amber-500" />
            Batas minimum stok (Low Stock Alert)
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Varian dengan stok ≤ angka ini muncul di peringatan stok menipis
            di Beranda dan Laporan. Tersimpan otomatis setelah angka diubah.
          </p>
          <div className="mt-3 flex items-center gap-2">
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              value={th}
              onChange={(e) => setThreshold(e.target.value)}
              onBlur={() => void commitThreshold()}
              className="w-28"
            />
            <span className="text-sm text-muted-foreground">unit</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function ChipListEditor({
  title,
  icon,
  items,
  onAdd,
  onRemove,
  newValue,
  onNewValue,
  placeholder,
}: {
  title: string;
  icon: React.ReactNode;
  items: string[];
  onAdd: () => void;
  onRemove: (item: string) => void;
  newValue: string;
  onNewValue: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <Card className="rounded-2xl border-border/70 card-soft">
      <CardContent className="p-4">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          {icon}
          {title}
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {items.map((item) => (
            <span
              key={item}
              className="inline-flex items-center gap-1 rounded-full border border-border bg-accent px-3 py-1 text-xs font-medium text-accent-foreground"
            >
              {item}
              <button
                type="button"
                aria-label={`Hapus ${item}`}
                onClick={() => onRemove(item)}
                className="text-muted-foreground hover:text-destructive"
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
          {items.length === 0 && (
            <span className="text-sm text-muted-foreground">Kosong.</span>
          )}
        </div>
        <div className="mt-3 flex gap-2">
          <Input
            value={newValue}
            onChange={(e) => onNewValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onAdd();
              }
            }}
            placeholder={placeholder ?? "Tambah baru…"}
          />
          <Button variant="outline" onClick={onAdd} className="gap-1.5">
            <Plus className="size-4" />
            Tambah
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/* ============================ Supplier ============================ */

function SupplierTab() {
  const suppliers = useQuery(api.settings.listSuppliers, {});
  const upsertSupplier = useMutation(api.settings.upsertSupplier);
  const archiveSupplier = useMutation(api.settings.archiveSupplier);

  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<Id<"suppliers"> | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const openNew = () => {
    setEditId(null);
    setName("");
    setPhone("");
    setNote("");
    setOpen(true);
  };

  const openEdit = (s: {
    _id: Id<"suppliers">;
    name: string;
    phone?: string;
    note?: string;
  }) => {
    setEditId(s._id);
    setName(s.name);
    setPhone(s.phone ?? "");
    setNote(s.note ?? "");
    setOpen(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await upsertSupplier({
        id: editId ?? undefined,
        name,
        phone: phone || undefined,
        note: note || undefined,
      });
      toast.success(
        editId ? "Supplier diperbarui." : "Supplier ditambahkan.",
      );
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          Supplier bisa dipilih saat mencatat barang masuk.
        </p>
        <Button onClick={openNew} className="gap-1.5">
          <Plus className="size-4" />
          Tambah Supplier
        </Button>
      </div>

      {suppliers === undefined ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-2xl" />
          ))}
        </div>
      ) : suppliers.length === 0 ? (
        <Card className="rounded-2xl border-dashed border-border/70 card-soft">
          <CardContent className="p-10 text-center text-sm text-muted-foreground">
            Belum ada supplier.
          </CardContent>
        </Card>
      ) : (
        <Card className="rounded-2xl border-border/70 card-soft">
          <CardContent className="divide-y divide-border/60 p-0">
            {suppliers.map((s) => (
              <div key={s._id} className="flex items-center gap-3 px-4 py-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                  <Store className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{s.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {[s.phone, s.note].filter(Boolean).join(" · ") || "—"}
                  </p>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Ubah supplier"
                  className="size-8"
                  onClick={() => openEdit(s)}
                >
                  <Pencil className="size-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Arsipkan supplier"
                  className="size-8 text-muted-foreground"
                  onClick={async () => {
                    try {
                      await archiveSupplier({ id: s._id });
                      toast.success("Supplier diarsipkan.");
                    } catch {
                      toast.error("Gagal mengarsipkan.");
                    }
                  }}
                >
                  <Archive className="size-3.5" />
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Dialog open={open} onOpenChange={(o) => !o && setOpen(false)}>
        <DialogContent className="rounded-2xl sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {editId ? "Ubah Supplier" : "Tambah Supplier"}
            </DialogTitle>
            <DialogDescription>
              Nama supplier akan muncul di dropdown barang masuk.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="sup-name">Nama supplier *</Label>
              <Input
                id="sup-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="mis. CV Sumber Tekstil"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sup-phone">Kontak (opsional)</Label>
              <Input
                id="sup-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="mis. 0812-3456-7890"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sup-note">Catatan (opsional)</Label>
              <Input
                id="sup-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="mis. termin 30 hari"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button
              onClick={handleSave}
              disabled={saving || !name.trim()}
              className="gap-2"
            >
              {saving && <Loader2 className="size-4 animate-spin" />}
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ====================== Katalog (supervisor) ====================== */

function CatalogManager() {
  const [search, setSearch] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);

  const products = useQuery(api.warehouse.listProducts, {});
  const archivedProducts = useQuery(api.warehouse.listArchivedProducts, {});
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
      <KategoriSection />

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
            <Card
              key={p._id}
              className="rounded-2xl border-border/70 card-soft"
            >
              <CardContent className="flex flex-wrap items-center gap-3 p-4">
                {p.imageUrl ? (
                  <img
                    src={p.imageUrl}
                    alt={p.name}
                    className="size-14 shrink-0 rounded-xl object-cover"
                  />
                ) : (
                  <div className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Boxes className="size-6" />
                  </div>
                )}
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
                    aria-label="Arsipkan produk"
                    className="size-8 text-muted-foreground"
                    onClick={async () => {
                      try {
                        await archiveProduct({ id: p._id });
                        toast.success(
                          "Produk diarsipkan — tersembunyi dari katalog & stok. Bisa diaktifkan ulang di bagian Diarsipkan di bawah.",
                        );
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

      {/* Produk diarsipkan: tersembunyi dari katalog & stok, bisa diaktifkan ulang */}
      {archivedProducts !== undefined && archivedProducts.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
            <Archive className="size-4" />
            Diarsipkan ({archivedProducts.length})
            <span className="font-normal normal-case tracking-normal">
              — tersembunyi dari katalog & stok aktif
            </span>
          </h2>
          <Card className="rounded-2xl border-border/70 card-soft">
            <CardContent className="divide-y divide-border/60 p-0">
              {archivedProducts.map((p) => (
                <div key={p._id} className="flex items-center gap-3 px-4 py-3">
                  <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <Boxes className="size-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {p.name}
                      {p.color !== "-" && ` · ${p.color}`}
                      {p.size !== "-" && ` · ${p.size}`}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-mono">{p.code}</span> · stok
                      diarsipkan: {p.stock} {p.unit} · nilai{" "}
                      {formatRupiah(Math.round(p.stockValue))}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5 text-xs"
                    onClick={async () => {
                      try {
                        await restoreProduct({ id: p._id as never });
                        toast.success(
                          `"${p.name}" diaktifkan kembali — kembali tampil di katalog & stok.`,
                        );
                      } catch {
                        toast.error("Gagal mengaktifkan produk.");
                      }
                    }}
                  >
                    <RotateCcw className="size-3.5" />
                    Aktifkan
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      <ProductFormDialog open={addOpen} onClose={() => setAddOpen(false)} />
    </div>
  );
}

/* --------------------- Kategori Produk (Settings) --------------------- */

/**
 * Kelola daftar kategori produk: tambah, ubah nama (produk yang memakainya
 * ikut diperbarui), dan hapus dari daftar dropdown.
 */
function KategoriSection() {
  const kategori = useQuery(api.warehouse.listProductCategories, {});
  const tambah = useMutation(api.warehouse.tambahProductCategory);
  const ubah = useMutation(api.warehouse.ubahProductCategory);
  const hapus = useMutation(api.warehouse.hapusProductCategory);

  const [baru, setBaru] = useState("");
  const [menyimpan, setMenyimpan] = useState(false);
  const [editKey, setEditKey] = useState<string | null>(null); // rowId ?? name
  const [editNilai, setEditNilai] = useState("");

  async function simpanBaru() {
    if (!baru.trim()) return;
    setMenyimpan(true);
    try {
      await tambah({ name: baru });
      toast.success(`Kategori "${baru.trim()}" ditambahkan.`);
      setBaru("");
    } catch (err) {
      toast.error(friendlyErrorMessage(err, "Gagal menambah kategori."));
    } finally {
      setMenyimpan(false);
    }
  }

  async function simpanEdit(k: string) {
    const c = (kategori ?? []).find((x) => (x.rowId ?? x.name) === k);
    if (!c || !editNilai.trim()) return;
    setMenyimpan(true);
    try {
      await ubah({
        id: (c as any).rowId as any,
        lama: c.rowId ? undefined : c.name,
        baru: editNilai,
      });
      toast.success("Nama kategori diperbarui (produk ikut disesuaikan).");
      setEditKey(null);
    } catch (err) {
      toast.error(friendlyErrorMessage(err, "Gagal memperbarui kategori."));
    } finally {
      setMenyimpan(false);
    }
  }

  async function hapusItem(c: { rowId?: Id<"productCategories">; name: string }) {
    if (!c.rowId) return;
    if (
      !confirm(
        `Hapus kategori "${c.name}" dari daftar? Produk yang memakainya tidak diubah — hanya hilang dari pilihan dropdown.`,
      )
    )
      return;
    try {
      await hapus({ id: c.rowId });
      toast.success(`Kategori "${c.name}" dihapus dari daftar.`);
    } catch (err) {
      toast.error(friendlyErrorMessage(err, "Gagal menghapus kategori."));
    }
  }

  return (
    <Card className="rounded-2xl border-border/70 card-soft">
      <CardContent className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Boxes className="size-4 text-primary" />
              Kategori Produk
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Daftar yang muncul di dropdown kategori (form produk, Stock List
              & laporan WhatsApp). Ubah nama = produk yang memakainya ikut
              berubah.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Input
              value={baru}
              onChange={(e) => setBaru(e.target.value)}
              placeholder="Kategori baru, mis. Dress"
              className="h-9 w-52"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void simpanBaru();
                }
              }}
            />
            <Button
              size="sm"
              onClick={() => void simpanBaru()}
              disabled={menyimpan || !baru.trim()}
              className="gap-1.5"
            >
              {menyimpan ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              Tambah
            </Button>
          </div>
        </div>

        <div className="mt-3 divide-y divide-border/60">
          {kategori === undefined ? (
            <Skeleton className="h-16 rounded-xl" />
          ) : kategori.length === 0 ? (
            <p className="py-3 text-xs text-muted-foreground">
              Belum ada kategori. Tambahkan di atas — mis. "Dress" atau
              "Khimar" — lalu pilih lewat dropdown di form produk.
            </p>
          ) : (
            kategori.map((c) => {
              const key = (c as any).rowId ?? c.name;
              const sedangEdit = editKey === key;
              return (
                <div key={key} className="flex items-center gap-2 py-2">
                  {sedangEdit ? (
                    <>
                      <Input
                        value={editNilai}
                        onChange={(e) => setEditNilai(e.target.value)}
                        className="h-8 w-56"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void simpanEdit(key);
                          if (e.key === "Escape") setEditKey(null);
                        }}
                      />
                      <Button
                        size="sm"
                        onClick={() => void simpanEdit(key)}
                        disabled={menyimpan || !editNilai.trim()}
                      >
                        Simpan
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditKey(null)}
                      >
                        Batal
                      </Button>
                    </>
                  ) : (
                    <>
                      <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                        {c.name}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        dipakai {c.kepakai} produk
                      </span>
                      <span className="ml-auto flex items-center gap-0.5">
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Ubah nama kategori"
                          className="text-muted-foreground"
                          onClick={() => {
                            setEditKey(key);
                            setEditNilai(c.name);
                          }}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Hapus kategori"
                          className="text-muted-foreground"
                          title={
                            c.rowId
                              ? "Hapus dari daftar dropdown"
                              : "Kategori ini warna produk — ubah nama lewat produk, atau tambahkan lalu hapus"
                          }
                          disabled={!(c as any).rowId}
                          onClick={() => void hapusItem(c)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </span>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </CardContent>
    </Card>
  );
}

/* --------------------- Product create dialog --------------------- */

function ProductFormDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [color, setColor] = useState("");
  const [size, setSize] = useState("");
  const [unit, setUnit] = useState("pcs");
  const [category, setCategory] = useState("");
  const [defaultCost, setDefaultCost] = useState("");
  const [sellingPrice, setSellingPrice] = useState("");
  const [pendingStorageId, setPendingStorageId] =
    useState<Id<"_storage"> | null>(null);
  const [saving, setSaving] = useState(false);

  const upsertProduct = useMutation(api.warehouse.upsertProduct);
  const setProductImage = useMutation(api.warehouse.setProductImage);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await upsertProduct({
        code,
        name,
        color,
        size,
        unit,
        category: category.trim() || undefined,
        defaultCost: defaultCost ? Number(defaultCost) : undefined,
        sellingPrice: sellingPrice ? Number(sellingPrice) : undefined,
      });
      if (pendingStorageId) {
        await setProductImage({
          id: res.id,
          storageId: pendingStorageId,
        });
      }
      toast.success("Produk baru tersimpan.");
      onClose();
    } catch (err) {
      toast.error(friendlyErrorMessage(err, "Gagal menyimpan."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Tambah Produk</DialogTitle>
          <DialogDescription>
            Kode produk menjadi isi barcode/QR yang dipindai di menu Scan.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid gap-1.5">
            <Label>Foto produk (opsional)</Label>
            <ImageUpload
              label="foto produk"
              onUploaded={(storageId) => setPendingStorageId(storageId)}
              onCleared={() => setPendingStorageId(null)}
            />
          </div>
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
          <div className="grid gap-1.5">
            <Label htmlFor="a-category">Kategori (dipakai Stock List & laporan WA)</Label>
            <KategoriSelect value={category} onChange={setCategory} />
            <p className="text-[10px] text-muted-foreground">
              Daftar kategori dikelola lewat Pengaturan → Katalog.
            </p>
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

/* ===================== Parameter Analitik ===================== */

const PARAM_FIELDS: Array<{
  key: keyof AnalyticsParams;
  label: string;
  hint: string;
  suffix: string;
  min: number;
}> = [
  {
    key: "periodeAnalisis",
    label: "Periode analisis",
    hint: "Jumlah hari jendela perhitungan rata-rata & tren",
    suffix: "hari",
    min: 7,
  },
  {
    key: "ambangSlowMoving",
    label: "Ambang slow moving",
    hint: "Tanpa keluar selama harga ini dikata slow",
    suffix: "hari",
    min: 1,
  },
  {
    key: "ambangDeadStock",
    label: "Ambang dead stock",
    hint: "Tanpa keluar ≥ nilai ini dianggap dead stock",
    suffix: "hari",
    min: 1,
  },
  {
    key: "safetyDays",
    label: "Safety stock fallback",
    hint: "Daya sampai stok tambahan bila data kurang",
    suffix: "hari",
    min: 0,
  },
  {
    key: "ambangOverstockDays",
    label: "Ambang overstock",
    hint: "Days of stock melebihi nilai ini → notifikasi",
    suffix: "hari",
    min: 7,
  },
  {
    key: "biayaSimpanPct",
    label: "Biaya penyimpanan",
    hint: "% biaya simpan per tahun dari nilai persediaan",
    suffix: "% / tahun",
    min: 0,
  },
  {
    key: "biayaOrder",
    label: "Biaya order",
    hint: "Biaya sekali pesan ke supplier (EOQ)",
    suffix: "Rp",
    min: 0,
  },
  {
    key: "leadTimeDays",
    label: "Lead time rata-rata",
    hint: "Jeda tanpe supplier sampai barang masuk",
    suffix: "hari",
    min: 0,
  },
  {
    key: "leadTimeMaxDays",
    label: "Lead time maksimum",
    hint: "Dipakai rumus safety stock (keluar puncak × lead time max)",
    suffix: "hari",
    min: 0,
  },
  {
    key: "reviewPeriodDays",
    label: "Periode review",
    hint: "Seberapa sering data di OTton review",
    suffix: "hari",
    min: 0,
  },
  {
    key: "slaJam",
    label: "SLA pemrosesan",
    hint: "Batas jam scan sejak tanggal order",
    suffix: "jam",
    min: 1,
  },
  {
    key: "opnameRepeatCount",
    label: "Opname terakhir (selisih berulang)",
    hint: "Berapa opname terakhir dipakai menandai SKU yang selisihnya berulang",
    suffix: "opname",
    min: 1,
  },
];

function AnalyticsParamsTab() {
  const paramsQ = useQuery(api.settings.getAnalyticsParams, {});
  const save = useMutation(api.settings.saveAnalyticsParams);
  const [form, setForm] = useState<AnalyticsParams | null>(null);
  const [pin, setPin] = useState("");
  const [pinOpen, setPinOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form mengikuti data terbaru sampai pengguna mulai mengedit.
  useEffect(() => {
    if (paramsQ && form === null) setForm(paramsQ);
  }, [paramsQ, form]);

  if (paramsQ === undefined || form === null) {
    return <Skeleton className="h-64 w-full rounded-2xl" />;
  }

  const dirty = JSON.stringify(form) !== JSON.stringify(paramsQ);

  const handleSave = async () => {
    setSaving(true);
    try {
      await save({ params: form, pin });
      toast.success("Parameter analitik tersimpan.");
      setPinOpen(false);
      setPin("");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyimpan parameter.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Parameter ini dipakai semua tab halaman Analitik (threshold dead stock,
        safety stock, lead time, biaya simpan untuk EOQ & GMROI, dll).
      </p>
      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="grid gap-4 p-4 sm:grid-cols-2">
          {PARAM_FIELDS.map((f) => (
            <div key={f.key} className="flex flex-col gap-1">
              <Label htmlFor={`ap-${f.key}`} className="text-xs font-semibold">
                {f.label}
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id={`ap-${f.key}`}
                  type="number"
                  inputMode="numeric"
                  min={f.min}
                  className="w-28"
                  value={String(form[f.key] ?? f.min)}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      [f.key]: Math.max(f.min, Number(e.target.value) || 0),
                    })
                  }
                />
                <span className="text-xs text-muted-foreground">{f.suffix}</span>
              </div>
              <p className="text-[11px] text-muted-foreground">{f.hint}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="flex items-center gap-2">
        <Button
          disabled={!dirty}
          onClick={() => setPinOpen(true)}
          className="gap-2"
        >
          <BadgeCheck className="size-4" />
          Simpan Parameter
        </Button>
        <Button
          variant="ghost"
          disabled={!dirty}
          onClick={() => setForm(paramsQ)}
        >
          Batal
        </Button>
        {dirty && <span className="text-xs text-amber-600">Belum disimpan</span>}
      </div>

      <Dialog open={pinOpen} onOpenChange={setPinOpen}>
        <DialogContent className="max-w-xs">
          <DialogHeader>
            <DialogTitle>Konfirmasi dengan PIN</DialogTitle>
          </DialogHeader>
          <Input
            type="password"
            inputMode="numeric"
            placeholder="PIN atasan"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPinOpen(false)}>
              Batal
            </Button>
            <Button onClick={handleSave} disabled={saving || pin.length < 4}>
              {saving ? "Menyimpan…" : "Simpan"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
