import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Send,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

/** Fallback gambar profil (initial huruf pertama). */
function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return (parts[0]?.[0] ?? "?").toUpperCase();
}

type Member = {
  userId: string;
  name: string;
  image?: string;
  online: boolean;
  isMe: boolean;
  role?: string;
};

type Message = {
  _id: string;
  body: string;
  createdAt: number;
  isMine: boolean;        author: { userId: string; name: string; image?: string; role?: string };
  mentionedMe: boolean;
  mentions: { userId: string; name: string }[];
};

/** Waktu singkat WIB — format jam:menit. */
function timeLabel(ms: number) {
  return new Date(ms).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ChatSidebar() {
  const members$ = useQuery(api.chat.listMembers, {});
  const unread$ = useQuery(api.chat.unreadState, {});
  const [open, setOpen] = useState(false);

  const [draft, setDraft] = useState("");
  const [showMentions, setShowMentions] = useState(false);
  const [mentionQuery, setMentionQuery] = useState("");
  const [olderCursor, setOlderCursor] = useState<number | null>(null);
  const [extraOlder, setExtraOlder] = useState<Message[]>([]);
  // Langganan halaman terbaru SELALU aktif; halaman lebih lama slot terpisah.
  const messages$ = useQuery(api.chat.listMessages, {});
  const older$ = useQuery(
    api.chat.listMessages,
    olderCursor === null ? "skip" : { before: olderCursor },
  );
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const prevCountRef = useRef(0);

  const sendMessage = useMutation(api.chat.sendMessage);
  const heartbeat = useMutation(api.chat.heartbeat);
  const deleteMessage = useMutation(api.chat.deleteMessage);
  const clearHistory = useMutation(api.chat.clearHistory);

  const isSupervisor =
    (members$?.members ?? []).some((m) => m.isMe && m.role === "supervisor") ??
    false;

  const me: Member | undefined = useMemo(
    () => (members$?.members ?? []).find((m) => m.isMe),
    [members$],
  );
  const onlineMembers = useMemo(
    () => (members$?.members ?? []).filter((m) => m.online && !m.isMe),
    [members$],
  );
  const offlineMembers = useMemo(
    () => (members$?.members ?? []).filter((m) => !m.online && !m.isMe),
    [members$],
  );

  // Gabungan: buffer halaman lebih lama (kumulatif) + halaman terbaru,
  // di-dedupe per _id dan diurutkan waktu naik.
  const allMessages = useMemo(() => {
    const latest = messages$?.messages ?? [];
    const older = [...extraOlder, ...(older$?.messages ?? [])];
    const seen = new Set<string>();
    const merged = [...older, ...latest].filter((m) => {
      if (seen.has(m._id)) return false;
      seen.add(m._id);
      return true;
    });
    merged.sort((a, b) => a.createdAt - b.createdAt);
    return merged;
  }, [messages$, older$, extraOlder]);

  // Heartbeat selagi chat terbuka: tetap online + tandai dibaca.
  useEffect(() => {
    if (!open) return;
    void heartbeat({ markRead: true });
    const t = window.setInterval(() => {
      void heartbeat({ markRead: true });
    }, 25_000);
    return () => window.clearInterval(t);
  }, [open, heartbeat]);

  // Scroll ke bawah saat pesan baru masuk (kalau sudah di bawah).
  const msgCount = allMessages.length;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom =
      el.scrollHeight - el.scrollTop - el.clientHeight < 160;
    if (nearBottom && msgCount !== prevCountRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
    prevCountRef.current = msgCount;
  }, [msgCount, messages$]);

  // Muat sekali lagi saat pertama buka (jump to latest).
  useEffect(() => {
    if (open) {
      prevCountRef.current = 0;
      bottomRef.current?.scrollIntoView();
      setOlderCursor(null);
      setExtraOlder([]);
    }
  }, [open]);

  // Keyboard shortcut: Ctrl/Cmd+Shift+C untuk buka/tutup chat + event dari
  // tombol Chat di bottom nav mobile.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "c") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    const onToggle = () => setOpen((v) => !v);
    window.addEventListener("keydown", onKey);
    window.addEventListener("azane:toggle-chat", onToggle);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("azane:toggle-chat", onToggle);
    };
  }, []);

  const mentionCandidates = useMemo(() => {
    const q = mentionQuery.trim().toLowerCase();
    const all = members$?.members ?? [];
    if (!q) return all.filter((m) => !m.isMe);
    return all.filter(
      (m) => !m.isMe && m.name.toLowerCase().includes(q),
    );
  }, [members$, mentionQuery]);

  const startMention = () => {
    setShowMentions(true);
    setMentionQuery("");
  };

  const mention = (m: Member) => {
    setDraft((d) => (d ? `${d} ` : "") + `@${m.name} `);
    setShowMentions(false);
    inputRef.current?.focus();
  };

  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    // Deteksi mentions dari draft "@Nama ..." yang cocok nama member.
    const all = members$?.members ?? [];
    const ids: Id<"users">[] = [];
    for (const m of all) {
      if (m.isMe) continue;
      if (text.includes(`@${m.name}`)) {
        ids.push(m.userId as unknown as Id<"users">);
      }
    }
    setSending(true);
    try {
      await sendMessage({ body: text, mentions: ids });
      setDraft("");
      setTimeout(
        () => bottomRef.current?.scrollIntoView({ behavior: "smooth" }),
        50,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal mengirim pesan.",
      );
    } finally {
      setSending(false);
    }
  };

  const mentionCount = unread$?.mentions ?? 0;
  const unreadCount = unread$?.unread ?? 0;
  const badge = mentionCount > 0 ? mentionCount : unreadCount;

  const handleDeleteMessage = async (id: string) => {
    try {
      await deleteMessage({
        messageId: id as unknown as Id<"chatMessages">,
      });
      toast.success("Pesan dihapus.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menghapus pesan.",
      );
    }
  };

  const handleClearHistory = () => {
    if (!confirm("Hapus SELURUH riwayat chat untuk semua orang? Tindakan ini tidak bisa dibatalkan.")) return;
    void clearHistory({})
      .then((r: { deleted: number }) =>
        toast.success(`${r.deleted} pesan dihapus.`),
      )
      .catch((err: unknown) =>
        toast.error(
          err instanceof Error ? err.message : "Gagal menghapus riwayat.",
        ),
      );
  };

  return (
    <>
      {/* Tab pemantik di kiri — hanya desktop; di mobile tombol Chat ada
          di bottom nav (lihat AppShell) */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? "Tutup chat" : "Buka chat"}
        className={cn(
          "group fixed left-0 top-24 z-50 hidden items-center gap-2 rounded-r-xl border-y border-r border-l-0 border-border/70 bg-card/95 py-3 pl-1 pr-1.5 shadow-md backdrop-blur-md transition-all hover:bg-card sm:flex sm:top-28",
          open && "opacity-0 pointer-events-none",
        )}
      >
        <MessageCircle className="size-4 text-primary" />
        {badge > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
            {badge > 9 ? "9+" : badge}
          </span>
        )}
        <ChevronRight className="size-3 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
      </button>

      {/* Panel chat kiri — overlay tipis, tidak menggeser konten */}
      {open && (
        <aside
          className={cn(
            "fixed inset-y-0 left-0 z-50 flex w-[min(85vw,20rem)] max-w-[85vw] flex-col border-r border-border/70 bg-background/95 shadow-xl backdrop-blur-md pb-16 sm:pb-0",
          )}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2.5">
            <div className="flex items-center gap-2">
              <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10">
                <MessageCircle className="size-4 text-primary" />
              </div>
              <div className="leading-tight">
                <p className="text-sm font-semibold">Chat</p>
                <p className="text-[11px] text-muted-foreground">
                  {onlineMembers.length + (me?.online ? 1 : 0)} online
                </p>
              </div>
            </div>
            <div className="flex items-center gap-0.5">
              {isSupervisor && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={handleClearHistory}
                  aria-label="Hapus seluruh riwayat chat"
                  title="Hapus seluruh riwayat chat (semua pesan)"
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-4" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setOpen(false)}
                aria-label="Tutup chat"
                className="text-muted-foreground"
              >
                <X className="size-4" />
              </Button>
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col">
            {/* Daftar online */}
            <div className="border-b border-border/70 px-3 py-2">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                <Users className="size-3" />
                {onlineMembers.length} Online
              </div>
              <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                {me?.online && (
                  <span className="flex items-center gap-1.5 rounded-full bg-accent px-2 py-0.5 text-[11px]">
                    <span className="size-1.5 rounded-full bg-emerald-500" />
                    <span className="max-w-24 truncate">{me.name}</span>
                    <span className="text-[10px] text-muted-foreground">
                      (Anda)
                    </span>
                  </span>
                )}
                {onlineMembers.map((m) => (
                  <button
                    key={m.userId}
                    type="button"
                    onClick={() => mention(m)}
                    title={`Tag ${m.name}`}
                    className="flex items-center gap-1.5 rounded-full bg-accent px-2 py-0.5 text-[11px] hover:bg-primary/10"
                  >
                    <span className="size-1.5 rounded-full bg-emerald-500" />
                    <span className="max-w-24 truncate">{m.name}</span>
                    {m.role === "supervisor" && (
                      <span className="text-[10px] text-muted-foreground">
                        (Atasan)
                      </span>
                    )}
                  </button>
                ))}
                {offlineMembers.length > 0 && (
                  <>
                    <span className="my-0.5 h-5 w-px bg-border" />
                    <span className="flex items-center gap-1.5 px-1 text-[11px] text-muted-foreground">
                      {offlineMembers.length} offline
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Pesan */}
            <div
              ref={scrollRef}
              className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3"
            >
              {messages$ === undefined ? (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  Memuat pesan…
                </p>
              ) : allMessages.length === 0 ? (
                <p className="py-8 text-center text-xs text-muted-foreground">
                  Belum ada pesan. Mulai percakapan!
                </p>
              ) : (
                <>
                  {messages$.hasMore && olderCursor === null && (
                    <button
                      type="button"
                      onClick={() =>
                        setOlderCursor(messages$.messages[0]?.createdAt ?? 0)
                      }
                      className="mx-auto block text-[11px] text-muted-foreground underline-offset-2 hover:underline"
                    >
                      Muat pesan lebih lama
                    </button>
                  )}
                  {older$ !== undefined && older$.hasMore && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!older$) return;
                        setExtraOlder((e) => [...e, ...older$.messages]);
                        const oldest = older$.messages[0]?.createdAt;
                        if (oldest !== undefined) setOlderCursor(oldest);
                      }}
                      className="mx-auto block text-[11px] text-muted-foreground underline-offset-2 hover:underline"
                    >
                      Muat lagi lebih lama
                    </button>
                  )}
                  {allMessages.map((msg) => {
                    return (
                      <div
                        key={msg._id}
                        className={cn(
                          "flex gap-2",
                          msg.isMine && "flex-row-reverse",
                        )}
                      >
                        {!msg.isMine && (
                          <Avatar className="mt-0.5 size-6 shrink-0">
                            {msg.author.image && (
                              <AvatarImage src={msg.author.image} />
                            )}
                            <AvatarFallback className="text-[10px]">
                              {initials(msg.author.name)}
                            </AvatarFallback>
                          </Avatar>
                        )}
                        <div
                          className={cn(
                            "max-w-[85%] rounded-2xl px-3 py-1.5 text-xs leading-relaxed shadow-sm",
                            msg.isMine
                              ? "rounded-br-md bg-primary text-primary-foreground"
                              : "rounded-bl-md border border-border/60 bg-muted",
                            msg.mentionedMe &&
                              !msg.isMine &&
                              "ring-1 ring-amber-400/60 bg-amber-500/10",
                          )}
                        >
                          {!msg.isMine && (
                            <p
                              className={cn(
                                "mb-0.5 text-[10px] font-semibold",
                                "text-muted-foreground",
                              )}
                            >
                              {msg.author.name}
                              {msg.author.role === "supervisor" && " · Atasan"}
                            </p>
                          )}
                          <p className="whitespace-pre-wrap break-words">
                            {msg.body}
                          </p>
                          <p
                            className={cn(
                              "mt-0.5 text-right text-[9px]",
                              msg.isMine
                                ? "text-primary-foreground/70"
                                : "text-muted-foreground",
                            )}
                          >
                            {timeLabel(msg.createdAt)}
                            {msg.mentionedMe && !msg.isMine && " · men-tag anda"}
                          </p>
                        </div>
                        {msg.isMine && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteMessage(msg._id)}
                            aria-label="Hapus pesan"
                            className="mt-1 self-start text-muted-foreground/50 transition-colors hover:text-destructive"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                  <div ref={bottomRef} />
                </>
              )}
            </div>

            {/* Composer */}
            <div className="relative border-t border-border/70 p-2.5">
              {showMentions && (
                <div className="absolute bottom-full left-2.5 right-2.5 z-10 mb-1 max-h-48 overflow-y-auto rounded-lg border border-border/70 bg-popover shadow-lg">
                  <div className="px-2.5 py-1.5">
                    <Input
                      autoFocus
                      value={mentionQuery}
                      onChange={(e) => setMentionQuery(e.target.value)}
                      placeholder="Cari tim untuk di-tag…"
                      className="h-7 text-xs"
                    />
                  </div>
                  {mentionCandidates.map((m) => (
                    <button
                      key={m.userId}
                      type="button"
                      onClick={() => mention(m)}
                      className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left hover:bg-accent"
                    >
                      <Avatar className="size-5">
                        {m.image && <AvatarImage src={m.image} />}
                        <AvatarFallback className="text-[9px]">
                          {initials(m.name)}
                        </AvatarFallback>
                      </Avatar>
                      <span className="flex-1 truncate text-xs">{m.name}</span>
                      <span className="size-1.5 rounded-full bg-emerald-500 opacity-0 data-[on=true]:opacity-100" data-on={m.online} />
                    </button>
                  ))}
                  {mentionCandidates.length === 0 && (
                    <p className="px-2.5 py-2 text-[11px] text-muted-foreground">
                      Tidak ada hasil.
                    </p>
                  )}
                </div>
              )}
              <div className="flex items-end gap-1.5">
                <Button
                  variant="ghost"
                  size="icon"
                  type="button"
                  onClick={startMention}
                  aria-label="Tag anggota"
                  className="text-muted-foreground"
                >
                  <Users className="size-4" />
                </Button>
                <Input
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  placeholder="Tulis pesan… (@ untuk tag)"
                  className="max-h-24 min-h-9 flex-1 resize-none text-xs"
                />
                <Button
                  type="button"
                  size="icon"
                  onClick={() => void send()}
                  disabled={!draft.trim() || sending}
                  aria-label="Kirim"
                  className="shrink-0"
                >
                  <Send className="size-4" />
                </Button>
              </div>
            </div>
          </div>

          {/* Tab tutup di ujung kanan panel */}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Tutup chat"
            className="absolute inset-y-0 -right-6 z-40 hidden items-center rounded-r-md border-y border-r border-border/70 bg-card/90 px-0.5 text-muted-foreground shadow-sm backdrop-blur-md hover:bg-card sm:flex"
          >
            <ChevronLeft className="size-3.5" />
          </button>
        </aside>
      )}
    </>
  );
}
