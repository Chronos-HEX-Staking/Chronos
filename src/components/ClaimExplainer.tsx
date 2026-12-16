const TOKENS = [
  {
    name: 'Hedron (HDRN)',
    logo: '/hedron-logo.png',
    color: '#57b4f3',
    border: 'rgba(87,180,243,0.4)',
    what: 'A token built on top of HEX that you can mint against your active HEX stakes. Each stake earns more HDRN every day.',
    how: 'Press Claim HDRN on a stake and confirm in your wallet. Stakes can claim starting the HEX day after they begin, and you can claim again as more builds up.',
    why: "It costs only the network gas fee, and your stake keeps running. HDRN you haven't minted can no longer be claimed once the stake has ended.",
  },
  {
    name: 'Communis (COM)',
    logo: '/communis-logo.png',
    color: '#ffb413',
    border: 'rgba(255,38,149,0.4)',
    what: 'A token given to HEX stakers as an incentive to stake longer. Stakes of 180 days or more with at least 10,000 shares qualify.',
    how: 'Press Claim COM Start on a stake and confirm in your wallet. Stakes can claim the start bonus starting the HEX day after they begin — each stake can claim it once. For stakes of 365+ days, a Claim COM End button appears after the stake matures (within 37 days of its end date).',
    why: 'It costs only the network gas fee, and your stake keeps running. The start bonus must be claimed before the stake ends. The end bonus for 365+ day stakes must also be claimed before you end the stake, within 37 days of the due date — both are claimable right here.',
  },
]

export default function ClaimExplainer() {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
      {TOKENS.map(t => (
        <div key={t.name} className="hex-card" style={{ padding: 16, borderColor: t.border }}>
          <div className="flex items-center gap-3 mb-3">
            <img src={t.logo} alt="" width={40} height={40} className="flex-shrink-0 object-contain" />
            <h3 className="text-base font-bold" style={{ color: t.color }}>{t.name}</h3>
          </div>
          <div className="space-y-2 text-sm" style={{ color: 'var(--text2)' }}>
            <p><strong className="text-white">What it is: </strong>{t.what}</p>
            <p><strong className="text-white">How to claim: </strong>{t.how}</p>
            <p><strong className="text-white">Why claim: </strong>{t.why}</p>
          </div>
        </div>
      ))}
    </div>
  )
}
