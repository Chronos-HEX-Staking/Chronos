import { BrowserProvider, JsonRpcProvider, Contract, Interface, Transaction, parseUnits, formatUnits } from 'ethers'
import type { NetworkConfig, StakeData } from '@/types'

export const HEX_GENESIS = 1575331200 // Dec 3 2019 00:00:00 UTC

export const NETWORKS: Record<'ethereum' | 'pulse', NetworkConfig> = {
  ethereum: {
    name: 'Ethereum',
    chainId: 1,
    rpcUrl: import.meta.env.VITE_ETHEREUM_RPC || 'https://ethereum.publicnode.com',
    hexAddress: '0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39',
    stakingAddress: '0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39',
    hedronAddress: '0x3819f64f282bf135d62168C1e513280dAF905e06',
    comAddress: '0x5A9780Bfe63f3ec57f01b087cD65BD656C9034A8',
    explorerUrl: 'https://etherscan.io'
  },
  pulse: {
    name: 'Pulsechain',
    chainId: 369,
    rpcUrl: import.meta.env.VITE_PULSE_RPC || 'https://rpc.pulsechain.com',
    hexAddress: '0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39',
    stakingAddress: '0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39',
    hedronAddress: '0x3819f64f282bf135d62168C1e513280dAF905e06',
    // Native Communis, redeployed on PulseChain at the same address as Ethereum.
    // NOT 0x0195d5…94ba0 — that is the bridged "Communis from Ethereum" ERC-20
    // proxy, which has no mintStartBonus and reverts on every claim.
    comAddress: '0x5A9780Bfe63f3ec57f01b087cD65BD656C9034A8',
    explorerUrl: 'https://scan.pulsechain.com'
  }
}

export const CONTRACT_ABIS = {
  // HEX ERC20 + native staking (stakeStart lives on the HEX contract itself)
  HEX: [
    'function balanceOf(address account) view returns (uint256)',
    'function transfer(address to, uint256 amount) returns (bool)',
    'function stakeStart(uint256 newStakedHearts, uint256 newStakedDays)',
    'function stakeEnd(uint256 stakeIndex, uint40 stakeId)',
    'function stakeCount(address stakerAddr) view returns (uint256)',
    'function stakeLists(address stakerAddr, uint256 stakeIndex) view returns (uint40 stakeId, uint72 stakedHearts, uint72 stakeShares, uint16 lockedDay, uint16 stakedDays, uint16 unlockedDay, bool isAutoStake)',
    'function currentDay() view returns (uint256)',
    'function globals() view returns (uint72 lockedHeartsTotal, uint72 nextStakeSharesTotal, uint40 shareRate, uint72 stakePenaltyTotal, uint16 dailyDataCount, uint72 stakeSharesTotal, uint40 latestStakeId, uint128 claimStats)',
    'function dailyDataRange(uint256 beginDay, uint256 endDay) view returns (uint256[] memory listUint256Data)'
  ],
  // Hedron — mints HDRN from your active HEX stakes
  Hedron: [
    'function balanceOf(address account) view returns (uint256)',
    'function mintNative(uint256 stakeIndex, uint40 stakeId) returns (uint256)',
    'function currentDay() view returns (uint256)'
  ],
  // Communis (COM) — native contract lives at the same address on both chains.
  COM: [
    'function balanceOf(address account) view returns (uint256)',
    'function mintStartBonus(uint256 stakeIndex, uint256 stakeID, bool applyRestakeBonus, address referrer, uint256 stakeAmount)',
    'function mintEndBonus(uint256 stakeIndex, uint256 stakeID, address referrer, uint256 stakeAmount)',
    'function stakeIdStartBonusPayout(uint256 stakeID) view returns (uint256)',
    'function stakeIdEndBonusPayout(uint256 stakeID) view returns (uint256)',
    'function getPayout(tuple(uint256 stakeID, uint256 stakedHearts, uint256 stakeShares, uint256 lockedDay, uint256 stakedDays, uint256 unlockedDay) s) pure returns (tuple(uint256 recalculatedStakeShares, uint256 stakesOriginalShareRate, uint256 maxPayout) pr)',
    'function getStartBonusPayout(uint256 stakedDays, uint256 lockedDay, uint256 maxPayout, uint256 stakesOriginalShareRate, uint256 currentDay, uint256 globalShareRate, bool applyRestakeBonus) pure returns (uint256 payout)',
    'function transfer(address to, uint256 amount) returns (bool)'
  ]
}

// Fallback RPCs — tried in order if the primary fails
const FALLBACK_RPCS: Record<'ethereum' | 'pulse', string[]> = {
  ethereum: [
    'https://ethereum.publicnode.com',
    'https://eth.llamarpc.com',
    'https://rpc.ankr.com/eth',
  ],
  pulse: [
    'https://rpc.pulsechain.com',
    'https://rpc-pulsechain.g4mm4.io',
    'https://pulsechain.publicnode.com',
  ],
}

// Races every candidate RPC's liveness check and returns whichever answers
// first — much faster than trying them one at a time, since a single slow
// or dead endpoint no longer blocks reaching the working ones. Each
// candidate gets its own short timeout so one hung RPC can't drag the race
// out; only returns the unresponsive primary as an absolute last resort so
// callers always get a provider object back.
async function raceRpcs(rpcs: string[], perRpcTimeoutMs = 4_000): Promise<JsonRpcProvider> {
  try {
    return await Promise.any(
      rpcs.map(async rpc => {
        const provider = new JsonRpcProvider(rpc)
        await Promise.race([
          provider.getBlockNumber(),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error('rpc_timeout')), perRpcTimeoutMs)),
        ])
        return provider
      })
    )
  } catch {
    return new JsonRpcProvider(rpcs[0])
  }
}

async function getReadProvider(network: 'ethereum' | 'pulse') {
  const config = NETWORKS[network]
  const eth = (window as any).ethereum
  if (eth) {
    try {
      const chainRaw = await eth.request({ method: 'eth_chainId' })
      const chainNum = typeof chainRaw === 'string' && chainRaw.startsWith('0x')
        ? parseInt(chainRaw, 16) : parseInt(chainRaw, 10)
      if (chainNum === config.chainId) {
        return new BrowserProvider(eth)
      }
    } catch { /* fall through to public RPC */ }
  }
  const rpcs = [config.rpcUrl, ...FALLBACK_RPCS[network].filter(r => r !== config.rpcUrl)]
  return raceRpcs(rpcs)
}



export async function switchNetwork(network: 'ethereum' | 'pulse') {
  // Must use the wallet the user actually connected with, not window.ethereum —
  // that global slot belongs to whichever extension last claimed it (e.g. ZKX),
  // which silently pops up the wrong wallet's chain-switch prompt otherwise.
  const eth = getActiveProvider()
  const config = NETWORKS[network]

  try {
    await eth.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: '0x' + config.chainId.toString(16) }]
    })
  } catch (error: any) {
    if (error.code === 4902) {
      await eth.request({
        method: 'wallet_addEthereumChain',
        params: [{
          chainId: '0x' + config.chainId.toString(16),
          chainName: config.name,
          nativeCurrency: config.chainId === 369
            ? { name: 'Pulse', symbol: 'PLS', decimals: 18 }
            : { name: 'Ether', symbol: 'ETH', decimals: 18 },
          rpcUrls: [config.rpcUrl],
          blockExplorerUrls: [config.explorerUrl]
        }]
      })
    } else {
      throw error
    }
  }
}

export async function getHexBalance(userAddress: string, network: 'ethereum' | 'pulse') {
  const provider = await getReadProvider(network)
  const config = NETWORKS[network]
  const contract = new Contract(config.hexAddress, CONTRACT_ABIS.HEX, provider)
  const balance = await contract.balanceOf(userAddress)
  return formatUnits(balance, 8) // HEX has 8 decimals
}

export async function getHedronBalance(userAddress: string, network: 'ethereum' | 'pulse') {
  const provider = await getReadProvider(network)
  const config = NETWORKS[network]
  const contract = new Contract(config.hedronAddress, CONTRACT_ABIS.Hedron, provider)
  const balance = await contract.balanceOf(userAddress)
  return formatUnits(balance, 9) // Hedron has 9 decimals
}

export async function getComBalance(userAddress: string, network: 'ethereum' | 'pulse') {
  const provider = await getReadProvider(network)
  const config = NETWORKS[network]
  const contract = new Contract(config.comAddress, CONTRACT_ABIS.COM, provider)
  const balance = await contract.balanceOf(userAddress)
  return formatUnits(balance, 12) // COM has 12 decimals on both chains
}

// Returns all active HEX stakes for a user as an array of { stakeIndex, stakeId, stakedHearts, stakeShares, lockedDay, stakedDays, unlockedDay }
export async function getHexStakes(userAddress: string, network: 'ethereum' | 'pulse') {
  const provider = await getReadProvider(network)
  const config = NETWORKS[network]
  const contract = new Contract(config.hexAddress, CONTRACT_ABIS.HEX, provider)

  const count = Number(await contract.stakeCount(userAddress))
  // Fire all per-stake lookups at once instead of one round trip per stake in
  // series — with N stakes this was N sequential network round trips (visibly
  // slow, and the single biggest contributor to sluggish page/tab loads for
  // anyone with more than a couple stakes). Promise.all preserves index order
  // since indices map 1:1 to array position regardless of resolution order.
  const raw = await Promise.all(
    Array.from({ length: count }, (_, i) => contract.stakeLists(userAddress, i))
  )
  return raw.map((s, i) => ({
    stakeIndex: i,
    stakeId: Number(s.stakeId),
    stakedHearts: s.stakedHearts,
    stakeShares: s.stakeShares,
    lockedDay: Number(s.lockedDay),
    stakedDays: Number(s.stakedDays),
    unlockedDay: Number(s.unlockedDay),
    isAutoStake: s.isAutoStake
  }))
}

// Sends a transaction. Always calls eth_requestAccounts first to ensure the
// wallet session is active — without this, some wallets (e.g. IM wallet) reject
// eth_sendTransaction with "wallet must has at least one account" after a page
// refresh because the dApp's wallet session needs to be re-established.
// Set by the app when the user connects — ensures sendTx uses the right wallet
let _connectorProvider: any = null
export function setConnectorProvider(p: any) { _connectorProvider = p }

export function getActiveProvider(): any {
  // Always prefer the provider from the wallet the user actually connected with
  if (_connectorProvider) return _connectorProvider
  const eth = (window as any).ethereum
  if (!eth) throw new Error('No wallet found.')
  return eth
}

// Returns the chain the connected wallet is actually on (not the app's selected
// network). Time-boxed so a hung provider can never freeze a transaction flow.
export async function getWalletChainId(): Promise<number | null> {
  try {
    const raw = await Promise.race([
      getActiveProvider().request({ method: 'eth_chainId' }),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('chainid_timeout')), 3_000)),
    ])
    return typeof raw === 'string' && raw.startsWith('0x') ? parseInt(raw, 16) : parseInt(raw, 10)
  } catch {
    return null
  }
}

// Wallets left to their own defaults often estimate a fee that's technically
// valid but not competitive — the tx still confirms eventually (PulseChain
// itself isn't slow; see waitForTx above), it just sits unmined for minutes
// under EIP-1559 while the base fee outruns a conservative one-time estimate,
// especially in a congested block (observed 99.96% full while diagnosing
// this). Other PulseChain dApps that confirm in seconds are near-certainly
// computing and submitting their own competitive fee rather than trusting
// the wallet's default. ethers' getFeeData() already applies roughly 2x the
// current base fee (the standard ecosystem heuristic); the extra 50% here is
// deliberate headroom for a base fee still actively climbing block-to-block.
// Returns null on any failure — callers must treat that as "omit the fields
// and let the wallet decide," never block a transaction on this.
export async function getCompetitiveFees(network: 'ethereum' | 'pulse'): Promise<{ maxFeePerGas: string; maxPriorityFeePerGas: string } | null> {
  try {
    const provider = new JsonRpcProvider(NETWORKS[network].rpcUrl)
    const [fee, legacyGasPriceRaw] = await Promise.all([
      Promise.race([
        provider.getFeeData(),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('feedata_timeout')), 4_000)),
      ]),
      Promise.race([
        provider.send('eth_gasPrice', []),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('gasprice_timeout')), 4_000)),
      ]).catch(() => null), // sanity check is best-effort — its own failure shouldn't kill the whole fee fetch
    ])
    if (!fee.maxFeePerGas || !fee.maxPriorityFeePerGas) return null

    // Independent sanity check before trusting getFeeData()'s number: a
    // hardcoded gwei ceiling doesn't work on PulseChain, where "normal" fees
    // already run in the hundreds of thousands of gwei and swing hard with
    // congestion — a fixed cap would either block legitimate fast-inclusion
    // during a real spike or be too loose to catch a bad value. Instead,
    // cross-check against the node's own raw eth_gasPrice reading, a second,
    // cheap, independent signal for "what does this network actually cost
    // right now." If a misbehaving/compromised RPC's getFeeData() figure is
    // wildly out of line with it, refuse to trust it rather than amplify a
    // bad number through the multiplier below — maxPriorityFeePerGas
    // especially is actually paid, not just a cap, so a bad value here is a
    // guaranteed real overspend, not merely a higher ceiling.
    if (typeof legacyGasPriceRaw === 'string') {
      const legacyGasPrice = BigInt(legacyGasPriceRaw)
      if (legacyGasPrice > 0n && fee.maxFeePerGas > legacyGasPrice * 10n) return null
    }

    const maxPriorityFeePerGas = fee.maxPriorityFeePerGas + fee.maxPriorityFeePerGas / 2n
    let maxFeePerGas = fee.maxFeePerGas + fee.maxFeePerGas / 2n
    // maxFeePerGas must be >= maxPriorityFeePerGas or the wallet will reject
    // the request outright — guard the edge case where a thin base fee
    // sample makes the raw feeData math not strictly preserve that.
    if (maxFeePerGas < maxPriorityFeePerGas) maxFeePerGas = maxPriorityFeePerGas
    return {
      maxFeePerGas: '0x' + maxFeePerGas.toString(16),
      maxPriorityFeePerGas: '0x' + maxPriorityFeePerGas.toString(16),
    }
  } catch {
    return null
  }
}

// Every raw eth_sendTransaction call in this app MUST go through this. A wallet
// provider that never responds (dead WalletConnect session, extension asleep,
// a blocked popup the user doesn't see) otherwise leaves the confirm button
// spinning forever with no way to recover short of a page reload. (Timeout is
// WALLET_TX_TIMEOUT_MS below — see there for why it must outlast the wallet.) A cap is long
// enough for a human to actually find and approve the prompt, short enough
// that a truly hung provider surfaces a clear, actionable error instead of an
// infinite spinner.
//
// Note this can only time out OUR wait, not the request itself — if the wallet
// was just slow and the user approved it a moment after the timeout fired, the
// transaction can still land on-chain even though the UI already reported
// failure. The error message below deliberately tells the user to check
// before retrying, rather than implying a blind retry is free, since a second
// stake/claim submitted on top of one that actually went through would spend
// real HEX twice.
// Deliberately NOT an async function — an async function that does
// `return somePromise` adds one extra microtask tick before that promise is
// actually adopted, versus a plain function hitting `provider.request(...)`
// and returning it as part of Promise.race synchronously. Several wallet
// extensions (see ensureWalletOnChain's comments above) only auto-open their
// confirmation popup when eth_sendTransaction fires with zero delay after the
// click; that one extra tick was enough to break it — the request still
// reached the wallet, but its popup no longer auto-opened, only appearing
// once the user manually clicked the extension icon.
// How long to wait on the wallet before giving up on our side. Must be LONGER
// than the wallet's own timeout: Internet Money 4.x keeps a transaction request
// (and its approval window) open for 5 minutes, and — critically — reuses any
// already-open approval window instead of opening a new one. If we gave up
// sooner, a retry from this page would land in that old, possibly hidden
// window and look like "nothing happens". Waiting past 5 min means the wallet
// settles the request itself (approved / rejected / timed out) first.
export const WALLET_TX_TIMEOUT_MS = 310_000

export const WALLET_NOT_RESPONDING_MSG =
  "Your wallet didn't respond. If you use Internet Money, its approval window may be open behind your browser window — check Chrome's Window menu, then approve or reject the request there. Check your wallet's activity before retrying so you don't send it twice."

export function requestTx(provider: any, params: { from: string; to: string; data: string; maxFeePerGas?: string; maxPriorityFeePerGas?: string }): Promise<string> {
  return Promise.race([
    provider.request({ method: 'eth_sendTransaction', params: [params] }),
    new Promise<never>((_, reject) =>
      setTimeout(
        () => reject(new Error(WALLET_NOT_RESPONDING_MSG)),
        WALLET_TX_TIMEOUT_MS
      )
    ),
  ])
}

// Guard that MUST run before any transaction. HEX/HDRN/COM live at the same
// addresses on Ethereum and PulseChain, so a transaction sent while the wallet
// is on the wrong chain does not revert — it succeeds on the wrong chain and
// stakes/spends the wrong asset. The UI network toggle is optimistic (it works
// even when the wallet refuses to switch), so app network ≠ wallet chain is a
// state this app can legitimately be in.
//
// knownChainId: pass wagmi's useNetwork().chain?.id when available. When it
// already matches, this returns without ANY provider round-trip — critical
// because some wallets (Internet Money) only open their confirmation popup if
// eth_sendTransaction fires with no async gap after the user's click.
export async function ensureWalletOnChain(network: 'ethereum' | 'pulse', knownChainId?: number | null): Promise<void> {
  const config = NETWORKS[network]
  if (knownChainId === config.chainId) return // fast path — no async gap
  let chainId = await getWalletChainId()
  // Unreadable chain (hung/odd provider): don't block the transaction — wagmi
  // keeps the app network synced to the wallet chain, so a mismatch here is
  // already the rare case, and the same provider will handle the tx itself.
  if (chainId === null) return
  if (chainId === config.chainId) return
  try { await switchNetwork(network) } catch { /* fall through to re-check */ }
  chainId = await getWalletChainId()
  if (chainId !== config.chainId) {
    throw new Error(`Your wallet is on the wrong network. Please switch it to ${config.name} and try again.`)
  }
}

// Polls for the transaction receipt. Resolves true on success, false on revert.
// Throws only if the receipt never appears within the timeout.
//
// Deliberately does NOT reuse getReadProvider's single-provider result for the
// whole polling window — a receipt lookup is pure public chain data, so on
// EVERY poll it races all configured RPCs (including bypassing the wallet
// extension's own often-laggy RPC backend) and takes whichever answers first.
// Previously this locked onto one provider (usually the wallet's own) for the
// entire 3-minute window, so a single slow/lagging endpoint made an already-
// confirmed transaction look permanently "stuck" in the UI.
// Thrown only when we genuinely could not learn the transaction's outcome in
// time — NEVER means the transaction failed. Kept as its own class so callers
// can branch on it and avoid the single most costly mistake in this app
// tonight: reporting an unconfirmed-but-actually-successful transaction as
// "failed," which reads as "safe to try again" and results in a second real
// transaction stacked on top of a first one that already worked.
export class TxConfirmationTimeout extends Error {
  constructor(public hash: string) {
    super("Couldn't confirm this in time, but it may still succeed — the network or RPC nodes were just slow to respond. This page will keep watching it in the background and update automatically if it lands. Don't resubmit — wait for that update, or check the explorer link above yourself, before trying again.")
    this.name = 'TxConfirmationTimeout'
  }
}

// Distinct from TxConfirmationTimeout: this fires when we can see the tx
// reached at least one PulseChain RPC's mempool (eth_getTransactionByHash saw
// it) but it then sat without a receipt long enough that normal block-inclusion
// delay alone is a less likely explanation. The leading theory is that the
// wallet's broadcast RPC accepted the tx into its own local mempool without
// gossiping it onward to block producers (some third-party PulseChain RPCs,
// e.g. g4mm4, are known to do this) — but this is still an inference from
// "seen, not included," not proof it will never confirm. Surfaced fast (60s
// after first sighting) instead of the full 5-minute generic timeout so the
// user isn't stuck waiting — the background watcher below keeps checking
// either way and corrects the UI automatically if it turns out to just have
// been slow.
export class TxStuckOnWalletRpc extends Error {
  constructor(public hash: string) {
    super("This is taking far longer than normal PulseChain block times. It looks like your wallet's PulseChain RPC endpoint may not be relaying this transaction to the network — but we can't be fully certain, so this page will keep watching it in the background and update automatically if it lands. Don't resubmit — wait for that update, or check the explorer link above yourself, before trying again. If this keeps happening, try switching your wallet's PulseChain RPC endpoint (Settings → Networks → PulseChain) to https://rpc.pulsechain.com.")
    this.name = 'TxStuckOnWalletRpc'
  }
}

// How long to tolerate "some RPC has seen it, still no receipt" before
// concluding it's stuck in a non-relaying mempool rather than just waiting
// its turn for the next block. PulseChain blocks land roughly every ~10s,
// so 60s of visibility with zero inclusion is well past normal variance.
const STUCK_AFTER_SEEN_MS = 60_000

async function pollReceipt(hash: string, providers: JsonRpcProvider[]): Promise<any | null> {
  return Promise.any(
    providers.map(async provider => {
      const r = await Promise.race([
        provider.send('eth_getTransactionReceipt', [hash]),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('rpc_timeout')), 4_000)),
      ])
      if (!r) throw new Error('no_receipt_yet') // let Promise.any keep racing the others
      return r
    })
  ).catch(() => null) // every RPC either errored or has no receipt yet — normal while pending
}

// eth_sendTransaction hands signing AND broadcasting to the wallet — we never
// see the raw signed bytes, so we can't control which RPC actually relays the
// tx onward. But once ANY node has accepted it into its mempool, most
// PulseChain nodes will hand those raw bytes back via
// eth_getRawTransactionByHash. From there we can push the tx to the
// well-peered RPCs ourselves, in parallel with whatever the wallet's own
// (possibly slow or non-relaying) broadcast path is doing — this is what
// actually shortens the common case where a stake eventually lands but only
// after sitting for most of the timeout window. Pure best-effort: if no RPC
// will give us the raw bytes (some evict pending entries fast, or don't
// implement the method — several third-party PulseChain nodes don't), this
// is a silent no-op and confirmation still proceeds exactly as before, just
// without the assist. Re-sending an already-known raw tx is idempotent —
// nodes just report "already known" — so calling this repeatedly is safe.
//
// knownRaw: pass in bytes already verified by a previous call so we skip
// re-fetching every tick — the raw bytes for a given hash never change.
// Returns the verified raw bytes on success (for the caller to cache) or
// null if nothing usable was found/sent.
async function attemptForceRelay(hash: string, providers: JsonRpcProvider[], knownRaw: string | null): Promise<string | null> {
  let raw = knownRaw
  if (!raw) {
    const results = await Promise.allSettled(
      providers.map(provider =>
        Promise.race([
          provider.send('eth_getRawTransactionByHash', [hash]),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error('rpc_timeout')), 4_000)),
        ])
      )
    )
    const found = results
      .map(r => (r.status === 'fulfilled' ? r.value : null))
      .find((v): v is string => typeof v === 'string' && v.length > 2) // more than just "0x"
    if (!found) return null

    // Don't blindly trust a fallback RPC's response — the providers list
    // includes third-party endpoints this app doesn't control. Only accept
    // bytes that actually decode to a transaction whose own hash matches the
    // one we asked for; otherwise a misbehaving node could hand back some
    // other validly-signed tx from the same account (e.g. one already
    // superseded by a nonce bump) and we'd force-broadcast the wrong one.
    try {
      if (Transaction.from(found).hash?.toLowerCase() !== hash.toLowerCase()) return null
    } catch {
      return null
    }
    raw = found
  }

  await Promise.allSettled(
    providers.map(provider =>
      Promise.race([
        provider.send('eth_sendRawTransaction', [raw]),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('rpc_timeout')), 4_000)),
      ]).catch(() => {})
    )
  )
  return raw
}

export async function waitForTx(
  hash: string,
  network: 'ethereum' | 'pulse',
  timeoutMs = 300_000
): Promise<boolean> {
  const config = NETWORKS[network]
  const rpcs = [config.rpcUrl, ...FALLBACK_RPCS[network].filter(r => r !== config.rpcUrl)]
  const providers = rpcs.map(rpc => new JsonRpcProvider(rpc)) // reused across every poll tick, not recreated each time
  const deadline = Date.now() + timeoutMs
  let firstSeenAt: number | null = null
  let lastRelayAttemptAt = 0
  let relayInFlight = false
  let cachedRaw: string | null = null
  const RELAY_INTERVAL_MS = 15_000

  while (Date.now() < deadline) {
    const receipt = await pollReceipt(hash, providers)
    if (receipt) return receipt.status === '0x1' || receipt.status === 1

    if (firstSeenAt === null) {
      const seen = await Promise.any(
        providers.map(async provider => {
          const r = await Promise.race([
            provider.send('eth_getTransactionByHash', [hash]),
            new Promise<never>((_, rej) => setTimeout(() => rej(new Error('rpc_timeout')), 4_000)),
          ])
          if (!r) throw new Error('not_seen_yet')
          return r
        })
      ).catch(() => null)
      if (seen) firstSeenAt = Date.now()
    } else if (Date.now() - firstSeenAt > STUCK_AFTER_SEEN_MS) {
      throw new TxStuckOnWalletRpc(hash)
    }

    // Fire-and-forget so a slow relay attempt never delays the receipt poll
    // cadence itself; throttled since it costs a round trip to every RPC, and
    // guarded against overlap so a stalled attempt can't stack up with the
    // next scheduled one.
    if (!relayInFlight && Date.now() - lastRelayAttemptAt > RELAY_INTERVAL_MS) {
      lastRelayAttemptAt = Date.now()
      relayInFlight = true
      attemptForceRelay(hash, providers, cachedRaw)
        .then(raw => { if (raw) cachedRaw = raw })
        .catch(() => {})
        .finally(() => { relayInFlight = false })
    }

    await new Promise(res => setTimeout(res, 3_000))
  }
  throw new TxConfirmationTimeout(hash)
}

// Keeps checking a transaction well past the point waitForTx gave up waiting
// synchronously, so the UI can correct itself if the tx lands late instead of
// leaving the user to rely on a single stale snapshot taken right after the
// warning appeared. Never throws: resolves true/false once a receipt shows up,
// or null if the whole extended window elapses with still no answer — in that
// last case the caller should leave its existing "unresolved" message as-is
// rather than claiming either outcome.
export async function watchTxInBackground(
  hash: string,
  network: 'ethereum' | 'pulse',
  windowMs = 15 * 60_000
): Promise<boolean | null> {
  const config = NETWORKS[network]
  const rpcs = [config.rpcUrl, ...FALLBACK_RPCS[network].filter(r => r !== config.rpcUrl)]
  const providers = rpcs.map(rpc => new JsonRpcProvider(rpc))
  const deadline = Date.now() + windowMs
  let lastRelayAttemptAt = 0
  let relayInFlight = false
  let cachedRaw: string | null = null
  const RELAY_INTERVAL_MS = 30_000

  while (Date.now() < deadline) {
    const receipt = await pollReceipt(hash, providers)
    if (receipt) return receipt.status === '0x1' || receipt.status === 1
    if (!relayInFlight && Date.now() - lastRelayAttemptAt > RELAY_INTERVAL_MS) {
      lastRelayAttemptAt = Date.now()
      relayInFlight = true
      attemptForceRelay(hash, providers, cachedRaw)
        .then(raw => { if (raw) cachedRaw = raw })
        .catch(() => {})
        .finally(() => { relayInFlight = false })
    }
    await new Promise(res => setTimeout(res, 10_000))
  }
  return null
}

export function isUserRejection(err: any): boolean {
  const m = (err?.message ?? '').toLowerCase()
  return err?.code === 4001 || m.includes('user rejected') || m.includes('user denied')
}

export async function sendTx(from: string, to: string, data: string, network: 'ethereum' | 'pulse'): Promise<string> {
  await ensureWalletOnChain(network)
  const provider = getActiveProvider()
  // Go straight to the transaction — eth_requestAccounts causes hangs with IM wallet
  // when already connected. The wallet handles account auth internally on eth_sendTransaction.
  return requestTx(provider, { from, to, data })
}

// ── Pure calldata encoders (no wallet needed) ──────────────────────────────
export function encodeStakeStart(amount: string, daysToStake: number) {
  return new Interface(CONTRACT_ABIS.HEX).encodeFunctionData('stakeStart', [parseUnits(amount, 8), daysToStake])
}
export function encodeStakeEnd(stakeIndex: number, stakeId: number) {
  return new Interface(CONTRACT_ABIS.HEX).encodeFunctionData('stakeEnd', [stakeIndex, stakeId])
}
export function encodeMintNative(stakeIndex: number, stakeId: number) {
  return new Interface(CONTRACT_ABIS.Hedron).encodeFunctionData('mintNative', [stakeIndex, stakeId])
}

// Legacy wrappers kept for any remaining callers
export async function createStake(amount: string, daysToStake: number, network: 'ethereum' | 'pulse', from: string) {
  return sendTx(from, NETWORKS[network].hexAddress, encodeStakeStart(amount, daysToStake), network)
}
export async function endStake(stakeIndex: number, stakeId: number, network: 'ethereum' | 'pulse', from: string) {
  return sendTx(from, NETWORKS[network].hexAddress, encodeStakeEnd(stakeIndex, stakeId), network)
}

// Mint Hedron for a single HEX stake
export async function mintHedronForStake(stakeIndex: number, stakeId: number, network: 'ethereum' | 'pulse', from: string) {
  const config = NETWORKS[network]
  const data = new Interface(CONTRACT_ABIS.Hedron).encodeFunctionData('mintNative', [stakeIndex, stakeId])
  return sendTx(from, config.hedronAddress, data, network)
}

// Read-only preview of Hedron mintNative for each stake, via eth_call (no
// transaction, no wallet, no gas). mintNative returns the HDRN it would mint,
// so this gives the exact claimable amount per stake, in raw 9-decimal units.
//   bigint    — claimable amount (0n = nothing to claim right now)
//   'revert'  — the contract would reject it (pending stake, index/id mismatch)
//   'unknown' — RPC failed; we couldn't tell
export type HedronPreview = bigint | 'revert' | 'unknown'
export async function previewHedronMints(
  userAddress: string,
  network: 'ethereum' | 'pulse',
  stakes: Array<{ stakeIndex: number; stakeId: number }>
): Promise<Record<number, HedronPreview>> {
  // Public RPC only — NEVER the wallet extension. Routing 25+ eth_calls through
  // the wallet (what getReadProvider does when it's on the right chain) can
  // stall the extension and queue the user's real claim request behind them.
  const config = NETWORKS[network]
  const provider = await raceRpcs([config.rpcUrl, ...FALLBACK_RPCS[network].filter(r => r !== config.rpcUrl)])
  const hedron = new Contract(config.hedronAddress, CONTRACT_ABIS.Hedron, provider)
  const entries = await Promise.all(stakes.map(async s => {
    try {
      const v: bigint = await Promise.race([
        hedron.mintNative.staticCall(s.stakeIndex, s.stakeId, { from: userAddress }),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('preview_timeout')), 8_000)),
      ])
      return [s.stakeId, v] as const
    } catch (err: any) {
      return [s.stakeId, err?.code === 'CALL_EXCEPTION' ? 'revert' : 'unknown'] as const
    }
  }))
  return Object.fromEntries(entries)
}

// Mint Hedron for ALL of a user's active stakes in one go.
// WARNING: only the first wallet prompt here comes from the user's click. Wallets
// that only open their popup on a direct click (Internet Money) silently stall
// on every later prompt. The Claim Hedron panel claims one stake per click instead.
// Pass preloadedStakes + knownChainId so the FIRST wallet prompt fires with no
// async gap after the click (required for Internet Money's popup to open).
export async function mintHedronForAllStakes(
  userAddress: string,
  network: 'ethereum' | 'pulse',
  from: string,
  preloadedStakes?: Array<{ stakeIndex: number; stakeId: number }>,
  knownChainId?: number | null
) {
  await ensureWalletOnChain(network, knownChainId)
  const stakes = preloadedStakes?.length ? preloadedStakes : await getHexStakes(userAddress, network)
  if (stakes.length === 0) throw new Error('No active HEX stakes found')

  const provider = getActiveProvider()
  const config = NETWORKS[network]
  const hashes: string[] = []
  for (const stake of stakes) {
    try {
      const hash: string = await requestTx(provider, { from, to: config.hedronAddress, data: encodeMintNative(stake.stakeIndex, stake.stakeId) })
      if (hash) hashes.push(hash)
    } catch (err: any) {
      // User said no — stop the whole loop instead of popping the next wallet prompt
      if (isUserRejection(err)) {
        if (hashes.length > 0) return hashes
        throw new Error('Transaction cancelled.')
      }
      // otherwise skip stakes that fail (may already be claimed this period)
    }
  }
  if (hashes.length === 0) throw new Error('No Hedron could be minted — stakes may already be claimed for this period')
  return hashes
}

// Mint COM start bonus for a single HEX stake (both Ethereum and PulseChain).
// Contract semantics (verified against the deployed Communis source):
//   referrer    — set to the staker themselves: Communis pays a +1% self-referral
//                 bonus; the zero address would donate that 1% to the creator.
//   stakeAmount — how much of the minted COM to LOCK inside Communis staking.
//                 Must be 0 to mint everything to the wallet; any value above
//                 the payout reverts with "Stake amount is more than available
//                 payout" (which is what passing stakedHearts here used to do).
export function encodeMintStartBonus(stakeIndex: number, stakeId: number, staker: string): string {
  return new Interface(CONTRACT_ABIS.COM).encodeFunctionData('mintStartBonus', [stakeIndex, stakeId, false, staker, 0])
}

// Encodes a Communis mintEndBonus call.
//   referrer  — set to the caller so they receive the 1% self-referral bonus.
//   stakeAmount — 0 mints everything to the wallet; any other value locks that
//                 amount inside Communis staking and would revert if too large.
export function encodeMintEndBonus(stakeIndex: number, stakeId: number, staker: string): string {
  return new Interface(CONTRACT_ABIS.COM).encodeFunctionData('mintEndBonus', [stakeIndex, stakeId, staker, 0])
}

// A user's stake exactly as HEX stakeLists returns it — what previewComAmount needs
export type RawHexStake = {
  stakeIndex: number
  stakeId: number
  stakedHearts: bigint
  stakeShares: bigint
  lockedDay: number
  stakedDays: number
  unlockedDay: number
}

// Every reason a stake's COM preview can come back at zero, distinguished so
// the UI can tell "already claimed" apart from "not eligible" apart from
// "just not active yet" instead of lumping them all into one gray label.
export type ComStatus = 'claimed' | 'too-short' | 'too-small' | 'not-active-yet' | 'eligible' | 'unknown'
export type ComPreview = { status: ComStatus; amount: string }

// Exact COM start-bonus preview using the contract's own public pure functions.
// (mintStartBonus has no return value, so simulating it via eth_call cannot
// yield the amount — a successful simulation returns empty data.)
export async function previewComAmount(
  network: 'ethereum' | 'pulse',
  s: RawHexStake
): Promise<ComPreview> {
  try {
    // Mirror the contract's eligibility require()s
    if (s.stakedDays <= 179) return { status: 'too-short', amount: '0' }
    if (BigInt(s.stakeShares) <= 9999n) return { status: 'too-small', amount: '0' }

    const config = NETWORKS[network]
    const provider = await getReadProvider(network)
    const com = new Contract(config.comAddress, CONTRACT_ABIS.COM, provider)
    const hex = new Contract(config.hexAddress, CONTRACT_ABIS.HEX, provider)

    const [startMinted, endMinted, currentDayRaw, g] = await Promise.all([
      com.stakeIdStartBonusPayout(s.stakeId),
      com.stakeIdEndBonusPayout(s.stakeId),
      hex.currentDay(),
      hex.globals(),
    ])
    if (startMinted !== 0n || endMinted !== 0n) return { status: 'claimed', amount: '0' }
    const currentDay = Number(currentDayRaw)
    if (currentDay < s.lockedDay) return { status: 'not-active-yet', amount: '0' }

    const pr = await com.getPayout({
      stakeID: s.stakeId,
      stakedHearts: s.stakedHearts,
      stakeShares: s.stakeShares,
      lockedDay: s.lockedDay,
      stakedDays: s.stakedDays,
      unlockedDay: s.unlockedDay,
    })
    let payout: bigint = await com.getStartBonusPayout(
      s.stakedDays, s.lockedDay, pr.maxPayout, pr.stakesOriginalShareRate,
      currentDay, g.shareRate, false
    )
    payout += payout / 100n // +1% self-referral bonus (we set referrer = staker)
    return { status: 'eligible', amount: formatUnits(payout, 12) } // COM has 12 decimals
  } catch {
    return { status: 'unknown', amount: '0' }
  }
}

// COM end bonus still available on a stake, or null if there is none. Per the
// deployed Communis source, mintEndBonus reads the stake from HEX stakeLists, so
// it only works BEFORE stakeEnd removes the stake, from the due day to 37 days
// after. It pays maxPayout minus any start bonus already minted.
export async function previewComEndBonus(
  network: 'ethereum' | 'pulse',
  s: RawHexStake
): Promise<string | 'unknown' | null> {
  const currentDay = Math.floor((Date.now() / 1000 - HEX_GENESIS) / 86400)
  const dueDay = s.lockedDay + s.stakedDays
  if (s.stakedDays <= 364 || BigInt(s.stakeShares) <= 9999n || currentDay < dueDay || currentDay > dueDay + 37) return null
  try {
    const config = NETWORKS[network]
    const provider = await getReadProvider(network)
    const com = new Contract(config.comAddress, CONTRACT_ABIS.COM, provider)
    const [startMinted, endMinted, pr] = await Promise.all([
      com.stakeIdStartBonusPayout(s.stakeId),
      com.stakeIdEndBonusPayout(s.stakeId),
      com.getPayout({
        stakeID: s.stakeId,
        stakedHearts: s.stakedHearts,
        stakeShares: s.stakeShares,
        lockedDay: s.lockedDay,
        stakedDays: s.stakedDays,
        unlockedDay: s.unlockedDay,
      }),
    ])
    if (endMinted !== 0n) return null
    return formatUnits(pr.maxPayout - startMinted, 12) // COM has 12 decimals
  } catch {
    return 'unknown'
  }
}

export async function mintComForAllStakes(
  userAddress: string,
  network: 'ethereum' | 'pulse',
  provider: any,
  preloadedStakes?: Array<{ stakeIndex: number; stakeId: number }>,
  knownChainId?: number | null
) {
  await ensureWalletOnChain(network, knownChainId)
  const stakes = preloadedStakes ?? await getHexStakes(userAddress, network)
  if (stakes.length === 0) throw new Error('No active HEX stakes found')

  const config = NETWORKS[network]
  const hashes: string[] = []
  for (const stake of stakes) {
    try {
      const hash: string = await requestTx(provider, { from: userAddress, to: config.comAddress, data: encodeMintStartBonus(stake.stakeIndex, stake.stakeId, userAddress) })
      if (hash) hashes.push(hash)
    } catch (err: any) {
      // User said no — stop the whole loop instead of popping the next wallet prompt
      if (isUserRejection(err)) {
        if (hashes.length > 0) return hashes
        throw new Error('Transaction cancelled.')
      }
      // otherwise skip stakes that fail (already claimed, or don't meet min requirements)
    }
  }
  if (hashes.length === 0) throw new Error('No COM could be minted. Stakes may already have the bonus claimed, or may not meet the minimum duration (180+ days).')
  return hashes
}

// Keep for backward compat (used by Dashboard)
export async function getComClaimable(userAddress: string, network: 'ethereum' | 'pulse') {
  return getComBalance(userAddress, network)
}

export function formatOnChainStake(s: {
  stakeIndex: number
  stakeId: number
  stakedHearts: bigint
  stakeShares: bigint
  lockedDay: number
  stakedDays: number
}, chain: 'ethereum' | 'pulse'): StakeData {
  const currentHexDay = Math.floor((Date.now() / 1000 - HEX_GENESIS) / 86400)
  const startDay = s.lockedDay
  const endDay = s.lockedDay + s.stakedDays
  const elapsed = Math.max(0, currentHexDay - startDay)
  const pctComplete = Math.min(100, Math.round((elapsed / s.stakedDays) * 10000) / 100)
  const tShares = (Number(s.stakeShares) / 1e12).toFixed(4)
  return {
    id: `${chain}-${s.stakeId}`,
    stakeIndex: s.stakeIndex,
    hexAmount: parseFloat(formatUnits(s.stakedHearts, 8)).toFixed(2),
    hedronClaimed: '0',
    stakedDate: new Date((HEX_GENESIS + s.lockedDay * 86400) * 1000).toISOString(),
    unstakedDate: null,
    duration: s.stakedDays,
    status: 'active',
    isMature: currentHexDay >= endDay,
    tShares,
    startDay,
    endDay,
    pctComplete,
    chain,
  }
}

export async function getShareRate(network: 'ethereum' | 'pulse'): Promise<number> {
  try {
    const provider = await getReadProvider(network)
    const config = NETWORKS[network]
    const contract = new Contract(config.hexAddress, CONTRACT_ABIS.HEX, provider)
    const g = await contract.globals()
    // shareRate = Hearts per 1e5 share units. T-Share = 1e12 share units.
    // HEX per T-Share = shareRate * 1e12 / (1e5 * 1e8) = shareRate / 10
    return Number(g.shareRate) / 10
  } catch {
    return 0
  }
}

// Returns estimated daily HEX payout per T-Share based on last 7 days of on-chain data
export async function getDailyHEXPerTShare(network: 'ethereum' | 'pulse'): Promise<number> {
  try {
    const provider = await getReadProvider(network)
    const config = NETWORKS[network]
    const contract = new Contract(config.hexAddress, CONTRACT_ABIS.HEX, provider)
    // dailyDataRange reverts for days that haven't been flushed by dailyDataUpdate
    // yet, so bound the range by dailyDataCount, not currentDay.
    const [currentDayRaw, g] = await Promise.all([contract.currentDay(), contract.globals()])
    const endDay = Math.min(Number(currentDayRaw), Number(g.dailyDataCount))
    const lookback = 7
    const startDay = Math.max(1, endDay - lookback)
    if (endDay <= startDay) return 0
    const raw: bigint[] = await contract.dailyDataRange(startDay, endDay)

    let totalPayoutHearts = 0n
    let totalShares = 0n
    let validDays = 0

    for (const packed of raw) {
      const v = BigInt(packed.toString())
      // Verified layout (from on-chain data): bits 0-71 = dayPayoutTotal, bits 72-143 = dayStakeSharesTotal
      const payout = v & ((1n << 72n) - 1n)
      const shares = (v >> 72n) & ((1n << 72n) - 1n)
      if (shares > 0n && payout > 0n) {
        totalPayoutHearts += payout
        totalShares += shares
        validDays++
      }
    }

    if (validDays === 0 || totalShares === 0n) return 0
    // HEX per T-Share per day = payout_hearts × 1e4 / shares_raw
    // Pool-wide totals can exceed Number.MAX_SAFE_INTEGER (~9e15), so keep BigInt
    // arithmetic until the very end. Scale by 1e12 before converting to preserve
    // 12 decimal places in the result without any precision loss.
    const PRECISION = 1_000_000_000_000n
    const scaled = (totalPayoutHearts * 10_000n * PRECISION) / totalShares
    return Number(scaled) / 1e12
  } catch {
    return 0
  }
}

// Exact accrued (unclaimed) HEX yield for every active stake of a user,
// computed the same way the contract does at stakeEnd: for each served day,
// dayPayoutTotal × stakeShares / dayStakeSharesTotal, summed over the stake's
// life. Returns a map keyed by stakeId, values in HEX. Empty map on failure —
// callers should fall back to an estimate.
export async function getAccruedHexForUser(
  userAddress: string,
  network: 'ethereum' | 'pulse'
): Promise<Record<number, number>> {
  try {
    const provider = await getReadProvider(network)
    const config = NETWORKS[network]
    const contract = new Contract(config.hexAddress, CONTRACT_ABIS.HEX, provider)

    const [stakes, g] = await Promise.all([
      getHexStakes(userAddress, network),
      contract.globals(),
    ])
    const dataEnd = Number(g.dailyDataCount) // dailyData exists for days [1, dataEnd)
    const active = stakes.filter(s => s.lockedDay > 0 && s.lockedDay < dataEnd)
    if (active.length === 0) return {}

    const minDay = Math.min(...active.map(s => s.lockedDay))
    // Fetch the shared day range once, chunked so no single eth_call response
    // gets too large for public RPCs (5555 days ≈ 178 KB).
    const data: bigint[] = []
    const CHUNK = 1500
    for (let d = minDay; d < dataEnd; d += CHUNK) {
      const chunk: bigint[] = await contract.dailyDataRange(d, Math.min(d + CHUNK, dataEnd))
      for (const v of chunk) data.push(BigInt(v.toString()))
    }

    const MASK72 = (1n << 72n) - 1n
    const result: Record<number, number> = {}
    for (const s of active) {
      const from = s.lockedDay
      const to = Math.min(dataEnd, s.lockedDay + s.stakedDays)
      let accrued = 0n
      for (let d = from; d < to; d++) {
        const v = data[d - minDay]
        if (v === undefined) break
        const payout = v & MASK72
        const shares = (v >> 72n) & MASK72
        if (shares > 0n) accrued += (payout * BigInt(s.stakeShares)) / shares
      }
      result[s.stakeId] = Number(accrued) / 1e8 // hearts → HEX
    }
    return result
  } catch {
    return {}
  }
}

export function setupEventListeners(callback: (event: any) => void) {
  window.ethereum?.on('accountsChanged', callback)
  window.ethereum?.on('chainChanged', callback)
}

export function removeEventListeners(callback: (event: any) => void) {
  window.ethereum?.removeListener('accountsChanged', callback)
  window.ethereum?.removeListener('chainChanged', callback)
}
