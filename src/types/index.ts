export interface StakeData {
  id: string
  stakeIndex?: number
  hexAmount: string
  hedronClaimed: string
  stakedDate: string
  unstakedDate: string | null
  duration: number
  status: 'active' | 'ended'
  isMature?: boolean
  tShares?: string
  startDay?: number
  endDay?: number
  pctComplete?: number
  chain?: 'ethereum' | 'pulse'
}

export interface UserPortfolio {
  hexBalance: string
  hedronClaimed: string
  comClaimable: string
  comClaimed: string
  totalStaked: string
  activeStakes: number
  pendingRewards: string
  network: 'ethereum' | 'pulse'
}

export interface StakingData {
  hexAmount: string
  duration: number
  claimHedron: boolean
}

export interface NetworkConfig {
  name: string
  chainId: number
  rpcUrl: string
  hexAddress: string
  stakingAddress: string
  hedronAddress: string
  comAddress: string
  explorerUrl: string
}

export interface WalletState {
  address: string | null
  isConnected: boolean
  network: 'ethereum' | 'pulse'
  balance: string
}
