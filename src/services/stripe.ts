import Stripe from 'stripe'
import {
  getDonationBySession,
  getFulfillmentDelivery,
  getLicenseBySession,
  getPlanByCode,
  getPlanById,
  getProduct,
  insertDonation,
  insertLicense,
  insertOrderIdempotent,
  markOrderEmailSent,
  updateOrderLicenseKey,
  updateProduct,
} from '../db.ts'
import type {
  BillingInterval,
  Bindings,
  CheckoutMode,
  Donation,
  License,
  LicenseStatus,
  Order,
  Plan,
  Product,
} from '../types.ts'
import {
  defaultSendEmail,
  sendDigitalOrderEmail,
  sendDonationEmail,
  sendLicenseEmail,
  type EmailSender,
} from './email.ts'
import {
  buildFulfillmentEventId,
  enqueueAndDeliverFulfillment,
  type DeliverFulfillmentResult,
  type FetchLike,
} from './fulfillment.ts'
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

const PLATFORM_METADATA_KEYS = new Set([
  'product_id',
  'product_kind',
  'plan_id',
  'plan_code',
  'plan_name',
  'external_item_id',
  'external_item_name',
  'quantity',
])

function extractSessionQuantity(session: Stripe.Checkout.Session): number {
  const lineQty = session.line_items?.data?.[0]?.quantity
  if (typeof lineQty === 'number' && Number.isInteger(lineQty) && lineQty > 0) {
    return lineQty
  }
  const metaQty = session.metadata?.quantity
  if (metaQty) {
    const parsed = Number(metaQty)
    if (Number.isInteger(parsed) && parsed > 0) {
      return parsed
    }
  }
  return 1
}

function extractCustomMetadata(metadata: Stripe.Metadata | null | undefined): Record<string, string> {
  if (!metadata) return {}
  const custom: Record<string, string> = {}
  for (const [key, value] of Object.entries(metadata)) {
    if (!PLATFORM_METADATA_KEYS.has(key) && typeof value === 'string') {
      custom[key] = value
    }
  }
  return custom
}

async function triggerOrderFulfillmentIfConfigured(
  env: Bindings,
  order: Order,
  product: Product,
  planName: string,
  options?: {
    fetchImpl?: FetchLike
    allowLocalhost?: boolean
    nowSec?: number
  },
): Promise<DeliverFulfillmentResult | null> {
  if (!product.fulfillment_webhook_url?.trim()) {
    return null
  }
  const eventId = buildFulfillmentEventId('order.fulfilled', order.id)
  const existing = await getFulfillmentDelivery(env.DB, eventId)
  if (
    existing?.status === 'failed' &&
    existing.last_http_status !== null &&
    existing.last_http_status >= 400 &&
    existing.last_http_status < 500 &&
    existing.last_http_status !== 429
  ) {
    return {
      status: 'failed',
      failureKind: 'permanent',
      eventId: existing.event_id,
      httpStatus: existing.last_http_status,
      error: existing.last_error,
      delivery: existing,
    }
  }

  return enqueueAndDeliverFulfillment(env.DB, {
    eventType: 'order.fulfilled',
    order,
    planName,
    product,
    masterKey: env.FULFILLMENT_MASTER_KEY,
    fetchImpl: options?.fetchImpl,
    allowLocalhost: options?.allowLocalhost,
    nowSec: options?.nowSec,
  })
}

export type FulfillmentResult =
  | { status: 'unpaid' }
  | { status: 'ignored' }
  | {
      status: 'ready'
      kind: 'license'
      product: Product
      planName: string
      license: License
      order: Order
      fulfillment: DeliverFulfillmentResult | null
      created: boolean
    }
  | {
      status: 'ready'
      kind: 'donation'
      product: Product
      planName: string
      donation: Donation
      order: Order
      fulfillment: DeliverFulfillmentResult | null
      created: boolean
    }
  | {
      status: 'ready'
      kind: 'digital'
      product: Product
      planName: string
      order: Order
      fulfillment: DeliverFulfillmentResult | null
      created: boolean
    }

export async function fulfillCheckoutSession(
  env: Bindings,
  stripe: Stripe,
  session: Stripe.Checkout.Session,
  options?: {
    emailSender?: EmailSender
    waitUntil?: (promise: Promise<unknown>) => void
    fetchImpl?: FetchLike
    allowLocalhost?: boolean
    nowSec?: number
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
  const entitlements = parseEntitlements(plan?.entitlements)
  const quantity = extractSessionQuantity(session)
  const amountSubtotal =
    typeof session.amount_subtotal === 'number'
      ? session.amount_subtotal
      : typeof session.amount_total === 'number'
        ? session.amount_total
        : null
  const amountTotal = typeof session.amount_total === 'number' ? session.amount_total : null
  const currency = session.currency ?? plan?.currency ?? null
  const externalItemId = session.metadata?.external_item_id?.trim() || null
  const externalItemName = session.metadata?.external_item_name?.trim() || null
  const customMetadata = extractCustomMetadata(session.metadata)

  let currentPeriodEnd: string | null = null
  let cancelAtPeriodEnd: 0 | 1 = 0
  if (subId) {
    const sub = await stripe.subscriptions.retrieve(subId)
    currentPeriodEnd = extractSubscriptionPeriodEnd(sub)
    cancelAtPeriodEnd = sub.cancel_at_period_end ? 1 : 0
  }

  const hasWebhook = Boolean(product.fulfillment_webhook_url?.trim())
  const { order: insertedOrder, created: orderCreated } = await insertOrderIdempotent(env.DB, {
    productId: product.id,
    planId: plan?.id ?? null,
    planCode,
    kind: product.kind,
    mode,
    status: 'paid',
    fulfillmentStatus: hasWebhook ? 'pending' : 'not_applicable',
    email,
    clientReferenceId: session.client_reference_id ?? null,
    externalItemId,
    externalItemName,
    quantity,
    amountSubtotal,
    amountTotal,
    amountRefunded: 0,
    currency,
    entitlements,
    metadata: customMetadata,
    stripeSessionId: session.id,
    stripePaymentIntentId: paymentIntentId,
    stripeCustomerId: customerId,
    stripeSubId: subId,
    licenseKey: null,
    currentPeriodEnd,
    cancelAtPeriodEnd,
  })
  let order = insertedOrder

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
      const fulfillment = await triggerOrderFulfillmentIfConfigured(env, order, product, planName, options)
      return { status: 'ready', kind: 'donation', product, planName, donation: existing, order, fulfillment, created: false }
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

    if (created && product.send_buyer_email !== 0) {
      schedule(
        sendDonationEmail(
          env,
          { to: email, product, planName, idempotencyKey: `donation:${order.id}` },
          emailSender,
        ),
      )
    }
    const fulfillment = await triggerOrderFulfillmentIfConfigured(env, order, product, planName, options)
    return { status: 'ready', kind: 'donation', product, planName, donation: saved, order, fulfillment, created }
  }

  if (product.kind === 'digital') {
    if (
      product.send_buyer_email !== 0 &&
      !order.email_sent_at &&
      (orderCreated || (order.status !== 'refunded' && order.status !== 'disputed'))
    ) {
      schedule(
        sendDigitalOrderEmail(env, { to: email, product, planName, order }, emailSender).then(async () => {
          await markOrderEmailSent(env.DB, order.id)
        }),
      )
    }
    const fulfillment = await triggerOrderFulfillmentIfConfigured(env, order, product, planName, options)
    return { status: 'ready', kind: 'digital', product, planName, order, fulfillment, created: orderCreated }
  }

  const existing = await getLicenseBySession(env.DB, session.id)
  if (existing) {
    if (order.license_key !== existing.key) {
      await updateOrderLicenseKey(env.DB, order.id, existing.key)
      order = { ...order, license_key: existing.key }
    }
    const fulfillment = await triggerOrderFulfillmentIfConfigured(env, order, product, planName, options)
    return { status: 'ready', kind: 'license', product, planName, license: existing, order, fulfillment, created: false }
  }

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
    expiresAt: currentPeriodEnd,
  })

  const saved = await getLicenseBySession(env.DB, session.id)
  if (!saved) return { status: 'ignored' }

  if (order.license_key !== saved.key) {
    await updateOrderLicenseKey(env.DB, order.id, saved.key)
    order = { ...order, license_key: saved.key }
  }

  if (created && product.send_buyer_email !== 0) {
    schedule(
      sendLicenseEmail(
        env,
        { to: email, key: saved.key, product, planName, mode, idempotencyKey: `license:${order.id}` },
        emailSender,
      ),
    )
  }

  const fulfillment = await triggerOrderFulfillmentIfConfigured(env, order, product, planName, options)
  return { status: 'ready', kind: 'license', product, planName, license: saved, order, fulfillment, created }
}
