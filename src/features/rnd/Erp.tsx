/**
 * ERP (Fase 2) — pusat koneksi data eksternal R&D.
 * - Status & riwayat sinkron terakhir (rnd_erpSyncLog).
 * - Tombol "Sinkron sekarang" (atasan) menarik baris penjualan dari:
 *   jalur A — link spreadsheet Google (CSV publik), atau jalur B —
 *   Web app Apps Script bertoken (env ERP_URL + ERP_TOKEN di tab Keys).
 * - Rekonsiliasi qty ERP vs qty keluar gudang (penjualan normal) per series.
 */
import { api } from "@/convex/_generated/api";
import { useRndAkses } from "./RndShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CheckCircle2,
  Cloud,
  Database,
  Download,
  KeyRound,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { useMutation, useQuery } from "convex/react";

const DAY = 24 * 60 * 60 * 1000;
const PRESET_HARI = [7, 14, 30, 90];

function tanggalIndo(ms: number | undefined | null): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}
function rupiah(n: number): string {
  return "Rp " + Math.round(n).toLocaleString("id-ID");
}

export default function Erp() {
  const { atasan } = useRndAkses();
  // statusSinkron & rekonsiliasi terdapat di modul erpData (bukan erp).
  const status = useQuery((api as any).rnd.erpData.statusSinkron, {}) as any;
  const statusPengaturan = useQuery((api as any).rnd.pengaturan.getPengaturan, {}) as any;

  const [hari, setHari] = useState(30);
  const periode = useMemo(() => ({ start: Date.now() - hari * DAY, end: Date.now() }), [hari]);
  const rekonsiliasi = useQuery(
    (api as any).rnd.erpData.rekonsiliasi,
    periode as any,
  ) as any;

  const sinkron = useMutation((api as any).rnd.erp.sinkronSekarang);
  const [jalan, setJalan] = useState(false);

  /* ---- Koneksi Spreadsheet (revisi: diisi lewat UI, bukan tab Keys) ---- */
  const koneksi = useQuery((api as any).rnd.pengaturan.statusErpKoneksi, {}) as
    | { terpasang: boolean; url?: string; tokenAda: boolean }
    | undefined;
  const simpanKoneksi = useMutation((api as any).rnd.pengaturan.simpanErpKoneksi);
  const hapusKoneksi = useMutation((api as any).rnd.pengaturan.hapusErpKoneksi);
  const [fkUrl, setFkUrl] = useState<string>("");
  const [fkToken, setFkToken] = useState<string>("");
  const [simpanKonesi, setSimpanKonesi] = useState(false);

  async function tulisKoneksi() {
    setSimpanKonesi(true);
    try {
      await simpanKoneksi({
        url: fkUrl,
        // Token kosong = pertahankan token yang sudah tersimpan.
        token: fkToken.trim() ? fkToken : undefined,
      });
      toast.success("Koneksi tersimpan — siap disinkronkan.");
      setFkToken(""); // token tidak dijaga di state setelah tersimpan
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menyimpan koneksi.");
    } finally {
      setSimpanKonesi(false);
    }
  }

  async function bersihkanKoneksi() {
    try {
      await hapusKoneksi({});
      toast.success("Koneksi di database dihapus (fallback tab Keys berlaku lagi).");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal menghapus koneksi.");
    }
  }

  useEffect(() => {
    // Status "jalan" dari cron/pradrain sebelumnya; jika sudah lama tak
    // berubah, tidak dipaksa — tampil sebagai info.
    void status?.log?.status;
  }, [status]);

  const log = status?.log;

  async function jalankanSinkron() {
    setJalan(true);
    toast.info("Sinkron dijalankan…");
    try {
      const hasil = await sinkron({});
      toast.success(
        `Sinkron selesai: ${hasil.jumlahBaris} baris, ${hasil.tanggalAgregat} tanggal direkap ulang.`,
      );
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Gagal sinkron — lihat log.",
      );
    } finally {
      setJalan(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Sinkron Omzet ERP
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Hanya omzet (qty + total penjualan) yang disinkronkan dari ERP Google
          Sheets — stok, HPP, dan retur tetap berasal dari gudang.
        </p>
      </div>

      {/* Kartu koneksi spreadsheet — diisi atasan, langsung dari aplikasi */}
      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <KeyRound className="size-4 text-primary" />
                Koneksi Spreadsheet ERP
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Sumber omzet di halaman ini: spreadsheet penjualan (Google
                Sheets). Konversi — cukup tempel link spreadsheet yang
                di-share "Anyone with the link"; tanpa Apps Script, tanpa token.
                (Jalur Apps Script bertoken tetap didukung.)
              </p>
            </div>
            {koneksi?.terpasang ? (
              <Badge className="bg-emerald-600/15 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="mr-1 size-3" /> Terpasang
              </Badge>
            ) : (
              <Badge variant="outline" className="text-muted-foreground">
                Belum terpasang di sini
              </Badge>
            )}
          </div>

          {koneksi?.terpasang && koneksi.url && (
            <p className="mt-2 truncate rounded-lg bg-muted/50 px-2 py-1 text-[11px] text-muted-foreground" title={koneksi.url}>
              URL aktif: <span className="font-mono">{koneksi.url}</span>
            </p>
          )}

          {atasan ? (
            <>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="erp-url" className="text-xs">
                    URL Spreadsheet Google (atau URL Web app Apps Script)
                  </Label>
                  <Input
                    id="erp-url"
                    placeholder="https://docs.google.com/spreadsheets/d/…"
                    value={fkUrl || koneksi?.url || ""}
                    onChange={(e) => setFkUrl(e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="erp-token" className="text-xs">
                    Token {koneksi?.tokenAda ? "(kosongkan bila tidak ganti)" : "(opsional — hanya untuk jalur Apps Script)"}
                  </Label>
                  <Input
                    id="erp-token"
                    type="password"
                    autoComplete="new-password"
                    placeholder={koneksi?.tokenAda ? "•••••••• (tersimpan)" : "Kosongkan bila memakai link spreadsheet"}
                    value={fkToken}
                    onChange={(e) => setFkToken(e.target.value)}
                  />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  disabled={
                    simpanKonesi ||
                    (fkToken.trim().length > 0 && fkToken.trim().length < 16)
                  }
                  onClick={() => void tulisKoneksi()}
                >
                  {simpanKonesi ? "Menyimpan…" : koneksi?.terpasang ? "Perbarui koneksi" : "Simpan koneksi"}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={simpanKonesi || !koneksi?.terpasang}
                  onClick={() => void bersihkanKoneksi()}
                  className="text-muted-foreground"
                >
                  Hapus koneksi di sini
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => void jalankanSinkron()}
                  disabled={jalan}
                >
                  <RefreshCw className={jalan ? "size-3.5 animate-spin" : "size-3.5"} /> Coba sinkron
                </Button>
              </div>
              <details className="mt-3 rounded-xl border border-border/60 bg-muted/30 px-3 py-2">
                <summary className="cursor-pointer text-xs font-medium">
                  Cara mengisi koneksi (pilih salah satu jalur)
                </summary>
                <p className="mt-2 text-[11px] font-semibold">Jalur A — Spreadsheet Google (paling mudah, direkomendasikan)</p>
                <ol className="mt-1 list-decimal space-y-1 pl-5 text-[11px] leading-5 text-muted-foreground">
                  <li>Buka spreadsheet ERP → tombol <b>Share</b> → General access: <b>Anyone with the link</b> → <b>Viewer</b>.</li>
                  <li>Salin URL dari kolom alamat browser (https://docs.google.com/spreadsheets/d/…).</li>
                  <li>Tempel di kolom URL — Token dibiarkan kosong → <b>Simpan koneksi</b>.</li>
                  <li>Tekan <b>Coba sinkron</b> — kalau gagal, pesannya muncul di kartu Status koneksi.</li>
                </ol>
                <p className="mt-2 text-[11px] font-semibold">Jalur B — Web app Apps Script (bertoken)</p>
                <ol className="mt-1 list-decimal space-y-1 pl-5 text-[11px] leading-5 text-muted-foreground">
                  <li>Pasang <span className="font-mono">erp/apps-script-endpoint.gs</span> di spreadsheet (header baris 3, data mulai baris 4).</li>
                  <li>Script Properties → properti <span className="font-mono">ERP_TOKEN</span> (min. 32 karakter).</li>
                  <li>Deploy → New deployment → Web app: Execute as <b>Me</b>, akses <b>Anyone</b>.</li>
                  <li>Tempel URL …/exec + token → Simpan.</li>
                </ol>
              </details>
            </>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">
              Hanya atasan yang bisa mengubah koneksi. Bila sudah terset lewat
              env (tab Keys), sinkron tetap berjalan tanpa pengaturan di sini.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Kartu status sinkron */}
      <Card className="rounded-2xl border-border/70 card-soft">
        <CardContent className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-semibold">
                <Cloud className="size-4 text-primary" />
                Status koneksi
                {log && (
                  <Badge
                    variant="outline"
                    className={
                      log.status === "berhasil"
                        ? "border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                        : log.status === "gagal"
                          ? "border-destructive/40 text-destructive"
                          : "border-amber-500/40 text-amber-700 dark:text-amber-400"
                    }
                  >
                    {log.status}
                  </Badge>
                )}
              </p>
              {log ? (
                <>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Sinkron terakhir: {tanggalIndo(log.waktuSelesai ?? log.waktuMulai)} ·{" "}
                    dipicu {log.dipicuOleh === "cron" ? "cron harian (23:15 WIB)" : "manual"}
                    {log.jumlahBaris ? ` · ${log.jumlahBaris} baris` : ""}
                  </p>
                  {log.status === "gagal" && log.pesanError && (
                    <p className="mt-1 flex items-start gap-1 text-xs text-destructive">
                      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
                      {log.pesanError}
                    </p>
                  )}
                </>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">
                  Belum pernah sinkron. Isi kredensial lalu tekan tombol sinkron.
                </p>
              )}
              {status?.tanggalMin && (
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Cache: {status.jumlahBaris} baris ({status.dihitung} dihitung) ·{" "}
                  {status.tanggalMin} → {status.tanggalMax}
                </p>
              )}
            </div>
            <div className="flex flex-col items-end gap-2">
              {atasan ? (
                <Button className="gap-1.5" disabled={jalan} onClick={() => void jalankanSinkron()}>
                  <Download className="size-4" />
                  {jalan ? "Menarik data…" : "Sinkron sekarang"}
                </Button>
              ) : (
                <p className="max-w-52 text-right text-[11px] text-muted-foreground">
                  Sinkron hanya bisa dijalankan atasan.
                </p>
              )}
              <p className="text-[11px] text-muted-foreground">
                Cron otomatis harian 23:15 WIB.
              </p>
            </div>
          </div>

          {/* Petunjuk kredensial */}
          <div className="mt-3 rounded-xl border border-dashed border-border/60 bg-muted/30 p-3 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">Kredensial sisi server (tab Keys Freebuff, opsional):</p>
            <p className="mt-1">
              <span className="font-mono">ERP_URL</span> — dipakai bila koneksi belum diisi dari UI: URL spreadsheet Google (Share: Anyone with the link) atau Web app Apps Script.
            </p>
            <p>
              <span className="font-mono">ERP_TOKEN</span> — hanya untuk jalur Apps Script.
            </p>
            <p className="mt-1">
              Rentang tarik: {statusPengaturan?.hariSinkronMundur ?? 90} hari mundur
              (Parameter R&amp;D).
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Rekonsiliasi */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-lg font-semibold tracking-tight">
            <Database className="size-4 text-primary" />
            Rekonsiliasi ERP vs Gudang
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Qty ERP (baris dihitung) dibandingkan qty keluar penjualan normal
            gudang, per series.
          </p>
        </div>
        <div className="flex gap-1.5">
          {PRESET_HARI.map((h) => (
            <Button
              key={h}
              size="sm"
              variant={hari === h ? "default" : "outline"}
              className="h-8 px-2.5 text-xs"
              onClick={() => setHari(h)}
            >
              {h} hr
            </Button>
          ))}
        </div>
      </div>

      {rekonsiliasi === undefined ? (
        <Skeleton className="h-56 rounded-2xl" />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Mini nilai={`${rekonsiliasi.total.qtyErp}`} label="Qty ERP (dihitung)" />
            <Mini nilai={`${rekonsiliasi.total.qtyGudang}`} label="Qty keluar gudang" />
            <Mini
              nilai={`${rekonsiliasi.total.selisih > 0 ? "+" : ""}${rekonsiliasi.total.selisih}`}
              label="Selisih (gudang−ERP)"
              selesai={rekonsiliasi.total.selisih === 0}
            />
            <Mini nilai={rupiah(rekonsiliasi.total.omzetErp)} label="Omzet ERP periode" />
          </div>

          {rekonsiliasi.rows.length === 0 ? (
            <Card className="rounded-2xl border-dashed card-soft">
              <CardContent className="p-8 text-center text-sm text-muted-foreground">
                Tidak ada baris pada rentang ini — pastikan sinkron sudah dijalankan.
              </CardContent>
            </Card>
          ) : (
            <Card className="rounded-2xl border-border/70 card-soft">
              <CardContent className="p-0">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/60 text-left text-xs text-muted-foreground">
                      <th className="px-4 py-2.5 font-medium">Series</th>
                      <th className="px-2 py-2.5 text-right font-medium">Qty ERP</th>
                      <th className="px-2 py-2.5 text-right font-medium">Qty Gudang</th>
                      <th className="px-2 py-2.5 text-right font-medium">Selisih</th>
                      <th className="px-2 py-2.5 text-right font-medium">Omzet ERP</th>
                      <th className="hidden px-4 py-2.5 text-right font-medium sm:table-cell">
                        Nilai gudang*
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {rekonsiliasi.rows.map((r: any) => (
                      <tr key={r.series} className="tabular-nums">
                        <td className="px-4 py-2.5">
                          <Link
                            to={`/rnd/pipeline`}
                            className="font-mono text-xs font-semibold hover:underline"
                          >
                            {r.series || "—"}
                          </Link>
                        </td>
                        <td className="px-2 py-2.5 text-right">{r.qtyErp}</td>
                        <td className="px-2 py-2.5 text-right">{r.qtyGudang}</td>
                        <td className="px-2 py-2.5 text-right">
                          {r.selisih === 0 ? (
                            <CheckCircle2 className="ml-auto size-4 text-emerald-500" />
                          ) : (
                            <span className={r.selisih > 0 ? "text-amber-600 dark:text-amber-400" : "text-destructive"}>
                              {r.selisih > 0 ? "+" : ""}
                              {r.selisih}
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-right">{rupiah(r.omzetErp)}</td>
                        <td className="hidden px-4 py-2.5 text-right sm:table-cell">
                          {rupiah(r.nilaiGudang)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}

          {rekonsiliasi.perHari.length > 0 && (
            <Card className="rounded-2xl border-border/70 card-soft">
              <CardContent className="p-4">
                <p className="text-sm font-semibold">Per hari (maks. 45 hari terisi)</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {rekonsiliasi.perHari.map((h: any) => (
                    <span
                      key={h.tanggal}
                      title={`${h.tanggal}: ERP ${h.qtyErp} · gudang ${h.qtyGudang}`}
                      className={
                        "rounded-lg px-2 py-1 text-[10px] font-medium tabular-nums " +
                        (h.qtyErp === h.qtyGudang
                          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                          : "border border-amber-500/40 text-amber-700 dark:text-amber-400")
                      }
                    >
                      {h.tanggal.slice(5)} · {h.qtyErp}/{h.qtyGudang}
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          <p className="text-[11px] text-muted-foreground">
            * Nilai gudang memakai harga jual produk (bukan HPP — HPP tetap
            dari batch FIFO, bukan ERP).{" "}
            <RefreshCw className="inline size-3" /> Sinkron ulang bila angka
            ERP berubah di sheet.
          </p>
        </div>
      )}
    </div>
  );
}

function Mini({ nilai, label, selesai }: { nilai: string; label: string; selesai?: boolean }) {
  return (
    <Card className={"rounded-2xl border-border/70 card-soft " + (selesai ? "border-emerald-500/40" : "")}>
      <CardContent className="p-4">
        <p className="text-xl font-bold leading-none tabular-nums">{nilai}</p>
        <p className="mt-1 text-[11px] font-medium text-muted-foreground">{label}</p>
      </CardContent>
    </Card>
  );
}
