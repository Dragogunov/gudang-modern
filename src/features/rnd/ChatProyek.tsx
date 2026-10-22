/**
 * Utas chat per proyek (Fase 3) — tabel `rnd_chat` terpisah dari chat
 * gudang; pola UI mirip ChatSidebar tapi sumber data R&D. Ditampilkan di
 * halaman Detail Proyek. Penulisan memakai izin edit + gerbang kode R&D.
 */
import { api } from "@/convex/_generated/api";
import { useRndAkses } from "./RndShell";
import { useAuth } from "@/hooks/use-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MessageCircle, Send, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useMutation, useQuery } from "convex/react";

function waktuSC(ms: number): string {
  return new Date(ms).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

export default function ChatProyek({ proyekId }: { proyekId: string }) {
  const { bolehEdit, atasan } = useRndAkses();
  const { user } = useAuth();
  const biang = String(user?._id ?? ""); // id user login

  const pesan = useQuery((api as any).rnd.chat.listChat, { proyekId } as any) as
    | any[]
    | undefined;
  const tim = useQuery((api as any).rnd.pengaturan.listTim, {}) as any[];
  const kirim = useMutation((api as any).rnd.chat.kirimChat as any);
  const hapus = useMutation((api as any).rnd.chat.hapusChat as any);

  const [teks, setTeks] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [mengirim, setMengirim] = useState(false);
  const akhirRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    akhirRef.current?.scrollIntoView({ block: "nearest" });
  }, [pesan?.length]);

  const namaTim = useMemo(
    () => new Map((tim ?? []).map((u) => [String(u._id), u.name || u.email || "anggota"])),
    [tim],
  );

  async function send() {
    if (!teks.trim()) return;
    setMengirim(true);
    try {
      await kirim({
        proyekId,
        body: teks,
        mentions: tag ? [tag] : undefined,
      });
      setTeks("");
      setTag(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal mengirim pesan.");
    } finally {
      setMengirim(false);
    }
  }

  // Revisi satu login: semua anggota akun aktif bisa di-tag (yang diblokir tidak).
  const kandidataTag = (tim ?? []).filter((u) => !u.blocked);

  return (
    <Card className="card-soft">
      <CardContent className="p-4">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <MessageCircle className="size-4 text-primary" />
          Diskusi proyek
          <Badge variant="secondary" className="text-[10px]">
            {(pesan ?? []).length}
          </Badge>
        </p>

        <div className="mt-3 flex max-h-96 flex-col gap-2 overflow-y-auto pr-1">
          {pesan === undefined ? (
            <p className="py-6 text-center text-xs text-muted-foreground">Memuat…</p>
          ) : pesan.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Belum ada diskusi — mulai obrolan proyek ini.
            </p>
          ) : (
            pesan.map((m) => (
              <div
                key={m._id}
                className={
                  "ml-auto max-w-[85%] rounded-2xl px-3 py-2 text-sm " +
                  (String(m.authorId) === biang ? "bg-primary/10" : "bg-muted/50")
                }
              >
                <div className="flex items-center gap-2">
                  <p className="text-[11px] font-semibold">{m.authorNama || "Tanpa nama"}</p>
                  <p className="text-[10px] text-muted-foreground">{waktuSC(m.createdAt)}</p>
                  {(String(m.authorId) === biang || atasan) && (
                    <button
                      type="button"
                      aria-label="Hapus pesan"
                      className="ml-auto text-muted-foreground/60 hover:text-destructive"
                      onClick={() =>
                        void hapus({ chatId: m._id })
                          .then(() => toast.success("Pesan dihapus."))
                          .catch((e: any) =>
                            toast.error(e instanceof Error ? e.message : "Gagal hapus."),
                          )
                      }
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
                <p className="mt-0.5 whitespace-pre-wrap break-words">{m.body}</p>
                {(m.mentions ?? []).length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {(m.mentions ?? []).map((id: string) => (
                      <Badge key={id} variant="outline" className="px-1.5 py-0 text-[10px]">
                        @{namaTim.get(id) || "anggota"}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
          <div ref={akhirRef} />
        </div>

        {bolehEdit ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-muted/40 p-2.5">
            {tag && (
              <Badge variant="secondary" className="gap-1">
                @{namaTim.get(String(tag)) || "anggota"}
                <button type="button" onClick={() => setTag(null)} aria-label="Hapus tag">
                  <X className="size-3" />
                </button>
              </Badge>
            )}
            {!tag && kandidataTag.length > 0 && (
              <select
                aria-label="Tag anggota"
                className="h-8 rounded-md border border-input bg-transparent px-2 text-xs"
                value=""
                onChange={(e) => {
                  if (e.target.value) setTag(e.target.value);
                }}
              >
                <option value="">@tag anggota…</option>
                {kandidataTag.map((u) => (
                  <option key={String(u._id)} value={String(u._id)}>
                    {u.name || u.email || "anggota"}
                  </option>
                ))}
              </select>
            )}
            <Input
              className="h-8 min-w-40 flex-1"
              placeholder="Tulis pesan…"
              value={teks}
              onChange={(e) => setTeks(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <Button size="sm" className="gap-1" disabled={mengirim || !teks.trim()} onClick={() => void send()}>
              <Send className="size-3.5" /> Kirim
            </Button>
          </div>
        ) : (
          <p className="mt-3 text-xs text-muted-foreground">
            Anda hanya melihat — izin edit diperlukan untuk berdiskusi.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
