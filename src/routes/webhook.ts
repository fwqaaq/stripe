import { Hono } from 'hono'
import type { Context } from 'hono'
import Stripe from 'stripe'
import {
  extendLicenseSubscription,
  getLicenseBySubId,
  getPlanByStripePriceId,
  getProduct,
  isWebhookEventProcessed,
  recordWebhookEvent,
  syncLicenseSubscription,
  updateDonationStatusByPaymentIntent,
  updateDonationStatusBySubId,
  updateLicenseStatusByPaymentIntent,
} from '../db.ts'
import { defaultSendEmail } from '../services/email.ts'
import { parseEntitlements } from '../services/security.ts'
import {
  extractInvoiceSubscriptionId,
  extractSubscriptionPeriodEnd,
  extractSubscriptionPriceId,
  fulfillCheckoutSession,
  mapStripeSubscriptionStatus,
  mkStripe,
  stripeObjectId,
} from '../services/stripe.ts'
import type { AppEnv } from '../types.ts'
import type { RouteDeps } from './v1.ts'

function safeWaitUntil(c: Context<AppEnv>): ((promise: Promise<unknown>) => void) | undefined {
  try {
    const ctx = c.executionCtx
    if (ctx && typeof ctx.waitUntil === 'function') {
      return (p) => ctx.waitUntil(p)
    }
  } catch {
    // Non-Worker test context
  }
  return undefined
}

export function createWebhookRoutes(deps?: RouteDeps): Hono<AppEnv> {
  const createStripe = deps?.createStripe ?? mkStripe
  const emailSender = deps?.emailSender ?? defaultSendEmail
  const router = new Hono<AppEnv>()

  router.post('/webhook', async (c) => {
    const body = await c.req.text()
    const sig = c.req.header('stripe-signature') ?? ''
    const stripe = createStripe(c.env.STRIPE_SECRET_KEY)

    let event: Stripe.Event
    try {
      event = await stripe.webhooks.constructEventAsync(
        body,
        sig,
        c.env.STRIPE_WEBHOOK_SECRET,
        undefined,
        Stripe.createSubtleCryptoProvider(),
      )
    } catch (err) {
      return c.json({ error: `Webhook error: ${(err as Error).message}` }, 400)
    }

    if (await isWebhookEventProcessed(c.env.DB, event.id)) {
      return c.json({ received: true, duplicate: true })
    }

    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        await fulfillCheckoutSession(
          c.env,
          stripe,
          event.data.object as Stripe.Checkout.Session,
          { emailSender, waitUntil: safeWaitUntil(c) },
        )
        break
      }

      case 'invoice.payment_succeeded': {
        const subId = extractInvoiceSubscriptionId(event.data.object as Stripe.Invoice)
        if (subId) {
          const sub = await stripe.subscriptions.retrieve(subId)
          const expiresAt = extractSubscriptionPeriodEnd(sub)
          if (expiresAt) {
            await extendLicenseSubscription(c.env.DB, subId, expiresAt)
          }
        }
        break
      }

      case 'invoice.payment_failed': {
        const subId = extractInvoiceSubscriptionId(event.data.object as Stripe.Invoice)
        if (subId) {
          await syncLicenseSubscription(c.env.DB, subId, { status: 'past_due' })
        }
        break
      }

      case 'customer.subscription.updated': {
        const sub = event.data.object as Stripe.Subscription
        const license = await getLicenseBySubId(c.env.DB, sub.id)
        if (license && license.status !== 'revoked' && license.status !== 'refunded') {
          const nextStatus = mapStripeSubscriptionStatus(sub.status)
          const expiresAt = extractSubscriptionPeriodEnd(sub)
          const priceId = extractSubscriptionPriceId(sub)
          let planPatch: {
            planId?: string | null
            planCode?: string
            entitlements?: string[]
            maxActivations?: number | null
          } = {}

          if (priceId) {
            const matchedPlan = await getPlanByStripePriceId(c.env.DB, license.product_id, priceId)
            if (matchedPlan) {
              const product = await getProduct(c.env.DB, license.product_id)
              planPatch = {
                planId: matchedPlan.id,
                planCode: matchedPlan.code,
                entitlements: parseEntitlements(matchedPlan.entitlements),
                maxActivations: matchedPlan.max_activations ?? product?.max_activations ?? null,
              }
            }
          }

          await syncLicenseSubscription(c.env.DB, sub.id, {
            status: nextStatus,
            expiresAt,
            cancelAtPeriodEnd: sub.cancel_at_period_end ? 1 : 0,
            ...planPatch,
          })
        }
        break
      }

      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription
        const license = await getLicenseBySubId(c.env.DB, sub.id)
        if (license && license.status !== 'revoked' && license.status !== 'refunded') {
          await syncLicenseSubscription(c.env.DB, sub.id, { status: 'expired' })
        }
        await updateDonationStatusBySubId(c.env.DB, sub.id, 'cancelled')
        break
      }

      case 'charge.refunded': {
        const charge = event.data.object as Stripe.Charge
        const isFullRefund = charge.refunded === true || (charge.amount > 0 && charge.amount_refunded >= charge.amount)
        const piId = stripeObjectId(charge.payment_intent)
        if (isFullRefund && piId) {
          await updateLicenseStatusByPaymentIntent(c.env.DB, piId, 'refunded')
          await updateDonationStatusByPaymentIntent(c.env.DB, piId, 'refunded')
        }
        break
      }

      case 'charge.dispute.created': {
        const dispute = event.data.object as Stripe.Dispute
        const piId = stripeObjectId(dispute.payment_intent)
        if (piId) {
          await updateLicenseStatusByPaymentIntent(c.env.DB, piId, 'revoked')
          await updateDonationStatusByPaymentIntent(c.env.DB, piId, 'refunded')
        }
        break
      }

      default:
        break
    }

    // Record idempotency marker only after successful handling so transient errors can be retried by Stripe
    await recordWebhookEvent(c.env.DB, event.id, event.type)
    return c.json({ received: true })
  })

  return router
}
