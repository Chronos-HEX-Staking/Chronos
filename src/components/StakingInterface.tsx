import { useState, useEffect, useCallback, useRef } from 'react'
import { useAccount, useNetwork } from 'wagmi'
import { useStore } from '@/store'
import { encodeStakeStart, getHexBalance, getHexStakes, formatOnChainStake, getShareRate, getActiveProvider, ensureWalletOnChain, requestTx, waitForTx, watchTxInBackground, getCompetitiveFees, isUserRejection, TxConfirmationTimeout, TxStuckOnWalletRpc, NETWORKS, HEX_GENESIS } from '@/lib/web3'
import { TSHARE_HISTORY } from '@/data/tshareHistory'
import { FaArrowRight, FaCalendarAlt, FaExternalLinkAlt, FaSpinner, FaChevronLeft, FaChevronRight } from 'react-icons/fa'

// ── Date Picker Calendar ────────────────────────────────────────────────────
function DatePicker({ endDate, onChange }: { endDate: Date | null; onChange: (d: Date) => void }) {
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const maxDate = new Date(today); maxDate.setDate(today.getDate() + 5555)

  const [open, setOpen] = useState(false)
  const [view, setView] = useState<'days' | 'months' | 'years'>('days')
  const [cursor, setCursor] = useState(() => endDate ?? new Date(today.getFullYear() + 1, today.getMonth(), today.getDate()))
  const [textInput, setTextInput] = useState(() =>
    endDate ? endDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : ''
  )
  const ref = useRef<HTMLDivElement>(null)

  // Sync calendar view and text input to the selected end date whenever it changes
  useEffect(() => {
    if (endDate) {
      setCursor(endDate)
      setTextInput(endDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))
    }
  }, [endDate])

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const clamp = (d: Date) => d < today ? today : d > maxDate ? maxDate : d

  const handleTextBlur = () => {
    const parsed = new Date(textInput)
    if (!isNaN(parsed.getTime())) {
      parsed.setHours(0, 0, 0, 0)
      const clamped = clamp(parsed)
      onChange(clamped)
      setTextInput(clamped.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))
    } else if (endDate) {
      setTextInput(endDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }))
    } else {
      setTextInput('')
    }
  }

  // ── Year grid ──────────────────────────────────────────────────────────────
  const yearStart = Math.floor(cursor.getFullYear() / 12) * 12
  const years = Array.from({ length: 12 }, (_, i) => yearStart + i)

  // ── Month grid ─────────────────────────────────────────────────────────────
  const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

  // ── Day grid ───────────────────────────────────────────────────────────────
  const y = cursor.getFullYear(), m = cursor.getMonth()
  const firstDay = new Date(y, m, 1).getDay()
  const daysInMonth = new Date(y, m + 1, 0).getDate()
  const cells = Array.from({ length: firstDay + daysInMonth }, (_, i) => i < firstDay ? null : i - firstDay + 1)

  const select = (d: Date) => { const cd = clamp(d); onChange(cd); setOpen(false) }

  const navLabel = view === 'days'
    ? `${MONTHS[m]} ${y}`
    : view === 'months' ? `${y}`
    : `${yearStart} – ${yearStart + 11}`

  const goBack = () => {
    if (view === 'days') setCursor(new Date(y, m - 1, 1))
    else if (view === 'months') setCursor(new Date(y - 1, m, 1))
    else setCursor(new Date(yearStart - 12, m, 1))
  }
  const goFwd = () => {
    if (view === 'days') setCursor(new Date(y, m + 1, 1))
    else if (view === 'months') setCursor(new Date(y + 1, m, 1))
    else setCursor(new Date(yearStart + 12, m, 1))
  }
  const cycleView = () => setView(v => v === 'days' ? 'months' : v === 'months' ? 'years' : 'days')

  const btnStyle = (active: boolean, disabled = false): React.CSSProperties => ({
    padding: '5px 0', borderRadius: 5, border: 'none', cursor: disabled ? 'not-allowed' : 'pointer',
    background: active ? 'var(--pink)' : 'transparent',
    color: disabled ? '#444' : active ? '#fff' : 'var(--text2)',
    fontWeight: active ? 700 : 400, fontSize: 13,
    opacity: disabled ? 0.4 : 1,
  })

  return (
    <div ref={ref} style={{ position: 'relative', flex: 1 }}>
      {/* Trigger input */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input
          value={textInput}
          onChange={e => setTextInput(e.target.value)}
          onBlur={handleTextBlur}
          onClick={e => e.stopPropagation()}
          placeholder="Type date or use calendar"
          style={{ flex: 1, background: 'none', border: 'none', color: textInput ? '#fff' : 'var(--text3)', fontSize: 18, fontWeight: 700, fontFamily: 'Inter,sans-serif', outline: 'none', cursor: 'text', minWidth: 0 }}
        />
        <button type="button" onClick={() => setOpen(o => !o)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--pink)', padding: 0, display: 'flex', alignItems: 'center' }}>
          <FaCalendarAlt size={14} />
        </button>
      </div>

      {/* Dropdown calendar */}
      {open && (
        <div className="calendar-dropdown" style={{
          position: 'absolute', top: 'calc(100% + 10px)', left: '50%', transform: 'translateX(-50%)',
          background: '#0d0d20', border: '1px solid rgba(255,28,142,0.4)', borderRadius: 10,
          padding: 14, zIndex: 999, width: 260, boxShadow: '0 8px 32px rgba(0,0,0,0.6)',
        }}>
          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <button type="button" onClick={goBack} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text2)', padding: '4px 6px' }}><FaChevronLeft size={11} /></button>
            <button type="button" onClick={cycleView} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#fff', fontWeight: 700, fontSize: 13 }}>{navLabel}</button>
            <button type="button" onClick={goFwd}  style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text2)', padding: '4px 6px' }}><FaChevronRight size={11} /></button>
          </div>

          {/* Year grid */}
          {view === 'years' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
              {years.map(yr => (
                <button type="button" key={yr} style={btnStyle(yr === y, yr > maxDate.getFullYear())}
                  onClick={() => { if (yr <= maxDate.getFullYear()) { setCursor(new Date(yr, m, 1)); setView('months') } }}>
                  {yr}
                </button>
              ))}
            </div>
          )}

          {/* Month grid */}
          {view === 'months' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
              {MONTHS.map((mn, mi) => {
                const disabled = new Date(y, mi + 1, 0) < today || new Date(y, mi, 1) > maxDate
                return (
                  <button type="button" key={mn} style={btnStyle(mi === m, disabled)}
                    onClick={() => { if (!disabled) { setCursor(new Date(y, mi, 1)); setView('days') } }}>
                    {mn}
                  </button>
                )
              })}
            </div>
          )}

          {/* Day grid */}
          {view === 'days' && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, marginBottom: 4 }}>
                {['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => (
                  <div key={d} style={{ textAlign: 'center', fontSize: 10, color: 'var(--text3)', padding: '2px 0' }}>{d}</div>
                ))}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }}>
                {cells.map((day, i) => {
                  if (!day) return <div key={i} />
                  const thisDate = new Date(y, m, day)
                  const isSelected = endDate?.toDateString() === thisDate.toDateString()
                  const isToday = today.toDateString() === thisDate.toDateString()
                  const disabled = thisDate < today || thisDate > maxDate
                  return (
                    <button type="button" key={i}
                      style={{
                        ...btnStyle(isSelected, disabled),
                        outline: isToday && !isSelected ? '2px solid var(--pink)' : 'none',
                        outlineOffset: '-2px',
                        fontSize: 12,
                      }}
                      onClick={() => { if (!disabled) select(thisDate) }}>
                      {day}
                    </button>
                  )
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

// ── T-Share price chart (SVG, log scale) ──────────────────────────────────
// History comes from on-chain data per chain — see src/data/tshareHistory.ts.
function TShareChart({ liveDay, livePriceUSD, history }: { liveDay: number; livePriceUSD: number; history: [number, number][] }) {
  const HISTORY = history
  const W = 560, H = 170
  const P = { t: 8, r: 14, b: 30, l: 58 }
  const iW = W - P.l - P.r
  const iH = H - P.t - P.b

  const minDay = HISTORY[0][0]
  const maxDay = Math.max(HISTORY[HISTORY.length - 1][0], liveDay)
  const vals = [...HISTORY.map(h => h[1]), ...(livePriceUSD > 0 ? [livePriceUSD] : [])]
  const minLog = Math.floor(Math.log10(Math.min(...vals)))
  const maxLog = Math.ceil(Math.log10(Math.max(...vals)))

  const xp = (d: number) => P.l + ((d - minDay) / (maxDay - minDay)) * iW
  const yp = (v: number) => P.t + iH - ((Math.log10(Math.max(v, 0.01)) - minLog) / (maxLog - minLog)) * iH

  const pathD = HISTORY.map(([d, v], i) => `${i === 0 ? 'M' : 'L'}${xp(d).toFixed(1)},${yp(v).toFixed(1)}`).join(' ')

  const yTicks = Array.from({ length: maxLog - minLog + 1 }, (_, i) => 10 ** (minLog + i))
  const xTicks = [minDay, ...[500, 1000, 1500, 2000].filter(d => d > minDay + 150 && d < maxDay - 150), maxDay]

  // Live price dot position
  const hasLive = liveDay > 0 && livePriceUSD > 0
  const lx = xp(liveDay), ly = hasLive ? yp(livePriceUSD) : 0
  const liveLabel = livePriceUSD >= 1000
    ? `$${(livePriceUSD / 1000).toFixed(2)}K`
    : `$${livePriceUSD.toFixed(0)}`
  // Tooltip left of dot if close to right edge
  const tooltipLeft = lx > W - 100

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: '100%', display: 'block' }}>
      <defs>
        <filter id="glow-line">
          <feGaussianBlur stdDeviation="2.5" result="blur" />
          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
        <filter id="glow-dot">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>

      {/* Grid */}
      {yTicks.map(v => (
        <g key={v}>
          <line x1={P.l} y1={yp(v)} x2={W - P.r} y2={yp(v)} stroke="rgba(255,255,255,0.07)" strokeWidth="0.7" />
          <text x={P.l - 6} y={yp(v) + 3.5} textAnchor="end" fontSize="9" fill="#505070">
            {v >= 1000 ? `$${v / 1000}K` : `$${v}`}
          </text>
        </g>
      ))}
      {xTicks.map(d => (
        <text key={d} x={xp(d)} y={H - 4} textAnchor="middle" fontSize="9" fill="#505070">{d}</text>
      ))}
      {xTicks.map(d => (
        <line key={`vl-${d}`} x1={xp(d)} y1={P.t} x2={xp(d)} y2={H - P.b} stroke="rgba(255,255,255,0.05)" strokeWidth="0.5" />
      ))}

      {/* Historical price line */}
      <path d={pathD} fill="none" stroke="#ff1c8e" strokeWidth="1.8" strokeLinejoin="round" filter="url(#glow-line)" />

      {/* Dashed line from last historical point to live price */}
      {hasLive && livePriceUSD !== HISTORY[HISTORY.length - 1][1] && (
        <line
          x1={xp(HISTORY[HISTORY.length - 1][0]).toFixed(1)}
          y1={yp(HISTORY[HISTORY.length - 1][1]).toFixed(1)}
          x2={lx.toFixed(1)} y2={ly.toFixed(1)}
          stroke="#ff1c8e" strokeWidth="1.2" strokeDasharray="4,3" opacity="0.5"
        />
      )}

      {/* Live price dot */}
      {hasLive && (
        <>
          <circle cx={lx} cy={ly} r="4" fill="#ff1c8e" filter="url(#glow-dot)" />
          <circle cx={lx} cy={ly} r="2" fill="#fff" />
          {/* Tooltip */}
          <rect
            x={tooltipLeft ? lx - 88 : lx + 6} y={ly - 34}
            width={82} height={30} rx="4"
            fill="#111128" stroke="rgba(255,28,142,0.5)" strokeWidth="0.8"
          />
          <text
            x={tooltipLeft ? lx - 47 : lx + 47} y={ly - 21}
            textAnchor="middle" fontSize="8.5" fill="#505070"
          >
            DAY {liveDay.toLocaleString()}
          </text>
          <text
            x={tooltipLeft ? lx - 47 : lx + 47} y={ly - 10}
            textAnchor="middle" fontSize="9.5" fontWeight="bold" fill="#fff"
          >
            {liveLabel}
          </text>
        </>
      )}

      {/* Axis label */}
      <text x={P.l + iW / 2} y={H - 1} textAnchor="middle" fontSize="8" fill="#303050">DAY</text>
    </svg>
  )
}

// ── Official HEX logo ────────────────────────────────────────────────────────
function HexCoin({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 307 269" fill="none">
      <defs>
        <linearGradient x1="74.9956527%" y1="11.8044572%" x2="25.0657068%" y2="88.3066006%" id="hcg">
          <stop stopColor="#FE01FA" offset="0%" />
          <stop stopColor="#FF0F6F" offset="31.63%" />
          <stop stopColor="#FF3D3D" offset="51.95%" />
          <stop stopColor="#FF851F" offset="70.86%" />
          <stop stopColor="#FFDB01" offset="100%" />
        </linearGradient>
      </defs>
      <path d="M72.6623251,262.81396 L51.9525894,226.930565 C51.3094691,225.600594 51.3094691,224.049228 51.9525894,222.719257 L74.9621958,182.853666 C75.7798329,181.601113 77.1430691,180.811554 78.6354489,180.726192 L124.632862,180.726192 C126.127628,180.813314 127.493452,181.602032 128.317015,182.853666 L151.315722,222.719257 C151.981374,224.059324 151.981374,225.634138 151.315722,226.974205 L128.251616,266.817975 C127.427868,268.035661 126.097112,268.814003 124.632862,268.934539 L83.3114892,268.934539 C79.0059079,268.656631 75.072489,266.395909 72.6623251,262.81396 Z M221.99042,180.758923 L176.211004,101.333225 C175.079796,99.6345129 173.221584,98.5613028 171.186168,98.4311324 L79.5183376,98.4311324 C77.482922,98.5613028 75.6247098,99.6345129 74.4935017,101.333225 L28.6595866,180.802563 C27.7558296,182.631551 27.7558296,184.777761 28.6595866,186.606749 L42.1427145,209.910772 L65.6428147,169.194192 C66.9301153,167.228991 69.0659133,165.984294 71.4088411,165.833874 L131.794071,165.833874 C134.154235,165.965702 136.311071,167.213228 137.603696,169.194192 L167.807211,221.562784 C168.875544,223.675387 168.875544,226.170817 167.807211,228.28342 L144.307111,269 L171.153468,269 C173.194424,268.879106 175.057903,267.798809 176.178304,266.086997 L221.99042,186.628569 C222.915893,184.781667 222.915893,182.605825 221.99042,180.758923 Z M305.156359,128.204859 L234.906755,6.2733209 C232.479045,2.56391758 228.431018,0.234110738 224.006894,0 L83.3986881,0 C78.9745642,0.234110738 74.9265375,2.56391758 72.4988272,6.2733209 L2.21652397,128.204859 C0.222022375,132.141141 0.222022375,136.793398 2.21652397,140.72968 L18.3374183,168.670506 L65.0324225,87.6410204 C66.6335403,85.1961447 69.2993624,83.6575011 72.2154308,83.4951736 L178.390976,83.4951736 C181.304151,83.6574405 183.966678,85.1965177 185.563085,87.6410204 L238.634507,179.64609 C239.953333,182.252369 239.953333,185.331506 238.634507,187.937784 L191.895904,268.934539 L224.050493,268.934539 C228.474617,268.700429 232.522644,266.370622 234.950354,262.661218 L305.232658,140.740591 C307.216645,136.801798 307.216645,132.154561 305.232658,128.215769 L305.156359,128.204859 Z" fill="url(#hcg)" fillRule="nonzero" />
    </svg>
  )
}

// ── LPB / BPB bonuses — exact formulas from HEX's stakeStartBonusHearts() ──
// LongerPaysBetter: hearts × min(days−1, 3640) / 1820   (max +200% at 3641+ days)
// BiggerPaysBetter: hearts × min(hearts, 150M HEX) / 1.5B (max +10% at 150M HEX)
function calcBonuses(hexAmt: number, days: number) {
  if (!hexAmt || !days) return { lpb: 0, bpb: 0, effective: 0 }
  const cappedExtraDays = days > 1 ? Math.min(days - 1, 3640) : 0
  const lpb = hexAmt * cappedExtraDays / 1820
  const bpb = hexAmt * Math.min(hexAmt, 150_000_000) / 1_500_000_000
  return { lpb, bpb, effective: hexAmt + lpb + bpb }
}

// ── Main component ──────────────────────────────────────────────────────────
export default function StakingInterface() {
  const { connector } = useAccount()
  const { chain } = useNetwork() // wagmi's cached wallet chain — read synchronously on click
  const { address, network, portfolio, setPortfolio, updateStakes } = useStore()
  const [amount, setAmount]     = useState('') // raw numeric string, no commas
  const [displayAmount, setDisplayAmount] = useState('') // formatted with commas

  const handleAmountChange = (raw: string) => {
    // Strip everything except digits and one decimal point; HEX has 8 decimals,
    // so cap the fraction there — parseUnits() throws on anything longer.
    const cleaned = raw.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1').replace(/(\.\d{8})\d+$/, '$1')
    setAmount(cleaned)
    // Format integer part with commas, preserve decimal portion as-is
    if (cleaned === '' || cleaned === '.') {
      setDisplayAmount(cleaned)
    } else {
      const [intPart, decPart] = cleaned.split('.')
      const formatted = Number(intPart || 0).toLocaleString('en-US')
      setDisplayAmount(decPart !== undefined ? `${formatted}.${decPart}` : formatted)
    }
  }

  const handleSetMax = (val: string) => {
    // val comes in as a plain numeric string from portfolio.hexBalance
    const cleaned = val.replace(/[^0-9.]/g, '').replace(/(\.\d{8})\d+$/, '$1')
    setAmount(cleaned)
    const [intPart, decPart] = cleaned.split('.')
    const formatted = Number(intPart || 0).toLocaleString('en-US')
    setDisplayAmount(decPart !== undefined ? `${formatted}.${decPart}` : formatted)
  }
  const [duration, setDuration] = useState(365)
  const [durationInput, setDurationInput] = useState('365')
  const [endDate, setEndDate]   = useState<Date | null>(null)

  const handleDateChange = (d: Date) => {
    setEndDate(d)
    // Measure in HEX-day units (same UTC epoch the contract itself uses via
    // HEX_GENESIS), not the browser's local midnight — mixing local midnight
    // with the contract's UTC day boundary made the picked end date land a
    // day off depending on timezone and time of day, since "today" locally
    // and "today" on-chain aren't always the same UTC day.
    const pickedHexDay = Math.floor((d.getTime() / 1000 - HEX_GENESIS) / 86400)
    const days = Math.min(5555, Math.max(1, pickedHexDay - currentHexDay))
    setDuration(days)
    setDurationInput(String(days))
  }
  const [loading, setLoading]   = useState(false)
  const [confirming, setConfirming] = useState(false) // tx submitted, waiting to be mined
  const [sharePrice, setSharePrice] = useState(0)
  const [hexUSDPrice, setHexUSDPrice] = useState(0)
  const [status, setStatus]     = useState<{ type: 'success' | 'error' | 'warning' | null; message: string; txHash?: string }>({ type: null, message: '' })

  const explorerBase = NETWORKS[network].explorerUrl
  const currentHexDay = Math.floor((Date.now() / 1000 - HEX_GENESIS) / 86400)

  // Always reset loading on mount so a stuck state from a previous session never persists
  useEffect(() => { setLoading(false) }, [])

  // Fetch share rate on mount / network change
  const fetchShareRate = useCallback(async () => {
    const rate = await getShareRate(network)
    if (rate > 0) setSharePrice(rate)
  }, [network])

  useEffect(() => {
    setSharePrice(0)
    fetchShareRate()
    const id = setInterval(fetchShareRate, 60_000)
    return () => clearInterval(id)
  }, [fetchShareRate])

  // Kept pre-fetched in the background, never read with an await inside
  // handleStake — some wallets (Internet Money) only auto-open their
  // confirmation popup if eth_sendTransaction fires with zero async delay
  // after the click (see requestTx's comments), so any fee data used there
  // has to already be sitting in this ref before the user ever clicks Stake.
  // Refreshed periodically since PulseChain's base fee moves block-to-block.
  const feeDataRef = useRef<{ maxFeePerGas: string; maxPriorityFeePerGas: string } | null>(null)
  useEffect(() => {
    let cancelled = false
    const refresh = () => { getCompetitiveFees(network).then(f => { if (!cancelled && f) feeDataRef.current = f }) }
    refresh()
    const id = setInterval(refresh, 20_000)
    return () => { cancelled = true; clearInterval(id) }
  }, [network])

  // Live HEX USD price for the selected chain, refreshed every minute.
  // Ethereum HEX and PulseChain HEX are separate tokens with very different
  // prices — CoinGecko id 'hex' is Ethereum only; PulseChain is 'hex-pulsechain'.
  // AbortSignal.timeout is Safari 16+ — older Safari throws synchronously, so feature-detect.
  useEffect(() => {
    let cancelled = false
    const id = network === 'pulse' ? 'hex-pulsechain' : 'hex'
    setHexUSDPrice(0) // never show the other chain's price while switching
    const load = () => {
      const signal = typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
        ? AbortSignal.timeout(8000)
        : undefined
      fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${id}&vs_currencies=usd`, { signal })
        .then(r => r.json())
        .then(d => { const usd = d?.[id]?.usd; if (!cancelled && typeof usd === 'number' && usd > 0) setHexUSDPrice(usd) })
        .catch(() => {})
    }
    load()
    const timer = setInterval(load, 60_000)
    return () => { cancelled = true; clearInterval(timer) }
  }, [network])

  const hexAmt  = parseFloat(amount) || 0
  const { lpb, bpb, effective } = calcBonuses(hexAmt, duration)
  const tShares = sharePrice > 0 ? (effective / sharePrice) : 0

  const handleStake = async (e: React.FormEvent) => {
    e.preventDefault()
    setStatus({ type: null, message: '' })
    if (!address) { setStatus({ type: 'error', message: 'Wallet not connected.' }); return }
    if (!amount || hexAmt <= 0) { setStatus({ type: 'error', message: 'Enter a valid amount.' }); return }
    if (hexAmt > parseFloat(portfolio.hexBalance)) { setStatus({ type: 'error', message: 'Insufficient HEX balance.' }); return }
    if (duration < 1 || duration > 5555) { setStatus({ type: 'error', message: 'Duration must be 1–5555 days.' }); return }

    if (!connector) { setStatus({ type: 'error', message: 'Wallet not connected.' }); return }

    setLoading(true)
    try {
      const config = NETWORKS[network]
      const data = encodeStakeStart(amount, duration)

      // HEX lives at the same address on both chains — a wrong-chain transaction
      // would NOT revert, it would stake the user's HEX on the wrong network.
      // Fast path via wagmi's cached chain: no async gap before the wallet
      // prompt (IM's popup won't open otherwise).
      await ensureWalletOnChain(network, chain?.id)

      // Raw provider call, not wagmi's sendTransactionAsync — matches every other
      // transaction in this app (mintHedronForAllStakes, sendTx, etc.). wagmi's hook
      // does async prep (gas estimation, chain checks) before calling
      // eth_sendTransaction, and some wallets (Internet Money) only open their
      // confirmation popup / resolve the request when it fires with no async gap
      // after the click — that indirection is what was leaving stakes stuck.
      const provider = getActiveProvider()
      // Reading feeDataRef here is a plain sync property access — never an
      // await — so this preserves the zero-async-gap requirement above.
      const tx: string = await requestTx(provider, { from: address, to: config.hexAddress, data, ...feeDataRef.current })
      setConfirming(true)
      setStatus({ type: 'success', message: 'Transaction submitted — waiting for confirmation…', txHash: tx })

      const confirmed = await waitForTx(tx, network)
      if (!confirmed) {
        setStatus({ type: 'error', message: 'Stake transaction failed on-chain — no HEX was staked. Check the explorer link for details.', txHash: tx })
        return
      }

      setStatus({ type: 'success', message: 'Stake created!', txHash: tx })
      const [newBal, ethResult, plsResult] = await Promise.all([
        getHexBalance(address, network),
        getHexStakes(address, 'ethereum').catch(() => []),
        getHexStakes(address, 'pulse').catch(() => []),
      ])
      setPortfolio({ hexBalance: newBal })
      updateStakes([
        ...ethResult.map(s => formatOnChainStake(s, 'ethereum')),
        ...plsResult.map(s => formatOnChainStake(s, 'pulse')),
      ])
    } catch (err: any) {
      if (err instanceof TxConfirmationTimeout || err instanceof TxStuckOnWalletRpc) {
        // Never say "failed" here — we simply don't know the outcome yet.
        // This exact gap (a timeout read by the user as failure) is what
        // caused real duplicate stakes tonight: the app implied it was safe
        // to retry when the original transaction had actually already gone
        // through. Keep actively watching this specific hash (not just one
        // stale snapshot a few seconds later — see the security review this
        // logic came from) and correct the UI automatically once we know the
        // real outcome, instead of leaving the user to guess indefinitely.
        const flaggedHash = err.hash
        setStatus({ type: 'warning', message: err.message, txHash: flaggedHash })
        ;(async () => {
          const confirmed = await watchTxInBackground(flaggedHash, network)
          // Guard against clobbering a newer attempt's status if the user
          // retried while this old watcher was still running.
          setStatus(prev => prev.txHash !== flaggedHash ? prev : confirmed === true
            ? { type: 'success', message: 'Stake confirmed! It just took longer than usual to land.', txHash: flaggedHash }
            : confirmed === false
              ? { type: 'error', message: 'Stake transaction failed on-chain — no HEX was staked.', txHash: flaggedHash }
              : prev)
          try {
            const [newBal, ethResult, plsResult] = await Promise.all([
              getHexBalance(address, network),
              getHexStakes(address, 'ethereum').catch(() => []),
              getHexStakes(address, 'pulse').catch(() => []),
            ])
            setPortfolio({ hexBalance: newBal })
            updateStakes([
              ...ethResult.map(s => formatOnChainStake(s, 'ethereum')),
              ...plsResult.map(s => formatOnChainStake(s, 'pulse')),
            ])
          } catch { /* best-effort background refresh — leave the warning message as-is on failure */ }
        })()
      } else {
        setStatus({
          type: 'error',
          message: isUserRejection(err) ? 'Transaction cancelled.' : (err?.message || 'Failed to create stake.'),
        })
      }
    } finally {
      setLoading(false)
      setConfirming(false)
    }
  }

  const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 3 })

  return (
    <div className="animate-slideIn" style={{ marginBottom: 24 }}>

      {/* 3-panel grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">

        {/* ── Panel 1: Staking form ────────────────────────────────────── */}
        <form onSubmit={handleStake}>
        <div className="hex-card hex-card-featured" style={{ padding: 'clamp(14px, 4vw, 24px)' }}>
          <h1 className="gradient-text stake-title" style={{ fontSize: 30, fontWeight: 900, letterSpacing: 2, lineHeight: 1 }}>STAKE</h1>
          <p style={{ color: 'var(--text3)', fontSize: 12, marginTop: 4 }}>Lock HEX. Earn T-Shares. Maximize your future.</p>

          {/* Amount */}
          <div style={{ marginTop: 20 }}>
            <div className="stake-amount-header" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span className="hex-label">Stake Amount in HEX</span>
              <span style={{ color: 'var(--text3)', fontSize: 11 }}>
                AVAILABLE: {parseFloat(portfolio.hexBalance).toLocaleString(undefined, { maximumFractionDigits: 3 })} HEX
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#0d0d20', border: '1px solid rgba(255,28,142,0.35)', borderRadius: 6, padding: '10px 14px' }}>
              <HexCoin size={32} />
              <input
                type="text"
                inputMode="decimal"
                value={displayAmount}
                onChange={e => handleAmountChange(e.target.value)}
                placeholder="0"
                style={{ flex: 1, background: 'none', border: 'none', color: '#fff', fontSize: 26, fontWeight: 700, fontFamily: 'Inter,sans-serif', outline: 'none', minWidth: 0 }}
              />
              <span style={{ color: 'var(--text3)', fontWeight: 700, fontSize: 14, marginRight: 8 }}>HEX</span>
              <button type="button" className="btn-max" onClick={() => handleSetMax(portfolio.hexBalance)}>MAX</button>
            </div>
          </div>

          {/* Duration */}
          <div style={{ marginTop: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <span className="hex-label">Stake Length in Days</span>
              <span style={{ color: 'var(--text3)', fontSize: 11 }}>MAX: 5,555 days</span>
            </div>
            {/* Calendar date picker row */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#0d0d20', border: '1px solid rgba(255,28,142,0.35)', borderRadius: 6, padding: '10px 14px', marginBottom: 8 }}>
              <FaCalendarAlt style={{ color: 'var(--pink)', flexShrink: 0 }} />
              <DatePicker endDate={endDate} onChange={handleDateChange} />
            </div>
            {/* Manual days input row */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: '#0d0d20', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 6, padding: '8px 14px' }}>
              <input
                type="text"
                inputMode="numeric"
                value={durationInput}
                onChange={e => {
                  const raw = e.target.value.replace(/[^0-9]/g, '')
                  setDurationInput(raw)
                  if (raw !== '') {
                    const days = Math.min(5555, Math.max(1, parseInt(raw)))
                    setDuration(days)
                    const d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate() + days)
                    setEndDate(d)
                  }
                }}
                onBlur={() => {
                  const val = parseInt(durationInput)
                  if (durationInput === '' || isNaN(val) || val < 1) {
                    setDurationInput('1')
                    setDuration(1)
                    const d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate() + 1)
                    setEndDate(d)
                  } else if (val > 5555) {
                    setDurationInput('5555')
                    setDuration(5555)
                    const d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate() + 5555)
                    setEndDate(d)
                  }
                }}
                style={{ flex: 1, background: 'none', border: 'none', color: '#fff', fontSize: 22, fontWeight: 700, fontFamily: 'Inter,sans-serif', outline: 'none', minWidth: 0 }}
              />
              <span style={{ color: 'var(--text3)', fontWeight: 700, fontSize: 14 }}>DAYS</span>
            </div>
          </div>

          {/* Status messages */}
          {status.type === 'error' && (
            <div style={{ marginTop: 14, padding: '10px 14px', background: 'rgba(255,50,50,0.1)', border: '1px solid rgba(255,50,50,0.3)', borderRadius: 6, color: '#ff7070', fontSize: 13 }}>
              {status.message}
            </div>
          )}
          {status.type === 'warning' && (
            <div style={{ marginTop: 14, padding: '10px 14px', background: 'rgba(255,180,50,0.1)', border: '1px solid rgba(255,180,50,0.3)', borderRadius: 6, color: '#ffc670', fontSize: 13 }}>
              <p>{status.message}</p>
              {status.txHash && (
                <a href={`${explorerBase}/tx/${status.txHash}`} target="_blank" rel="noreferrer"
                  style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#ffc670', fontSize: 11, fontFamily: 'monospace', marginTop: 4 }}>
                  {status.txHash.slice(0, 20)}… <FaExternalLinkAlt />
                </a>
              )}
            </div>
          )}
          {status.type === 'success' && (
            <div style={{ marginTop: 14, padding: '10px 14px', background: 'rgba(57,224,58,0.1)', border: '1px solid rgba(57,224,58,0.3)', borderRadius: 6, fontSize: 13 }}>
              <p style={{ color: 'var(--green)', fontWeight: 700 }}>{status.message}</p>
              {status.txHash && (
                <a href={`${explorerBase}/tx/${status.txHash}`} target="_blank" rel="noreferrer"
                  style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#80e880', fontSize: 11, fontFamily: 'monospace', marginTop: 4 }}>
                  {status.txHash.slice(0, 20)}… <FaExternalLinkAlt />
                </a>
              )}
            </div>
          )}

          {/* Stake button */}
          <button type="submit" className="btn-stake" disabled={loading || hexAmt <= 0} style={{ marginTop: 20 }}>
            {loading
              ? <><FaSpinner style={{ animation: 'spin 1s linear infinite' }} /> {confirming ? 'Confirming on-chain…' : 'Confirm in wallet…'}</>
              : <>STAKE <FaArrowRight /></>
            }
          </button>

          {/* Day info bar */}
          <div className="day-info-bar" style={{ display: 'flex', justifyContent: 'space-around', marginTop: 16, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,0.06)' }}>
            {[
              { label: 'START DAY', value: currentHexDay.toLocaleString() },
              { label: 'LAST FULL DAY', value: duration > 0 ? (currentHexDay + duration - 1).toLocaleString() : '—' },
              { label: 'END DAY', value: duration > 0 ? (currentHexDay + duration).toLocaleString() : '—' },
            ].map(({ label, value }) => (
              <div key={label} style={{ textAlign: 'center' }}>
                <div style={{ color: 'var(--text3)', fontSize: 9, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase' }}>{label}</div>
                <div style={{ color: 'var(--text2)', fontWeight: 700, fontSize: 14, marginTop: 3 }}>{value}</div>
              </div>
            ))}
          </div>
        </div>
        </form>

        {/* ── Panel 2: Stake summary + Share price ─────────────────────── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

          {/* Stake summary */}
          <div className="hex-card" style={{ padding: 20 }}>
            <div className="hex-label" style={{ marginBottom: 14 }}>Stake Summary</div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                {[
                  { label: 'Longer Pays Better', value: `+${fmt(lpb)} HEX` },
                  { label: 'Bigger Pays Better',  value: `+${fmt(bpb)} HEX` },
                  { label: 'Total', value: `${fmt(lpb + bpb)} HEX`, bold: true },
                  { label: 'Effective HEX', value: `${fmt(effective)} HEX`, bold: true },
                ].map(({ label, value, bold }) => (
                  <tr key={label}>
                    <td style={{ color: 'var(--text2)', fontSize: 13, padding: '5px 0' }}>{label}</td>
                    <td style={{ color: bold ? '#fff' : 'var(--text2)', fontWeight: bold ? 700 : 400, fontSize: 13, textAlign: 'right' }}>{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Share price card */}
          <div className="hex-card-purple" style={{ padding: 20 }}>
            <div className="hex-label" style={{ marginBottom: 10 }}>Share Price</div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ color: '#fff', fontSize: 20, fontWeight: 800, lineHeight: 1.2 }}>
                {sharePrice > 0
                  ? <>{sharePrice.toLocaleString(undefined, { maximumFractionDigits: 0 })} <span style={{ color: 'var(--text2)', fontWeight: 400, fontSize: 14 }}>HEX / T-Share</span></>
                  : <span style={{ color: 'var(--text3)', fontSize: 14 }}>Fetching…</span>
                }
              </div>
              <HexCoin size={46} />
            </div>

            <div className="hex-label" style={{ marginTop: 18, marginBottom: 6 }}>Stake T-Shares</div>
            <div style={{ color: '#fff', fontSize: 22, fontWeight: 800 }}>
              {tShares > 0 ? tShares.toLocaleString(undefined, { maximumFractionDigits: 4 }) : '0.000'}
            </div>
          </div>
        </div>

        {/* ── Panel 3: T-Share price chart ─────────────────────────────── */}
        <div className="hex-card tshare-chart-wrap" style={{ padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <span className="hex-label">T-Share Price in $USD <span style={{ opacity: 0.55, textTransform: 'none', letterSpacing: 0 }}>({network === 'pulse' ? 'PulseChain' : 'Ethereum'} · live dot updates every minute)</span></span>
            <span style={{ color: 'var(--text3)', fontSize: 11, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 4, padding: '2px 8px' }}>ALL</span>
          </div>
          <div style={{ height: 170 }}>
            <TShareChart
              liveDay={currentHexDay}
              livePriceUSD={sharePrice > 0 && hexUSDPrice > 0 ? sharePrice * hexUSDPrice : 0}
              history={TSHARE_HISTORY[network]}
            />
          </div>
          <div style={{ display: 'flex', gap: 20, marginTop: 10, fontSize: 11, color: 'var(--text3)' }}>
            <span>DAY: <strong style={{ color: 'var(--text2)' }}>{currentHexDay.toLocaleString()}</strong></span>
            {sharePrice > 0 && hexUSDPrice > 0 && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 10, height: 3, background: 'var(--pink)', display: 'inline-block', borderRadius: 2 }} />
                USD: <strong style={{ color: 'var(--text2)' }}>
                  ${(sharePrice * hexUSDPrice).toLocaleString(undefined, { maximumFractionDigits: 0 })}
                </strong>
              </span>
            )}
            {hexUSDPrice > 0 && (
              <span>HEX: <strong style={{ color: 'var(--text2)' }}>${hexUSDPrice.toLocaleString(undefined, { maximumSignificantDigits: 4 })}</strong></span>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
