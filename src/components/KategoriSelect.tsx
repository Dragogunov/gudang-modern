import { api } from "@/convex/_generated/api";
import { useQuery } from "convex/react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/**
 * Dropdown pilih kategori produk — daftar dari daftar kategori yang
 * dikelola lewat Pengaturan → Katalog (tambah/ubah/hapus di sana).
 * Nilai kosong = "Tanpa kategori" (produk tetap muncul di grup Tanpa
 * Kategori pada Stock List / laporan WA).
 */
export function KategoriSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const kategori = useQuery(api.warehouse.listProductCategories, {});
  return (
    <Select
      value={value || "tanpa"}
      onValueChange={(v) => onChange(v === "tanpa" ? "" : v)}
    >
      <SelectTrigger className="h-9 w-full">
        <SelectValue placeholder="Pilih kategori (opsional)" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="tanpa">Tanpa kategori</SelectItem>
        {(kategori ?? []).map((k) => (
          <SelectItem key={k.rowId ?? k.name} value={k.name}>
            {k.name}
          </SelectItem>
        ))}
        {/* Nilai tersimpan yang belum terdaftar tetap bisa dipilih supaya
            tidak berubah saat simpan. */}
        {value &&
          !(kategori ?? []).some(
            (k) => k.name.toLowerCase() === value.toLowerCase(),
          ) && <SelectItem value={value}>{value} (belum terdaftar)</SelectItem>}
      </SelectContent>
    </Select>
  );
}
