import type { BillingInterval, CheckoutMode } from '../types.ts'

const ZERO_DECIMAL_CURRENCIES = new Set([
  'bif',
  'clp',
  'djf',
  'gnf',
  'jpy',
  'kmf',
  'krw',
  'mga',
  'pyg',
  'rwf',
  'ugx',
  'vnd',
  'vuv',
  'xaf',
  'xof',
  'xpf',
])

const CURRENCY_SYMBOLS: Record<string, string> = {
  usd: '$',
  cny: '¥',
  jpy: '¥',
  hkd: 'HK$',
  eur: '€',
  gbp: '£',
  sgd: 'S$',
  cad: 'CA$',
  aud: 'A$',
  twd: 'NT$',
  krw: '₩',
}

export function isZeroDecimalCurrency(currency: string): boolean {
  return ZERO_DECIMAL_CURRENCIES.has(currency.toLowerCase())
}

export function normalizeCurrency(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim().toLowerCase()
  return /^[a-z]{3}$/.test(trimmed) ? trimmed : null
}

export function parseBillingInterval(value: unknown): BillingInterval | null {
  if (value === 'day' || value === 'week' || value === 'month' || value === 'year') {
    return value
  }
  return null
}

export function parseBillingIntervalCount(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return 1
  const n = typeof value === 'number' ? value : Number(String(value).trim())
  if (!Number.isInteger(n) || n < 1 || n > 365) return null
  return n
}

export function parseMajorAmountToMinor(amount: unknown, currency: string): number | null {
  if (amount === undefined || amount === null || amount === '') return null
  const normalizedCurrency = normalizeCurrency(currency)
  if (!normalizedCurrency) return null

  let raw: string
  if (typeof amount === 'number') {
    if (!Number.isFinite(amount) || amount <= 0) return null
    raw = isZeroDecimalCurrency(normalizedCurrency)
      ? String(amount)
      : amount.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')
  } else if (typeof amount === 'string') {
    raw = amount.trim().replace(/,/g, '')
  } else {
    return null
  }

  if (isZeroDecimalCurrency(normalizedCurrency)) {
    const match = /^(\d+)(?:\.0+)?$/.exec(raw)
    if (!match) return null
    const minor = Number(match[1])
    if (!Number.isSafeInteger(minor) || minor <= 0 || minor > 99_999_999) return null
    return minor
  }

  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(raw)
  if (!match) return null
  const whole = Number(match[1])
  const frac = Number((match[2] ?? '').padEnd(2, '0'))
  const minor = whole * 100 + frac
  if (!Number.isSafeInteger(minor) || minor <= 0 || minor > 99_999_999) return null
  return minor
}

export function formatMoney(unitAmount: number, currency: string): string {
  const code = currency.toLowerCase()
  const symbol = CURRENCY_SYMBOLS[code] ?? `${code.toUpperCase()} `
  if (isZeroDecimalCurrency(code)) {
    return `${symbol}${Math.round(unitAmount).toLocaleString('en-US')}`
  }
  const whole = Math.floor(unitAmount / 100)
  const cents = Math.abs(unitAmount % 100)
  const formattedWhole = whole.toLocaleString('en-US')
  if (cents === 0) return `${symbol}${formattedWhole}`
  return `${symbol}${formattedWhole}.${String(cents).padStart(2, '0')}`
}

export function formatIntervalSuffix(
  mode: CheckoutMode,
  interval: BillingInterval | null,
  intervalCount = 1,
  locale: 'en' | 'zh' = 'en',
): string {
  if (mode === 'payment') {
    return locale === 'zh' ? '买断' : 'one-time'
  }
  const count = Number.isInteger(intervalCount) && intervalCount > 0 ? intervalCount : 1
  if (locale === 'zh') {
    if (!interval) return '/ 期'
    if (interval === 'month' && count === 3) return '/ 季'
    const map: Record<BillingInterval, string> = { day: '天', week: '周', month: '月', year: '年' }
    if (count === 1) return `/ ${map[interval]}`
    return `/ ${count} ${interval === 'month' ? '个月' : map[interval]}`
  }
  if (!interval) return '/ cycle'
  if (interval === 'month' && count === 3) return '/ quarter'
  if (count === 1) return `/ ${interval}`
  return `/ ${count} ${interval}s`
}

export function formatPlanPrice(
  plan: {
    mode: CheckoutMode
    unit_amount: number | null
    currency: string | null
    billing_interval: BillingInterval | null
    billing_interval_count?: number | null
  },
  locale: 'en' | 'zh' = 'en',
): { amountText: string; intervalText: string; fullText: string } | null {
  if (plan.unit_amount == null || !plan.currency) return null
  const amountText = formatMoney(plan.unit_amount, plan.currency)
  const intervalText = formatIntervalSuffix(
    plan.mode,
    plan.billing_interval,
    plan.billing_interval_count ?? 1,
    locale,
  )
  const fullText =
    plan.mode === 'payment'
      ? `${amountText} ${intervalText}`
      : `${amountText} ${intervalText}`
  return { amountText, intervalText, fullText }
}

export interface PlanBillingCycle {
  interval: BillingInterval
  count: number
  source: 'plan' | 'code'
}

export function resolvePlanBillingCycle(
  plan: {
    code: string
    mode: CheckoutMode
    billing_interval: BillingInterval | null
    billing_interval_count?: number | null
  } | null,
): PlanBillingCycle | null {
  if (!plan || plan.mode === 'payment') return null

  if (plan.billing_interval) {
    const rawCount = plan.billing_interval_count ?? 1
    const count = Number.isInteger(rawCount) && rawCount > 0 ? rawCount : 1
    return { interval: plan.billing_interval, count, source: 'plan' }
  }

  const normalized = plan.code
    .trim()
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .toLowerCase()
  if (!normalized) return null

  const tokens = normalized.split(/[^a-z0-9]+/).filter(Boolean)
  const hasToken = (candidates: string[]) => tokens.some((t) => candidates.includes(t))

  if (hasToken(['year', 'yearly', 'annual', 'annually', '1y', '1yr'])) {
    return { interval: 'year', count: 1, source: 'code' }
  }
  if (
    hasToken(['semiannual', 'halfyear', 'biannual', '6m', '6mo']) ||
    /half[-_]?year/.test(normalized)
  ) {
    return { interval: 'month', count: 6, source: 'code' }
  }
  if (hasToken(['quarter', 'quarterly', '3m', '3mo'])) {
    return { interval: 'month', count: 3, source: 'code' }
  }
  if (hasToken(['month', 'monthly', '1m', '1mo'])) {
    return { interval: 'month', count: 1, source: 'code' }
  }
  if (hasToken(['week', 'weekly', '1w', '1wk'])) {
    return { interval: 'week', count: 1, source: 'code' }
  }
  if (hasToken(['day', 'daily', '1d'])) {
    return { interval: 'day', count: 1, source: 'code' }
  }

  return null
}

export function addBillingInterval(
  base: Date,
  interval: BillingInterval,
  count = 1,
): Date {
  const safeCount = Number.isInteger(count) && count > 0 ? count : 1
  if (interval === 'day') {
    const out = new Date(base.getTime())
    out.setUTCDate(out.getUTCDate() + safeCount)
    return out
  }
  if (interval === 'week') {
    const out = new Date(base.getTime())
    out.setUTCDate(out.getUTCDate() + safeCount * 7)
    return out
  }

  const monthsToAdd = interval === 'year' ? safeCount * 12 : safeCount
  const totalMonths = base.getUTCFullYear() * 12 + base.getUTCMonth() + monthsToAdd
  const targetYear = Math.floor(totalMonths / 12)
  const targetMonth = ((totalMonths % 12) + 12) % 12
  const maxDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate()
  const clampedDay = Math.min(base.getUTCDate(), maxDay)

  return new Date(
    Date.UTC(
      targetYear,
      targetMonth,
      clampedDay,
      base.getUTCHours(),
      base.getUTCMinutes(),
      base.getUTCSeconds(),
      base.getUTCMilliseconds(),
    ),
  )
}

export function computeDefaultLicenseExpiresAt(
  plan: {
    code: string
    mode: CheckoutMode
    billing_interval: BillingInterval | null
    billing_interval_count?: number | null
  } | null,
  now: Date = new Date(),
): string | null {
  const cycle = resolvePlanBillingCycle(plan)
  if (!cycle) return null
  return addBillingInterval(now, cycle.interval, cycle.count).toISOString()
}
