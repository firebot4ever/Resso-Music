export function LogoMark({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <img
      src="/resso-logo.png"
      alt=""
      aria-hidden="true"
      className={className}
      style={{
        display: 'inline-block',
        width: size,
        height: size,
        borderRadius: Math.max(4, Math.round(size * 0.24)),
        objectFit: 'cover',
        flexShrink: 0,
      }}
    />
  );
}
