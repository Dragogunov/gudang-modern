import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { useMutation } from "convex/react";
import { ImagePlus, Loader2, RefreshCcw, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

const MAX_FILE_MB = 5;

/**
 * Input foto (image picker) dengan preview instan.
 * Alur: pilih file → preview lokal langsung berubah → file diupload ke
 * Convex storage → callback onUploaded(storageId) untuk disimpan oleh
 * pemanggil (foto profil / foto produk).
 */
export function ImageUpload({
  label = "Foto",
  initialUrl,
  onUploaded,
  onCleared,
  className = "size-24",
}: {
  label?: string;
  /** Foto yang sudah tersimpan (preview awal). */
  initialUrl?: string;
  /** Dipanggil setelah file berhasil diupload ke storage. */
  onUploaded: (storageId: Id<"_storage">) => void;
  /** Dipanggil saat pengguna menghapus foto (batalkan pilihan / hapus). */
  onCleared?: () => void;
  className?: string;
}) {
  const generateUploadUrl = useMutation(api.settings.generateUploadUrl);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [preview, setPreview] = useState<string | undefined>(initialUrl);
  const [busy, setBusy] = useState(false);
  const [errorHint, setErrorHint] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("File harus berupa gambar (JPG/PNG/WebP).");
      return;
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      toast.error(`Ukuran foto maksimal ${MAX_FILE_MB} MB.`);
      return;
    }
    setBusy(true);
    setErrorHint(false);
    const objectUrl = URL.createObjectURL(file);
    const previous = preview;
    setPreview(objectUrl);
    try {
      const uploadUrl = await generateUploadUrl({});
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!res.ok) throw new Error("Upload gagal.");
      const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
      onUploaded(storageId);
      toast.success(`${label} siap — jangan lupa simpan bila diminta.`);
    } catch (err) {
      setPreview(previous);
      setErrorHint(true);
      toast.error(
        err instanceof Error ? err.message : `Gagal mengunggah ${label}.`,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-3">
      <div
        className={`relative shrink-0 overflow-hidden rounded-xl border border-border/70 bg-muted ${className}`}
      >
        {preview ? (
          <img
            src={preview}
            alt={label}
            className="size-full object-cover"
            onError={() => setErrorHint(true)}
          />
        ) : (
          <div className="flex size-full items-center justify-center text-muted-foreground">
            <ImagePlus className="size-5" />
          </div>
        )}
        {busy && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/70">
            <Loader2 className="size-4 animate-spin" />
          </div>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            {preview ? (
              <RefreshCcw className="size-3.5" />
            ) : (
              <ImagePlus className="size-3.5" />
            )}
            {preview ? "Ganti Foto" : `Pilih ${label}`}
          </Button>
          {preview && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5 text-muted-foreground"
              disabled={busy}
              onClick={() => {
                setPreview(undefined);
                setErrorHint(false);
                onCleared?.();
              }}
            >
              <X className="size-3.5" />
              Hapus
            </Button>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground">
          {errorHint
            ? "Gagal memuat preview — coba pilih ulang fotonya."
            : "JPG/PNG/WebP, maks 5 MB."}
        </p>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}
