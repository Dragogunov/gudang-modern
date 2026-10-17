import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ChevronDown, PackageSearch } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Pemilih series (nama produk) — dropdown dengan kotak pencarian.
 * Dipakai di tab Tren (Rekap per Series, Komposisi Warna & Size) dan
 * halaman Analitik sebagai filter series.
 */
export function SeriesSelect({
  options,
  value,
  onChange,
  placeholder = "Pilih series…",
  emptyText = "Tidak ada series yang cocok.",
  className,
  showAllItem = false,
  allLabel = "Semua series",
}: {
  options: string[];
  value: string;
  onChange: (name: string) => void;
  placeholder?: string;
  emptyText?: string;
  className?: string;
  /** Tambahkan pilihan khusus "semua" (untuk filter, bukan pie). */
  showAllItem?: boolean;
  allLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.includes(value) ? value : "";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn("w-full justify-between sm:w-64", className)}
        >
          <span className="flex min-w-0 items-center gap-2">
            <PackageSearch className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate font-medium">
              {selected || value || placeholder}
            </span>
          </span>
          <ChevronDown className="size-4 shrink-0 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        className="w-[min(20rem,calc(100vw-1.5rem))] rounded-2xl border-border/70 p-0 shadow-xl"
      >
        <Command className="rounded-2xl">
          <CommandInput placeholder="Cari nama series…" className="h-9" />
          <CommandList className="max-h-64">
            {showAllItem && (
              <CommandItem
                value={allLabel}
                keywords={["all", "semua"]}
                onSelect={() => {
                  onChange("");
                  setOpen(false);
                }}
                className={cn(!selected && "bg-accent")}
              >
                {allLabel}
              </CommandItem>
            )}
            <CommandEmpty>{emptyText}</CommandEmpty>
            <CommandGroup>
              {options.map((name) => (
                <CommandItem
                  key={name}
                  value={name}
                  onSelect={() => {
                    onChange(name);
                    setOpen(false);
                  }}
                  className={cn(selected === name && "bg-accent")}
                >
                  {name}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
