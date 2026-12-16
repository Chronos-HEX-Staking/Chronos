import { useEffect, useState } from 'react'
import { useStore } from '@/store'
import { getHexBalance, getHedronBalance } from '@/lib/web3'

export function useWeb3Balances() {
  const { address, network } = useStore()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fetchBalances = async () => {
    if (!address) return

    setLoading(true)
    try {
      const [hexBalance, hedronBalance] = await Promise.all([
        getHexBalance(address, network),
        getHedronBalance(address, network)
      ])

      return { hexBalance, hedronBalance }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch balances')
      return null
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchBalances()
    const interval = setInterval(fetchBalances, 30000)
    return () => clearInterval(interval)
  }, [address, network])

  return { loading, error, fetchBalances }
}

export function useStakeForm() {
  const [amount, setAmount] = useState('')
  const [duration, setDuration] = useState(365)
  const [claimHedron, setClaimHedron] = useState(true)

  const reset = () => {
    setAmount('')
    setDuration(365)
    setClaimHedron(true)
  }

  return {
    amount,
    setAmount,
    duration,
    setDuration,
    claimHedron,
    setClaimHedron,
    reset
  }
}
