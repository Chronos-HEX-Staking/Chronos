import { create } from 'zustand'
import { WalletState, UserPortfolio, StakeData } from '@/types'
import type { ComPreview } from '@/lib/web3'

interface Store extends WalletState {
  portfolio: UserPortfolio
  stakes: StakeData[]
  comPreviews: Record<string, ComPreview> // StakeData.id → eligibility + amount, loaded by StakesHistory
  comPreviewsLoading: boolean
  setComPreviews: (comPreviews: Record<string, ComPreview>, comPreviewsLoading: boolean) => void
  markComClaimed: (stakeId: string) => void
  setAddress: (address: string | null) => void
  setNetwork: (network: 'ethereum' | 'pulse') => void
  setBalance: (balance: string) => void
  setPortfolio: (portfolio: Partial<UserPortfolio>) => void
  addStake: (stake: StakeData) => void
  updateStakes: (stakes: StakeData[]) => void
}

export const useStore = create<Store>((set) => ({
  address: null,
  isConnected: false,
  network: 'pulse',
  balance: '0',
  portfolio: {
    hexBalance: '0',
    hedronClaimed: '0',
    comClaimable: '0',
    comClaimed: '0',
    totalStaked: '0',
    activeStakes: 0,
    pendingRewards: '0',
    network: 'pulse'
  },
  stakes: [],
  comPreviews: {},
  comPreviewsLoading: false,
  setComPreviews: (comPreviews, comPreviewsLoading) => set({ comPreviews, comPreviewsLoading }),
  markComClaimed: (stakeId) =>
    set((state) => ({
      comPreviews: { ...state.comPreviews, [stakeId]: { status: 'claimed', amount: '0' } }
    })),
  setAddress: (address) => set({ address, isConnected: !!address }),
  setNetwork: (network) => set({ network }),
  setBalance: (balance) => set({ balance }),
  setPortfolio: (portfolio) => 
    set((state) => ({
      portfolio: { ...state.portfolio, ...portfolio }
    })),
  addStake: (stake) =>
    set((state) => ({
      stakes: [stake, ...state.stakes]
    })),
  updateStakes: (stakes) => set({ stakes }),
}))
