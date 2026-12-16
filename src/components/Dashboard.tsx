import { useStore } from '@/store'
import { useEffect, useState } from 'react'
import { getHexBalance, getHedronBalance, getComClaimable } from '@/lib/web3'

function StatCard({ label, value, sub, accent, loading }: {
  label: string; value: string; sub?: string; accent?: string; loading?: boolean
}) {
  return (
    <div className="hex-card" style={{ padding: '16px 20px' }}>
      <div style={{ color: 'var(--text3)', fontSize: 10, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 8 }}>
        {label}
      </div>
      {loading ? (
        <div style={{ color: 'var(--text3)', fontSize: 22, fontWeight: 800, lineHeight: 1, opacity: 0.5 }}>—</div>
      ) : (
        <div style={{ color: accent ?? '#fff', fontSize: 22, fontWeight: 800, lineHeight: 1 }}>
          {value}
        </div>
      )}
      {sub && (
        <div style={{ color: 'var(--text3)', fontSize: 11, marginTop: 5 }}>{sub}</div>
      )}
    </div>
  )
}

export default function Dashboard() {
  const { address, network, portfolio, setPortfolio, stakes } = useStore()
  const [loading, setLoading] = useState(false)
  const netLabel = network === 'pulse' ? 'PLS' : 'ETH'

  useEffect(() => {
    if (!address) return
    let cancelled = false

    const load = async () => {
      setLoading(true)
      try {
        // Read from the selected network only — avoids cross-chain RPC failures.
        // BrowserProvider handles this perfectly when wallet is on the same chain.
        const [hexResult, hdnResult, comResult] = await Promise.allSettled([
          getHexBalance(address, network),
          getHedronBalance(address, network),
          getComClaimable(address, network),
        ])
        if (cancelled) return

        const get = (r: PromiseSettledResult<string>) =>
          r.status === 'fulfilled' ? parseFloat(r.value).toFixed(2) : '0.00'

        setPortfolio({
          hexBalance: get(hexResult),
          hedronClaimed: get(hdnResult),
          comClaimable: get(comResult),
          network,
        })
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    const t = setInterval(load, 30_000)
    return () => { cancelled = true; clearInterval(t) }
  }, [address, network]) // eslint-disable-line react-hooks/exhaustive-deps

  const fmt = (s: string) =>
    parseFloat(s).toLocaleString(undefined, { maximumFractionDigits: 2 })

  return (
    <div className="animate-fadeIn grid grid-cols-2 sm:grid-cols-2 md:grid-cols-4 gap-3 mb-1">
      <StatCard
        label="HEX Balance"
        value={fmt(portfolio.hexBalance)}
        sub={`Available on ${netLabel}`}
        accent="var(--pink)"
        loading={loading}
      />
      <StatCard
        label="Hedron (HDRN)"
        value={fmt(portfolio.hedronClaimed)}
        sub={`Wallet balance on ${netLabel}`}
        accent="#9b3dff"
        loading={loading}
      />
      <StatCard
        label="Communis (COM)"
        value={fmt(portfolio.comClaimable)}
        sub={`Wallet balance on ${netLabel}`}
        accent="#ff9a4a"
        loading={loading}
      />
      <StatCard
        label="Active Stakes"
        value={stakes.length.toString()}
        sub="across both chains"
        accent="var(--green)"
        loading={loading && stakes.length === 0}
      />
    </div>
  )
}
