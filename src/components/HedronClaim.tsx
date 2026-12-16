import { useEffect, useRef, useState } from 'react'
import { useNetwork } from 'wagmi'
import { formatUnits } from 'ethers'
import { useStore } from '@/store'
import {
  getHexStakes, getHedronBalance, previewHedronMints, encodeMintNative, requestTx, getActiveProvider,
  ensureWalletOnChain, waitForTx, watchTxInBackground, isUserRejection, NETWORKS, HEX_GENESIS,
  type RawHexStake, type HedronPreview,
} from '@/lib/web3'
import { formatDuration } from '@/utils/formatting'
import { FaCrown, FaGift, FaStar, FaInfoCircle, FaExternalLinkAlt, FaClock, FaCheck, FaSpinner, FaExclamationTriangle } from 'react-icons/fa'

type ClaimRecord = { stakeId: number; hash: string; status: 'pending' | 'ok' | 'failed' | 'unknown' }

// Re-check claimable amounts every Nth 30s refresh (~5 min) — HDRN accrues daily,
// and 25+ eth_calls on every tick would hammer the public RPC.
const PREVIEW_EVERY_N_LOADS = 10

const fmtHdrn = (raw: bigint) =>
  parseFloat(formatUnits(raw, 9)).toLocaleString(undefined, { maximumFractionDigits: 2 })

export default function HedronClaim() {
  const { address, network, stakes: storeStakes } = useStore()
  const { chain } = useNetwork() // wagmi's cached wallet chain — read synchronously on click
  const [hedronBalance, setHedronBalance] = useState('0')
  const [netStakes, setNetStakes] = useState<RawHexStake[]>([])
  const [previews, setPreviews] = useState<Record<number, HedronPreview>>({})
  const [claims, setClaims] = useState<ClaimRecord[]>([])
  const [skipped, setSkipped] = useState<number[]>([])
  const [waiting, setWaiting] = useState(false) // waiting on the wallet to approve
  const [waitingId, setWaitingId] = useState<number | null>(null) // stakeId awaiting wallet approval
  const [error, setError] = useState<string | null>(null)
  const waitingRef = useRef(false)
  // Show a "can't see your wallet?" hint if the wallet hasn't answered in a few seconds
  const [slowWallet, setSlowWallet] = useState(false)
  useEffect(() => {
    if (!waiting) { setSlowWallet(false); return }
    const t = setTimeout(() => setSlowWallet(true), 8_000)
    return () => clearTimeout(t)
  }, [waiting])

  const stakeCount = netStakes.length

  // A brand-new HEX stake locks in on the NEXT HEX day, and Hedron's mintNative
  // reverts before then ("HDRN: cannot mint against a pending HEX stake").
  const currentHexDay = Math.floor((Date.now() / 1000 - HEX_GENESIS) / 86400)
  const eligibleStakes = netStakes.filter(s => s.lockedDay <= currentHexDay)
  const pendingStakes = netStakes.filter(s => s.lockedDay > currentHexDay)
  const nextEligibleAtMs = pendingStakes.length
    ? Math.min(...pendingStakes.map(s => (HEX_GENESIS + s.lockedDay * 86400) * 1000))
    : null

  // Stakes already submitted this session (a failed one drops back into the queue;
  // an unresolved one does NOT, so we never stack a second claim on top of it).
  const submittedIds = new Set(claims.filter(c => c.status !== 'failed').map(c => c.stakeId))
  // Queue = eligible stakes the preview says have HDRN to claim (or that we
  // couldn't check), minus anything already submitted or skipped.
  const queue = eligibleStakes.filter(s => {
    if (submittedIds.has(s.stakeId) || skipped.includes(s.stakeId)) return false
    const p = previews[s.stakeId]
    return p === undefined || p === 'unknown' || (typeof p === 'bigint' && p > 0n)
  })
  const totalClaimable = queue.reduce((sum, s) => {
    const p = previews[s.stakeId]
    return typeof p === 'bigint' ? sum + p : sum
  }, 0n)
  const doneCount = submittedIds.size

  // New wallet/network = fresh session
  useEffect(() => {
    setClaims([]); setSkipped([]); setError(null); setPreviews({})
  }, [address, network])

  useEffect(() => {
    if (!address) return
    let cancelled = false
    let loads = 0

    const load = async () => {
      try {
        const [balance, stakes] = await Promise.all([
          getHedronBalance(address, network),
          getHexStakes(address, network).catch(() => [] as RawHexStake[]),
        ])
        if (cancelled) return
        setHedronBalance(balance)
        setNetStakes(stakes)
        if (loads++ % PREVIEW_EVERY_N_LOADS === 0) {
          const day = Math.floor((Date.now() / 1000 - HEX_GENESIS) / 86400)
          const active = stakes.filter(s => s.lockedDay <= day)
          // Best effort: if the check fails, every stake stays claimable.
          const p = active.length ? await previewHedronMints(address, network, active).catch(() => ({})) : {}
          if (!cancelled) setPreviews(p)
        }
      } catch {
        // silently ignore RPC errors on load
      }
    }

    load()
    const interval = setInterval(load, 30_000)
    return () => { cancelled = true; clearInterval(interval) }
  }, [address, network])

  // Follows one claim to its on-chain outcome without blocking the next click.
  const trackClaim = async (stakeId: number, hash: string, net: 'ethereum' | 'pulse') => {
    const setStatus = (status: ClaimRecord['status']) =>
      setClaims(cs => cs.map(c => (c.hash === hash ? { ...c, status } : c)))
    let ok: boolean | null
    try {
      ok = await waitForTx(hash, net)
    } catch {
      // Outcome unknown (slow network/RPC) — never call it failed; keep watching.
      setStatus('unknown')
      ok = await watchTxInBackground(hash, net)
      if (ok === null) return
    }
    setStatus(ok ? 'ok' : 'failed')
    if (ok) {
      setPreviews(p => ({ ...p, [stakeId]: 0n }))
      if (address) getHedronBalance(address, net).then(setHedronBalance).catch(() => {})
    }
  }

  // One stake per click. Every wallet prompt comes straight from a click, so
  // wallets that only open their popup on a direct user action (Internet Money)
  // work every time — the old claim-all loop stalled after the first prompts.
  const claimStake = async (stake: RawHexStake | undefined) => {
    if (!address || waitingRef.current || !stake) return
    waitingRef.current = true
    setWaiting(true)
    setWaitingId(stake.stakeId)
    setError(null)
    try {
      // Fast path via wagmi's cached chain — no async gap before the wallet prompt.
      // Hedron is at the same address on both chains, so the chain must be pinned.
      await ensureWalletOnChain(network, chain?.id)
      const hash = await requestTx(getActiveProvider(), {
        from: address,
        to: NETWORKS[network].hedronAddress,
        data: encodeMintNative(stake.stakeIndex, stake.stakeId),
      })
      setClaims(cs => [{ stakeId: stake.stakeId, hash, status: 'pending' }, ...cs])
      trackClaim(stake.stakeId, hash, network)
    } catch (err: any) {
      setError(isUserRejection(err)
        ? 'Transaction cancelled. Click the button to try this stake again, or skip it.'
        : (err?.message ?? "HDRN claim didn't work — please try again."))
    } finally {
      waitingRef.current = false
      setWaiting(false)
      setWaitingId(null)
    }
  }

  const skipCurrent = () => {
    if (queue[0]) setSkipped(s => [...s, queue[0].stakeId])
    setError(null)
  }

  const hasStakes = stakeCount > 0
  const canClaim = queue.length > 0 && !waiting
  const explorerBase = NETWORKS[network].explorerUrl
  const currentPreview = queue[0] ? previews[queue[0].stakeId] : undefined

  return (
    <div className="card-glass p-6 md:p-8 animate-slideIn">
      <div className="flex items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-3 min-w-0">
          <FaCrown className="text-purple-400 text-xl flex-shrink-0" />
          <h3 className="text-xl md:text-2xl font-bold">Claim Hedron</h3>
        </div>
        <img src="/hedron-logo.png" alt="Hedron" className="w-14 h-14 md:w-20 md:h-20 flex-shrink-0 object-contain" />
      </div>

      <div className="space-y-5">
        {/* Claim button pinned to the top so long stake lists never hide it */}
        <div>
          <button
            onClick={() => claimStake(queue[0])}
            disabled={!canClaim}
            className={`w-full py-3 px-6 rounded-lg font-semibold flex items-center justify-center gap-2 transition-all ${
              !canClaim && !waiting ? 'bg-white/10 text-gray-500 cursor-not-allowed' : 'btn-primary'
            }`}
          >
            {waiting ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Confirm in wallet…
              </>
            ) : (
              <>
                <FaCrown />
                {!hasStakes
                  ? 'No Stakes Found'
                  : eligibleStakes.length === 0
                  ? 'Not Active Yet'
                  : queue.length === 0
                  ? (doneCount > 0 ? 'All Claimed — Nothing Left' : 'Nothing to Claim Right Now')
                  : `Claim HDRN — Stake ${doneCount + 1} of ${doneCount + queue.length}`}
              </>
            )}
          </button>
          {queue.length > 0 && (
            <p className="text-xs text-center text-gray-400 mt-2">
              {typeof currentPreview === 'bigint' && <>This stake: <strong className="text-purple-300">{fmtHdrn(currentPreview)} HDRN</strong> · </>}
              {totalClaimable > 0n && <>{fmtHdrn(totalClaimable)} HDRN left to claim · </>}
              One click and one wallet confirmation per stake
            </p>
          )}
        </div>

        {slowWallet && (
          <div className="p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/30 text-xs text-yellow-200 space-y-1">
            <p className="font-semibold">Don’t see your wallet?</p>
            <p>1. Look for a separate, small wallet window. Internet Money opens its approval window at the right edge of your browser, and it can end up hidden behind it. In Chrome, open the <strong>Window</strong> menu at the top of the screen to find it.</p>
            <p>2. If that window shows an old request, approve or reject it, or close the window. Your wallet will then open a fresh one for this claim.</p>
            <p>3. If there’s no wallet window at all, disconnect your wallet on this site, reload, reconnect, and try again.</p>
          </div>
        )}

        {pendingStakes.length > 0 && nextEligibleAtMs !== null && (
          <div className="p-3 rounded-lg bg-purple-500/10 border border-purple-500/25 text-xs text-purple-200 flex items-start gap-2">
            <FaClock className="mt-0.5 flex-shrink-0" />
            <span>
              {pendingStakes.length} stake{pendingStakes.length !== 1 ? 's' : ''} not active yet — new stakes only become claimable on the next HEX day. Earliest becomes eligible in about{' '}
              <strong className="text-white">{formatDuration(nextEligibleAtMs - Date.now())}</strong>.
            </span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-300">
            {error}
            {queue.length > 0 && (
              <button onClick={skipCurrent} className="block mt-2 text-xs underline text-red-200 hover:text-white">
                Skip this stake
              </button>
            )}
          </div>
        )}

        {claims.length > 0 && (
          <div className="p-3 rounded-lg bg-white/5 border border-white/10 text-xs space-y-1.5 max-h-48 overflow-y-auto">
            {claims.map(c => (
              <div key={c.hash} className="flex items-center gap-2">
                {c.status === 'ok' ? <FaCheck className="text-green-400 flex-shrink-0" />
                  : c.status === 'failed' ? <FaExclamationTriangle className="text-red-400 flex-shrink-0" />
                  : <FaSpinner className="text-purple-300 animate-spin flex-shrink-0" />}
                <span className={c.status === 'ok' ? 'text-green-300' : c.status === 'failed' ? 'text-red-300' : 'text-gray-300'}>
                  Stake #{c.stakeId}: {c.status === 'ok' ? 'HDRN claimed'
                    : c.status === 'failed' ? 'failed — back in the queue to retry'
                    : c.status === 'unknown' ? 'still confirming — don’t resubmit'
                    : 'confirming…'}
                </span>
                <a href={`${explorerBase}/tx/${c.hash}`} target="_blank" rel="noreferrer"
                  className="ml-auto flex items-center gap-1 font-mono text-gray-400 hover:text-white">
                  {c.hash.slice(0, 10)}… <FaExternalLinkAlt className="flex-shrink-0" />
                </a>
              </div>
            ))}
          </div>
        )}

        {/* HDRN balance */}
        <div className="text-center p-5 bg-gradient-to-br from-purple-500/10 to-pink-500/10 border border-purple-500/30 rounded-lg">
          <p className="text-gray-400 text-sm mb-1">Your HDRN Balance</p>
          <p className="text-3xl md:text-4xl font-bold text-purple-400">
            {parseFloat(hedronBalance).toLocaleString(undefined, { maximumFractionDigits: 2 })} HDRN
          </p>
          <p className="text-xs text-gray-400 mt-2">
            {hasStakes
              ? `${stakeCount} active HEX stake${stakeCount !== 1 ? 's' : ''} on ${network === 'pulse' ? 'PulseChain' : 'Ethereum'}`
              : `No active HEX stakes on ${network === 'pulse' ? 'PulseChain' : 'Ethereum'}`}
          </p>
        </div>

        {/* How it works */}
        <div className="flex gap-2 items-start p-3 rounded-lg bg-purple-500/10 border border-purple-500/20 text-xs text-purple-300">
          <FaInfoCircle className="mt-0.5 flex-shrink-0" />
          <span>
            Hedron (HDRN) accrues daily on each active HEX stake and is minted with the Hedron contract's Mint Native function. A stake only becomes mintable starting the HEX day <em>after</em> it was created. Stakes with nothing to claim are skipped automatically.
          </span>
        </div>

        {/* Per-stake rows — claim any single stake, like the COM panel */}
        {netStakes.length > 0 && (
          <div className="space-y-2">
            {[...netStakes].sort((a, b) => a.stakeIndex - b.stakeIndex).map(raw => {
              const info = storeStakes.find(st => st.id === `${network}-${raw.stakeId}`)
              const hexAmt = info ? parseFloat(info.hexAmount) : Number(raw.stakedHearts) / 1e8
              const p = previews[raw.stakeId]
              const claim = claims.find(c => c.stakeId === raw.stakeId && c.status !== 'failed')
              const notActive = raw.lockedDay > currentHexDay
              const busy = waitingId === raw.stakeId
              const claimable = !notActive && !claim && (p === undefined || p === 'unknown' || (typeof p === 'bigint' && p > 0n))
              const note = claim ? null
                : notActive ? { text: `Not active yet — claimable in ~${formatDuration((HEX_GENESIS + raw.lockedDay * 86400) * 1000 - Date.now())}`, color: 'var(--text3)' }
                : typeof p === 'bigint' && p > 0n ? { text: `≈ ${fmtHdrn(p)} HDRN to claim`, color: '#c9a2ff' }
                : p === 0n ? { text: 'Nothing to claim yet — check back tomorrow', color: 'var(--text3)' }
                : p === 'revert' ? { text: 'Not claimable right now', color: 'var(--text3)' }
                : null
              return (
                <div key={raw.stakeId} className="flex items-center justify-between gap-3 p-3 rounded-lg"
                  style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">
                      {hexAmt.toLocaleString(undefined, { maximumFractionDigits: 0 })} HEX
                      <span className="ml-2 text-xs" style={{ color: 'var(--text3)' }}>{raw.stakedDays} days</span>
                    </p>
                    {info && (
                      <p className="text-xs mt-0.5" style={{ color: 'var(--text3)' }}>
                        {info.tShares} T-Shares · {(info.pctComplete ?? 0).toFixed(1)}% complete
                      </p>
                    )}
                    {note && <p className="text-xs mt-1 font-semibold" style={{ color: note.color }}>{note.text}</p>}
                  </div>
                  {busy ? (
                    <span className="flex items-center gap-1 text-xs flex-shrink-0 text-purple-300">
                      <FaSpinner className="animate-spin" /> Confirm in wallet…
                    </span>
                  ) : claim?.status === 'ok' ? (
                    <span className="flex items-center gap-1 text-xs font-semibold flex-shrink-0" style={{ color: 'var(--green)' }}>
                      <FaCheck /> Claimed
                    </span>
                  ) : claim ? (
                    <span className="flex items-center gap-1 text-xs flex-shrink-0 text-purple-300">
                      <FaSpinner className="animate-spin" /> Confirming…
                    </span>
                  ) : claimable ? (
                    <button className="btn-claim-hdrn flex-shrink-0" onClick={() => claimStake(raw)} disabled={waiting}>
                      Claim HDRN
                    </button>
                  ) : null}
                </div>
              )
            })}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          {[
            { icon: FaStar, label: 'Per Stake', value: 'Mint Native' },
            { icon: FaGift, label: 'Earn', value: 'HDRN tokens' }
          ].map((b, i) => {
            const Icon = b.icon
            return (
              <div key={i} className="bg-white/5 p-3 rounded-lg border border-white/10">
                <Icon className="text-purple-400 mb-1" />
                <p className="text-xs font-semibold text-gray-300">{b.label}</p>
                <p className="text-xs text-gray-400">{b.value}</p>
              </div>
            )
          })}
        </div>

        <p className="text-xs text-center text-gray-500">
          Gas required. Each click claims one stake with one transaction to the Hedron contract.
        </p>
      </div>
    </div>
  )
}
