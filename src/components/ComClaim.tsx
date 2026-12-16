import { useEffect, useState } from 'react'
import { useNetwork } from 'wagmi'
import { useStore } from '@/store'
import { getComBalance, getHexStakes, encodeMintStartBonus, getActiveProvider, ensureWalletOnChain, requestTx, waitForTx, isUserRejection, NETWORKS, HEX_GENESIS, type RawHexStake } from '@/lib/web3'
import { formatDuration } from '@/utils/formatting'
import { FaCoins, FaBullhorn, FaInfoCircle, FaExternalLinkAlt, FaSpinner, FaCheckCircle } from 'react-icons/fa'

export default function ComClaim() {
  // comPreviews are loaded by StakesHistory and shared, so a claim in either place updates both
  const { address, network, stakes: storeStakes, comPreviews, comPreviewsLoading, markComClaimed } = useStore()
  const { chain } = useNetwork() // wagmi's cached wallet chain — read synchronously on click
  const [comBalance, setComBalance]   = useState('0')
  const [rawStakes, setRawStakes]     = useState<RawHexStake[]>([])
  const [loadingRaw, setLoadingRaw]   = useState(false)
  const [claiming, setClaiming]       = useState(false)
  const [claimingId, setClaimingId]   = useState<string | null>(null)
  const [claimProgress, setClaimProgress] = useState<{ index: number; total: number } | null>(null)
  const [txHashes, setTxHashes]       = useState<string[]>([])
  const [claimedIds, setClaimedIds]   = useState<Set<string>>(new Set())
  const [error, setError]             = useState<string | null>(null)

  const activeStakes = storeStakes.filter(s => s.chain === network && s.stakeIndex !== undefined)
  const explorerBase = NETWORKS[network].explorerUrl

  // Pre-load raw on-chain stakes + COM balance on mount/address change
  // so the claim button can fire immediately without any async gaps.
  useEffect(() => {
    if (!address) return
    let cancelled = false

    const load = async () => {
      setLoadingRaw(true)
      try {
        const [bal, stakes] = await Promise.all([
          getComBalance(address, network),
          getHexStakes(address, network),
        ])
        if (cancelled) return
        setComBalance(bal)
        setRawStakes(stakes)
      } catch {
        // silently ignore
      } finally {
        if (!cancelled) setLoadingRaw(false)
      }
    }

    load()
    return () => { cancelled = true }
  }, [address, network])

  // Refresh the balance whenever a claim lands, including from the stakes table
  const claimedCount = Object.values(comPreviews).filter(p => p.status === 'claimed').length
  useEffect(() => {
    if (!address) return
    getComBalance(address, network).then(setComBalance).catch(() => {})
  }, [address, network, claimedCount])

  // A stake is worth attempting only if its preview is still unknown (not
  // loaded yet — don't block on missing data) or the contract confirms a
  // positive payout. previewComAmount already mirrors every one of the
  // contract's own require()s (180+ day minimum, 10000+ shares, not already
  // claimed, and — critically — the stake must be past its lockedDay, i.e.
  // not created today), so anything else means the mint is guaranteed to revert.
  const isEligible = (stake: typeof activeStakes[0]) => {
    const preview = comPreviews[stake.id]
    return preview === undefined || preview.status === 'eligible'
  }

  type ClaimOutcome = 'success' | 'rejected' | 'failed'

  // Claim COM for a single stake using the wallet the user actually connected
  // with (WalletConnect included) — never the window.ethereum global, which
  // belongs to whichever extension claimed it last. Returns the outcome so a
  // batch caller can stop instead of immediately firing the next stake's
  // wallet prompt after a rejection.
  const claimSingle = async (storeStake: typeof activeStakes[0]): Promise<ClaimOutcome> => {
    if (!address || claiming) return 'failed'

    const raw = rawStakes.find(r => r.stakeIndex === storeStake.stakeIndex)
    if (!raw) { setError('Stake details not loaded yet. Please wait a moment and try again.'); return 'failed' }

    setError(null)
    setClaiming(true)
    setClaimingId(storeStake.id)

    try {
      // Fast path: when wagmi's cached chain already matches, this returns with
      // no provider round-trip, so eth_sendTransaction fires with no async gap
      // after the click — IM's popup won't open otherwise.
      await ensureWalletOnChain(network, chain?.id)
      const provider = getActiveProvider()
      const config = NETWORKS[network]
      const hash = await requestTx(provider, { from: address, to: config.comAddress, data: encodeMintStartBonus(raw.stakeIndex, raw.stakeId, address) })
      if (hash) {
        const confirmed = await waitForTx(hash, network)
        if (!confirmed) {
          setError('COM mint transaction failed on-chain — the bonus may already be claimed or the stake may not be eligible.')
          return 'failed'
        }
        setTxHashes(prev => [...prev, hash])
        setClaimedIds(prev => new Set([...prev, storeStake.id]))
        markComClaimed(storeStake.id)
        return 'success'
      }
      return 'failed'
    } catch (err: any) {
      const rejected = isUserRejection(err)
      setError(rejected ? 'Transaction cancelled.' : (err?.message ?? 'COM mint failed.'))
      return rejected ? 'rejected' : 'failed'
    } finally {
      setClaiming(false)
      setClaimingId(null)
    }
  }

  const hasStakes      = activeStakes.length > 0
  const eligibleUnclaimed = activeStakes.filter(s => !claimedIds.has(s.id) && isEligible(s))
  const unclaimedCount = eligibleUnclaimed.length
  const claimingStake  = claimingId ? activeStakes.find(s => s.id === claimingId) : null

  return (
    <div className="card-glass p-6 md:p-8 animate-slideIn">
      <div className="flex items-center justify-between gap-3 mb-5">
        <div className="flex items-center gap-3 min-w-0">
          <FaBullhorn className="text-yellow-400 text-xl flex-shrink-0" />
          <div>
            <h3 className="text-xl font-bold">Claim COM</h3>
            <p className="text-xs text-gray-400">Communis — rewarding long-term HEX stakers</p>
          </div>
        </div>
        <img src="/communis-logo.png" alt="Communis" className="w-14 h-14 md:w-20 md:h-20 flex-shrink-0 object-contain" />
      </div>

      {/* Claim-all button pinned to the top so long stake lists never hide it.
          Only ever attempts stakes already known eligible — and stops the
          chain the moment the user rejects one, instead of immediately
          firing the next stake's wallet prompt. */}
      <button
        onClick={async () => {
          const queue = eligibleUnclaimed
          for (let i = 0; i < queue.length; i++) {
            setClaimProgress({ index: i + 1, total: queue.length })
            const outcome = await claimSingle(queue[i])
            if (outcome === 'rejected') break
          }
          setClaimProgress(null)
        }}
        disabled={claiming || loadingRaw || comPreviewsLoading || !hasStakes || unclaimedCount === 0}
        className="w-full py-3 px-6 rounded-lg font-semibold flex items-center justify-center gap-2 transition-all mb-4"
        style={{
          background: hasStakes && unclaimedCount > 0 ? 'rgba(234,179,8,0.15)' : 'rgba(255,255,255,0.05)',
          border:     hasStakes && unclaimedCount > 0 ? '1px solid rgba(234,179,8,0.4)' : '1px solid rgba(255,255,255,0.08)',
          color:      hasStakes && unclaimedCount > 0 ? '#fde047' : 'var(--text3)',
          cursor:     hasStakes && unclaimedCount > 0 && !claiming ? 'pointer' : 'not-allowed',
        }}
      >
        {claiming
          ? <><FaSpinner style={{ animation: 'spin 1s linear infinite' }} />
              {claimingStake
                ? `Confirming ${parseFloat(claimingStake.hexAmount).toLocaleString(undefined, { maximumFractionDigits: 0 })} HEX · ${claimingStake.duration}d${claimProgress ? ` (${claimProgress.index}/${claimProgress.total})` : ''}…`
                : 'Confirm in wallet…'}
            </>
          : <><FaCoins />
              {!hasStakes ? 'No Stakes Found'
                : unclaimedCount > 0 ? `Claim COM for All ${unclaimedCount} Stake${unclaimedCount !== 1 ? 's' : ''}`
                : activeStakes.every(s => claimedIds.has(s.id)) ? '✓ All Stakes Claimed'
                : 'No COM Available Right Now'}
            </>
        }
      </button>

      {error && (
        <div className="p-3 rounded-lg mb-4 text-sm"
          style={{ background: 'rgba(255,50,50,0.08)', border: '1px solid rgba(255,50,50,0.25)', color: '#ff8080' }}>
          {error}
        </div>
      )}

      {txHashes.length > 0 && (
        <div className="p-3 rounded-lg mb-4 text-sm space-y-1"
          style={{ background: 'rgba(57,224,58,0.08)', border: '1px solid rgba(57,224,58,0.25)', color: 'var(--green)' }}>
          <p className="font-semibold">COM minted for {txHashes.length} stake{txHashes.length !== 1 ? 's' : ''}!</p>
          {txHashes.map((h, i) => (
            <a key={i} href={`${explorerBase}/tx/${h}`} target="_blank" rel="noreferrer"
              className="flex items-center gap-1 text-xs font-mono hover:underline" style={{ color: '#80e880' }}>
              {h.slice(0, 18)}… <FaExternalLinkAlt />
            </a>
          ))}
        </div>
      )}

      {/* COM balance */}
      <div className="text-center p-4 mb-4 rounded-lg"
        style={{ background: 'rgba(234,179,8,0.08)', border: '1px solid rgba(234,179,8,0.25)' }}>
        <p className="text-gray-400 text-xs mb-1">Your COM Balance</p>
        <p className="text-3xl font-bold" style={{ color: '#fde047' }}>
          {parseFloat(comBalance).toLocaleString(undefined, { maximumFractionDigits: 2 })} COM
        </p>
        <p className="text-xs text-gray-400 mt-1">
          {hasStakes
            ? `${activeStakes.length} active stake${activeStakes.length !== 1 ? 's' : ''} on ${network === 'pulse' ? 'PulseChain' : 'Ethereum'}`
            : 'No active HEX stakes on this network'}
        </p>
      </div>

      {/* Info */}
      <div className="flex gap-2 items-start p-3 rounded-lg mb-4 text-xs"
        style={{ background: 'rgba(234,179,8,0.07)', border: '1px solid rgba(234,179,8,0.18)', color: '#fde047' }}>
        <FaInfoCircle className="mt-0.5 flex-shrink-0" />
        <span>COM start bonus is minted once per stake. For 365+ day stakes, a COM end bonus also becomes claimable within 37 days after the stake's due date — claim it in the Active Stakes table before ending your stake. If the contract rejects a claim, the error will appear above.</span>
      </div>

      {/* Per-stake rows */}
      {hasStakes && (
        <div className="space-y-2 mb-4">
          {activeStakes.map(stake => {
            const comPreview = comPreviews[stake.id]
            // 'claimed' means the contract itself already recorded a payout for
            // this stake — could be from a previous session, or another dApp
            // entirely — not just claims made in this browser tab.
            const alreadyClaimedOnChain = comPreview?.status === 'claimed'
            const isClaimed = claimedIds.has(stake.id) || alreadyClaimedOnChain
            const isBusy    = claiming && claimingId === stake.id
            const comAmt    = comPreview?.status === 'eligible' ? parseFloat(comPreview.amount) : null

            const eligibilityNote = (() => {
              if (!comPreview || isClaimed) return null
              switch (comPreview.status) {
                case 'eligible':
                  return comAmt !== null
                    ? { text: `≈ ${comAmt.toLocaleString(undefined, { maximumFractionDigits: 2 })} COM`, color: '#fde047' }
                    : null
                case 'too-short':
                  return { text: 'Not eligible — stake shorter than 180 days', color: 'var(--text3)' }
                case 'too-small':
                  return { text: 'Not eligible — stake too small (min 10,000 shares)', color: 'var(--text3)' }
                case 'not-active-yet': {
                  const eligibleAtMs = stake.startDay != null ? (HEX_GENESIS + stake.startDay * 86400) * 1000 : null
                  return {
                    text: eligibleAtMs !== null
                      ? `Not active yet — eligible in ~${formatDuration(eligibleAtMs - Date.now())}`
                      : 'Not active yet',
                    color: 'var(--text3)',
                  }
                }
                default:
                  return { text: 'Not eligible for COM', color: 'var(--text3)' }
              }
            })()

            return (
              <div key={stake.id} className="flex items-center justify-between p-3 rounded-lg"
                style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                <div>
                  <p className="text-sm font-semibold text-white">
                    {parseFloat(stake.hexAmount).toLocaleString(undefined, { maximumFractionDigits: 0 })} HEX
                    <span className="ml-2 text-xs" style={{ color: 'var(--text3)' }}>{stake.duration} days</span>
                  </p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text3)' }}>
                    {stake.tShares} T-Shares · {(stake.pctComplete ?? 0).toFixed(1)}% complete
                  </p>
                  {eligibilityNote && (
                    <p className="text-xs mt-1 font-semibold" style={{ color: eligibilityNote.color }}>
                      {eligibilityNote.text}
                    </p>
                  )}
                </div>

                {isClaimed ? (
                  <span className="flex items-center gap-1 text-xs font-semibold" style={{ color: 'var(--green)' }}>
                    <FaCheckCircle /> Claimed
                  </span>
                ) : isBusy ? (
                  <span className="flex items-center gap-1 text-xs" style={{ color: '#fde047' }}>
                    <FaSpinner style={{ animation: 'spin 1s linear infinite' }} /> Confirm…
                  </span>
                ) : null}
              </div>
            )
          })}
        </div>
      )}

      <p className="text-xs text-center mt-3" style={{ color: 'var(--text3)' }}>
        Gas required · <code>mintStartBonus</code> ·{' '}
        <a href={`${explorerBase}/address/${NETWORKS[network].comAddress}`} target="_blank" rel="noreferrer"
          className="hover:underline" style={{ color: '#fde047' }}>
          {NETWORKS[network].comAddress.slice(0, 6)}…{NETWORKS[network].comAddress.slice(-4)}
        </a>
      </p>
    </div>
  )
}
