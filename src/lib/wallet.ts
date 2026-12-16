import { configureChains, createConfig } from 'wagmi'
import { InjectedConnector } from 'wagmi/connectors/injected'
import { WalletConnectConnector } from 'wagmi/connectors/walletConnect'
import { mainnet } from 'wagmi/chains'
import { jsonRpcProvider } from 'wagmi/providers/jsonRpc'

export const projectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID || ''

export const pulseChain = {
  id: 369,
  name: 'Pulsechain',
  network: 'pulse',
  nativeCurrency: { name: 'Pulse', symbol: 'PLS', decimals: 18 },
  rpcUrls: {
    default: { http: ['https://rpc.pulsechain.com'] },
    public:  { http: ['https://rpc.pulsechain.com'] },
  },
  blockExplorers: {
    default: { name: 'PulseScan', url: 'https://scan.pulsechain.com' },
  },
  testnet: false,
} as const

export const chains = [pulseChain, mainnet]

// Pin wagmi's fallback RPCs to endpoints already allowed by the site CSP —
// publicProvider() would use viem's defaults (e.g. cloudflare-eth.com for
// mainnet), which the Content-Security-Policy connect-src would block.
const { publicClient } = configureChains(chains, [
  jsonRpcProvider({
    rpc: (chain) => ({
      http: chain.id === 369 ? 'https://rpc.pulsechain.com' : 'https://ethereum.publicnode.com',
    }),
  }),
])

// ─── EIP-6963: universal wallet discovery ────────────────────────────────────
type Eip6963Entry = { rdns: string; name: string; provider: any }
const _eip6963: Eip6963Entry[] = []

let _imPrimedAccounts: string[] | null = null
let _imPrimedTimer: ReturnType<typeof setTimeout> | null = null

export const primeIMAccounts = (accounts: string[]): void => {
  if (_imPrimedTimer) clearTimeout(_imPrimedTimer)
  _imPrimedAccounts = accounts
  _imPrimedTimer = setTimeout(() => { _imPrimedAccounts = null; _imPrimedTimer = null }, 20_000)
}

if (typeof window !== 'undefined') {
  const onAnnounce = (e: any) => {
    const { info, provider } = e.detail || {}
    if (!info?.rdns || !provider) return
    if (import.meta.env.DEV) console.log('[Chronos EIP-6963]', info.rdns, '|', info.name)
    if (_eip6963.find(p => p.rdns === info.rdns)) return // dedupe
    _eip6963.push({ rdns: info.rdns, name: (info.name || '').toLowerCase(), provider })
  }
  window.addEventListener('eip6963:announceProvider', onAnnounce)
  window.dispatchEvent(new Event('eip6963:requestProvider'))
}

function eip6963Provider(rdns?: string, keywords?: string[]): any {
  if (rdns) {
    const found = _eip6963.find(p => p.rdns === rdns)
    if (found) return found.provider
  }
  if (keywords) {
    const found = _eip6963.find(e =>
      keywords.some(kw => e.name.includes(kw) || e.rdns.toLowerCase().includes(kw))
    )
    if (found) return found.provider
  }
  return null
}

// ─── EIP-5749 providers-array fallback ───────────────────────────────────────
function resolveInjectedProvider(flags: string[]): (() => any) {
  return () => {
    if (typeof window === 'undefined') return undefined
    const eth = (window as any).ethereum
    if (!eth) return undefined
    if (Array.isArray(eth.providers)) {
      for (const flag of flags) {
        const match = eth.providers.find((p: any) => p[flag])
        if (match) return match
      }
      if (flags.some(f => eth[f])) return eth
      return undefined
    }
    if (flags.some(flag => eth[flag])) return eth
    return undefined
  }
}

// ─── Internet Money wallet ────────────────────────────────────────────────────
// IM's EIP-6963 provider (io.internetmoney) is WalletConnect-based on desktop:
// calling eth_requestAccounts on it opens IM's web app in a NEW TAB, which
// Brave (and other browsers) block via the popup blocker.
//
// IM's INJECTED provider lives in window.ethereum.providers and shows IM's
// native extension popup directly — no new tab. We try that first.
// EIP-6963 is the fallback for browsers where injection doesn't happen.

function makeIMProxy(target: any, primed: string[]): any {
  return new Proxy(target, {
    get(t: any, prop: string | symbol) {
      if (prop === 'request') {
        return async (args: any) => {
          if (args.method === 'eth_requestAccounts' || args.method === 'eth_accounts') return primed
          // IM's WC session may be expired — get chainId from window.ethereum directly
          if (args.method === 'eth_chainId') {
            const eth = (window as any).ethereum
            if (eth?.request) {
              try { return await eth.request({ method: 'eth_chainId' }) } catch (_) {}
            }
          }
          return t.request(args)
        }
      }
      return t[prop]
    },
  })
}

// True native injected provider check — extension shows its own popup, no WC
// relay / new-tab involved. Exported so the UI can decide, before connecting,
// whether to use the native popup flow or skip straight to the official
// WalletConnect modal instead of waiting on a tab that may get popup-blocked.
export function imHasNativeProvider(): boolean {
  if (typeof window === 'undefined') return false
  const eth = (window as any).ethereum
  if (!eth) return false
  if (Array.isArray(eth.providers)) {
    return eth.providers.some((p: any) => p.isInternetMoney || p.isIM)
  }
  return !!(eth.isInternetMoney || eth.isIM)
}

function resolveIMProvider(): any {
  if (typeof window === 'undefined') return undefined

  const eth = (window as any).ethereum

  // ── Step 1: native injected provider (extension popup — no WC relay needed) ──
  if (eth) {
    let native: any = null
    if (Array.isArray(eth.providers)) {
      for (const flag of ['isInternetMoney', 'isIM']) {
        const match = eth.providers.find((p: any) => p[flag])
        if (match) { native = match; break }
      }
    } else if (eth.isInternetMoney || eth.isIM) {
      native = eth
    }
    if (native) {
      if (import.meta.env.DEV) console.log('[Chronos IM] using native injected provider', native)
      return _imPrimedAccounts ? makeIMProxy(native, _imPrimedAccounts) : native
    }
  }

  // ── Step 2: EIP-6963 (WalletConnect-based — opens IM approval in a new tab) ──
  const imEip = eip6963Provider('io.internetmoney')
  if (imEip) {
    if (import.meta.env.DEV) console.log('[Chronos IM] using EIP-6963 WC provider', imEip)
    return _imPrimedAccounts ? makeIMProxy(imEip, _imPrimedAccounts) : imEip
  }

  return undefined
}

// On-page diagnostic — prints what the browser actually exposes for wallet
// detection, so this is readable without opening devtools.
export function getWalletDebugInfo(): string {
  if (typeof window === 'undefined') return 'no window'
  const eth = (window as any).ethereum
  const lines: string[] = []
  lines.push(`window.ethereum: ${eth ? 'present' : 'MISSING'}`)
  if (eth) {
    const ethFlags = Object.keys(eth).filter(k => k.toLowerCase().startsWith('is'))
    lines.push(`  top-level flags: ${ethFlags.join(', ') || '(none)'}`)
    if (Array.isArray(eth.providers)) {
      lines.push(`  .providers array: ${eth.providers.length} entr${eth.providers.length === 1 ? 'y' : 'ies'}`)
      eth.providers.forEach((p: any, i: number) => {
        const flags = Object.keys(p).filter(k => k.toLowerCase().startsWith('is'))
        lines.push(`    [${i}] ${flags.join(', ') || '(no is* flags)'}`)
      })
    } else {
      lines.push('  no .providers array — single provider holds window.ethereum')
    }
  }
  lines.push(`EIP-6963 announced wallets: ${_eip6963.length ? _eip6963.map(p => `${p.name} (${p.rdns})`).join(', ') : '(none)'}`)
  return lines.join('\n')
}

// Internet Money Wallet connector — unique id avoids shared pending state with MetaMask
class IMConnector extends InjectedConnector {
  readonly id = 'internet-money'
  constructor() {
    super({
      chains,
      options: {
        name: 'Internet Money',
        getProvider: () => {
          const p = resolveIMProvider()
          if (import.meta.env.DEV) console.log('[Chronos IM] getProvider:', p ? 'found' : 'null')
          if (!p) return undefined
          return new Proxy(p, {
            get(target: any, prop: string | symbol) {
              if (prop !== 'request') return target[prop]
              return async (args: any) => {
                if (import.meta.env.DEV) console.log('[Chronos IM] request:', args.method)
                if (args.method === 'eth_requestAccounts') {
                  // 12 s timeout — if WC relay is blocked (e.g. Brave Shields) this
                  // hangs forever; the timeout surfaces a useful error instead.
                  return await Promise.race([
                    target.request(args),
                    new Promise<never>((_, rej) =>
                      setTimeout(() => rej(new Error('im_connect_timeout')), 12_000)
                    ),
                  ])
                }
                if (args.method === 'eth_chainId') {
                  // Try IM's provider first (3 s), then fall back to window.ethereum.
                  try {
                    return await Promise.race([
                      target.request(args),
                      new Promise<never>((_, rej) =>
                        setTimeout(() => rej(new Error('chainId_timeout')), 3_000)
                      ),
                    ])
                  } catch {
                    const eth = (window as any).ethereum
                    if (eth?.request) {
                      try { return await eth.request({ method: 'eth_chainId' }) } catch {}
                    }
                    return '0x1'
                  }
                }
                return target.request(args)
              }
            },
          })
        },
      },
    })
  }

  // Cap the autoConnect eth_accounts check so the IM button never gets stuck disabled.
  async isAuthorized() {
    try {
      const provider = await this.getProvider()
      if (!provider) return false
      const accounts = await Promise.race([
        provider.request({ method: 'eth_accounts' }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('im_auth_timeout')), 2_000)
        ),
      ])
      return Array.isArray(accounts) && accounts.length > 0
    } catch {
      return false
    }
  }
}
const internetMoneyConnector = new IMConnector()

// ─── ZKX Wallet ──────────────────────────────────────────────────────────────
class ZKXConnector extends InjectedConnector {
  readonly id = 'zkx'
  readonly name = 'ZKX Wallet'

  constructor() {
    super({
      chains,
      options: {
        name: 'ZKX Wallet',
        getProvider: () => {
          if (typeof window === 'undefined') return undefined

          const eip = eip6963Provider(undefined, ['zkx'])
          if (eip) return eip

          const eth = (window as any).ethereum
          if (!eth) return undefined
          if (eth.isRabby || eth.isZKX || eth.isLibertySwap) return eth

          if (Array.isArray(eth.providers)) {
            for (const flag of ['isLibertySwap', 'isZKX', 'isRabby'] as const) {
              const match = eth.providers.find((p: any) => p[flag])
              if (!match) continue
              return new Proxy(match, {
                get(target: any, prop: string | symbol) {
                  const value = target[prop]
                  if (prop !== 'request' || typeof value !== 'function') return value
                  return async (args: { method: string; params?: unknown[] }) => {
                    if (args.method !== 'eth_requestAccounts') return value.call(target, args)
                    try {
                      await value.call(target, {
                        method: 'wallet_requestPermissions',
                        params: [{ eth_accounts: {} }],
                      })
                      const accounts = await value.call(target, { method: 'eth_accounts' })
                      if (Array.isArray(accounts) && accounts.length > 0) return accounts
                      throw new Error('No accounts returned')
                    } catch (e: any) {
                      if (e.code === 4001 || e.code === 4100) throw e
                      return value.call(target, args)
                    }
                  }
                },
              })
            }
          }
          return undefined
        },
      },
    })
  }
}

const zkxConnector = new ZKXConnector()

// ─── MetaMask ─────────────────────────────────────────────────────────────────
const metaMaskConnector = new InjectedConnector({
  chains,
  options: {
    name: 'MetaMask',
    getProvider: () => {
      if (typeof window === 'undefined') return undefined
      const eip = eip6963Provider('io.metamask')
      if (eip) return eip
      const eth = (window as any).ethereum
      if (!eth) return undefined
      if (Array.isArray(eth.providers)) {
        const mm = eth.providers.find(
          (p: any) => p.isMetaMask && typeof p._metamask?.isUnlocked === 'function'
        )
        if (mm) return mm
      }
      if (eth.isMetaMask && typeof eth._metamask?.isUnlocked === 'function') return eth
      return undefined
    },
  },
})

// ─── Brave Wallet ─────────────────────────────────────────────────────────────
const braveWalletConnector = new InjectedConnector({
  chains,
  options: {
    name: 'Brave Wallet',
    getProvider: () =>
      eip6963Provider('com.brave.wallet', ['brave wallet', 'brave']) ||
      resolveInjectedProvider(['isBraveWallet'])(),
  },
})

// ─── Coinbase Wallet ──────────────────────────────────────────────────────────
const coinbaseWalletConnector = new InjectedConnector({
  chains,
  options: {
    name: 'Coinbase Wallet',
    getProvider: () =>
      eip6963Provider('com.coinbase.wallet', ['coinbase wallet', 'coinbase']) ||
      resolveInjectedProvider(['isCoinbaseWallet'])(),
  },
})

// ─── Rabby Wallet ─────────────────────────────────────────────────────────────
const rabbyConnector = new InjectedConnector({
  chains,
  options: {
    name: 'Rabby',
    getProvider: () => {
      if (typeof window === 'undefined') return undefined
      if (!(window as any).rabby) return undefined
      const eip = eip6963Provider('io.rabby', ['rabby'])
      if (eip) return eip
      const eth = (window as any).ethereum
      if (!eth) return undefined
      if (Array.isArray(eth.providers)) {
        const match = eth.providers.find((p: any) => p.isRabby)
        if (match) return match
      }
      if (eth.isRabby) return eth
      return undefined
    },
  },
})

// ─── Browser Wallet (mobile) ──────────────────────────────────────────────────
class BrowserWalletConnector extends InjectedConnector {
  readonly id = 'browser-wallet'

  constructor() {
    super({ chains, options: { name: 'Browser Wallet' } })
  }

  async getProvider() {
    if (typeof window === 'undefined') return undefined
    return (window as any).ethereum || undefined
  }
}

const browserWalletConnector = new BrowserWalletConnector()

// ─── WalletConnect ────────────────────────────────────────────────────────────
const walletConnectConnector = projectId
  ? new WalletConnectConnector({
      chains,
      options: {
        projectId,
        showQrModal: true, // official @walletconnect/modal — wallet list + QR
        metadata: {
          name: 'Chronos',
          description: 'HEX staking dashboard',
          url: typeof window !== 'undefined' ? window.location.origin : 'https://chronos.app',
          icons: [
            typeof window !== 'undefined'
              ? `${window.location.origin}/chronos-logo.png`
              : 'https://chronos.app/chronos-logo.png',
          ],
        },
      },
    })
  : null

export const getIMProvider = (): any => {
  if (typeof window === 'undefined') return null
  return resolveIMProvider() ?? null
}

export const wagmiConfig = createConfig({
  autoConnect: true,
  connectors: [
    internetMoneyConnector,
    zkxConnector,
    metaMaskConnector,
    braveWalletConnector,
    coinbaseWalletConnector,
    rabbyConnector,
    browserWalletConnector,
    ...(walletConnectConnector ? [walletConnectConnector] : []),
  ],
  publicClient,
})
