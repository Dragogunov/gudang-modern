/**
 * Parser resi pengiriman (Shopee, TikTok, website Plugo, ekspedisi, dll).
 * Dipakai alur Scan barang keluar supaya tanggal order ikut terekam —
 * sumber metrik "waktu pemrosesan", "kirim tepat waktu (SLA)".
 *
 * Format label yang dikenali (bebas huruf besar/kecil, pemisah : = -):
 *   Tanggal order: 2026-10-13          → orderAt
 *   Order date : 13/10/2026            → orderAt (dd/mm/yyyy)
 *   Resi       : SP1824431234          → no. resi
 *   Tracking no= YT25091234X           → no. resi
 *   Waybill    - 901234567890          → no. resi
 * Tanpa label: token panjang berisi rung angka ≥ 6 dianggap waybill.
 * Kode order pendek gaya Plugo ("C1XCKZQT", "#TMZ0EK001") juga diterima —
 * lihat isShortOrderId.
 */

/* --------------------------- Label: Nilai --------------------------- */

type LabelValue = { label: string; value: string };

function parseLabelValue(line: string): LabelValue | null {
  const m = line.match(/^([A-Za-z][A-Za-z /_-]{1,31}?)\s*[:=\-]\s*(.+)$/);
  if (!m) return null;
  return { label: m[1].trim().toLowerCase(), value: m[2].trim() };
}

function isOrderDateLabel(label: string): boolean {
  return /^(tanggal\s*order|order\s*date|tgl\.?\s*order|dipesan|ordered)/.test(
    label,
  );
}

function isReferenceLabel(label: string): boolean {
  return /^(no\.?\s*resi|nomor\s*resi|resi|tracking(\s*no(\.)?)?|waybill|no\.?\s*pengiriman)/.test(
    label,
  );
}

/* ------------------------- Nilai tanggal ------------------------- */

const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * Nilai tanggal bebas → ms epoch. Tanpa jam = tengah malam WIB.
 * Format: YYYY-MM-DD(.HH:mm) atau DD/MM/YYYY(.HH:mm). Null bila bukan tanggal.
 */
export function parseResiDateMs(value: string): number | null {
  const t = value.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?$/.exec(t);
  if (m) {
    const [, y, mo, d, hh, mm] = m;
    const H = hh !== undefined ? Number(hh) : 0;
    const Mi = mm !== undefined ? Number(mm) : 0;
    return new Date(
      `${y}-${pad2(Number(mo))}-${pad2(Number(d))}T${pad2(H)}:${pad2(Mi)}:00+07:00`,
    ).getTime();
  }
  m = /^(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})(?:\s+(\d{1,2}):(\d{2}))?$/.exec(t);
  if (m) {
    const [, d, mo, yRaw, hh, mm] = m;
    const y = Number(yRaw) < 100 ? 2000 + Number(yRaw) : Number(yRaw);
    const H = hh !== undefined ? Number(hh) : 0;
    const Mi = mm !== undefined ? Number(mm) : 0;
    return new Date(
      `${y}-${pad2(Number(mo))}-${pad2(Number(d))}T${pad2(H)}:${pad2(Mi)}:00+07:00`,
    ).getTime();
  }
  return null;
}

/* ------------------------- No. resi / waybill ------------------------- */

/**
 * Token seperti no. resi: panjang 8–60, karakter alnum/pemisah umum,
 * berisi rung angka ≥ 6 beruntun. Kode produk ("AZN-001") tidak lolos
 * sehingga aman dipakai pada alur scan barcode resi marketplace.
 */
export function isProbablyWaybill(tokenRaw: string): boolean {
  const t = tokenRaw.replace(/\s+/g, "");
  if (t.length < 8 || t.length > 60) return false;
  if (!/^[A-Z0-9._:\-/]+$/i.test(t)) return false;
  return /\d{6,}/.test(t);
}

/**
 * Kode order pendek gaya Plugo: 8–12 karakter alnum tanpa pemisah, mulai
 * dengan huruf, campuran huruf (≥4) dan angka (1–6). Contoh di label:  * "C1XCKZQT" (barcode isi order code) dan "#TMZ0EK001" (pickup code).
 * Token seperti ini gagal isProbablyWaybill (tidak punya 6 angka beruntun)
 * sehingga resi Plugo tertolak di alur scan — fungsi ini menutup celah itu.
 * Aman: alur scan selalu mencocokkan kode produk DULU; token hanya
 * dianggap resi bila tidak ketemu di katalog.
 */
export function isShortOrderId(tokenRaw: string): boolean {
  const t = tokenRaw.replace(/^#/, "").replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z][A-Z0-9]{7,11}$/.test(t)) return false;
  const huruf = (t.match(/[A-Z]/g) ?? []).length;
  const angka = (t.match(/\d/g) ?? []).length;
  return huruf >= 4 && angka >= 1 && angka <= 6;
}

/**
 * Pintu masuk resi untuk alur scan: waybill lama ATAU kode order pendek
 * (Plugo dll). Dipakai Scan.tsx bila kode tidak ketemu di katalog.
 */
export function isProbablyResiToken(tokenRaw: string): boolean {
  return isProbablyWaybill(tokenRaw) || isShortOrderId(tokenRaw);
}

/* ------------------- Kunci platform / ekspedisi ------------------- */

const RESI_HINTS: Array<{ re: RegExp; platform?: string; expedition?: string }> =
  [
    { re: /shopee|\bszn\b|^sp\d{6,}|^sdkp/i, platform: "Shopee" },
    { re: /tiktok|^yt\d|gtiz/i, platform: "TikTok Shop" },
    { re: /tokopedia/i, platform: "Tokopedia" },
    { re: /plugo/i, platform: "Website Plugo" },
    { re: /\bjne\b/i, expedition: "JNE" },
    { re: /^jx\d{4,}|\bj&?t\b/i, expedition: "J&T" },
    { re: /sitepat|\bsicepat\b/i, expedition: "SiCepat" },
    { re: /anteraja|^id\d{6,}/i, expedition: "AnterAja" },
    { re: /wahana/i, expedition: "Wahana" },
    { re: /gojek|grab instant|instant/i, expedition: "Instant" },
  ];

/** Tebakan platform/ekspedisi dari isi resi (best-effort, bisa diganti UI). */
function detectResiHints(text: string): {
  platform?: string;
  expedition?: string;
} {
  let platform: string | undefined;
  let expedition: string | undefined;
  for (const hint of RESI_HINTS) {
    if (!hint.re.test(text)) continue;
    if (hint.platform && !platform) platform = hint.platform;
    if (hint.expedition && !expedition) expedition = hint.expedition;
  }
  return { platform, expedition };
}

/* ------------------------- parseResiInfo ------------------------- */

export type ResiInfo = {
  reference: string;
  orderAt?: number;
  platform?: string;
  expedition?: string;
};

/**
 * Ambil info resi dari payload bebas (QR/barcode). Null bila payload
 * sama sekali tidak menyerupai resi (bukan format label yang dikenali).
 */
export function parseResiInfo(decoded: string): ResiInfo | null {
  const lines = decoded
    .split(/[\n,;]+/)
    .map((l) => l.trim())
    .filter(Boolean);

  let reference = "";
  let orderAt: number | undefined;

  for (const line of lines) {
    const lv = parseLabelValue(line);
    if (!lv) continue;
    if (isReferenceLabel(lv.label) && !reference) reference = lv.value;
    if (isOrderDateLabel(lv.label) && orderAt === undefined) {
      orderAt = parseResiDateMs(lv.value) ?? undefined;
    }
  }

  // Tanpa label eksplisit: pilih token terpanjang yang menyerupai waybill.
  if (!reference) {
    const tokens = decoded.match(/[A-Z0-9._:\-/]{8,}/g) ?? [];
    const sorted = tokens
      .filter((t) => isProbablyWaybill(t))
      .sort((a, b) => b.length - a.length);
    if (sorted[0]) reference = sorted[0];
  }
  // Label tanpa waybill panjang: kode order pendek gaya Plugo — buang "#"
  // dari pickup code dan tandai platformnya bila teks menyebut plugo.
  let isPlugo = false;
  if (!reference) {
    const tokens = decoded.split(/[\s,;|]+/).filter(Boolean);
    const kandidat = tokens
      .filter((t) => isShortOrderId(t))
      .map((t) => t.replace(/^#/, "").trim());
    if (kandidat[0]) {
      reference = kandidat[0];
      if (/plugo/i.test(decoded)) isPlugo = true;
    } else if (isShortOrderId(decoded)) {
      // Payload barcode murni satu token (mis. "C1XCKZQT").
      reference = decoded.replace(/^#/, "").trim();
      if (/plugo/i.test(decoded)) isPlugo = true;
    }
  }

  if (!reference) return null;
  const hints = detectResiHints(decoded);
  if (isPlugo && !hints.platform) hints.platform = "Website Plugo";
  return {
    reference,
    ...(orderAt !== undefined ? { orderAt } : {}),
    ...hints,
  };
}
