/**
 * Format large numbers with appropriate units
 */
export function formatNumber(num: number | string): string {
  const n = typeof num === 'string' ? parseFloat(num) : num

  if (n === 0) return '0'
  if (n < 0.01) return '< 0.01'
  if (n < 1000) return n.toFixed(2)

  const units = ['', 'K', 'M', 'B', 'T']
  const magnitude = Math.floor(Math.log10(Math.abs(n)) / 3)

  if (magnitude >= units.length) return n.toExponential(2)

  const scaled = n / Math.pow(10, magnitude * 3)
  return `${scaled.toFixed(2)}${units[magnitude]}`
}

/**
 * Format currency with USD symbol
 */
export function formatCurrency(num: number | string): string {
  const n = typeof num === 'string' ? parseFloat(num) : num
  return `$${formatNumber(n)}`
}

/**
 * Format address - show first 6 and last 4 chars
 */
export function formatAddress(address: string): string {
  if (!address) return ''
  return `${address.slice(0, 6)}...${address.slice(-4)}`
}

/**
 * Calculate APY from APR
 */
export function calculateAPY(apr: number, compoundingFrequency: number = 365): number {
  return (Math.pow(1 + apr / compoundingFrequency, compoundingFrequency) - 1) * 100
}

/**
 * Calculate estimated rewards
 */
export function calculateEstimatedRewards(
  principal: number,
  apr: number,
  days: number
): number {
  const dailyRate = apr / 365
  return principal * (Math.pow(1 + dailyRate / 100, days) - 1)
}

/**
 * Format percentage
 */
export function formatPercent(num: number): string {
  return `${num.toFixed(2)}%`
}

/**
 * Validate Ethereum address
 */
export function isValidAddress(address: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(address)
}

/**
 * Validate amount is positive number
 */
export function isValidAmount(amount: string): boolean {
  const num = parseFloat(amount)
  return !isNaN(num) && num > 0
}

/**
 * Format gas estimate to human readable
 */
export function formatGasPrice(gasPrice: string | number): string {
  const n = typeof gasPrice === 'string' ? parseFloat(gasPrice) : gasPrice
  const gwei = n / 1e9
  return `${gwei.toFixed(2)} Gwei`
}

/**
 * Calculate days remaining
 */
export function calculateDaysRemaining(endDate: Date): number {
  const now = new Date()
  const msPerDay = 24 * 60 * 60 * 1000
  return Math.ceil((endDate.getTime() - now.getTime()) / msPerDay)
}

/**
 * Format date to readable string
 */
export function formatDate(date: string | Date): string {
  const d = typeof date === 'string' ? new Date(date) : date
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

/**
 * Friendly "time until eligible" string, e.g. "6h 12m", "1d 3h", "2m".
 */
export function formatDuration(ms: number): string {
  if (ms <= 0) return 'a moment'
  const totalMinutes = Math.ceil(ms / 60_000)
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) / 60)
  const minutes = totalMinutes % 60
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes}m`
}
