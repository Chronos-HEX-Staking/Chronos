import { useEffect } from 'react'
import { useAccount, useNetwork } from 'wagmi'
import { useStore } from '@/store'
import Header from '@/components/Header'
import WalletConnect from '@/components/WalletConnect'
import Dashboard from '@/components/Dashboard'
import TSharesPanel from '@/components/TSharesPanel'
import StakingInterface from '@/components/StakingInterface'
import ClaimExplainer from '@/components/ClaimExplainer'
import StakesHistory from '@/components/StakesHistory'
import Footer from '@/components/Footer'
import { getHexStakes, formatOnChainStake, setConnectorProvider } from '@/lib/web3'

export default function App() {
  const { address: connectedAddress, isConnected, connector } = useAccount()
  const { chain } = useNetwork()
  const { setAddress, setNetwork, updateStakes } = useStore()


  useEffect(() => {
    setAddress(connectedAddress ?? null)
  }, [connectedAddress, setAddress])

  // Keep sendTx pointed at whichever wallet the user connected with
  useEffect(() => {
    if (connector && isConnected) {
      connector.getProvider().then(setConnectorProvider).catch(() => {})
    }
  }, [connector, isConnected])

  useEffect(() => {
    if (chain) {
      setNetwork(chain.id === 369 ? 'pulse' : 'ethereum')
    }
  }, [chain, setNetwork])

  // Load on-chain stakes from BOTH chains whenever address changes
  useEffect(() => {
    if (!connectedAddress) {
      updateStakes([])
      return
    }
    let cancelled = false

    const loadStakes = async () => {
      try {
        const [ethResult, plsResult] = await Promise.allSettled([
          getHexStakes(connectedAddress, 'ethereum'),
          getHexStakes(connectedAddress, 'pulse'),
        ])
        if (cancelled) return
        const allStakes = [
          ...(ethResult.status === 'fulfilled' ? ethResult.value.map(s => formatOnChainStake(s, 'ethereum')) : []),
          ...(plsResult.status === 'fulfilled' ? plsResult.value.map(s => formatOnChainStake(s, 'pulse')) : []),
        ]
        updateStakes(allStakes)
      } catch {
        // ignore load errors
      }
    }

    loadStakes()
    return () => { cancelled = true }
  }, [connectedAddress, updateStakes])

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-800 flex flex-col">
      <Header />

      <main className="flex-1 container mx-auto px-3 sm:px-4 py-4 sm:py-6 md:py-8 max-w-full">
        {!isConnected ? (
          <WalletConnect />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <Dashboard />
            <TSharesPanel />
            <StakingInterface />
            <ClaimExplainer />
            <StakesHistory />
          </div>
        )}
      </main>

      <Footer />
    </div>
  )
}
