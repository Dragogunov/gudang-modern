/**
 * Logo Azane Warehouse — replika vektor dari marka "swoosh" resmi:
 * dua bilah melengkung simetris-rotasional dengan garis aksen tipis.
 * Memakai currentColor sehingga otomatis mewarisi warna teks di
 * mana pun komponen ini dipakai (header, login, landing, favicon).
 */
export function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <g fill="currentColor">
        {/* Bilah kiri-atas: tebal di tengah, meruncing di kedua ujung */}
        <path d="M27.2 9.6c-1.9 4.5-6.4 8.2-11.5 10.6-2.6 1.2-5.4 2.1-8.2 2.6 2.4-2.9 5.8-5.5 9.5-7.8 3.6-2.2 7.4-4 10.2-5.4z" />
        {/* Bilah kanan-bawah (kembar rotasional 180°) */}
        <path d="M20.8 38.4c1.9-4.5 6.4-8.2 11.5-10.6 2.6-1.2 5.4-2.1 8.2-2.6-2.4 2.9-5.8 5.5-9.5 7.8-3.6 2.2-7.4 4-10.2 5.4z" />
        {/* Bilah kanan-atas: lengkung lebih tegak */}
        <path d="M24.6 4.9c.6 5.3-1.2 11.6-4.6 17.4-1.7 2.9-3.7 5.6-6 7.9.6-4.2 2.2-8.8 4.3-13.1 2-4.2 4.4-8.4 6.3-12.2z" />
        {/* Bilah kiri-bawah (kembar rotasional 180°) */}
        <path d="M23.4 43.1c-.6-5.3 1.2-11.6 4.6-17.4 1.7-2.9 3.7-5.6 6-7.9-.6 4.2-2.2 8.8-4.3 13.1-2 4.2-4.4 8.4-6.3 12.2z" />
        {/* Garis aksen tipis di antara dua bilah */}
        <path d="M29.9 7.8c-1.2 5.6-4.5 11.6-8.9 16.3-3.6 3.9-7.9 7-12.2 8.7 2.9-4.5 7.1-8.6 11.6-12 3.6-2.7 7-4.8 9.5-13z" opacity="0.55" />
        <path d="M18.1 40.2c1.2-5.6 4.5-11.6 8.9-16.3 3.6-3.9 7.9-7 12.2-8.7-2.9 4.5-7.1 8.6-11.6 12-3.6 2.7-7 4.8-9.5 13z" opacity="0.55" />
      </g>
    </svg>
  );
}
