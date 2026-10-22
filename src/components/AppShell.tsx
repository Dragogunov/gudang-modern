import { api } from "@/convex/_generated/api";
import { useAuth } from "@/hooks/use-auth";
import { Logo } from "@/components/Logo";
import { LiveClock } from "@/components/LiveClock";
import ChatSidebar from "@/components/ChatSidebar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ChartColumnBig,
  CircleOff,
  FileBarChart2,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  Package,
  RotateCcw,
  ScanLine,
  Settings,
  UserCog,
} from "lucide-react";
import { useEffect } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { toast } from "sonner";

const nav = [
  { to: "/dashboard", label: "Beranda", short: "Beranda", icon: LayoutDashboard, end: true },
  { to: "/dashboard/scan", label: "Scan", short: "Scan", icon: ScanLine },
  { to: "/dashboard/stok", label: "Stok", short: "Stok", icon: Package },
  { to: "/dashboard/stocklist", label: "Stock List", short: "List", icon: Package },
  { to: "/dashboard/defect", label: "Defect", short: "Defect", icon: CircleOff },
  { to: "/dashboard/retur", label: "Retur", short: "Retur", icon: RotateCcw },
  { to: "/dashboard/laporan", label: "Laporan", short: "Laporan", icon: FileBarChart2 },
  { to: "/dashboard/analitik", label: "Analitik", short: "Analitik", icon: ChartColumnBig },
];
export default function AppShell() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  const warehouseRole = user?.warehouseRole ?? "staff";
  const roleLabel = warehouseRole === "supervisor" ? "Atasan" : "Pegawai";

  // Jika akun diblokir atasan, tendang keluar otomatis.
  useEffect(() => {
    if (user?.blocked) {
      toast.error("Akun Anda diblokir. Hubungi atasan.");
      void signOut().finally(() => navigate("/"));
    }
  }, [user?.blocked, signOut, navigate]);

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Chat antar karyawan — panel kiri yang bisa dibuka/tutup */}
      <ChatSidebar />

      {/* Top bar */}
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/dashboard" className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl bg-foreground text-background shadow-sm">
              <Logo className="size-6" />
            </div>
            <div className="leading-tight">
              <p className="text-sm font-bold tracking-tight">
                Azane Warehouse
              </p>
              <div className="flex items-center gap-2">
                <p className="hidden text-[11px] text-muted-foreground sm:block">
                  Stok &amp; HPP · Alur FIFO
                </p>
                <span className="sm:hidden">
                  <LiveClock variant="time" />
                </span>
              </div>
            </div>
          </Link>

          <div className="flex items-center gap-1">
            <div className="mr-1 hidden md:block">
              <LiveClock variant="full" />
            </div>
            {/* Shortcut Dashboard R&D — cukup login utama (revisi satu login). */}
            <Link to="/rnd" title="Buka Dashboard R&D">
              <Button
                variant="ghost"
                size="icon"
                aria-label="Dashboard R&D"
                className="text-muted-foreground"
              >
                <FlaskConical className="size-4" />
              </Button>
            </Link>
            <Link to="/dashboard/admin" aria-label="Pengaturan">
              <Button
                variant="ghost"
                size="icon"
                aria-label="Pengaturan"
                className="text-muted-foreground"
              >
                <Settings className="size-4" />
              </Button>
            </Link>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-2 px-2.5 text-sm font-medium"
                >
                  <Badge
                    variant="secondary"
                    className="bg-accent text-accent-foreground"
                  >
                    {roleLabel}
                  </Badge>
                  <UserCog className="size-4 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="truncate">
                  {user?.name || user?.email || "Pengguna"}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {/* Peran hanya bisa diubah atasan lewat Pengaturan → Tim
                    (dengan PIN) — tidak ada lagi ganti peran mandiri. */}
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                  Peran Anda: {roleLabel}
                  <span className="mt-0.5 block text-[11px]">
                    Perubahan peran oleh atasan (Pengaturan → Tim).
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate("/rnd")}>
                  <FlaskConical className="size-4" />
                  Dashboard R&amp;D
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleSignOut} variant="destructive">
                  <LogOut className="size-4" />
                  Keluar
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-28 pt-5 sm:px-6 sm:pb-24 sm:pt-8">
        <Outlet />
      </main>

      {/* Bottom nav (mobile) */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md sm:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-[repeat(9,minmax(0,1fr))]">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex min-w-0 flex-col items-center gap-0.5 py-2 text-[10px] font-medium leading-none transition-colors ${
                  isActive
                    ? "text-primary"
                    : "text-muted-foreground"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={
                      "flex size-8 items-center justify-center rounded-lg transition-colors " +
                      (isActive
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground")
                    }
                  >
                    <item.icon className="size-5" />
                  </span>
                  {item.short}
                </>
              )}
            </NavLink>
          ))}
          {/* Chat antar karyawan — buka panel kiri lewat event */}
          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(new CustomEvent("azane:toggle-chat"))
            }
            className="flex min-w-0 flex-col items-center gap-0.5 py-2 text-[10px] font-medium leading-none text-muted-foreground transition-colors hover:text-foreground"
          >
            <span className="flex size-8 items-center justify-center rounded-lg">
              <MessageCircle className="size-5" />
            </span>
            Chat
          </button>
        </div>
      </nav>

      {/* Floating nav (tablet/desktop) */}
      <div className="fixed bottom-6 left-1/2 z-40 hidden -translate-x-1/2 sm:block">
        <div className="flex items-center gap-1 rounded-2xl border border-border/70 bg-card/95 p-1.5 shadow-lg card-soft backdrop-blur-md">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                }`
              }
            >
              <item.icon className="size-4" />
              {item.label}
            </NavLink>
          ))}
        </div>
      </div>
    </div>
  );
}
