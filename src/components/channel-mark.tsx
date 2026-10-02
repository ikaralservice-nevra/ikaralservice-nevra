/**
 * Penanda kanal (29 Sep 2026, permintaan Kapten) — logo WhatsApp / Instagram
 * (aset emas dari Kapten) menggantikan ikon teks di daftar percakapan,
 * detail chat, dan daftar pelanggan.
 */
export function ChannelMark({
  channel,
  size = 14,
  className,
}: {
  channel?: string | null;
  size?: number;
  className?: string;
}) {
  const ig = (channel ?? "") === "instagram";
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={ig ? "/brand/instagram-gold.png" : "/brand/whatsapp-gold.png"}
      alt={ig ? "Instagram" : "WhatsApp"}
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={`inline-block shrink-0 select-none object-contain align-middle ${className ?? ""}`}
    />
  );
}
