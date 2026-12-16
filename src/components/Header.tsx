import { useState, useRef, useEffect } from 'react'
import { useStore } from '@/store'
import { useDisconnect, useAccount } from 'wagmi'
import { switchNetwork, getActiveProvider } from '@/lib/web3'
import { FaEthereum, FaWallet, FaBars, FaTimes, FaSignOutAlt, FaCopy, FaCheck, FaChevronDown } from 'react-icons/fa'
import { PULSECHAIN_LOGO } from '@/assets/pulsechainLogo'

function PulsechainIcon({ size = 16 }: { size?: number }) {
  return (
    <img src={PULSECHAIN_LOGO} width={size} height={size} alt="PulseChain" style={{ display: 'inline-block', objectFit: 'contain' }} />
  )
}
import ChronosLogo from '@/components/ChronosLogo'

export default function Header() {
  const { address, network, setNetwork, setAddress } = useStore()
  const { disconnect } = useDisconnect()
  const { connector } = useAccount()
  const [showNetworkMenu, setShowNetworkMenu]   = useState(false)
  const [showWalletMenu, setShowWalletMenu]     = useState(false)
  const [mobileOpen, setMobileOpen]             = useState(false)
  const [copied, setCopied]                     = useState(false)
  const networkMenuRef = useRef<HTMLDivElement>(null)
  const walletMenuRef  = useRef<HTMLDivElement>(null)

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (networkMenuRef.current && !networkMenuRef.current.contains(e.target as Node))
        setShowNetworkMenu(false)
      if (walletMenuRef.current && !walletMenuRef.current.contains(e.target as Node))
        setShowWalletMenu(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const handleNetworkSwitch = async (newNetwork: 'ethereum' | 'pulse') => {
    // Update store immediately — toggle works even if wallet chain switch fails
    setNetwork(newNetwork)
    setShowNetworkMenu(false)
    setMobileOpen(false)
    // Best-effort wallet chain switch; silently ignore if unsupported / cancelled
    try { await switchNetwork(newNetwork) } catch { /* ok */ }
  }

  const handleDisconnect = async () => {
    // Revoke eth_accounts permissions on every injected provider so the wallet
    // removes the site from its "Connected dApps" list regardless of which wallet
    // the user connected with. We broadcast to all because each wallet extension
    // tracks its own permission list independently.
    const revoke = async (p: any) => {
      try {
        await p.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] })
      } catch { /* wallet doesn't support it — ok */ }
    }

    const seen = new Set<any>()
    const tryRevoke = async (p: any) => {
      if (!p || seen.has(p)) return
      seen.add(p)
      await revoke(p)
    }

    // 1. The wallet that is actively connected
    try { await tryRevoke(getActiveProvider()) } catch { /* ok */ }

    // 2. window.ethereum itself (may be the same, may be a different wallet)
    const eth = (window as any).ethereum
    if (eth) {
      await tryRevoke(eth)
      // 3. EIP-5749 providers array — covers every injected wallet simultaneously
      if (Array.isArray(eth.providers)) {
        for (const p of eth.providers) await tryRevoke(p)
      }
    }

    // Some connectors (e.g. WalletConnect) have their own session disconnect
    try { if (connector?.disconnect) await connector.disconnect() } catch { /* ok */ }
    disconnect()
    setAddress(null)
    setShowWalletMenu(false)
    setMobileOpen(false)
    // Clear ALL wagmi + WalletConnect session data so no stale sessions accumulate
    Object.keys(localStorage).forEach(k => {
      if (
        k.startsWith('wagmi') ||
        k.startsWith('wc@') ||
        k.startsWith('walletconnect') ||
        k.startsWith('WalletConnect') ||
        k.includes('walletlink')
      ) localStorage.removeItem(k)
    })
    // Also clear sessionStorage WalletConnect entries
    Object.keys(sessionStorage).forEach(k => {
      if (k.startsWith('wc@') || k.startsWith('walletconnect')) sessionStorage.removeItem(k)
    })
  }

  const handleCopy = () => {
    if (!address) return
    navigator.clipboard.writeText(address)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const shortAddress = address ? `${address.slice(0, 6)}…${address.slice(-4)}` : ''

  return (
    <header className="border-b border-white/10 bg-white/5 backdrop-blur-md sticky top-0 z-50">
      <div className="container mx-auto px-4 py-3 flex items-center justify-between">
        {/* Logo */}
        <div className="flex items-center gap-2">
          <ChronosLogo size={56} />
          <h1 className="chronos-title gradient-text font-bold text-3xl md:text-4xl">Chronos</h1>
        </div>

        {/* Desktop controls */}
        <div className="hidden sm:flex items-center gap-3">
          {address && (
            <>
              {/* Network switcher */}
              <div className="relative" ref={networkMenuRef}>
                <button
                  onClick={() => setShowNetworkMenu(!showNetworkMenu)}
                  className="flex items-center gap-2 px-3 py-2 bg-white/10 hover:bg-white/20 rounded-lg transition-colors border border-white/20 text-sm"
                >
                  {network === 'ethereum'
                    ? <><FaEthereum className="text-blue-400" /><span>Ethereum</span></>
                    : <><PulsechainIcon size={16} /><span>Pulsechain</span></>}
                  <FaChevronDown className="text-gray-400 text-xs" />
                </button>

                {showNetworkMenu && (
                  <div className="absolute right-0 top-full mt-2 bg-slate-800 border border-white/20 rounded-lg shadow-xl z-10 min-w-[140px]">
                    <button
                      onClick={() => handleNetworkSwitch('ethereum')}
                      className={`w-full text-left px-4 py-2 hover:bg-white/10 flex items-center gap-2 rounded-t-lg text-sm ${network === 'ethereum' ? 'text-blue-400' : 'text-gray-300'}`}
                    >
                      <FaEthereum /> Ethereum
                    </button>
                    <button
                      onClick={() => handleNetworkSwitch('pulse')}
                      className={`w-full text-left px-4 py-2 hover:bg-white/10 flex items-center gap-2 border-t border-white/10 rounded-b-lg text-sm ${network === 'pulse' ? 'text-orange-400' : 'text-gray-300'}`}
                    >
                      <PulsechainIcon size={14} /> Pulsechain
                    </button>
                  </div>
                )}
              </div>

              {/* Wallet address dropdown */}
              <div className="relative" ref={walletMenuRef}>
                <button
                  onClick={() => setShowWalletMenu(!showWalletMenu)}
                  className="flex items-center gap-2 px-3 py-2 bg-gradient-to-r from-pink-600/20 to-purple-600/20 border border-pink-500/30 rounded-lg text-sm hover:from-pink-600/30 hover:to-purple-600/30 transition-all"
                >
                  <FaWallet style={{ color: 'var(--pink)' }} />
                  <span className="font-mono font-medium">{shortAddress}</span>
                  <FaChevronDown className="text-gray-400 text-xs" />
                </button>

                {showWalletMenu && (
                  <div className="absolute right-0 top-full mt-2 bg-slate-800 border border-white/20 rounded-lg shadow-xl z-10 min-w-[190px] overflow-hidden">
                    {/* Copy address */}
                    <button
                      onClick={handleCopy}
                      className="w-full text-left px-4 py-3 hover:bg-white/10 flex items-center gap-3 text-sm text-gray-300 hover:text-white transition-colors"
                    >
                      {copied ? <FaCheck className="text-green-400" /> : <FaCopy className="text-gray-400" />}
                      {copied ? 'Copied!' : 'Copy Address'}
                    </button>

                    <div className="border-t border-white/10" />

                    {/* Disconnect */}
                    <button
                      onClick={handleDisconnect}
                      className="w-full text-left px-4 py-3 hover:bg-red-500/15 flex items-center gap-3 text-sm text-red-400 hover:text-red-300 transition-colors"
                    >
                      <FaSignOutAlt />
                      Disconnect Wallet
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Mobile hamburger */}
        {address && (
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="sm:hidden p-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-gray-300"
          >
            {mobileOpen ? <FaTimes /> : <FaBars />}
          </button>
        )}
      </div>

      {/* Mobile drawer */}
      {mobileOpen && address && (
        <div className="sm:hidden border-t border-white/10 bg-slate-900/95 backdrop-blur-md px-4 py-4 space-y-3">
          {/* Address + copy */}
          <button
            onClick={handleCopy}
            className="w-full flex items-center gap-2 px-3 py-2 bg-gradient-to-r from-pink-600/20 to-purple-600/20 border border-pink-500/30 rounded-lg text-sm hover:from-pink-600/30 transition-all"
          >
            <FaWallet style={{ color: 'var(--pink)' }} />
            <span className="font-mono flex-1 text-left">{shortAddress}</span>
            {copied ? <FaCheck className="text-green-400" /> : <FaCopy className="text-gray-400" />}
          </button>

          {/* Network buttons */}
          <p className="text-xs text-gray-500 uppercase tracking-wider">Network</p>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => handleNetworkSwitch('ethereum')}
              className={`flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-sm transition-all ${
                network === 'ethereum'
                  ? 'bg-blue-600/20 border-blue-500/50 text-blue-400'
                  : 'bg-white/5 border-white/10 text-gray-300'
              }`}
            >
              <FaEthereum /> Ethereum
            </button>
            <button
              onClick={() => handleNetworkSwitch('pulse')}
              className={`flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-sm transition-all ${
                network === 'pulse'
                  ? 'bg-orange-600/20 border-orange-500/50 text-orange-400'
                  : 'bg-white/5 border-white/10 text-gray-300'
              }`}
            >
              <PulsechainIcon size={14} /> Pulsechain
            </button>
          </div>

          {/* Disconnect */}
          <button
            onClick={handleDisconnect}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500/20 transition-all text-sm font-semibold"
          >
            <FaSignOutAlt /> Disconnect Wallet
          </button>
        </div>
      )}
    </header>
  )
}
