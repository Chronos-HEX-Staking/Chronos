export default function ChronosLogo({ size = 28 }: { size?: number }) {
  return (
    <img
      src="/chronos-logo.png"
      alt="Chronos"
      width={size}
      height={size}
      style={{ objectFit: 'contain', display: 'block', mixBlendMode: 'screen' }}
    />
  )
}
