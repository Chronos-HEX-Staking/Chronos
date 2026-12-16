import { useState, useEffect } from 'react'
import { useAccount, useNetwork } from 'wagmi'
import { formatUnits } from 'ethers'
import { useStore } from '@/store'
import { encodeStakeEnd, encodeMintNative, encodeMintStartBonus, encodeMintEndBonus, previewComAmount, previewComEndBonus, previewHedronMints, requestTx, WALLET_TX_TIMEOUT_MS, getActiveProvider, getHexStakes, formatOnChainStake, ensureWalletOnChain, waitForTx, isUserRejection, getAccruedHexForUser, NETWORKS, getDailyHEXPerTShare, HEX_GENESIS, type ComPreview, type HedronPreview } from '@/lib/web3'
import { FaExternalLinkAlt, FaSpinner, FaLock, FaUnlock, FaBolt } from 'react-icons/fa'
import { PULSECHAIN_LOGO } from '@/assets/pulsechainLogo'

function PulseChainLogo({ size = 22 }: { size?: number }) {
  return (
    <img src={PULSECHAIN_LOGO} width={size} height={size} alt="PulseChain" style={{ display: 'inline-block', objectFit: 'contain' }} />
  )
}

function EthereumLogo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <circle cx="16" cy="16" r="16" fill="#627EEA" />
      <path d="M16 5.5v8.28l7 3.12L16 5.5Z" fill="white" fillOpacity="0.6" />
      <path d="M16 5.5L9 16.9l7-3.12V5.5Z" fill="white" />
      <path d="M16 21.97v4.52l7.01-9.7L16 21.97Z" fill="white" fillOpacity="0.6" />
      <path d="M16 26.49v-4.52l-7-5.18 7 9.7Z" fill="white" />
      <path d="M16 20.76l7-4.1-7-3.12v7.22Z" fill="white" fillOpacity="0.2" />
      <path d="M9 16.66l7 4.1v-7.22l-7 3.12Z" fill="white" fillOpacity="0.6" />
    </svg>
  )
}


function HexIcon() {
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
      <polygon points="24,3 43,13 43,35 24,45 5,35 5,13"
        stroke="rgba(255,28,142,0.4)" strokeWidth="1.5" fill="rgba(255,28,142,0.06)" />
    </svg>
  )
}

/** Convert a HEX day number to a human-readable calendar date, e.g. "Jun 2, 2026" */
function hexDayToDate(hexDay: number): string {
  const ms = (HEX_GENESIS + hexDay * 86400) * 1000
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function ProgressCell({ pct }: { pct: number }) {
  return (
    <div style={{ minWidth: 90 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
        <span style={{ color: 'var(--green)', fontSize: 11, fontWeight: 700 }}>
          {pct.toFixed(2)}%
        </span>
      </div>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
    </div>
  )
}

type PendingStake = { id: string; stakeIndex: number; chain: 'ethereum' | 'pulse'; isEmergency?: boolean; pctComplete?: number; hexAmount?: string; duration?: number; endDay?: number; tShares?: string; accruedHex?: number }

function withTimeout<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(msg)), ms))])
}

// Warns about COM that ending this stake would give up. An available end bonus
// already includes any unclaimed start bonus, so only one of the two is shown.
function ComWarning({ preview, endBonus }: { preview?: ComPreview; endBonus?: string }) {
  const fmt = (amount: string) => parseFloat(amount).toLocaleString(undefined, { maximumFractionDigits: 2 })
  const message = !preview || preview.status === 'unknown' || endBonus === 'unknown'
    ? <>We couldn't check this stake's COM. Any COM you haven't claimed can't be claimed once the stake ends, so reload the page or check <a href="https://communis.app" target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>communis.app</a> first.</>
    : endBonus
    ? <>This stake has about <strong>{fmt(endBonus)} COM</strong> in end bonus available. It can't be claimed once the stake ends — cancel and press <strong>Claim COM End</strong> in the Active Stakes table first.</>
    : preview.status === 'eligible'
    ? <>This stake has about <strong>{fmt(preview.amount)} COM</strong> in start bonus to claim, and it can't be claimed once the stake ends. Cancel and press <strong>Claim COM Start</strong> first.</>
    : null
  if (!message) return null
  return (
    <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 8, fontSize: 13, background: 'rgba(255,180,19,0.08)', border: '1px solid rgba(255,180,19,0.4)', color: '#ffb413' }}>
      ⚠ {message}
    </div>
  )
}

// Early-end penalty estimate, following the HEX contract's rule: the penalty equals
// the stake's earnings over max(90, ceil(stakedDays / 2)) days. If fewer days have been
// served, the missing days are estimated at the current daily rate. The penalty can
// exceed the earnings, so it can take part of the principal too.
function estimateEarlyEnd(principal: number, stakedDays: number, servedDays: number, earnedSoFar: number, dailyHex: number) {
  const penaltyDays = Math.max(90, Math.ceil(stakedDays / 2))
  let penalty: number
  if (servedDays <= 0) penalty = dailyHex * penaltyDays
  else if (servedDays < penaltyDays) penalty = earnedSoFar + dailyHex * (penaltyDays - servedDays)
  else penalty = earnedSoFar * (penaltyDays / servedDays)
  penalty = Math.min(penalty, principal + earnedSoFar)
  const returned = Math.max(0, principal + earnedSoFar - penalty)
  return { penaltyDays, penalty, returned, principalLoss: Math.max(0, penalty - earnedSoFar) }
}

export default function StakesHistory() {
  const { connector } = useAccount()
  const { chain } = useNetwork() // wagmi's cached wallet chain — read synchronously on click
  const { stakes, network, address, updateStakes, comPreviews, comPreviewsLoading, setComPreviews, markComClaimed } = useStore()
  const [confirmEndModal, setConfirmEndModal] = useState<PendingStake | null>(null)
  const [emergencyModal, setEmergencyModal]   = useState<PendingStake | null>(null)
  const [emergencyConfirmed, setEmergencyConfirmed] = useState(false)
  const [comAckFor, setComAckFor] = useState<string | null>(null) // stake id whose COM loss the user has acknowledged
  const [ending, setEnding]               = useState<string | null>(null)
  // 'hedron' = step 1 of End Stake (auto HDRN claim), 'claim' = standalone Claim HDRN button, 'com' = Claim COM start bonus, 'com-end' = Claim COM end bonus
  const [endingStep, setEndingStep]       = useState<'hedron' | 'claim' | 'com' | 'com-end' | 'end' | null>(null)
  const [txHash, setTxHash]               = useState<string | null>(null)
  const [txChain, setTxChain]             = useState<'ethereum' | 'pulse'>('ethereum')
  const [error, setError]                 = useState<string | null>(null)
  const [hdrnOutcome, setHdrnOutcome]     = useState<{ ok: boolean; message: string } | null>(null)
  const [claimResult, setClaimResult]         = useState<{ ok: boolean; message: string; hash: string; chain: 'ethereum' | 'pulse' } | null>(null)
  const [dailyRates, setDailyRates]       = useState({ ethereum: 0, pulse: 0 })
  // Exact accrued HEX per stake (from on-chain dailyData), keyed by chain → stakeId
  const [accrued, setAccrued] = useState<{ ethereum: Record<number, number>; pulse: Record<number, number> }>({ ethereum: {}, pulse: {} })
  // Claim COM / Claim HDRN open this first, so the amount and any warning show before the wallet does
  const [claimModal, setClaimModal]       = useState<{ token: 'com' | 'com-end' | 'hdrn'; stake: PendingStake; duration: number } | null>(null)
  const [hdrnPreviews, setHdrnPreviews]   = useState<Record<number, HedronPreview>>({}) // raw stakeId → claimable HDRN
  const [comEndBonuses, setComEndBonuses] = useState<Record<string, string>>({}) // StakeData.id → end bonus still available
  // Show a "can't see your wallet?" hint if the wallet hasn't answered in a few seconds
  const [awaitingWallet, setAwaitingWallet] = useState(false)
  const [slowWallet, setSlowWallet]       = useState(false)

  useEffect(() => {
    if (!awaitingWallet) { setSlowWallet(false); return }
    const t = setTimeout(() => setSlowWallet(true), 8_000)
    return () => clearTimeout(t)
  }, [awaitingWallet])

  // Calls send() synchronously, so wrapping a wallet request adds no async gap after the click.
  const askWallet = async <T,>(send: () => Promise<T>): Promise<T> => {
    setAwaitingWallet(true)
    try {
      return await send()
    } finally {
      setAwaitingWallet(false)
    }
  }

  useEffect(() => {
    if (!address) return
    Promise.all([
      getDailyHEXPerTShare('ethereum'),
      getDailyHEXPerTShare('pulse'),
    ]).then(([eth, pls]) => setDailyRates({ ethereum: eth, pulse: pls })).catch(() => {})
    Promise.all([
      getAccruedHexForUser(address, 'ethereum'),
      getAccruedHexForUser(address, 'pulse'),
    ]).then(([eth, pls]) => setAccrued({ ethereum: eth, pulse: pls })).catch(() => {})
  }, [address])

  // Check each stake's COM eligibility + payout (contract view fns). Re-runs only
  // when the set of stakes changes, not on every store update.
  const networkStakeIds = stakes.filter(s => s.chain === network).map(s => s.id).sort().join()
  useEffect(() => {
    if (!address || !networkStakeIds) { setComPreviews({}, false); setComEndBonuses({}); return }
    let cancelled = false
    setComPreviews({}, true)
    setComEndBonuses({})
    const load = async () => {
      const previews: Record<string, ComPreview> = {}
      const endBonuses: Record<string, string> = {}
      try {
        const raw = await getHexStakes(address, network)
        const [results, endResults] = await Promise.all([
          Promise.all(raw.map(s => previewComAmount(network, s))),
          Promise.all(raw.map(s => previewComEndBonus(network, s))),
        ])
        raw.forEach((s, i) => {
          previews[`${network}-${s.stakeId}`] = results[i]
          const endBonus = endResults[i]
          if (endBonus !== null) endBonuses[`${network}-${s.stakeId}`] = endBonus
        })
      } catch {
        // No previews means every Claim COM button stays disabled
      }
      if (!cancelled) {
        setComPreviews(previews, false)
        setComEndBonuses(endBonuses)
      }
    }
    load()
    return () => { cancelled = true }
  }, [address, network, networkStakeIds, setComPreviews])

  // Check each stake's claimable HDRN every 5 minutes — it accrues daily, and a
  // claim with nothing to mint would only waste gas. Best effort: a stake we
  // couldn't check stays claimable.
  useEffect(() => {
    setHdrnPreviews({})
    if (!address || !networkStakeIds) return
    let cancelled = false
    const load = async () => {
      try {
        const raw = await getHexStakes(address, network)
        const day = Math.floor((Date.now() / 1000 - HEX_GENESIS) / 86400)
        const previews = await previewHedronMints(address, network, raw.filter(s => s.lockedDay <= day))
        if (!cancelled) setHdrnPreviews(previews)
      } catch {
        // silently ignore RPC errors on load
      }
    }
    load()
    const interval = setInterval(load, 300_000)
    return () => { cancelled = true; clearInterval(interval) }
  }, [address, network, networkStakeIds])

  const getRate = (chain: 'ethereum' | 'pulse') =>
    chain === 'ethereum' ? dailyRates.ethereum : dailyRates.pulse

  const fmtHex = (n: number) =>
    n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M`
    : n >= 1_000   ? `${(n / 1_000).toFixed(2)}K`
    : n.toLocaleString(undefined, { maximumFractionDigits: 2 })

  const reloadStakes = async () => {
    if (!address) return
    const [ethResult, plsResult] = await Promise.allSettled([
      getHexStakes(address, 'ethereum'),
      getHexStakes(address, 'pulse'),
    ])
    updateStakes([
      ...(ethResult.status === 'fulfilled' ? ethResult.value.map(s => formatOnChainStake(s, 'ethereum')) : []),
      ...(plsResult.status === 'fulfilled' ? plsResult.value.map(s => formatOnChainStake(s, 'pulse')) : []),
    ])
  }

  const handleEmergencyEnd = async () => {
    if (!emergencyModal || !emergencyConfirmed) return
    const stake = emergencyModal
    setEmergencyModal(null)
    setEmergencyConfirmed(false)
    setError(null)
    setClaimResult(null)
    setTxHash(null)
    setEnding(stake.id)

    const stakeChain = stake.chain ?? network
    const dashIdx = stake.id.indexOf('-')
    const rawStakeId = dashIdx >= 0 ? parseInt(stake.id.slice(dashIdx + 1)) : parseInt(stake.id)

    try {
      setEndingStep('end')
      if (!connector) { setError('Wallet not connected. Please reconnect.'); return }
      // stakeEnd with a wrong-index/id on the wrong chain can silently waste gas —
      // and HEX lives at the same address on both chains, so pin the chain first.
      await ensureWalletOnChain(stakeChain, chain?.id)
      const provider = await connector.getProvider()
      const txHash: string = await askWallet(() => withTimeout(
        provider.request({
          method: 'eth_sendTransaction',
          params: [{ from: address, to: NETWORKS[stakeChain].hexAddress, data: encodeStakeEnd(stake.stakeIndex, rawStakeId) }],
        }),
        WALLET_TX_TIMEOUT_MS,
        'Emergency end timed out — wallet did not respond. Please try again.'
      ))
      const confirmed = await waitForTx(txHash, stakeChain)
      if (!confirmed) {
        setError('Unstake transaction failed on-chain. Your stake is unchanged — check the explorer for details.')
        return
      }
      setTxChain(stakeChain)
      setTxHash(txHash)
      await reloadStakes()
    } catch (err: any) {
      setError(isUserRejection(err) ? 'Transaction cancelled.' : (err?.message ?? 'Failed to emergency unstake.'))
    } finally {
      setEnding(null)
      setEndingStep(null)
    }
  }

  // Standalone "Claim HDRN" — mints this stake's accrued HDRN without ending the stake.
  // Same Hedron mintNative call the End Stake flow makes in its step 1.
  const handleClaimHdrn = async (stake: PendingStake) => {
    setError(null)
    setTxHash(null)
    setClaimResult(null)
    setEnding(stake.id)

    const stakeChain = stake.chain ?? network
    const dashIdx = stake.id.indexOf('-')
    const rawStakeId = dashIdx >= 0 ? parseInt(stake.id.slice(dashIdx + 1)) : parseInt(stake.id)

    try {
      if (!connector || !address) { setError('Wallet not connected. Please reconnect.'); return }
      setEndingStep('claim')
      // Hedron lives at the same address on both chains — pin the chain first.
      // Fast path (wagmi's cached chain) means no async gap here.
      await ensureWalletOnChain(stakeChain, chain?.id)
      // Synchronous provider + requestTx: the request fires immediately after the
      // click. Awaiting connector.getProvider() first adds an async gap that stops
      // Internet Money from opening its confirmation popup.
      const hash: string = await askWallet(() => requestTx(getActiveProvider(), {
        from: address,
        to: NETWORKS[stakeChain].hedronAddress,
        data: encodeMintNative(stake.stakeIndex, rawStakeId),
      }))
      const confirmed = await waitForTx(hash, stakeChain)
      if (confirmed) setHdrnPreviews(p => ({ ...p, [rawStakeId]: 0n }))
      setClaimResult(confirmed
        ? { ok: true, message: 'HDRN claimed! Your stake is still active and keeps earning.', hash, chain: stakeChain }
        : { ok: false, message: "HDRN claim didn't work — please try again. Your stake is unchanged.", hash, chain: stakeChain })
    } catch (err: any) {
      setError(isUserRejection(err) ? 'Transaction cancelled.' : (err?.message ?? "HDRN claim didn't work — please try again."))
    } finally {
      setEnding(null)
      setEndingStep(null)
    }
  }

  // Standalone "Claim COM" — mints this stake's COM start bonus to the connected
  // wallet without ending the stake.
  const handleClaimCom = async (stake: PendingStake) => {
    setError(null)
    setTxHash(null)
    setClaimResult(null)
    setEnding(stake.id)

    const stakeChain = stake.chain ?? network
    const dashIdx = stake.id.indexOf('-')
    const rawStakeId = dashIdx >= 0 ? parseInt(stake.id.slice(dashIdx + 1)) : parseInt(stake.id)

    try {
      if (!connector || !address) { setError('Wallet not connected. Please reconnect.'); return }
      setEndingStep('com')
      // COM lives at the same address on both chains — pin the chain first.
      // Fast path (wagmi's cached chain) and synchronous provider: no async gap
      // before the wallet prompt, same as handleClaimHdrn.
      await ensureWalletOnChain(stakeChain, chain?.id)
      const hash: string = await askWallet(() => requestTx(getActiveProvider(), {
        from: address,
        to: NETWORKS[stakeChain].comAddress,
        data: encodeMintStartBonus(stake.stakeIndex, rawStakeId, address),
      }))
      let confirmed: boolean
      try {
        confirmed = await waitForTx(hash, stakeChain)
      } catch {
        // Outcome unknown (slow network/RPC) — never call it failed, or they may pay gas to retry
        setClaimResult({ ok: false, message: 'COM claim is still confirming — check the explorer before trying again.', hash, chain: stakeChain })
        return
      }
      if (confirmed) markComClaimed(stake.id)
      const endBonusNote = (stake.duration ?? 0) >= 365
        ? ' Come back after your stake matures to claim your COM end bonus here.'
        : ''
      setClaimResult(confirmed
        ? { ok: true, message: `COM start bonus claimed! Your stake is still active and keeps earning.${endBonusNote}`, hash, chain: stakeChain }
        : { ok: false, message: "COM start bonus claim didn't work — please try again. Your stake is unchanged.", hash, chain: stakeChain })
    } catch (err: any) {
      setError(isUserRejection(err) ? 'Transaction cancelled.' : (err?.message ?? "COM claim didn't work — please try again."))
    } finally {
      setEnding(null)
      setEndingStep(null)
    }
  }

  // Standalone "Claim COM End Bonus" — mints this stake's COM end bonus.
  // Only available for 365+ day stakes, within 37 days after the stake's due date,
  // and BEFORE the stake is ended. Uses the same wallet-popup pattern as handleClaimCom.
  const handleClaimComEnd = async (stake: PendingStake) => {
    setError(null)
    setTxHash(null)
    setClaimResult(null)
    setEnding(stake.id)

    const stakeChain = stake.chain ?? network
    const dashIdx = stake.id.indexOf('-')
    const rawStakeId = dashIdx >= 0 ? parseInt(stake.id.slice(dashIdx + 1)) : parseInt(stake.id)

    try {
      if (!connector || !address) { setError('Wallet not connected. Please reconnect.'); return }
      setEndingStep('com-end')
      await ensureWalletOnChain(stakeChain, chain?.id)
      const hash: string = await askWallet(() => requestTx(getActiveProvider(), {
        from: address,
        to: NETWORKS[stakeChain].comAddress,
        data: encodeMintEndBonus(stake.stakeIndex, rawStakeId, address),
      }))
      let confirmed: boolean
      try {
        confirmed = await waitForTx(hash, stakeChain)
      } catch {
        setClaimResult({ ok: false, message: 'COM end bonus claim is still confirming — check the explorer before trying again.', hash, chain: stakeChain })
        return
      }
      if (confirmed) {
        // Mark as claimed so the button shows ✓ in both the table and the end-stake modal
        setComEndBonuses(prev => ({ ...prev, [stake.id]: 'claimed' }))
      }
      setClaimResult(confirmed
        ? { ok: true, message: 'COM end bonus claimed! Your stake is still active — end it whenever you\'re ready.', hash, chain: stakeChain }
        : { ok: false, message: "COM end bonus claim didn't work — please try again. Your stake is unchanged.", hash, chain: stakeChain })
    } catch (err: any) {
      setError(isUserRejection(err) ? 'Transaction cancelled.' : (err?.message ?? "COM end bonus claim didn't work — please try again."))
    } finally {
      setEnding(null)
      setEndingStep(null)
    }
  }

  // Step 1 — claim HDRN immediately when user clicks "End Stake", then show end-stake confirm
  const handleStartEnd = async (stake: PendingStake) => {
    setError(null)
    setClaimResult(null)
    setTxHash(null)
    setHdrnOutcome(null)
    setEnding(stake.id)

    const stakeChain = stake.chain ?? network
    const dashIdx2 = stake.id.indexOf('-')
    const rawStakeId = dashIdx2 >= 0 ? parseInt(stake.id.slice(dashIdx2 + 1)) : parseInt(stake.id)

    try {
      const knownHdrn = hdrnPreviews[rawStakeId]
      const provider = connector ? await connector.getProvider() : null
      if (knownHdrn === 0n || knownHdrn === 'revert') {
        // Nothing to mint — don't make them pay gas for an empty claim
        setHdrnOutcome({ ok: true, message: 'This stake has no HDRN to claim right now, so that step was skipped.' })
      } else if (provider) {
        setEndingStep('hedron')
        try {
          await ensureWalletOnChain(stakeChain, chain?.id)
          const hdrnTx: string = await askWallet(() => withTimeout(
            provider.request({
              method: 'eth_sendTransaction',
              params: [{ from: address, to: NETWORKS[stakeChain].hedronAddress, data: encodeMintNative(stake.stakeIndex, rawStakeId) }],
            }),
            WALLET_TX_TIMEOUT_MS,
            'HDRN claim timed out — wallet did not respond.'
          ))
          const hdrnConfirmed = await waitForTx(hdrnTx, stakeChain)
          if (hdrnConfirmed) setHdrnPreviews(p => ({ ...p, [rawStakeId]: 0n }))
          setHdrnOutcome(hdrnConfirmed
            ? { ok: true, message: 'HDRN claimed successfully.' }
            : { ok: false, message: "HDRN claim didn't work — please try again. You can still end your stake below." })
        } catch (hdnErr: any) {
          // HDRN already claimed or failed — not a blocker, continue to end stake
          setHdrnOutcome({
            ok: false,
            message: hdnErr.message?.includes('timed out')
              ? "HDRN claim didn't work — wallet did not respond. Please try again. You can still end your stake below."
              : `HDRN claim didn't work — please try again. (${hdnErr.message || 'already claimed or rejected'}) You can still end your stake below.`,
          })
        }
      } else {
        setHdrnOutcome({ ok: false, message: "HDRN claim didn't work — wallet not connected. Please try again." })
      }
    } catch {
      // provider error — still let them proceed
      setHdrnOutcome({ ok: false, message: "HDRN claim didn't work — please try again. You can still end your stake below." })
    } finally {
      setEnding(null)
      setEndingStep(null)
    }

    // Step 2 — ask to confirm the actual unstake
    setConfirmEndModal(stake)
  }

  // Step 2 — end the stake after HDRN is claimed
  const handleConfirmEnd = async (stake: PendingStake) => {
    setConfirmEndModal(null)
    setError(null)
    setClaimResult(null)
    setTxHash(null)
    setHdrnOutcome(null)
    setEnding(stake.id)

    const stakeChain = stake.chain ?? network
    const dashIdx3 = stake.id.indexOf('-')
    const rawStakeId = dashIdx3 >= 0 ? parseInt(stake.id.slice(dashIdx3 + 1)) : parseInt(stake.id)

    try {
      if (!connector) { setError('Wallet not connected. Please reconnect.'); return }
      await ensureWalletOnChain(stakeChain, chain?.id)
      const provider = await connector.getProvider()
      setEndingStep('end')
      const endHash: string = await askWallet(() => withTimeout(
        provider.request({
          method: 'eth_sendTransaction',
          params: [{ from: address, to: NETWORKS[stakeChain].hexAddress, data: encodeStakeEnd(stake.stakeIndex, rawStakeId) }],
        }),
        WALLET_TX_TIMEOUT_MS,
        'End stake timed out — wallet did not respond. Please try again.'
      ))
      const confirmed = await waitForTx(endHash, stakeChain)
      if (!confirmed) {
        setError('End-stake transaction failed on-chain. Your stake is unchanged — check the explorer for details.')
        return
      }
      setTxChain(stakeChain)
      setTxHash(endHash)
      await reloadStakes()
    } catch (err: any) {
      setError(isUserRejection(err) ? 'Transaction cancelled.' : (err?.message ?? 'Failed to end stake.'))
    } finally {
      setEnding(null)
      setEndingStep(null)
    }
  }

  const isBusy = ending !== null
  // Hedron's mintNative reverts until the stake's lockedDay (HEX locks new stakes the next day)
  const currentHexDay = Math.floor((Date.now() / 1000 - HEX_GENESIS) / 86400)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

      {/* Fixed to the screen so it's visible from any row in a long stake list */}
      {slowWallet && (
        <div style={{ position: 'fixed', left: 16, right: 16, bottom: 16, maxWidth: 440, marginLeft: 'auto', zIndex: 10000, padding: '12px 14px', borderRadius: 8, fontSize: 12, background: '#1a1608', border: '1px solid rgba(255,180,19,0.5)', color: '#fde9a8', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <p style={{ fontWeight: 700 }}>Don’t see your wallet?</p>
          <p>1. Look for a separate, small wallet window. Internet Money opens its approval window at the right edge of your browser, and it can end up hidden behind it. In Chrome, open the <strong>Window</strong> menu at the top of the screen to find it.</p>
          <p>2. If that window shows an old request, approve or reject it, or close the window. Your wallet will then open a fresh one for this claim.</p>
          <p>3. If there’s no wallet window at all, disconnect your wallet on this site, reload, reconnect, and try again.</p>
        </div>
      )}

      {/* ── CLAIM COM / HDRN MODAL ─────────────────────────────────── */}
      {claimModal && (() => {
        const { token, stake, duration } = claimModal
        const isCom = token === 'com'
        const isComEnd = token === 'com-end'
        const isHdrn = token === 'hdrn'
        const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 })
        const comPreview = comPreviews[stake.id]
        const hdrnPreview = hdrnPreviews[parseInt(stake.id.slice(stake.id.indexOf('-') + 1))]
        const endBonus = comEndBonuses[stake.id]
        const amount = isCom
          ? (comPreview?.status === 'eligible' ? parseFloat(comPreview.amount) : null)
          : isComEnd
          ? (endBonus && endBonus !== 'unknown' ? parseFloat(endBonus) : null)
          : (typeof hdrnPreview === 'bigint' ? parseFloat(formatUnits(hdrnPreview, 9)) : null)
        const warnings: React.ReactNode[] = []
        if (isComEnd) warnings.push('The end bonus must be claimed BEFORE you end the stake, within 37 days of the stake\'s due date. Your stake stays active after this claim.')
        if ((isCom || isHdrn) && amount === null) warnings.push(`We couldn't check how much ${isCom ? 'COM' : 'HDRN'} this stake has. If it has none, you'd still pay the gas fee.`)
        const modalTitle = isCom ? 'Claim COM Start Bonus' : isComEnd ? 'Claim COM End Bonus' : 'Claim HDRN'
        const modalColor = isHdrn ? '#ffffff' : '#ffb413'
        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
            <div className="hex-card" style={{ padding: 28, maxWidth: 420, width: '90%' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                <img src={isHdrn ? '/hedron-logo.png' : '/communis-logo.png'} alt="" width={32} height={32} style={{ objectFit: 'contain' }} />
                <span style={{ color: modalColor, fontWeight: 800, fontSize: 18 }}>{modalTitle}</span>
              </div>
              {amount !== null && (
                <p style={{ color: '#fff', fontSize: 14, marginBottom: 16 }}>
                  You'll claim about <strong style={{ color: isHdrn ? '#57b4f3' : '#ffb413', fontSize: 18 }}>{fmt(amount)} {isHdrn ? 'HDRN' : 'COM'}</strong>
                </p>
              )}
              {warnings.map((w, i) => (
                <div key={i} style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 8, fontSize: 13, background: 'rgba(255,180,19,0.08)', border: '1px solid rgba(255,180,19,0.4)', color: '#ffb413' }}>
                  ⚠ {w}
                </div>
              ))}
              <p style={{ color: 'var(--text2)', fontSize: 13, marginBottom: 20 }}>
                Your stake stays active. You'll pay the network gas fee and confirm in your wallet.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {/* Wallet request fires straight from this click, so Internet Money's popup opens */}
                <button
                  className={isHdrn ? 'btn-claim-hdrn' : 'btn-claim-com'}
                  onClick={() => {
                    setClaimModal(null)
                    if (isCom) handleClaimCom(stake)
                    else if (isComEnd) handleClaimComEnd(stake)
                    else handleClaimHdrn(stake)
                  }}
                >
                  <img src={isHdrn ? '/hedron-logo.png' : '/communis-logo.png'} alt="" />
                  {modalTitle}
                </button>
                <button
                  onClick={() => setClaimModal(null)}
                  style={{ color: 'var(--text3)', background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, marginTop: 4 }}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* ── CONFIRM END STAKE MODAL (shown after HDRN is claimed) ── */}
      {confirmEndModal && (() => {
        const stake = confirmEndModal
        const comPreview = comPreviews[stake.id]
        const endBonus = comEndBonuses[stake.id]
        const comStartClaimed = comPreview?.status === 'claimed'
        const comStartEligible = comPreview?.status === 'eligible'
        const comEndClaimed = endBonus === 'claimed'
        const comEndAvailable = endBonus && endBonus !== 'unknown' && endBonus !== 'claimed'
        // Show COM section if there's anything to claim or already claimed this session
        const showCom = comStartEligible || comStartClaimed || comEndAvailable || comEndClaimed
        const modalBusy = ending === stake.id
        const fmt = (n: string) => parseFloat(n).toLocaleString(undefined, { maximumFractionDigits: 2 })

        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.80)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999 }}>
            <div className="hex-card" style={{ padding: 28, maxWidth: 440, width: '92%', maxHeight: '90vh', overflowY: 'auto' }}>

              {/* Header */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
                <FaUnlock style={{ color: 'var(--green)', fontSize: 20, flexShrink: 0 }} />
                <span style={{ color: '#fff', fontWeight: 800, fontSize: 18 }}>Before You Unstake</span>
              </div>

              {/* ── Step 1: HDRN ── */}
              <div style={{ marginBottom: 16 }}>
                <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--text3)', marginBottom: 8 }}>Step 1 — Free HDRN</p>
                {hdrnOutcome ? (
                  <div style={{ padding: '10px 14px', borderRadius: 8, fontSize: 13,
                    background: hdrnOutcome.ok ? 'rgba(57,224,58,0.08)' : 'rgba(255,180,50,0.08)',
                    border: `1px solid ${hdrnOutcome.ok ? 'rgba(57,224,58,0.25)' : 'rgba(255,180,50,0.3)'}`,
                    color: hdrnOutcome.ok ? 'var(--green)' : '#ffb060' }}>
                    {hdrnOutcome.ok ? '✓ ' : '⚠ '}{hdrnOutcome.message}
                  </div>
                ) : (
                  <div style={{ padding: '10px 14px', borderRadius: 8, fontSize: 13, color: 'var(--text3)', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}>
                    HDRN status unavailable — your stake will still end normally.
                  </div>
                )}
              </div>

              {/* ── Step 2: COM (only if relevant) ── */}
              {showCom && (
                <div style={{ marginBottom: 16 }}>
                  <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--text3)', marginBottom: 8 }}>Step 2 — Communis (COM)</p>
                  <div style={{ borderRadius: 10, border: '1px solid rgba(255,180,19,0.25)', background: 'rgba(255,180,19,0.05)', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>

                    {/* COM Start row */}
                    {(comStartEligible || comStartClaimed) && (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                        <div>
                          <p style={{ color: '#fff', fontWeight: 700, fontSize: 13 }}>COM Start Bonus</p>
                          {comStartEligible && comPreview?.amount && (
                            <p style={{ color: '#ffb413', fontSize: 12 }}>≈ {fmt(comPreview.amount)} COM</p>
                          )}
                          {comStartClaimed && (
                            <p style={{ color: 'var(--text3)', fontSize: 12 }}>Already claimed</p>
                          )}
                        </div>
                        {comStartClaimed ? (
                          <span style={{ color: 'var(--green)', fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                            ✓ Claimed
                          </span>
                        ) : endingStep === 'com' && modalBusy ? (
                          <span style={{ color: '#ffb413', fontSize: 13, display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                            <FaSpinner style={{ animation: 'spin 1s linear infinite' }} /> Confirm in wallet…
                          </span>
                        ) : (
                          <button
                            className="btn-claim-com"
                            style={{ flexShrink: 0 }}
                            disabled={modalBusy}
                            onClick={() => handleClaimCom({ id: stake.id, stakeIndex: stake.stakeIndex, chain: stake.chain, duration: stake.duration })}
                          >
                            <img src="/communis-logo.png" alt="" />
                            Claim COM Start
                          </button>
                        )}
                      </div>
                    )}

                    {/* Divider between start and end rows */}
                    {(comStartEligible || comStartClaimed) && (comEndAvailable || comEndClaimed) && (
                      <div style={{ height: 1, background: 'rgba(255,180,19,0.15)' }} />
                    )}

                    {/* COM End row */}
                    {(comEndAvailable || comEndClaimed) && (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                        <div>
                          <p style={{ color: '#fff', fontWeight: 700, fontSize: 13 }}>COM End Bonus</p>
                          {comEndAvailable && (
                            <p style={{ color: '#ffb413', fontSize: 12 }}>≈ {fmt(endBonus as string)} COM</p>
                          )}
                          {comEndClaimed && (
                            <p style={{ color: 'var(--text3)', fontSize: 12 }}>Already claimed</p>
                          )}
                          <p style={{ color: 'var(--text3)', fontSize: 11, marginTop: 2 }}>Must be claimed before ending</p>
                        </div>
                        {comEndClaimed ? (
                          <span style={{ color: 'var(--green)', fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                            ✓ Claimed
                          </span>
                        ) : endingStep === 'com-end' && modalBusy ? (
                          <span style={{ color: '#ffb413', fontSize: 13, display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                            <FaSpinner style={{ animation: 'spin 1s linear infinite' }} /> Confirm in wallet…
                          </span>
                        ) : (
                          <button
                            className="btn-claim-com"
                            style={{ flexShrink: 0 }}
                            disabled={modalBusy}
                            onClick={() => handleClaimComEnd({ id: stake.id, stakeIndex: stake.stakeIndex, chain: stake.chain, duration: stake.duration })}
                          >
                            <img src="/communis-logo.png" alt="" />
                            Claim COM End
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ── Step 3: End stake ── */}
              <div>
                <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--text3)', marginBottom: 8 }}>
                  {showCom ? 'Step 3 — End Your Stake' : 'Step 2 — End Your Stake'}
                </p>
                <p style={{ color: 'var(--text2)', fontSize: 13, marginBottom: 16 }}>
                  Ready to unlock your HEX?{' '}
                  {(comStartEligible && !comStartClaimed) || (comEndAvailable && !comEndClaimed)
                    ? <span style={{ color: '#ffb413' }}>You have unclaimed COM above — claim it first so you don't miss out.</span>
                    : 'Your stake is fully claimed and ready to end.'}
                </p>
                {(() => {
                  const comUnknown = !comPreview || comPreview.status === 'unknown' || endBonus === 'unknown'
                  const comAtRisk = (comStartEligible && !comStartClaimed) || !!comEndAvailable || comUnknown
                  if (!comAtRisk) return null
                  const lossText = comEndAvailable
                    ? <>about <strong>{fmt(endBonus as string)} COM</strong> (end bonus)</>
                    : comStartEligible && !comStartClaimed && comPreview?.status === 'eligible'
                    ? <>about <strong>{fmt(comPreview.amount)} COM</strong> (start bonus)</>
                    : <>any COM this stake hasn't claimed yet (we couldn't check it)</>
                  return (
                    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', marginBottom: 14, padding: '10px 12px', borderRadius: 8, background: 'rgba(255,180,19,0.08)', border: '1px solid rgba(255,180,19,0.4)' }}>
                      <input type="checkbox" checked={comAckFor === stake.id} onChange={e => setComAckFor(e.target.checked ? stake.id : null)} style={{ marginTop: 3, width: 18, height: 18, flexShrink: 0 }} />
                      <span style={{ color: '#ffb413', fontSize: 13 }}>
                        I understand that ending this stake now gives up {lossText} forever. It can't be claimed after the stake ends.
                      </span>
                    </label>
                  )
                })()}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <button
                    className="btn-stake"
                    disabled={modalBusy || (((comStartEligible && !comStartClaimed) || !!comEndAvailable || !comPreview || comPreview.status === 'unknown' || endBonus === 'unknown') && comAckFor !== stake.id)}
                    onClick={() => handleConfirmEnd(stake)}
                  >
                    <FaUnlock size={14} />
                    <span style={{ marginLeft: 6 }}>End Stake &amp; Receive HEX</span>
                  </button>
                  <button
                    onClick={() => { setConfirmEndModal(null); setHdrnOutcome(null) }}
                    disabled={modalBusy}
                    style={{ color: 'var(--text3)', background: 'none', border: 'none', cursor: modalBusy ? 'not-allowed' : 'pointer', fontSize: 13, marginTop: 4 }}
                  >
                    Cancel — Keep My Stake
                  </button>
                </div>
              </div>

            </div>
          </div>
        )
      })()}

      {/* ── EMERGENCY UNSTAKE MODAL ───────────────────────────────── */}
      {emergencyModal && (
        <div style={{
          position: 'fixed', inset: 0,
          background: 'rgba(0,0,0,0.85)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 9999,
        }}>
          <div className="hex-card" style={{ padding: 28, maxWidth: 460, width: '90%', border: '1px solid rgba(255,60,60,0.5)' }}>
            {/* Warning header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
              <FaBolt style={{ color: '#ff4040', fontSize: 20 }} />
              <span style={{ color: '#ff4040', fontWeight: 900, fontSize: 20 }}>Emergency Unstake</span>
            </div>

            {/* Red warning box */}
            <div style={{ background: 'rgba(255,40,40,0.1)', border: '1px solid rgba(255,40,40,0.4)', borderRadius: 8, padding: '14px 16px', marginBottom: 16 }}>
              <p style={{ color: '#ff6060', fontWeight: 800, fontSize: 14, marginBottom: 8 }}>
                ⚠ You will permanently lose a portion of your staked HEX.
              </p>
              <p style={{ color: 'var(--text2)', fontSize: 13, marginBottom: 6 }}>
                Ending early costs a penalty equal to <strong style={{ color: '#ff8080' }}>at least 90 days of this stake's earnings</strong> (or half its length, if that's longer). That can wipe out <strong style={{ color: '#ff8080' }}>all your yield and part of your principal</strong>.
              </p>
              {(() => {
                const m = emergencyModal
                const principal = parseFloat(m.hexAmount ?? '0') || 0
                const stakedDays = m.duration ?? 0
                const served = Math.floor((m.pctComplete ?? 0) / 100 * stakedDays)
                const daily = parseFloat(m.tShares ?? '0') * getRate(m.chain)
                const earned = m.accruedHex ?? daily * served
                if (!principal || !stakedDays || !(daily > 0)) {
                  return (
                    <p style={{ color: 'var(--text2)', fontSize: 13, marginBottom: 6 }}>
                      This stake is <strong style={{ color: '#ffb060' }}>{(m.pctComplete ?? 0).toFixed(1)}% complete</strong>. We couldn't load the data to estimate the penalty — check it on <a href="https://hex.com" target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>hex.com</a> or your stake tracker before ending.
                    </p>
                  )
                }
                const est = estimateEarlyEnd(principal, stakedDays, served, earned, daily)
                const f = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 0 })
                return (
                  <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 6, lineHeight: 1.6 }}>
                    <div>Served: <strong style={{ color: '#ffb060' }}>{served.toLocaleString()} of {stakedDays.toLocaleString()} days</strong> ({(m.pctComplete ?? 0).toFixed(1)}%). Penalty covers {est.penaltyDays} days of earnings.</div>
                    <div>Principal {f(principal)} HEX + earned so far ~{f(earned)} HEX</div>
                    <div>Estimated penalty: <strong style={{ color: '#ff8080' }}>~{f(est.penalty)} HEX</strong>{est.principalLoss > 0 && <> — including <strong style={{ color: '#ff8080' }}>~{f(est.principalLoss)} HEX of your principal</strong></>}</div>
                    <div>You'd get back about <strong style={{ color: '#fff' }}>{f(est.returned)} HEX</strong>.</div>
                    <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 4 }}>Estimate only. Future daily payouts vary, and the HEX contract works out the exact amount when you end the stake.</div>
                  </div>
                )
              })()}
              <p style={{ color: '#ff6060', fontSize: 13, fontWeight: 700 }}>
                This action is irreversible. There is no undo.
              </p>
            </div>

            <ComWarning preview={comPreviews[emergencyModal.id]} endBonus={comEndBonuses[emergencyModal.id]} />

            <p style={{ color: 'var(--text3)', fontSize: 12, marginBottom: 16 }}>
              Emergency unstaking is intended only for genuine financial emergencies. You will also forfeit any unminted Hedron (HDRN) for this stake. Tip: cancel and tap <strong style={{ color: 'var(--text2)' }}>Claim HDRN</strong> first to keep the HDRN it has earned.
            </p>

            {/* Confirmation checkbox */}
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', marginBottom: 20 }}>
              <input
                type="checkbox"
                checked={emergencyConfirmed}
                onChange={e => setEmergencyConfirmed(e.target.checked)}
                style={{ marginTop: 2, accentColor: '#ff4040', width: 16, height: 16, flexShrink: 0 }}
              />
              <span style={{ color: 'var(--text2)', fontSize: 13, lineHeight: 1.4 }}>
                I understand I will take a financial loss and that this action cannot be reversed.
              </span>
            </label>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                onClick={handleEmergencyEnd}
                disabled={!emergencyConfirmed}
                style={{
                  background: emergencyConfirmed ? 'rgba(255,40,40,0.2)' : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${emergencyConfirmed ? 'rgba(255,40,40,0.6)' : 'rgba(255,255,255,0.1)'}`,
                  color: emergencyConfirmed ? '#ff6060' : 'var(--text3)',
                  borderRadius: 8, padding: '12px 20px', fontWeight: 800, fontSize: 14,
                  cursor: emergencyConfirmed ? 'pointer' : 'not-allowed',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                }}
              >
                <FaBolt />
                Confirm Emergency Unstake — I Accept the Loss
              </button>
              <button
                onClick={() => { setEmergencyModal(null); setEmergencyConfirmed(false) }}
                style={{ color: 'var(--text3)', background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, marginTop: 4 }}
              >
                Cancel — Keep My Stake
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── ACTIVE STAKES TABLE ────────────────────────────────────── */}
      <div className="hex-card animate-slideIn">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 20px', borderBottom: '1px solid rgba(255,28,142,0.15)' }}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <polygon points="8,1 14,4.5 14,11.5 8,15 2,11.5 2,4.5" stroke="#ff1c8e" strokeWidth="1.2" fill="none" />
          </svg>
          <span className="hex-label">Active Stakes</span>
          <span style={{ color: 'var(--text3)', fontSize: 11, marginLeft: 'auto' }}>
            {stakes.filter(s => s.chain === network).length} stake{stakes.filter(s => s.chain === network).length !== 1 ? 's' : ''}
          </span>
        </div>

        {/* Step indicator when processing */}
        {isBusy && (
          <div style={{ margin: '12px 20px', padding: '10px 14px', background: 'rgba(155,61,255,0.08)', border: '1px solid rgba(155,61,255,0.25)', borderRadius: 6, fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
            <FaSpinner style={{ animation: 'spin 1s linear infinite', color: '#9b3dff' }} />
            <span style={{ color: 'var(--text2)' }}>
              {endingStep === 'hedron' ? (
                <><strong style={{ color: '#fff' }}>Step 1 of 2 — Claiming your free HDRN first.</strong> Confirm the Hedron transaction in your wallet. Your stake ends in step 2.</>
              ) : endingStep === 'claim' ? (
                <><strong style={{ color: '#fff' }}>Claiming your free HDRN.</strong> Confirm the Hedron transaction in your wallet. Your stake stays active.</>
              ) : endingStep === 'com' ? (
                <><strong style={{ color: '#fff' }}>Claiming your COM start bonus.</strong> Confirm the Communis transaction in your wallet. Your stake stays active.</>
              ) : endingStep === 'com-end' ? (
                <><strong style={{ color: '#fff' }}>Claiming your COM end bonus.</strong> Confirm the Communis transaction in your wallet. Your stake stays active.</>
              ) : 'Ending stake — confirm in your wallet…'}
            </span>
          </div>
        )}

        {error && (
          <div style={{ margin: '12px 20px', padding: '10px 14px', background: 'rgba(255,50,50,0.08)', border: '1px solid rgba(255,50,50,0.25)', borderRadius: 6, color: '#ff7070', fontSize: 13 }}>
            {error}
          </div>
        )}
        {txHash && (
          <div style={{ margin: '12px 20px', padding: '10px 14px', background: 'rgba(57,224,58,0.08)', border: '1px solid rgba(57,224,58,0.25)', borderRadius: 6, fontSize: 13 }}>
            <span style={{ color: 'var(--green)', fontWeight: 700 }}>Stake ended! </span>
            <a href={`${NETWORKS[txChain].explorerUrl}/tx/${txHash}`} target="_blank" rel="noreferrer"
              style={{ color: '#80e880', fontFamily: 'monospace', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {txHash.slice(0, 20)}… <FaExternalLinkAlt />
            </a>
          </div>
        )}
        {claimResult && (
          <div style={{
            margin: '12px 20px', padding: '10px 14px', borderRadius: 6, fontSize: 13,
            background: claimResult.ok ? 'rgba(57,224,58,0.08)' : 'rgba(255,180,50,0.08)',
            border: `1px solid ${claimResult.ok ? 'rgba(57,224,58,0.25)' : 'rgba(255,180,50,0.3)'}`,
          }}>
            <span style={{ color: claimResult.ok ? 'var(--green)' : '#ffb060', fontWeight: 700 }}>
              {claimResult.ok ? '✓ ' : '⚠ '}{claimResult.message}{' '}
            </span>
            <a href={`${NETWORKS[claimResult.chain].explorerUrl}/tx/${claimResult.hash}`} target="_blank" rel="noreferrer"
              style={{ color: claimResult.ok ? '#80e880' : '#ffc080', fontFamily: 'monospace', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {claimResult.hash.slice(0, 20)}… <FaExternalLinkAlt />
            </a>
          </div>
        )}

        {stakes.filter(s => s.chain === network).length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}><HexIcon /></div>
            <div style={{ color: 'var(--text3)', fontSize: 13, fontWeight: 600 }}>No active stakes on {network === 'pulse' ? 'PulseChain' : 'Ethereum'}</div>
            <div style={{ color: 'var(--text3)', fontSize: 12, marginTop: 4 }}>Create a new stake to see it here.</div>
          </div>
        ) : (
          <div className="hex-table-wrap" style={{ overflowX: 'auto', width: '100%', maxWidth: '100%' }}>
            <table className="hex-table">
              <thead>
                <tr>
                  <th>Chain</th>
                  <th>Start Date</th>
                  <th>End Date</th>
                  <th>Progress</th>
                  <th>Principal</th>
                  <th>T-Shares</th>
                  <th>HEX/Day</th>
                  <th>Duration</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {[...stakes.filter(s => s.chain === network)].sort((a, b) => (a.endDay ?? ((a.startDay ?? 0) + a.duration)) - (b.endDay ?? ((b.startDay ?? 0) + b.duration))).map(stake => (
                  <tr key={stake.id}>
                    <td data-label="Chain">
                      {stake.chain === 'pulse'
                        ? <PulseChainLogo size={24} />
                        : <EthereumLogo size={24} />
                      }
                    </td>
                    <td data-label="Start Date" style={{ color: 'var(--text2)', fontSize: 12 }}>
                      {stake.startDay != null ? hexDayToDate(stake.startDay) : '—'}
                    </td>
                    <td data-label="End Date" style={{ color: 'var(--text2)', fontSize: 12 }}>
                      {stake.endDay != null ? hexDayToDate(stake.endDay) : '—'}
                    </td>
                    <td data-label="Progress">
                      <ProgressCell pct={stake.pctComplete ?? 0} />
                    </td>
                    <td data-label="Principal" style={{ fontWeight: 700, color: '#fff' }}>
                      <div>{parseFloat(stake.hexAmount).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                        <span style={{ color: 'var(--text3)', fontSize: 11, marginLeft: 4 }}>HEX</span>
                      </div>
                      {(() => {
                        // Exact accrued yield from on-chain dailyData; falls back to a
                        // rate-based estimate only if the exact fetch failed.
                        const chain = stake.chain ?? 'ethereum'
                        const dashIdx = stake.id.indexOf('-')
                        const sid = dashIdx >= 0 ? parseInt(stake.id.slice(dashIdx + 1)) : parseInt(stake.id)
                        const exact = accrued[chain][sid]
                        if (exact !== undefined) {
                          return exact > 0 ? (
                            <div style={{ color: 'var(--green)', fontSize: 10, marginTop: 2 }}>
                              +{fmtHex(exact)} HEX accrued
                            </div>
                          ) : null
                        }
                        const ts = parseFloat(stake.tShares ?? '0')
                        const rate = getRate(chain)
                        const days = stake.pctComplete != null && stake.duration
                          ? Math.round(stake.pctComplete / 100 * stake.duration) : 0
                        const est = ts * rate * days
                        return rate > 0 && est > 0 ? (
                          <div style={{ color: 'var(--green)', fontSize: 10, marginTop: 2 }}>
                            ≈{fmtHex(est)} HEX accrued (est.)
                          </div>
                        ) : null
                      })()}
                    </td>
                    <td data-label="T-Shares" style={{ color: 'var(--text2)' }}>
                      {stake.tShares ?? '—'}
                    </td>
                    <td data-label="HEX/Day" style={{ color: 'var(--green)', fontWeight: 700, fontFamily: 'monospace', fontSize: 12 }}>
                      {(() => {
                        const ts = parseFloat(stake.tShares ?? '0')
                        const rate = getRate(stake.chain ?? 'ethereum')
                        return rate > 0 ? fmtHex(ts * rate) : '—'
                      })()}
                    </td>
                    <td data-label="Duration" style={{ color: 'var(--text3)' }}>
                      {stake.duration.toLocaleString()} days
                    </td>
                    <td data-label="Status">
                      {stake.isMature
                        ? <span className="badge-mature"><FaUnlock size={9} /> Mature</span>
                        : <span className="badge-active"><FaLock size={9} /> Active</span>
                      }
                    </td>
                    <td data-label="Action" style={{ textAlign: 'right' }}>
                      {ending === stake.id ? (
                        <span style={{ color: 'var(--text3)', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4, justifyContent: 'flex-end' }}>
                          <FaSpinner style={{ animation: 'spin 1s linear infinite' }} />
                          {endingStep === 'hedron' ? 'Step 1/2: Claiming HDRN…' : endingStep === 'claim' ? 'Claiming HDRN…' : endingStep === 'com' ? 'Claiming COM Start…' : endingStep === 'com-end' ? 'Claiming COM End…' : 'Ending…'}
                        </span>
                      ) : stake.stakeIndex !== undefined ? (
                        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', alignItems: 'center', flexWrap: 'wrap' }}>
                        {(() => {
                          // COM Start bonus button — only enabled when contract confirms eligibility.
                          const preview = comPreviews[stake.id]
                          const endBonus = comEndBonuses[stake.id]
                          const startLabel = preview?.status === 'claimed' ? 'COM Start ✓'
                            : preview?.status === 'too-short' || preview?.status === 'too-small' ? 'No COM'
                            : 'Claim COM Start'
                          const startTitle = !preview ? (comPreviewsLoading ? 'Checking this stake…' : "Couldn't check this stake's COM — reload the page and try again")
                            : preview.status === 'eligible' ? 'Claim the COM start bonus for this stake — your stake stays active'
                            : preview.status === 'claimed'
                              ? endBonus
                                ? 'COM start bonus already claimed — your COM end bonus is available now!'
                                : stake.duration >= 365
                                  ? 'COM start bonus already claimed — come back when your stake matures to claim your end bonus here'
                                  : "This stake's COM start bonus has already been claimed"
                            : preview.status === 'too-short' ? 'Only stakes of 180 days or longer earn COM'
                            : preview.status === 'too-small' ? 'This stake is below the 10,000 share minimum for COM'
                            : preview.status === 'not-active-yet' ? 'New stakes can claim COM starting the next HEX day'
                            : "Couldn't check this stake's COM — reload the page and try again"
                          return (
                            <button
                              className="btn-claim-com"
                              onClick={() => setClaimModal({
                                token: 'com',
                                stake: { id: stake.id, stakeIndex: stake.stakeIndex!, chain: stake.chain ?? network, duration: stake.duration, endDay: stake.endDay },
                                duration: stake.duration,
                              })}
                              disabled={isBusy || preview?.status !== 'eligible'}
                              title={startTitle}
                            >
                              <img src="/communis-logo.png" alt="" />
                              {startLabel}
                            </button>
                          )
                        })()}
                        {(() => {
                          // COM End bonus button — only shown when the contract says the end bonus is available
                          // (365+ day stake, within 37 days after due date) or already claimed this session.
                          const endBonus = comEndBonuses[stake.id]
                          if (!endBonus) return null
                          const alreadyClaimed = endBonus === 'claimed'
                          return (
                            <button
                              className="btn-claim-com"
                              onClick={() => setClaimModal({
                                token: 'com-end',
                                stake: { id: stake.id, stakeIndex: stake.stakeIndex!, chain: stake.chain ?? network, duration: stake.duration, endDay: stake.endDay },
                                duration: stake.duration,
                              })}
                              disabled={isBusy || endBonus === 'unknown' || alreadyClaimed}
                              title={alreadyClaimed ? 'COM end bonus already claimed this session' : endBonus === 'unknown' ? "Couldn't check the end bonus amount — try reloading" : `Claim ≈${parseFloat(endBonus).toLocaleString(undefined, { maximumFractionDigits: 2 })} COM end bonus — must be claimed before you end the stake`}
                            >
                              <img src="/communis-logo.png" alt="" />
                              {alreadyClaimed ? 'COM End ✓' : 'Claim COM End'}
                            </button>
                          )
                        })()}
                        {(() => {
                          // Known-empty stakes can't be claimed — it would only waste gas. Not checked yet or
                          // couldn't check: stays claimable, the wallet still shows the transaction first.
                          const preview = hdrnPreviews[parseInt(stake.id.slice(stake.id.indexOf('-') + 1))]
                          const pending = (stake.startDay ?? 0) > currentHexDay
                          const empty = preview === 0n || preview === 'revert'
                          const label = pending ? 'Claim HDRN'
                            : preview === 0n ? 'No HDRN Yet'
                            : preview === 'revert' ? 'HDRN Unavailable'
                            : 'Claim HDRN'
                          const title = pending ? 'New stakes can claim HDRN starting the next HEX day'
                            : preview === 0n ? 'Nothing to claim right now — check back tomorrow'
                            : preview === 'revert' ? 'The Hedron contract would reject a claim on this stake right now'
                            : 'Claim the HDRN this stake has earned — your stake stays active'
                          return (
                            <button
                              className="btn-claim-hdrn"
                              onClick={() => setClaimModal({
                                token: 'hdrn',
                                stake: { id: stake.id, stakeIndex: stake.stakeIndex!, chain: stake.chain ?? network },
                                duration: stake.duration,
                              })}
                              disabled={isBusy || pending || empty}
                              title={title}
                            >
                              <img src="/hedron-logo.png" alt="" />
                              {label}
                            </button>
                          )
                        })()}
                        {stake.isMature ? (
                        <button
                          className="btn-end-stake"
                          onClick={() => handleStartEnd({
                            id: stake.id,
                            stakeIndex: stake.stakeIndex!,
                            chain: stake.chain ?? network,
                          })}
                          disabled={isBusy}
                          title="Ends this stake and returns your HEX. Claims any free HDRN first, then asks you to confirm (up to 2 wallet confirmations)"
                        >
                          <img src="/hex-favicon.svg" alt="" />
                          Claim HEX
                        </button>
                        ) : (
                        <button
                          onClick={() => {
                            setEmergencyModal({
                              id: stake.id,
                              stakeIndex: stake.stakeIndex!,
                              chain: stake.chain ?? network,
                              pctComplete: stake.pctComplete ?? 0,
                              hexAmount: stake.hexAmount,
                              duration: stake.duration,
                              tShares: stake.tShares,
                              accruedHex: (() => {
                                const ch = stake.chain ?? network
                                const di = stake.id.indexOf('-')
                                const sid = di >= 0 ? parseInt(stake.id.slice(di + 1)) : parseInt(stake.id)
                                return accrued[ch][sid]
                              })(),
                            })
                            setEmergencyConfirmed(false)
                          }}
                          disabled={isBusy}
                          style={{
                            background: 'rgba(255,40,40,0.08)',
                            border: '1px solid rgba(255,40,40,0.3)',
                            color: '#ff7070',
                            borderRadius: 6, padding: '4px 10px',
                            fontSize: 11, fontWeight: 700, cursor: 'pointer',
                            display: 'flex', alignItems: 'center', gap: 4,
                          }}
                          title="End this stake early — you will lose a portion of your HEX"
                        >
                          <FaBolt size={9} /> Emergency End
                        </button>
                        )}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text3)', fontSize: 11 }}>Locked</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
