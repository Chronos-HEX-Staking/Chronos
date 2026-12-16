import { useState, useRef, useEffect, useCallback } from 'react'
import { useConnect, useAccount } from 'wagmi'
import { FaWallet, FaArrowRight, FaTimes, FaMobileAlt, FaDownload, FaCheckCircle } from 'react-icons/fa'
import ChronosLogo from '@/components/ChronosLogo'
import { useInstallPrompt } from '@/hooks/useInstallPrompt'
import { getWalletDebugInfo, imHasNativeProvider } from '@/lib/wallet'



// Featured wallets — always pinned to the top of the list in order
const FEATURED = [
  { name: 'Internet Money', installUrl: 'https://internetmoney.io',                          useWalletConnect: false },
  { name: 'ZKX Wallet',     installUrl: 'https://zkxwallet.com',                             useWalletConnect: false },
  { name: 'MetaMask',       installUrl: 'https://metamask.io/download/',                     useWalletConnect: false },
  { name: 'Brave Wallet',   installUrl: 'https://brave.com/download/',                       useWalletConnect: false },
  { name: 'Coinbase Wallet',installUrl: 'https://www.coinbase.com/wallet/downloads',          useWalletConnect: false },
  { name: 'WalletConnect',  installUrl: '',                                                   useWalletConnect: false },
] as const

function IMWalletIcon({ size = 28 }: { size?: number }) {
  const [errored, setErrored] = useState(false)
  if (errored) return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <defs>
        <linearGradient id="im-bg" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#10B981" /><stop offset="1" stopColor="#047857" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#im-bg)" />
      <text x="16" y="20.5" textAnchor="middle" fontFamily="system-ui,sans-serif" fontWeight="800" fontSize="10" fill="white">IM</text>
    </svg>
  )
  return (
    <img
      src="/internet-money-logo.png"
      width={size} height={size}
      alt="Internet Money Wallet" style={{ borderRadius: 6, objectFit: 'contain' }}
      onError={() => setErrored(true)} />
  )
}

function ZKXWalletIcon({ size = 28 }: { size?: number }) {
  const [errored, setErrored] = useState(false)
  if (errored) return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <defs>
        <linearGradient id="zkx-bg" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6d28d9" /><stop offset="1" stopColor="#4f46e5" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#zkx-bg)" />
      <text x="16" y="20.5" textAnchor="middle" fontFamily="system-ui,sans-serif" fontWeight="800" fontSize="10" fill="white">ZKX</text>
    </svg>
  )
  return (
    <img
      src="https://lh3.googleusercontent.com/HjD37Tzr44qU_CFEhOGUuXF2ltXVwpavlkCHDgtsS9Xd6g2htVhWO_4acgRG055yZ4yuuFbn5NZnnzEqV0Noxuuq=s128"
      width={size} height={size}
      alt="ZKX Wallet" style={{ borderRadius: 6, objectFit: 'contain' }}
      onError={() => setErrored(true)} />
  )
}

function MetaMaskIcon({ size = 28 }: { size?: number }) {
  const [err, setErr] = useState(false)
  if (err) return <span style={{ fontSize: size * 0.9 }}>🦊</span>
  return (
    <img
      src="https://raw.githubusercontent.com/MetaMask/brand-resources/master/SVG/SVG_MetaMask_Icon_Color.svg"
      width={size} height={size} alt="MetaMask"
      onError={() => setErr(true)}
    />
  )
}

function FaviconIcon({ url, alt, size = 28, fallbackColor }: { url: string; alt: string; size?: number; fallbackColor: string }) {
  const [err, setErr] = useState(false)
  if (err) return (
    <div style={{ width: size, height: size, borderRadius: 8, background: fallbackColor, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <FaWallet style={{ fontSize: size * 0.55, color: '#fff' }} />
    </div>
  )
  return <img src={url} width={size} height={size} alt={alt} style={{ borderRadius: 8, objectFit: 'contain' }} onError={() => setErr(true)} />
}

function WalletConnectIcon({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <rect width="32" height="32" rx="8" fill="#3B99FC" />
      <path d="M9.58 13.25c3.54-3.54 9.28-3.54 12.83 0l.43.43a.44.44 0 010 .62l-1.46 1.46a.23.23 0 01-.31 0l-.59-.59c-2.47-2.47-6.47-2.47-8.94 0l-.63.63a.23.23 0 01-.31 0l-1.46-1.46a.44.44 0 010-.62l.44-.47zm15.84 2.96l1.3 1.3a.44.44 0 010 .62l-5.85 5.85a.45.45 0 01-.63 0l-4.15-4.15a.11.11 0 00-.16 0l-4.15 4.15a.45.45 0 01-.63 0L5.3 18.13a.44.44 0 010-.62l1.3-1.3a.45.45 0 01.63 0l4.15 4.15c.04.04.11.04.16 0l4.15-4.15a.45.45 0 01.63 0l4.15 4.15c.04.04.11.04.16 0l4.15-4.15a.45.45 0 01.63 0z" fill="white" />
    </svg>
  )
}

function WalletIcon({ name, size = 28 }: { name: string; size?: number }) {
  const lower = name.toLowerCase()
  if (lower.includes('internet money') || lower.includes('im wallet'))
    return <IMWalletIcon size={size} />
  if (lower.includes('zkx') || lower.includes('libertyswap'))
    return <ZKXWalletIcon size={size} />
  if (lower.includes('metamask'))
    return <MetaMaskIcon size={size} />
  if (lower.includes('walletconnect'))
    return <WalletConnectIcon size={size} />
  if (lower.includes('rabby'))
    return <FaviconIcon url="https://rabby.io/assets/images/logo.svg" alt="Rabby" size={size} fallbackColor="#8697FF" />
  if (lower.includes('brave'))
    return <FaviconIcon url="https://brave.com/static-assets/images/brave-favicon.png" alt="Brave Wallet" size={size} fallbackColor="#FB542B" />
  if (lower.includes('coinbase'))
    return <FaviconIcon url="https://www.coinbase.com/favicon.ico" alt="Coinbase Wallet" size={size} fallbackColor="#0052FF" />
  return <FaWallet style={{ fontSize: size, color: '#9b3dff' }} />
}

function friendlyError(msg: string): string {
  const m = msg.toLowerCase()
  if (m.includes('connector not found') || m.includes('provider'))
    return 'Wallet not detected. Make sure your wallet extension is enabled and refresh the page.'
  if (m.includes('user rejected') || m.includes('user denied'))
    return 'Request dismissed. If a wallet popup appeared in your toolbar, click the wallet icon to approve it, then try again.'
  if (m.includes('already pending'))
    return 'A connection request is pending — click your wallet extension icon in the toolbar to approve it.'
  if (m.includes('must has at least one account') || m.includes('no accounts') || m.includes('wallet is locked'))
    return 'Your wallet is locked. Open your wallet extension, unlock it, then try connecting again.'
  return msg
}

export default function WalletConnect() {
  const [showModal, setShowModal] = useState(false)
  const [error, setError]         = useState<string | null>(null)
  const [copied, setCopied]       = useState(false)
  const [isMobileConnecting, setIsMobileConnecting] = useState(false)
  const lastConnectorRef          = useRef<string | null>(null)

  const { isConnected } = useAccount()

  // Close the connect modal with Escape.
  useEffect(() => {
    if (!showModal) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowModal(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [showModal])

  // Auto-close the modal whenever wagmi detects a successful connection.
  useEffect(() => {
    if (isConnected && showModal) {
      setShowModal(false)
      setError(null)
      setIsMobileConnecting(false)
    }
  }, [isConnected, showModal])

  const DONATION_ADDRESS = '0xf168b45cd51cbb5e3b41a2bba2cb2e0cca6d4c18'
  const handleCopy = () => {
    navigator.clipboard.writeText(DONATION_ADDRESS)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  const { canInstall, installed, triggerInstall } = useInstallPrompt()

  const { connect, connectors, isLoading, pendingConnector } = useConnect({
    onError(err: Error) {
      setIsMobileConnecting(false)
      const m = err.message.toLowerCase()

      // IM timed out (WC relay blocked or no provider) — fall back to the
      // official WalletConnect modal (handles its own wallet list + QR).
      if (m.includes('im_connect_timeout')) {
        const wc = connectors.find(c => c.name === 'WalletConnect')
        if (wc) {
          setError(null)
          setShowModal(false)
          lastConnectorRef.current = 'WalletConnect'
          connect({ connector: wc })
        } else {
          setError(
            'Internet Money didn\'t respond. On Brave: click the shield icon in the address bar and turn off Brave Shields for this site, then try again.'
          )
        }
        return
      }

      if (
        lastConnectorRef.current === 'ZKX Wallet' &&
        (m.includes('user rejected') || m.includes('user denied') || m.includes('rejected'))
      ) {
        setError(
          'ZKX: Click the ZKX icon in your browser toolbar to approve — or set ZKX as your default Web3 wallet in your browser extension settings, then refresh.'
        )
      } else {
        setError(friendlyError(err.message))
      }
    },
    onSuccess() {
      setShowModal(false)
      setError(null)
      setIsMobileConnecting(false)
      lastConnectorRef.current = null
    },
  })

  // Detect mobile user agent
  const isMobile = typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)

  const [hasEthereum, setHasEthereum] = useState(
    typeof window !== 'undefined' && !!(window as any).ethereum
  )
  useEffect(() => {
    if ((window as any).ethereum) { setHasEthereum(true); return }
    const onReady = () => setHasEthereum(true)
    window.addEventListener('ethereum#initialized', onReady)
    const t = setTimeout(() => { if ((window as any).ethereum) setHasEthereum(true) }, 800)
    return () => { window.removeEventListener('ethereum#initialized', onReady); clearTimeout(t) }
  }, [])

  const isInWalletBrowser = isMobile && hasEthereum

  const unique = connectors
    .filter((c, i, arr) => arr.findIndex(x => x.name === c.name) === i)
    .filter(c => c.name !== 'Injected')

  const browserWalletConnector = unique.find(c => c.name === 'Browser Wallet')
  const wcConnector = unique.find(c => c.name === 'WalletConnect')

  const featuredNames = FEATURED.map(f => f.name) as string[]
  const featuredConnectors = FEATURED.map(f => {
    if (f.name === 'WalletConnect') return wcConnector
    return unique.find(c => c.name === f.name)
  })
  const otherConnectors = unique.filter(c => !featuredNames.includes(c.name) && c.name !== 'Rabby' && c.name !== 'Browser Wallet')

  const hasAnyReady = unique.some(c => c.ready)

  const handleConnect = useCallback((connector: (typeof connectors)[number]) => {
    setError(null)
    lastConnectorRef.current = connector.name
    connect({ connector })
  }, [connect])

  const handleMobileConnect = async () => {
    const eth = typeof window !== 'undefined' ? (window as any).ethereum : undefined
    if (!eth) {
      setError('No wallet found. Open this page inside your wallet app\'s browser.')
      return
    }
    setError(null)
    setIsMobileConnecting(true)
    try {
      const accounts: string[] = await (
        typeof eth.request === 'function'
          ? eth.request({ method: 'eth_requestAccounts' })
          : (eth.enable?.() ?? [])
      )
      if (!accounts || accounts.length === 0) {
        setError('No accounts returned from wallet.')
        setIsMobileConnecting(false)
        return
      }
      if (browserWalletConnector) {
        connect({ connector: browserWalletConnector })
      } else {
        window.location.reload()
      }
    } catch (err: any) {
      setIsMobileConnecting(false)
      const msg = err?.message || ''
      if (err?.code === 4001 || msg.toLowerCase().includes('reject') || msg.toLowerCase().includes('denied')) {
        setError('Connection cancelled. Tap Approve in your wallet to connect.')
      } else {
        setError(friendlyError(msg || 'Could not connect to wallet.'))
      }
    }
  }

  return (
    <>
      {/* ── Landing page ─────────────────────────────────────────────── */}
      <div className="min-h-[calc(100vh-120px)] flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-2 items-start landing-gap" style={{ gap: '2rem' }}>

          {/* Left — connect card */}
          <div className="text-center">
            <div className="card-glass p-6 md:p-8 space-y-6">
              <div className="inline-block p-4 bg-gradient-to-br from-pink-500/20 to-purple-500/20 rounded-full">
                <FaWallet className="text-4xl" style={{ color: 'var(--pink)' }} />
              </div>

              <div>
                <h2 className="text-2xl md:text-3xl font-bold gradient-text mb-2">Welcome to Chronos</h2>
                <p className="text-gray-400 text-sm md:text-base">
                  Connect your wallet to stake HEX, mint Hedron, and claim COM rewards.
                </p>
              </div>

              <button
                onClick={() => { setShowModal(true); setError(null) }}
                className="btn-primary w-full flex items-center justify-center gap-2 group text-base"
              >
                <FaWallet />
                Connect Wallet
                <FaArrowRight className="group-hover:translate-x-1 transition-transform" />
              </button>

              {installed ? (
                <div className="w-full flex items-center gap-3 p-3 rounded-xl text-sm font-semibold"
                  style={{ background: 'rgba(57,224,58,0.08)', border: '1px solid rgba(57,224,58,0.25)', color: 'var(--green)' }}>
                  <FaCheckCircle size={20} className="flex-shrink-0" />
                  <div>
                    <p className="font-bold">Chronos is installed</p>
                    <p className="text-xs font-normal opacity-70">You can open it from your desktop anytime</p>
                  </div>
                </div>
              ) : (
                <div className="w-full flex flex-wrap items-center gap-3 p-3 rounded-xl"
                  style={{ background: 'linear-gradient(135deg, rgba(26,26,53,0.9), rgba(18,18,42,0.9))', border: '1px solid rgba(255,28,142,0.35)' }}>
                  <img src="/pwa-192x192.png" alt="Chronos"
                    style={{ width: 40, height: 40, borderRadius: 10, flexShrink: 0 }}
                    onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                  <div className="flex-1" style={{ minWidth: 150 }}>
                    <p className="text-white font-bold text-sm">Install Chronos</p>
                    <p className="text-xs" style={{ color: '#9090b0' }}>Add to your desktop for quick access</p>
                  </div>
                  {canInstall ? (
                    <button
                      onClick={triggerInstall}
                      style={{
                        background: 'var(--pink)', border: 'none', borderRadius: 8,
                        color: '#fff', fontWeight: 700, fontSize: 13,
                        padding: '7px 14px', cursor: 'pointer', flexShrink: 0,
                        display: 'flex', alignItems: 'center', gap: 6,
                      }}
                    >
                      <FaDownload size={11} /> Install
                    </button>
                  ) : (
                    <span className="text-xs flex-shrink-0" style={{ color: '#606070' }}>
                      Use Chrome/Edge
                    </span>
                  )}
                </div>
              )}

              <div className="flex gap-2 items-start p-3 rounded-lg text-left text-xs"
                style={{ background: 'rgba(255,28,142,0.08)', border: '1px solid rgba(255,28,142,0.2)', color: '#ff8cbc' }}>
                <FaMobileAlt className="mt-0.5 flex-shrink-0" />
                {isInWalletBrowser ? (
                  <span>
                    <strong>Wallet browser detected!</strong> Tap <strong>Connect Wallet</strong> above to connect.
                  </span>
                ) : (
                  <span>
                    <strong>On mobile?</strong> Open this site inside your wallet app's built-in browser to connect.
                  </span>
                )}
              </div>

              <div className="text-sm text-gray-400 space-y-2 pt-2 border-t border-white/10">
                <p>✓ Internet Money, ZKX, MetaMask &amp; all EVM wallets</p>
                <p>✓ Ethereum &amp; Pulsechain</p>
                <p>✓ Non-custodial — your keys, your coins</p>
              </div>
            </div>

            {/* Feature tiles */}
            <div className="grid grid-cols-3 feature-tiles mt-6" style={{ gap: '0.75rem' }}>
              {[
                { label: 'Stake HEX',  desc: 'Native HEX staking' },
                { label: 'Claim HDRN', desc: 'Hedron rewards' },
                { label: 'Claim COM',  desc: 'Communis bonuses' },
              ].map((f, i) => (
                <div key={i} className="card-glass feature-tile" style={{ padding: '0.75rem' }}>
                  <p className="font-semibold text-xs" style={{ color: 'var(--pink)' }}>{f.label}</p>
                  <p className="text-xs text-gray-400 mt-1">{f.desc}</p>
                </div>
              ))}
            </div>

          </div>

          {/* Right — Why Chronos */}
          <div className="card-glass landing-right-card space-y-5 text-left h-full"
            style={{ borderColor: 'rgba(255,28,142,0.2)', padding: '2rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <h2 className="gradient-text text-2xl md:text-3xl font-bold">Why Chronos?</h2>
              <ChronosLogo size={80} />
            </div>
            <p className="text-gray-300 leading-relaxed">
              At its core, HEX is the world's first true Blockchain Certificate of Deposit — an engine that converts{' '}
              <span style={{ color: 'var(--pink)', fontWeight: 600 }}>Time into Value</span>. While others chase the volatility of the minute-candle, those who stake HEX understand the power of the delayed gratification.
            </p>
            <p className="text-gray-300 leading-relaxed">
              We named this protocol after the Greek word for "Time" because we believe the most scarce resource in DeFi isn't capital, it's{' '}
              <span style={{ color: 'var(--purple)', fontWeight: 600 }}>patience</span>. Chronos is your{' '}
              <strong style={{ color: '#fff', fontSize: '1.15em' }}>Time Vault</strong> — a yield-bearing fortress where your HEX is locked, compounding, and earning at maximum efficiency. Chronos provides the infrastructure to optimise your T-Share rate and ensure every second of your stake works for you.
            </p>
            <p className="font-semibold text-lg border-t border-white/10 pt-5" style={{ color: 'var(--pink)' }}>
              In the world of HEX, Time is the ultimate multiplier. Master it with Chronos.
            </p>
          </div>
        </div>
      </div>

      {/* ── Support the Protocol ───────────────────────────────────────── */}
      <div style={{ textAlign: 'center', padding: '32px 20px 48px', maxWidth: 1024, margin: '0 auto' }}>
        <p className="font-bold text-white mb-3" style={{ fontSize: 22 }}>Support the Protocol</p>
        <p className="text-gray-400 leading-relaxed mb-5" style={{ fontSize: 16 }}>
          If you find value in our tools and want to support ongoing development, infrastructure costs, consider contributing to our deployment fund.
        </p>
        <p style={{ fontSize: 14, color: 'var(--text3)', marginBottom: 14 }}>
          Supported Networks: PulseChain &amp; Ethereum (ERC-20)
        </p>
        <div className="donation-row" style={{ display: 'inline-flex', alignItems: 'center', gap: 10, maxWidth: '100%' }}>
          <code className="donation-address" style={{ fontSize: 14, fontFamily: 'monospace', color: '#ff8cbc', wordBreak: 'break-all' }}>
            {DONATION_ADDRESS}
          </code>
          <button
            onClick={handleCopy}
            style={{
              fontSize: 13, fontWeight: 700, padding: '8px 16px',
              borderRadius: 6, cursor: 'pointer', flexShrink: 0,
              border: '1px solid rgba(255,28,142,0.4)',
              background: copied ? 'rgba(57,224,58,0.15)' : 'rgba(255,28,142,0.12)',
              color: copied ? 'var(--green)' : 'var(--pink)',
              transition: 'all 0.2s',
            }}
          >
            {copied ? '✓ Copied' : 'Copy'}
          </button>
        </div>
      </div>

      {/* ── Connect modal ──────────────────────────────────────────────── */}
      {showModal && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center z-50 p-4"
          onClick={(e) => { if (e.target === e.currentTarget) { setShowModal(false) } }}
        >
          <div className="card-glass w-full max-w-sm rounded-2xl p-6 space-y-4 animate-slideIn"
            role="dialog" aria-modal="true" aria-labelledby="connect-wallet-title">
            <div className="flex items-center justify-between">
              <h3 id="connect-wallet-title" className="text-xl font-bold text-white">Connect Wallet</h3>
              <button onClick={() => setShowModal(false)} aria-label="Close"
                className="rounded-lg hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
                style={{ width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <FaTimes />
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-lg text-sm" style={{ background: 'rgba(255,50,50,0.1)', border: '1px solid rgba(255,50,50,0.3)', color: '#ff8888' }}>
                {error}
              </div>
            )}

            <div className="space-y-2">
                {/* ── Mobile wallet browser — connect directly ── */}
                {isInWalletBrowser && (
                  <button
                    onClick={handleMobileConnect}
                    disabled={isMobileConnecting}
                    className="w-full flex items-center gap-3 p-4 rounded-xl text-left transition-all active:scale-[0.98]"
                    style={{
                      background: 'linear-gradient(135deg, rgba(255,28,142,0.18), rgba(155,61,255,0.18))',
                      border: '1px solid rgba(255,28,142,0.6)',
                      cursor: isMobileConnecting ? 'wait' : 'pointer',
                    }}
                    onMouseEnter={e => { if (!isMobileConnecting) (e.currentTarget as HTMLElement).style.background = 'linear-gradient(135deg, rgba(255,28,142,0.28), rgba(155,61,255,0.28))' }}
                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'linear-gradient(135deg, rgba(255,28,142,0.18), rgba(155,61,255,0.18))' }}
                  >
                    <span className="flex-shrink-0 w-7 h-7 flex items-center justify-center">
                      <FaWallet style={{ fontSize: 24, color: 'var(--pink)' }} />
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-white font-bold text-sm">Connect Wallet</p>
                      <p className="text-xs" style={{ color: '#ff8cbc' }}>
                        {isMobileConnecting ? 'Check your wallet app…' : 'Tap to connect your browser wallet'}
                      </p>
                    </div>
                    {isMobileConnecting
                      ? <div className="w-4 h-4 border-2 border-t-transparent rounded-full animate-spin flex-shrink-0"
                          style={{ borderColor: 'var(--pink)', borderTopColor: 'transparent' }} />
                      : <span className="text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0"
                          style={{ background: 'rgba(255,28,142,0.3)', color: 'var(--pink)' }}>Detected</span>
                    }
                  </button>
                )}

                {/* ── Featured wallets ── */}
                {featuredConnectors.map((connector, idx) => {
                  const featured = FEATURED[idx]
                  const isPending = isLoading && pendingConnector?.id === connector?.id
                  const isIM = featured.name === 'Internet Money'
                  // IM is always clickable — if its extension isn't detected we fall back
                  // to WalletConnect (IM is a registered WC wallet) instead of dead-ending
                  // on a "Get Wallet" link.
                  const isReady = isIM ? true : connector?.ready

                  if (isReady) {
                    const isWC = featured.name === 'WalletConnect'
                    return (
                      <button
                        key={featured.name}
                        onClick={() => {
                          if (!connector) return
                          if (isWC) { setShowModal(false); handleConnect(connector); return }
                          // IM only ever shows its own popup when truly native-injected.
                          // Otherwise it's WC-relay based under the hood anyway, so skip
                          // straight to our official WalletConnect modal — same relay,
                          // but with a QR fallback and Retry/Mobile UI instead of a
                          // silent tab-open that may get popup-blocked.
                          if (isIM && !imHasNativeProvider()) {
                            const wc = connectors.find(c => c.name === 'WalletConnect')
                            if (wc) {
                              setError(null)
                              setShowModal(false)
                              lastConnectorRef.current = 'WalletConnect'
                              connect({ connector: wc })
                            } else {
                              setError('WalletConnect is not configured for this site.')
                            }
                            return
                          }
                          handleConnect(connector)
                        }}
                        disabled={isPending}
                        className="w-full flex items-center gap-3 p-4 rounded-xl text-left transition-all active:scale-[0.98]"
                        style={{
                          background: 'rgba(255,28,142,0.08)',
                          border:     '1px solid rgba(255,28,142,0.4)',
                          cursor:     'pointer',
                        }}
                        onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(255,28,142,0.15)' }}
                        onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(255,28,142,0.08)' }}
                      >
                        <span className="flex-shrink-0 w-7 h-7 flex items-center justify-center">
                          <WalletIcon name={featured.name} size={28} />
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-white font-semibold text-sm">{featured.name}</p>
                          <p className="text-xs" style={{ color: '#9090b0' }}>
                            {isWC
                              ? 'Scan QR with any wallet — works on all browsers'
                              : isPending && isIM
                              ? 'Approve the request in your Internet Money extension popup'
                              : isPending && featured.name === 'ZKX Wallet'
                              ? 'Approve in ZKX — click the ZKX icon in your browser toolbar ↑'
                              : isPending
                              ? 'Check your wallet — click the extension icon in your toolbar'
                              : isIM
                              ? imHasNativeProvider() ? 'Extension detected — click to connect' : 'Click to connect via WalletConnect'
                              : 'Detected — click to connect'}
                          </p>
                        </div>
                        {isPending
                          ? <div className="w-4 h-4 border-2 border-t-transparent rounded-full animate-spin flex-shrink-0"
                              style={{ borderColor: 'var(--pink)', borderTopColor: 'transparent' }} />
                          : <span className="text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0"
                              style={{ background: 'rgba(255,28,142,0.2)', color: 'var(--pink)' }}>
                              {isWC ? 'QR' : 'Featured'}
                            </span>
                        }
                      </button>
                    )
                  }

                  // Not installed — show "Get Wallet" link
                  return (
                    <a
                      key={featured.name}
                      href={featured.installUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full flex items-center gap-3 p-4 rounded-xl text-left transition-all active:scale-[0.98] no-underline"
                      style={{
                        background: 'rgba(255,255,255,0.03)',
                        border:     '1px solid rgba(255,28,142,0.2)',
                        display:    'flex',
                      }}
                      onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(255,28,142,0.07)' }}
                      onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.03)' }}
                    >
                      <span className="flex-shrink-0 w-7 h-7 flex items-center justify-center opacity-60">
                        <WalletIcon name={featured.name} size={28} />
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-white font-semibold text-sm">{featured.name}</p>
                        <p className="text-xs" style={{ color: '#9090b0' }}>Not installed</p>
                      </div>
                      <span className="flex items-center gap-1 text-xs font-medium flex-shrink-0"
                        style={{ color: 'var(--pink)' }}>
                        <FaDownload size={10} /> Get
                      </span>
                    </a>
                  )
                })}

                {otherConnectors.length > 0 && (
                  <div className="flex items-center gap-2 py-1">
                    <div className="flex-1 h-px" style={{ background: 'rgba(255,255,255,0.08)' }} />
                    <span className="text-xs" style={{ color: '#505060' }}>Other wallets</span>
                    <div className="flex-1 h-px" style={{ background: 'rgba(255,255,255,0.08)' }} />
                  </div>
                )}

                {otherConnectors.map((connector) => {
                  const isPending = isLoading && pendingConnector?.id === connector.id
                  const isReady   = connector.ready
                  return (
                    <button
                      key={connector.id}
                      onClick={() => { setError(null); connect({ connector }) }}
                      disabled={isPending || !isReady}
                      className="w-full flex items-center gap-3 p-4 rounded-xl text-left transition-all active:scale-[0.98]"
                      style={{
                        background: isReady ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.02)',
                        border:     isReady ? '1px solid rgba(255,28,142,0.3)' : '1px solid rgba(255,255,255,0.06)',
                        opacity:    isReady ? 1 : 0.45,
                        cursor:     isReady ? 'pointer' : 'not-allowed',
                      }}
                      onMouseEnter={e => { if (isReady) (e.currentTarget as HTMLElement).style.background = 'rgba(255,28,142,0.1)' }}
                      onMouseLeave={e => { if (isReady) (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.05)' }}
                    >
                      <span className="flex-shrink-0 w-7 h-7 flex items-center justify-center">
                        <WalletIcon name={connector.name} size={28} />
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-white font-medium text-sm">{connector.name}</p>
                        <p className="text-xs" style={{ color: isReady ? '#9090b0' : '#505060' }}>
                          {isReady ? 'Detected — click to connect' : 'Extension not detected'}
                        </p>
                      </div>
                      {isPending && (
                        <div className="w-4 h-4 border-2 border-t-transparent rounded-full animate-spin flex-shrink-0"
                          style={{ borderColor: 'var(--pink)', borderTopColor: 'transparent' }} />
                      )}
                    </button>
                  )
                })}

                {!hasAnyReady && (
                  <div className="p-4 rounded-xl text-center space-y-3"
                    style={{ background: 'rgba(255,28,142,0.05)', border: '1px solid rgba(255,28,142,0.15)' }}>
                    <p className="text-sm text-gray-400">No wallet extension detected.</p>
                    <p className="text-xs text-gray-500">Use <strong style={{ color: '#3B99FC' }}>WalletConnect</strong> above to scan a QR code with your mobile wallet, or click <strong style={{ color: 'var(--pink)' }}>Get</strong> to install one.</p>
                  </div>
                )}
            </div>

            {(() => {
              if (isInWalletBrowser) return (
                <p className="text-center text-xs" style={{ color: '#ff8cbc' }}>
                  Tap <strong>Connect Wallet</strong> at the top to connect your mobile wallet.
                </p>
              )
              if (isMobile) return (
                <p className="text-center text-xs" style={{ color: '#ffb300' }}>
                  Open this page inside your wallet app's browser, or use <strong>WalletConnect</strong>.
                </p>
              )
              const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
              const isSafari = /^((?!chrome|android).)*safari/i.test(ua)
              const isFirefox = /firefox/i.test(ua)
              if (isSafari) return (
                <p className="text-center text-xs" style={{ color: '#ffb300' }}>
                  On Safari? Use <strong>WalletConnect</strong> to scan with your phone.
                </p>
              )
              if (isFirefox) return (
                <p className="text-center text-xs" style={{ color: '#ff9a4a' }}>
                  On Firefox? <strong>MetaMask</strong> and <strong>WalletConnect</strong> work here.
                </p>
              )
              return (
                <p className="text-center text-xs" style={{ color: 'var(--text3)' }}>
                  Your wallet extension is detected automatically.
                </p>
              )
            })()}

            {import.meta.env.DEV && (
              <pre
                style={{
                  fontSize: 10, lineHeight: 1.5, color: '#9090b0', whiteSpace: 'pre-wrap',
                  maxHeight: 160, overflow: 'auto', background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, padding: 10, margin: 0,
                }}
              >
                {getWalletDebugInfo()}
              </pre>
            )}
          </div>
        </div>
      )}
    </>
  )
}
