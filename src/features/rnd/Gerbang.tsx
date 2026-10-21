/**
 * GERBANG Dashboard R&D — layar "pintu kedua" (login terpisah).
 * Ditampilkan oleh RndShell bila atasan telah mengaktifkan Kode Masuk R&D
 * dan sesi user belum terbuka. Login gudang tetap berjalan — ini lapisan
 * keamanan tambahan khusus area R&D.
 */
import { api } from "@/convex/_generated/api";
import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LockKeyhole, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useMutation } from "convex/react";

export default function Gerbang() {
  const buka = useMutation((api as any).rnd.gerbang.bukaGerbang as any);
  const [kode, setKode] = useState("");
  const [jalan, setJalan] = useState(false);

  async function masuk() {
    setJalan(true);
    try {
      const hasil = (await buka({ kode })) as { kadaluarsa: number };
      toast.success(
        `Gerbang terbuka sampai ${new Date(hasil.kadaluarsa).toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Asia/Jakarta",
        })} WIB.`,
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal membuka gerbang.");
    } finally {
      setJalan(false);
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-background px-4 text-foreground">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(50%_40%_at_50%_0%,oklch(0.46_0.23_273/0.12),transparent_70%)]"
      />
      <div className="relative w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600 shadow-lg dark:text-amber-400">
            <LockKeyhole className="size-7" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight">
            Gerbang Dashboard R&amp;D
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Masukkan <span className="font-semibold text-foreground">Kode Masuk R&amp;D</span> —
            kunci area khusus yang terpisah dari login gudang. Kode diset
            atasan di Pengaturan R&amp;D.
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5 shadow-sm card-soft">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void masuk();
            }}
            className="flex flex-col gap-3"
          >
            <Input
              type="password"
              autoComplete="off"
              placeholder="Kode Masuk R&D"
              value={kode}
              onChange={(e) => setKode(e.target.value)}
              autoFocus
            />
            <Button type="submit" className="w-full gap-2" disabled={jalan || kode.length < 1}>
              {jalan ? "Memeriksa…" : "Buka Gerbang"}
            </Button>
          </form>
          <p className="mt-3 flex items-start gap-1.5 text-[11px] text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-primary" />
            Sesi bertahan 12 jam per perangkat. Salah 5× akan mengunci gerbang
            sementara 15 menit — setiap percobaan tercatat di log R&amp;D.
          </p>
        </div>

        <p className="mt-6 flex items-center justify-center gap-2 text-center text-xs text-muted-foreground">
          <Logo className="size-4" />
          Azane · satu akun tim, dua workspace
        </p>
      </div>
    </div>
  );
}
