import { useState, useEffect } from 'react'
import { useStore } from '@/store'
import { getDailyHEXPerTShare, getShareRate } from '@/lib/web3'

type Tab = 'day' | 'week' | 'year'

export default function TSharesPanel() {
  const { stakes, address } = useStore()
  const [rates, setRates] = useState({ ethereum: 0, pulse: 0 })
  const [shareRates, setShareRates] = useState({ ethereum: 0, pulse: 0 })
  const [loading, setLoading] = useState(false)

  // Fetch daily yield AND T-Share cost from BOTH chains independently.
  // Ethereum and PulseChain have different pool sizes and payout rates,
  // so we can't use one chain's rate for stakes on the other.
  useEffect(() => {
    if (!address) return
    let cancelled = false
    setLoading(true)
    Promise.all([
      getDailyHEXPerTShare('ethereum'),
      getDailyHEXPerTShare('pulse'),
      getShareRate('ethereum'),
      getShareRate('pulse'),
    ])
      .then(([ethRate, plsRate, ethSR, plsSR]) => {
        if (!cancelled) {
          setRates({ ethereum: ethRate, pulse: plsRate })
          setShareRates({ ethereum: ethSR, pulse: plsSR })
        }
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [address])

  const activeStakes = stakes.filter(s => s.status === 'active')

  // Split by chain so each stake uses its own chain's yield rate
  const ethStakes = activeStakes.filter(s => s.chain === 'ethereum')
  const plsStakes = activeStakes.filter(s => s.chain === 'pulse')
  const ethTShares = ethStakes.reduce((sum, s) => sum + parseFloat(s.tShares ?? '0'), 0)
  const plsTShares = plsStakes.reduce((sum, s) => sum + parseFloat(s.tShares ?? '0'), 0)
  const totalTShares = ethTShares + plsTShares

  const [tab, setTab] = useState<Tab>('day')
  const multiplier = tab === 'day' ? 1 : tab === 'week' ? 7 : 365

  // Per-chain earnings, then summed
  const estimatedHEX = (ethTShares * rates.ethereum + plsTShares * rates.pulse) * multiplier

  const noYield = rates.ethereum === 0 && rates.pulse === 0

  const fmt = (n: number) =>
    n >= 1_000_000
      ? `${(n / 1_000_000).toLocaleString(undefined, { maximumFractionDigits: 2 })}M`
      : n >= 1_000
      ? `${(n / 1_000).toLocaleString(undefined, { maximumFractionDigits: 2 })}K`
      : n.toLocaleString(undefined, { maximumFractionDigits: 4 })

  if (!address || activeStakes.length === 0) return null

  return (
    <div className="hex-card animate-slideIn" style={{ padding: 20 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* Header row */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <span className="hex-label">Your T-Shares &amp; Estimated Earnings</span>
          <span style={{ color: 'var(--text3)', fontSize: 11 }}>
            {activeStakes.length} active stake{activeStakes.length !== 1 ? 's' : ''}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

          {/* Total T-Shares */}
          <div style={{ background: 'rgba(255,28,142,0.06)', border: '1px solid rgba(255,28,142,0.2)', borderRadius: 8, padding: '16px 20px' }}>
            <div style={{ color: 'var(--text3)', fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 8 }}>
              Total T-Shares
            </div>
            <div style={{ color: 'var(--pink)', fontSize: 28, fontWeight: 900, lineHeight: 1 }}>
              {totalTShares.toLocaleString(undefined, { maximumFractionDigits: 4 })}
            </div>
            <div style={{ color: 'var(--text3)', fontSize: 11, marginTop: 6, display: 'flex', flexDirection: 'column', gap: 3 }}>
              {ethTShares > 0 && (
                <span>
                  <span style={{ color: '#60a5fa' }}>ETH</span>{' '}
                  {ethTShares.toLocaleString(undefined, { maximumFractionDigits: 4 })} T
                  {shareRates.ethereum > 0 && <span style={{ opacity: 0.6 }}> · {shareRates.ethereum.toLocaleString(undefined, { maximumFractionDigits: 0 })} HEX/T</span>}
                </span>
              )}
              {plsTShares > 0 && (
                <span>
                  <span style={{ color: '#fb923c' }}>PLS</span>{' '}
                  {plsTShares.toLocaleString(undefined, { maximumFractionDigits: 4 })} T
                  {shareRates.pulse > 0 && <span style={{ opacity: 0.6 }}> · {shareRates.pulse.toLocaleString(undefined, { maximumFractionDigits: 0 })} HEX/T</span>}
                </span>
              )}
            </div>
          </div>

          {/* Earnings estimate */}
          <div style={{ background: 'rgba(57,224,58,0.06)', border: '1px solid rgba(57,224,58,0.2)', borderRadius: 8, padding: '16px 20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ color: 'var(--text3)', fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                Estimated HEX Earnings
              </div>
              {/* Day / Week / Year tabs */}
              <div className="tsharespanel-tabs" style={{ display: 'flex', background: 'rgba(255,255,255,0.06)', borderRadius: 6, padding: 2, gap: 2 }}>
                {(['day', 'week', 'year'] as Tab[]).map(t => (
                  <button
                    key={t}
                    onClick={() => setTab(t)}
                    style={{
                      background: tab === t ? 'rgba(57,224,58,0.2)' : 'none',
                      border: tab === t ? '1px solid rgba(57,224,58,0.4)' : '1px solid transparent',
                      color: tab === t ? 'var(--green)' : 'var(--text3)',
                      borderRadius: 4,
                      padding: '2px 8px',
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: 'pointer',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                    }}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div style={{ color: 'var(--text3)', fontSize: 24, fontWeight: 800 }}>—</div>
            ) : noYield ? (
              <div style={{ color: 'var(--text3)', fontSize: 13 }}>
                Could not fetch yield data. Try again later.
              </div>
            ) : (
              <>
                <div style={{ color: 'var(--green)', fontSize: 28, fontWeight: 900, lineHeight: 1 }}>
                  {fmt(estimatedHEX)}
                  <span style={{ color: 'var(--text3)', fontWeight: 400, fontSize: 14, marginLeft: 6 }}>HEX</span>
                </div>
                <div style={{ color: 'var(--text3)', fontSize: 11, marginTop: 6, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {rates.ethereum > 0 && <span><span style={{ color: '#60a5fa' }}>ETH</span> ~{fmt(rates.ethereum)} HEX/T-Share/day</span>}
                  {rates.pulse > 0    && <span><span style={{ color: '#fb923c' }}>PLS</span> ~{fmt(rates.pulse)} HEX/T-Share/day</span>}
                </div>
              </>
            )}
          </div>
        </div>

      </div>
    </div>
  )
}
