import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { useMutation } from "convex/react";
import { ImagePlus, Loader2, RefreshCcw, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

const MAX_FILE_MB = 5;

/* ---- Kompresi foto otomatis (hemat kuota file storage Convex) ----
 * File storage Convex berkuota 1 GB di tier Free, dan foto defect bisa
 * memenuhinya cepat kalau diupload dari kamera HP (3–8 MB/foto).
 * Kompres: sisi maksimal 1200 px + JPEG kualitas 80%. Hasil realistis
 * 150–400 KB/foto — kualitas tetap jelas untuk dokumentasi defect.
 */
const MAX_SIDE_PX = 1200;
const JPEG_QUALITY = 0.8;
// File kecil (< 300 KB) tidak perlu diproses — biarkan apa adanya.
const MIN_COMPRESS_BYTES = 300 * 1024;

async function compressImage(file: File): Promise<File> {
  // GIF dibiarkan apa adanya (animasi), file kecil pun dipotong langkahnya.
  if (file.type === "image/gif" || file.size <= MIN_COMPRESS_BYTES) {
    return file;
  }
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Gagal mendekode gambar."));
      };
      image.src = url;
    });
    const scale = Math.min(
      1,
      MAX_SIDE_PX / Math.max(img.width, img.height),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
    );
    if (!blob || blob.size === 0 || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg" });
  } catch {
    // Kompresi gagal (biasa di browser lama) → pakai file asli saja.
    return file;
  }
}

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
      const toUpload = await compressImage(file);
      const uploadUrl = await generateUploadUrl({});
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": toUpload.type },
        body: toUpload,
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
