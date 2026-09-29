import { api } from "@/convex/_generated/api";
import { useAuth } from "@/hooks/use-auth";
import { Logo } from "@/components/Logo";
import { LiveClock } from "@/components/LiveClock";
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
import { cn } from "@/lib/utils";
import {
  CircleOff,
  ClipboardCheck,
  FileBarChart2,
  LayoutDashboard,
  LogOut,
  Package,
  RotateCcw,
  ScanLine,
  Settings,
  UserCog,
} from "lucide-react";
import { useState } from "react";
import { useMutation } from "convex/react";
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { toast } from "sonner";

const nav = [
  { to: "/dashboard", label: "Beranda", icon: LayoutDashboard, end: true },
  { to: "/dashboard/scan", label: "Scan", icon: ScanLine },
  { to: "/dashboard/stok", label: "Stok", icon: Package },
  { to: "/dashboard/defect", label: "Defect", icon: CircleOff },
  { to: "/dashboard/retur", label: "Retur", icon: RotateCcw },
  { to: "/dashboard/laporan", label: "Laporan", icon: FileBarChart2 },
];

export default function AppShell() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const setWarehouseRole = useMutation(api.users.setWarehouseRole);
  const [savingRole, setSavingRole] = useState(false);

  const warehouseRole = user?.warehouseRole ?? "staff";
  const roleLabel = warehouseRole === "supervisor" ? "Atasan" : "Pegawai";

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  const handleRoleChange = async (role: "staff" | "supervisor") => {
    if (role === warehouseRole) return;
    setSavingRole(true);
    try {
      await setWarehouseRole({ warehouseRole: role });
      toast.success(
        role === "supervisor"
          ? "Mode atasan aktif — laporan terbuka."
          : "Mode pegawai aktif.",
      );
    } catch {
      toast.error("Gagal mengubah peran. Coba lagi.");
    } finally {
      setSavingRole(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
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
                  disabled={savingRole}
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
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                  Pratinjau peran
                </DropdownMenuLabel>
                <DropdownMenuItem
                  onClick={() => handleRoleChange("staff")}
                  className={cn(
                    warehouseRole === "staff" && "bg-accent text-accent-foreground",
                  )}
                >
                  Pegawai Gudang
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => handleRoleChange("supervisor")}
                  className={cn(
                    warehouseRole === "supervisor" &&
                      "bg-accent text-accent-foreground",
                  )}
                >
                  Atasan (Laporan & Admin)
                </DropdownMenuItem>
                <DropdownMenuSeparator />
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
        <div className="mx-auto grid max-w-lg grid-cols-7">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  "flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors",
                  isActive ? "text-primary" : "text-muted-foreground",
                )
              }
            >
              {({ isActive }) => (
                <>
                  <item.icon className="size-5" />
                  {item.label}
                </>
              )}
            </NavLink>
          ))}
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
                cn(
                  "flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                )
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
