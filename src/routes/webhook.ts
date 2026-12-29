import { Hono } from 'hono'
import type { Context } from 'hono'
import Stripe from 'stripe'
import {
  extendLicenseSubscription,
  getDonationByPaymentIntent,
  getDonationBySubId,
  getLicenseByPaymentIntent,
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
  updateLicenseStatusByKey,
  updateLicenseStatusByPaymentIntent,
  updateOrderStatus,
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

  void updateLicenseStatusByPaymentIntent
  void updateOrderStatusByPaymentIntent

  async function resolveSubscriptionIdFromPayment(
    stripe: Stripe,
    params: { piId: string | null; charge?: Stripe.Charge | null; chargeId?: string | null },
  ): Promise<string | null> {
    let invoiceId: string | null = null
    const chargeInvoice = (params.charge as { invoice?: unknown } | null | undefined)?.invoice
    if (chargeInvoice && typeof chargeInvoice === 'object') {
      const subId = extractInvoiceSubscriptionId(chargeInvoice as Stripe.Invoice)
      if (subId) return subId
    }
    invoiceId = stripeObjectId(chargeInvoice)

    if (!invoiceId && params.piId && stripe.paymentIntents?.retrieve) {
      try {
        const pi = await stripe.paymentIntents.retrieve(params.piId, {
          expand: ['invoice', 'latest_charge'],
        })
        const piRec = pi as unknown as {
          invoice?: unknown
          latest_charge?: unknown
        }
        if (piRec.invoice && typeof piRec.invoice === 'object') {
          const subId = extractInvoiceSubscriptionId(piRec.invoice as Stripe.Invoice)
          if (subId) return subId
        }
        invoiceId = stripeObjectId(piRec.invoice)
        if (!invoiceId && piRec.latest_charge && typeof piRec.latest_charge === 'object') {
          const lc = piRec.latest_charge as { invoice?: unknown }
          if (lc.invoice && typeof lc.invoice === 'object') {
            const subId = extractInvoiceSubscriptionId(lc.invoice as Stripe.Invoice)
            if (subId) return subId
          }
          invoiceId = stripeObjectId(lc.invoice)
        }
      } catch (err) {
        console.error('[webhook] paymentIntents.retrieve failed during renewal lookup', err)
      }
    }

    if (!invoiceId && params.chargeId && stripe.charges?.retrieve) {
      try {
        const ch = await stripe.charges.retrieve(params.chargeId, { expand: ['invoice'] })
        const chInv = (ch as unknown as { invoice?: unknown }).invoice
        if (chInv && typeof chInv === 'object') {
          const subId = extractInvoiceSubscriptionId(chInv as Stripe.Invoice)
          if (subId) return subId
        }
        invoiceId = stripeObjectId(chInv)
      } catch (err) {
        console.error('[webhook] charges.retrieve failed during renewal lookup', err)
      }
    }

    if (invoiceId && stripe.invoices?.retrieve) {
      try {
        const invoice = await stripe.invoices.retrieve(invoiceId)
        return extractInvoiceSubscriptionId(invoice)
      } catch (err) {
        console.error('[webhook] invoices.retrieve failed during renewal lookup', err)
      }
    }

    return null
  }

  async function resolveRecordsForPayment(
    c: Context<AppEnv>,
    stripe: Stripe,
    params: { piId: string | null; charge?: Stripe.Charge | null; chargeId?: string | null },
  ) {
    let order = params.piId ? await getOrderByPaymentIntent(c.env.DB, params.piId) : null
    let license = params.piId ? await getLicenseByPaymentIntent(c.env.DB, params.piId) : null
    let donation = params.piId ? await getDonationByPaymentIntent(c.env.DB, params.piId) : null
    let isRenewal = false

    if (!order && !license && !donation) {
      const subId = await resolveSubscriptionIdFromPayment(stripe, params)
      if (subId) {
        order = await getOrderBySubId(c.env.DB, subId)
        license = await getLicenseBySubId(c.env.DB, subId)
        donation = await getDonationBySubId(c.env.DB, subId)
        isRenewal = true
      }
    }

    return { order, license, donation, isRenewal }
  }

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
        const { order, license, donation, isRenewal } = await resolveRecordsForPayment(c, stripe, {
          piId,
          charge,
          chargeId: charge.id,
        })

        if (isFullRefund && license && license.status !== 'revoked') {
          await updateLicenseStatusByKey(c.env.DB, license.key, 'refunded')
        }
        if (isFullRefund && donation) {
          if (isRenewal && donation.stripe_sub_id) {
            await updateDonationStatusBySubId(c.env.DB, donation.stripe_sub_id, 'refunded')
          } else if (piId) {
            await updateDonationStatusByPaymentIntent(c.env.DB, piId, 'refunded')
          }
        }
        if (order) {
          const refundedAmount =
            typeof charge.amount_refunded === 'number'
              ? charge.amount_refunded
              : (order.amount_total ?? 0)

          // Terminal lock: disputed orders cannot be downgraded by late refund events
          if (order.status === 'disputed') {
            await updateOrderStatus(c.env.DB, order.id, { amountRefunded: refundedAmount })
          } else {
            const nextStatus: OrderStatus = isFullRefund ? 'refunded' : 'partially_refunded'
            await updateOrderStatus(c.env.DB, order.id, {
              status: nextStatus,
              amountRefunded: refundedAmount,
            })
            const updatedOrder = (await getOrderById(c.env.DB, order.id)) ?? {
              ...order,
              status: nextStatus,
              amount_refunded: refundedAmount,
            }
            const eventType: FulfillmentEventType = isFullRefund ? 'order.refunded' : 'order.partially_refunded'
            const qualifier = isRenewal
              ? `${piId ?? charge.id ?? event.id}:${refundedAmount}`
              : String(refundedAmount)
            const delivery = await deliverOrderLifecycleEvent(c, updatedOrder, eventType, qualifier)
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
        const chargeId = stripeObjectId(dispute.charge)
        const { order, license, donation } = await resolveRecordsForPayment(c, stripe, { piId, chargeId })

        if (license) {
          await updateLicenseStatusByKey(c.env.DB, license.key, 'revoked')
        }
        if (donation) {
          if (donation.stripe_sub_id) {
            await updateDonationStatusBySubId(c.env.DB, donation.stripe_sub_id, 'refunded')
          } else if (piId) {
            await updateDonationStatusByPaymentIntent(c.env.DB, piId, 'refunded')
          }
        }
        if (order) {
          await updateOrderStatus(c.env.DB, order.id, { status: 'disputed' })
          const updatedOrder = (await getOrderById(c.env.DB, order.id)) ?? {
            ...order,
            status: 'disputed' as const,
          }
          const delivery = await deliverOrderLifecycleEvent(c, updatedOrder, 'order.disputed', dispute.id)
          if (isRetryableFulfillmentFailure(delivery)) {
            retryableDeliveryFailure = delivery
          }
        }
        break
      }

      case 'charge.dispute.closed': {
        const dispute = event.data.object as Stripe.Dispute
        const piId = stripeObjectId(dispute.payment_intent)
        const chargeId = stripeObjectId(dispute.charge)
        const { order, license, donation } = await resolveRecordsForPayment(c, stripe, { piId, chargeId })

        if (dispute.status === 'won' || dispute.status === 'warning_closed') {
          const subId = license?.stripe_sub_id ?? order?.stripe_sub_id ?? donation?.stripe_sub_id ?? null
          let subLicenseStatus: LicenseStatus = 'active'
          let subExpiresAt: string | null | undefined
          let subCancelAtPeriodEnd: 0 | 1 | undefined
          if (subId && stripe.subscriptions?.retrieve) {
            try {
              const sub = await stripe.subscriptions.retrieve(subId)
              subLicenseStatus = mapStripeSubscriptionStatus(sub.status)
              subExpiresAt = extractSubscriptionPeriodEnd(sub)
              subCancelAtPeriodEnd = sub.cancel_at_period_end ? 1 : 0
            } catch (err) {
              console.error('[webhook] subscriptions.retrieve failed during dispute.closed', err)
            }
          }

          if (license && license.status === 'revoked') {
            const restoredLicenseStatus: LicenseStatus =
              license.mode === 'subscription' && license.stripe_sub_id ? subLicenseStatus : 'active'
            if (license.stripe_sub_id) {
              await syncLicenseSubscription(c.env.DB, license.stripe_sub_id, {
                status: restoredLicenseStatus,
                ...(subExpiresAt !== undefined ? { expiresAt: subExpiresAt } : {}),
                ...(subCancelAtPeriodEnd !== undefined ? { cancelAtPeriodEnd: subCancelAtPeriodEnd } : {}),
              })
            } else {
              await updateLicenseStatusByKey(c.env.DB, license.key, restoredLicenseStatus)
            }
          }

          if (donation && donation.status === 'refunded' && (!order || order.amount_refunded === 0)) {
            if (donation.stripe_sub_id) {
              await updateDonationStatusBySubId(c.env.DB, donation.stripe_sub_id, 'active')
            } else if (piId) {
              await updateDonationStatusByPaymentIntent(c.env.DB, piId, 'active')
            }
          }

          if (order && order.status === 'disputed') {
            let restoredOrderStatus: OrderStatus = 'paid'
            if (order.amount_refunded > 0) {
              restoredOrderStatus =
                order.amount_total !== null && order.amount_refunded >= order.amount_total
                  ? 'refunded'
                  : 'partially_refunded'
            } else if (order.mode === 'subscription' && order.stripe_sub_id) {
              restoredOrderStatus = mapLicenseStatusToOrderStatus(subLicenseStatus)
            }

            await updateOrderStatus(c.env.DB, order.id, {
              status: restoredOrderStatus,
              allowDisputeUnlock: true,
              ...(subExpiresAt !== undefined ? { currentPeriodEnd: subExpiresAt } : {}),
              ...(subCancelAtPeriodEnd !== undefined ? { cancelAtPeriodEnd: subCancelAtPeriodEnd } : {}),
            })

            if (order.mode === 'subscription' && order.stripe_sub_id) {
              const updatedOrder = (await getOrderById(c.env.DB, order.id)) ?? {
                ...order,
                status: restoredOrderStatus,
              }
              const delivery = await deliverOrderLifecycleEvent(
                c,
                updatedOrder,
                'subscription.updated',
                `dispute_won:${dispute.id}`,
              )
              if (isRetryableFulfillmentFailure(delivery)) {
                retryableDeliveryFailure = delivery
              }
            }
          }
        } else {
          // Lost or other terminal closure: keep revoked / disputed
          if (license && license.status !== 'revoked') {
            await updateLicenseStatusByKey(c.env.DB, license.key, 'revoked')
          }
          if (donation && donation.status !== 'refunded') {
            if (donation.stripe_sub_id) {
              await updateDonationStatusBySubId(c.env.DB, donation.stripe_sub_id, 'refunded')
            } else if (piId) {
              await updateDonationStatusByPaymentIntent(c.env.DB, piId, 'refunded')
            }
          }
          if (order && order.status !== 'disputed') {
            await updateOrderStatus(c.env.DB, order.id, { status: 'disputed' })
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
