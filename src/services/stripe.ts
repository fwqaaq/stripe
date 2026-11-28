import Stripe from 'stripe'
import {
  getDonationBySession,
  getLicenseBySession,
  getPlanByCode,
  getPlanById,
  getProduct,
  insertDonation,
  insertLicense,
  updateProduct,
} from '../db.ts'
import type {
  BillingInterval,
  Bindings,
  CheckoutMode,
  Donation,
  License,
  LicenseStatus,
  Plan,
  Product,
} from '../types.ts'
import { defaultSendEmail, sendDonationEmail, sendLicenseEmail, type EmailSender } from './email.ts'
import { generateKey } from './license-keys.ts'
import { normalizeCurrency, parseBillingInterval } from './pricing.ts'
import { parseEntitlements } from './security.ts'

export type StripeFactory = (key: string) => Stripe

export function mkStripe(key: string): Stripe {
  return new Stripe(key, {
    httpClient: Stripe.createFetchHttpClient(),
  })
}

export async function ensureStripeProduct(
  db: D1Database,
  stripe: Stripe,
  product: Product,
): Promise<string> {
  if (product.stripe_product_id) return product.stripe_product_id
  const created = await stripe.products.create({
    name: product.name,
    metadata: {
      platform_product_id: product.id,
      platform_kind: product.kind,
    },
  })
  await updateProduct(db, product.id, ['stripe_product_id'], [created.id])
  return created.id
}

export async function createStripePriceForPlan(
  db: D1Database,
  stripe: Stripe,
  params: {
    product: Product
    code: string
    name: string
    mode: CheckoutMode
    unitAmount: number
    currency: string
    billingInterval: BillingInterval | null
    billingIntervalCount: number
  },
): Promise<{ stripePriceId: string; stripeProductId: string }> {
  const stripeProductId = await ensureStripeProduct(db, stripe, params.product)
  const pricePayload: Stripe.PriceCreateParams = {
    product: stripeProductId,
    unit_amount: params.unitAmount,
    currency: params.currency,
    nickname: params.name,
    metadata: {
      platform_product_id: params.product.id,
      plan_code: params.code,
    },
  }
  if (params.mode === 'subscription') {
    pricePayload.recurring = {
      interval: params.billingInterval ?? 'month',
      interval_count: params.billingIntervalCount,
    }
  }
  const created = await stripe.prices.create(pricePayload)
  return { stripePriceId: created.id, stripeProductId }
}

export async function retrieveStripePriceMetadata(
  stripe: Stripe,
  stripePriceId: string,
): Promise<{
  unitAmount: number | null
  currency: string | null
  mode: CheckoutMode
  billingInterval: BillingInterval | null
  billingIntervalCount: number
  stripeProductId: string | null
}> {
  const price = await stripe.prices.retrieve(stripePriceId)
  const recurring = price.recurring ?? null
  const mode: CheckoutMode = recurring ? 'subscription' : 'payment'
  const billingInterval = recurring ? parseBillingInterval(recurring.interval) : null
  const billingIntervalCount =
    recurring && typeof recurring.interval_count === 'number' && recurring.interval_count > 0
      ? recurring.interval_count
      : 1
  return {
    unitAmount: typeof price.unit_amount === 'number' ? price.unit_amount : null,
    currency: normalizeCurrency(price.currency),
    mode,
    billingInterval,
    billingIntervalCount,
    stripeProductId: stripeObjectId(price.product),
  }
}

export function stripeObjectId(value: unknown): string | null {
  if (!value) return null
  if (typeof value === 'string') return value
  if (typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id
    return typeof id === 'string' ? id : null
  }
  return null
}

export function extractInvoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  const rec = invoice as unknown as {
    subscription?: unknown
    parent?: { subscription_details?: { subscription?: unknown } | null } | null
  }
  return (
    stripeObjectId(rec.parent?.subscription_details?.subscription) ??
    stripeObjectId(rec.subscription)
  )
}

export function extractSubscriptionPeriodEnd(sub: Stripe.Subscription): string | null {
  const rec = sub as unknown as {
    current_period_end?: number
    items?: { data?: Array<{ current_period_end?: number }> }
  }
  const periodEnd = rec.items?.data?.[0]?.current_period_end ?? rec.current_period_end
  if (typeof periodEnd !== 'number' || !Number.isFinite(periodEnd)) return null
  return new Date(periodEnd * 1000).toISOString()
}

export function extractSubscriptionPriceId(sub: Stripe.Subscription): string | null {
  const rec = sub as unknown as {
    items?: { data?: Array<{ price?: string | { id?: string } | null }> }
  }
  return stripeObjectId(rec.items?.data?.[0]?.price)
}

export function mapStripeSubscriptionStatus(status: string): LicenseStatus {
  if (status === 'active' || status === 'trialing') return 'active'
  if (status === 'past_due' || status === 'unpaid' || status === 'incomplete') return 'past_due'
  return 'expired'
}

export function resolveCheckoutMode(session: Stripe.Checkout.Session): CheckoutMode {
  return session.mode === 'subscription' ? 'subscription' : 'payment'
}

export type FulfillmentResult =
  | { status: 'unpaid' }
  | { status: 'ignored' }
  | { status: 'ready'; kind: 'license'; product: Product; planName: string; license: License; created: boolean }
  | { status: 'ready'; kind: 'donation'; product: Product; planName: string; donation: Donation; created: boolean }

export async function fulfillCheckoutSession(
  env: Bindings,
  stripe: Stripe,
  session: Stripe.Checkout.Session,
  options?: {
    emailSender?: EmailSender
    waitUntil?: (promise: Promise<unknown>) => void
  },
): Promise<FulfillmentResult> {
  if (session.payment_status !== 'paid' && session.payment_status !== 'no_payment_required') {
    return { status: 'unpaid' }
  }

  const email = (session.customer_details?.email ?? session.customer_email ?? '').trim().toLowerCase()
  const productId = session.metadata?.product_id?.trim()
  if (!email || !productId) return { status: 'ignored' }

  const product = await getProduct(env.DB, productId)
  if (!product) return { status: 'ignored' }

  let plan: Plan | null = null
  if (session.metadata?.plan_id) {
    plan = await getPlanById(env.DB, session.metadata.plan_id)
  }
  if (!plan && session.metadata?.plan_code) {
    plan = await getPlanByCode(env.DB, product.id, session.metadata.plan_code)
  }

  const planCode = plan?.code ?? session.metadata?.plan_code ?? 'default'
  const planName = plan?.name ?? session.metadata?.plan_name ?? planCode
  const mode = resolveCheckoutMode(session)
  const paymentIntentId = stripeObjectId(session.payment_intent)
  const customerId = stripeObjectId(session.customer)
  const subId = stripeObjectId(session.subscription)
  const emailSender = options?.emailSender ?? defaultSendEmail
  const schedule = (p: Promise<unknown>) => {
    if (options?.waitUntil) {
      options.waitUntil(p)
    } else {
      void p.catch((err) => console.error('[email]', err))
    }
  }

  if (product.kind === 'donation') {
    const existing = await getDonationBySession(env.DB, session.id)
    if (existing) {
      return { status: 'ready', kind: 'donation', product, planName, donation: existing, created: false }
    }

    const created = await insertDonation(env.DB, {
      stripeSessionId: session.id,
      productId: product.id,
      planCode,
      email,
      stripePaymentIntentId: paymentIntentId,
      stripeCustomerId: customerId,
      stripeSubId: subId,
      mode,
      amountTotal: session.amount_total ?? null,
      currency: session.currency ?? null,
    })

    const saved = await getDonationBySession(env.DB, session.id)
    if (!saved) return { status: 'ignored' }

    if (created) {
      schedule(sendDonationEmail(env, { to: email, product, planName }, emailSender))
    }
    return { status: 'ready', kind: 'donation', product, planName, donation: saved, created }
  }

  const existing = await getLicenseBySession(env.DB, session.id)
  if (existing) {
    return { status: 'ready', kind: 'license', product, planName, license: existing, created: false }
  }

  let expiresAt: string | null = null
  let cancelAtPeriodEnd: 0 | 1 = 0
  if (subId) {
    const sub = await stripe.subscriptions.retrieve(subId)
    expiresAt = extractSubscriptionPeriodEnd(sub)
    cancelAtPeriodEnd = sub.cancel_at_period_end ? 1 : 0
  }

  const entitlements = parseEntitlements(plan?.entitlements)
  const maxActivations = plan?.max_activations ?? product.max_activations ?? null
  const key = generateKey(product.key_prefix)

  const created = await insertLicense(env.DB, {
    key,
    productId: product.id,
    planId: plan?.id ?? null,
    planCode,
    entitlements,
    email,
    status: 'active',
    mode,
    maxActivations,
    stripeSessionId: session.id,
    stripePaymentIntentId: paymentIntentId,
    stripeCustomerId: customerId,
    stripeSubId: subId,
    cancelAtPeriodEnd,
    expiresAt,
  })

  const saved = await getLicenseBySession(env.DB, session.id)
  if (!saved) return { status: 'ignored' }

  if (created) {
    schedule(
      sendLicenseEmail(
        env,
        { to: email, key: saved.key, product, planName, mode },
        emailSender,
      ),
    )
  }

  return { status: 'ready', kind: 'license', product, planName, license: saved, created }
}
