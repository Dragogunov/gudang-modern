/**
 * Shell Dashboard R&D (revisi) — dipakai di luar AppShell, dengan
 * RequireAuth yang sama, tapi navigasi sub-grup sendiri. Halaman R&D
 * tidak lagi tampil di bottom-nav gudang (dilindungi persyaratan lampiran).
 */
import { useAuth } from "@/hooks/use-auth";
import { Logo } from "@/components/Logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  ChartColumnBig,
  FlaskConical,
  Gauge,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Settings,
} from "lucide-react";
import { useEffect } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { toast } from "sonner";

const nav = [
  { to: "/rnd", label: "Ringkasan", icon: LayoutDashboard, end: true },
  { to: "/rnd/pipeline", label: "Pipeline", icon: ChartColumnBig },
  { to: "/rnd/performa", label: "Performa", icon: Gauge },
  { to: "/rnd/erp", label: "ERP", icon: RefreshCw },
  { to: "/rnd/pengaturan", label: "Pengaturan", icon: Settings },
];

/**
 * Izin dari server (users.rndIzin):
 * - atasan (supervisor) → akses penuh
 * - "edit" → boleh input
 * - "lihat" → hanya lihat
 * - "tanpa"/undefined → tidak boleh masuk
 */
export function useRndAkses(): {
  izin: "tanpa" | "lihat" | "edit" | "penuh";
  bolehLihat: boolean;
  bolehEdit: boolean;
  atasan: boolean;
} {
  const { user } = useAuth();
  const atasan = user?.warehouseRole === "supervisor";
  const izin = atasan ? "penuh" : (user?.rndIzin ?? "tanpa");
  return {
    izin,
    bolehLihat: izin === "lihat" || izin === "edit" || atasan,
    bolehEdit: izin === "edit" || atasan,
    atasan,
  };
}

export default function RndShell() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { izin, atasan } = useRndAkses();

  // Pengguna tanpa izin R&D ditendang keluar dari area ini.
  useEffect(() => {
    if (user && izin === "tanpa") {
      toast.error("Anda tidak punya izin mengakses Dashboard R&D.");
      navigate("/dashboard"); // halaman gudang tidak berubah
    }
  }, [user, izin, navigate]);

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-sm text-muted-foreground">Memeriksa sesi…</p>
      </div>
    );
  }

  if (izin === "tanpa") return null;

  async function keluar() {
    await signOut();
    navigate("/");
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Header R&D — ikon conical flask menandai area ini */}
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/rnd" className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <FlaskConical className="size-5" />
            </div>
            <div className="leading-tight">
              <p className="text-sm font-bold tracking-tight">Dashboard R&D</p>
              <p className="hidden text-[11px] text-muted-foreground sm:block">
                Azane · Pipeline, Performa &amp; Sinkron Omzet
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <Link to="/dashboard">
              <Button variant="ghost" size="sm" className="gap-1.5 text-xs">
                <Logo className="size-4" /> Gudang
              </Button>
            </Link>
            <Badge variant="secondary" className="hidden sm:inline-flex">
              {atasan ? "Atasan" : izin === "edit" ? "Editor" : "Lihat"}
            </Badge>
            <Button variant="ghost" size="icon" aria-label="Keluar" onClick={() => void keluar()} className="text-muted-foreground">
              <LogOut className="size-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* Sub-navigasi R&D */}
      <nav className="border-b border-border/60 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-1 overflow-x-auto px-4 sm:px-6">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`
              }
            >
              <item.icon className="size-4" />
              {item.label}
            </NavLink>
          ))}
        </div>
      </nav>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-5 sm:px-6 sm:pt-6">
        <Outlet />
      </main>
    </div>
  );
}

/** Kartu kecil untuk tangkapan no-izin (mis. bagian parameter). */
export function ButuhAtasan({ pesan }: { pesan?: string }) {
  return (
    <Card className="rounded-2xl border-dashed card-soft">
      <CardContent className="p-4 text-center text-sm text-muted-foreground">
        {pesan ?? "Bagian ini hanya bisa diubah atasan."}
      </CardContent>
    </Card>
  );
}
