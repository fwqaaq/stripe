import { Hono } from 'hono'
import type { Context } from 'hono'
import Stripe from 'stripe'
import {
  extendLicenseSubscription,
  getLicenseBySubId,
  getOrderById,
  getOrderByPaymentIntent,
  getOrderBySubId,
  getPlanByCode,
  getPlanById,
  getPlanByStripePriceId,
  getProduct,
  isWebhookEventProcessed,
  recordWebhookEvent,
  syncLicenseSubscription,
  updateDonationStatusByPaymentIntent,
  updateDonationStatusBySubId,
  updateLicenseStatusByPaymentIntent,
  updateOrderStatusByPaymentIntent,
  updateOrderStatusBySubId,
} from '../db.ts'
import { defaultSendEmail } from '../services/email.ts'
import {
  enqueueAndDeliverFulfillment,
  isRetryableFulfillmentFailure,
  type DeliverFulfillmentResult,
} from '../services/fulfillment.ts'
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
import type { AppEnv, FulfillmentEventType, LicenseStatus, Order, OrderStatus } from '../types.ts'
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

function mapLicenseStatusToOrderStatus(status: LicenseStatus): OrderStatus {
  if (status === 'past_due') return 'past_due'
  if (status === 'expired') return 'expired'
  if (status === 'refunded') return 'refunded'
  if (status === 'revoked') return 'disputed'
  return 'paid'
}

export function createWebhookRoutes(deps?: RouteDeps): Hono<AppEnv> {
  const createStripe = deps?.createStripe ?? mkStripe
  const emailSender = deps?.emailSender ?? defaultSendEmail
  const nowFn = deps?.now ?? (() => new Date())
  const router = new Hono<AppEnv>()

  async function deliverOrderLifecycleEvent(
    c: Context<AppEnv>,
    order: Order,
    eventType: FulfillmentEventType,
    qualifier?: string,
  ): Promise<DeliverFulfillmentResult | null> {
    const product = await getProduct(c.env.DB, order.product_id)
    if (!product || !product.fulfillment_webhook_url?.trim()) {
      return null
    }
    const plan = order.plan_id
      ? await getPlanById(c.env.DB, order.plan_id)
      : await getPlanByCode(c.env.DB, order.product_id, order.plan_code)

    return enqueueAndDeliverFulfillment(c.env.DB, {
      eventType,
      order,
      planName: plan?.name ?? null,
      product,
      qualifier,
      masterKey: c.env.FULFILLMENT_MASTER_KEY,
      fetchImpl: deps?.fetchImpl,
      allowLocalhost: deps?.allowLocalhostWebhook,
      nowSec: Math.floor(nowFn().getTime() / 1000),
    })
  }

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

    let retryableDeliveryFailure: DeliverFulfillmentResult | null = null

    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        const result = await fulfillCheckoutSession(
          c.env,
          stripe,
          event.data.object as Stripe.Checkout.Session,
          {
            emailSender,
            waitUntil: safeWaitUntil(c),
            fetchImpl: deps?.fetchImpl,
            allowLocalhost: deps?.allowLocalhostWebhook,
            nowSec: Math.floor(nowFn().getTime() / 1000),
          },
        )
        if (result.status === 'ready' && isRetryableFulfillmentFailure(result.fulfillment)) {
          retryableDeliveryFailure = result.fulfillment
        }
        break
      }

      case 'invoice.payment_succeeded': {
        const invoice = event.data.object as Stripe.Invoice
        const subId = extractInvoiceSubscriptionId(invoice)
        if (subId) {
          const sub = await stripe.subscriptions.retrieve(subId)
          const expiresAt = extractSubscriptionPeriodEnd(sub)
          if (expiresAt) {
            await extendLicenseSubscription(c.env.DB, subId, expiresAt)
          }

          const order = await getOrderBySubId(c.env.DB, subId)
          if (order) {
            if (expiresAt) {
              await updateOrderStatusBySubId(c.env.DB, subId, {
                status: order.status === 'past_due' || order.status === 'paid' ? 'paid' : undefined,
                currentPeriodEnd: expiresAt,
              })
            } else if (order.status === 'past_due') {
              await updateOrderStatusBySubId(c.env.DB, subId, { status: 'paid' })
            }

            if (invoice.billing_reason !== 'subscription_create') {
              const updatedOrder = (await getOrderById(c.env.DB, order.id)) ?? {
                ...order,
                status: 'paid' as const,
                current_period_end: expiresAt ?? order.current_period_end,
              }
              const qualifier = invoice.id || expiresAt || event.id
              const delivery = await deliverOrderLifecycleEvent(c, updatedOrder, 'subscription.renewed', qualifier)
              if (isRetryableFulfillmentFailure(delivery)) {
                retryableDeliveryFailure = delivery
              }
            }
          }
        }
        break
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice
        const subId = extractInvoiceSubscriptionId(invoice)
        if (subId) {
          await syncLicenseSubscription(c.env.DB, subId, { status: 'past_due' })

          const order = await getOrderBySubId(c.env.DB, subId)
          if (order && order.status !== 'refunded' && order.status !== 'disputed') {
            await updateOrderStatusBySubId(c.env.DB, subId, { status: 'past_due' })
            const updatedOrder = (await getOrderById(c.env.DB, order.id)) ?? {
              ...order,
              status: 'past_due' as const,
            }
            const qualifier = invoice.id || event.id
            const delivery = await deliverOrderLifecycleEvent(c, updatedOrder, 'subscription.past_due', qualifier)
            if (isRetryableFulfillmentFailure(delivery)) {
              retryableDeliveryFailure = delivery
            }
          }
        }
        break
      }

      case 'customer.subscription.updated': {
        const sub = event.data.object as Stripe.Subscription
        const nextStatus = mapStripeSubscriptionStatus(sub.status)
        const expiresAt = extractSubscriptionPeriodEnd(sub)
        const cancelAtPeriodEnd: 0 | 1 = sub.cancel_at_period_end ? 1 : 0

        const license = await getLicenseBySubId(c.env.DB, sub.id)
        if (license && license.status !== 'revoked' && license.status !== 'refunded') {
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
            cancelAtPeriodEnd,
            ...planPatch,
          })
        }

        const order = await getOrderBySubId(c.env.DB, sub.id)
        if (order && order.status !== 'refunded' && order.status !== 'disputed') {
          const orderStatus = mapLicenseStatusToOrderStatus(nextStatus)
          const priceId = extractSubscriptionPriceId(sub)
          let orderPlanPatch: {
            planId?: string | null
            planCode?: string
            entitlements?: string[]
          } = {}
          if (priceId) {
            const matchedPlan = await getPlanByStripePriceId(c.env.DB, order.product_id, priceId)
            if (matchedPlan) {
              orderPlanPatch = {
                planId: matchedPlan.id,
                planCode: matchedPlan.code,
                entitlements: parseEntitlements(matchedPlan.entitlements),
              }
            }
          }

          await updateOrderStatusBySubId(c.env.DB, sub.id, {
            status: orderStatus,
            currentPeriodEnd: expiresAt,
            cancelAtPeriodEnd,
            ...orderPlanPatch,
          })
          const updatedOrder = (await getOrderById(c.env.DB, order.id)) ?? {
            ...order,
            status: orderStatus,
            current_period_end: expiresAt ?? order.current_period_end,
            cancel_at_period_end: cancelAtPeriodEnd,
            ...(orderPlanPatch.planId !== undefined ? { plan_id: orderPlanPatch.planId } : {}),
            ...(orderPlanPatch.planCode !== undefined ? { plan_code: orderPlanPatch.planCode } : {}),
            ...(orderPlanPatch.entitlements !== undefined
              ? { entitlements: JSON.stringify(orderPlanPatch.entitlements) }
              : {}),
          }
          const delivery = await deliverOrderLifecycleEvent(c, updatedOrder, 'subscription.updated', event.id)
          if (isRetryableFulfillmentFailure(delivery)) {
            retryableDeliveryFailure = delivery
          }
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

        const order = await getOrderBySubId(c.env.DB, sub.id)
        if (order && order.status !== 'refunded' && order.status !== 'disputed') {
          await updateOrderStatusBySubId(c.env.DB, sub.id, { status: 'expired' })
          const updatedOrder = (await getOrderById(c.env.DB, order.id)) ?? {
            ...order,
            status: 'expired' as const,
          }
          const delivery = await deliverOrderLifecycleEvent(c, updatedOrder, 'subscription.expired', sub.id)
          if (isRetryableFulfillmentFailure(delivery)) {
            retryableDeliveryFailure = delivery
          }
        }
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
        if (piId) {
          const order = await getOrderByPaymentIntent(c.env.DB, piId)
          if (order) {
            const refundedAmount =
              typeof charge.amount_refunded === 'number'
                ? charge.amount_refunded
                : (order.amount_total ?? 0)
            const nextStatus: OrderStatus = isFullRefund ? 'refunded' : 'partially_refunded'
            await updateOrderStatusByPaymentIntent(c.env.DB, piId, {
              status: nextStatus,
              amountRefunded: refundedAmount,
            })
            const updatedOrder = (await getOrderById(c.env.DB, order.id)) ?? {
              ...order,
              status: nextStatus,
              amount_refunded: refundedAmount,
            }
            const eventType: FulfillmentEventType = isFullRefund ? 'order.refunded' : 'order.partially_refunded'
            const delivery = await deliverOrderLifecycleEvent(
              c,
              updatedOrder,
              eventType,
              String(refundedAmount),
            )
            if (isRetryableFulfillmentFailure(delivery)) {
              retryableDeliveryFailure = delivery
            }
          }
        }
        break
      }

      case 'charge.dispute.created': {
        const dispute = event.data.object as Stripe.Dispute
        const piId = stripeObjectId(dispute.payment_intent)
        if (piId) {
          await updateLicenseStatusByPaymentIntent(c.env.DB, piId, 'revoked')
          await updateDonationStatusByPaymentIntent(c.env.DB, piId, 'refunded')

          const order = await getOrderByPaymentIntent(c.env.DB, piId)
          if (order) {
            await updateOrderStatusByPaymentIntent(c.env.DB, piId, { status: 'disputed' })
            const updatedOrder = (await getOrderById(c.env.DB, order.id)) ?? {
              ...order,
              status: 'disputed' as const,
            }
            const delivery = await deliverOrderLifecycleEvent(c, updatedOrder, 'order.disputed', dispute.id)
            if (isRetryableFulfillmentFailure(delivery)) {
              retryableDeliveryFailure = delivery
            }
          }
        }
        break
      }

      default:
        break
    }

    if (retryableDeliveryFailure) {
      return c.json(
        {
          received: false,
          error: 'Fulfillment delivery encountered a transient error; retry requested.',
          eventId: retryableDeliveryFailure.eventId,
        },
        502,
      )
    }

    // Record idempotency marker only after successful handling so transient errors can be retried by Stripe
    await recordWebhookEvent(c.env.DB, event.id, event.type)
    return c.json({ received: true })
  })

  return router
}
