import {
  claimFulfillmentDelivery,
  getFulfillmentDelivery,
  insertFulfillmentDelivery,
  markFulfillmentDeliveryResult,
  updateOrderFulfillmentStatus,
} from '../db.ts'
import type {
  FulfillmentDelivery,
  FulfillmentEventType,
  FulfillmentOrderPayload,
  FulfillmentWebhookPayload,
  Order,
  Product,
} from '../types.ts'
import {
  decryptProjectSecret,
  parseEntitlements,
  signFulfillmentWebhook,
  validateFulfillmentWebhookUrl,
} from './security.ts'

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

export const DEFAULT_FULFILLMENT_TIMEOUT_MS = 10_000
export const DEFAULT_FULFILLMENT_LEASE_SECONDS = 15

export function buildFulfillmentEventId(
  eventType: FulfillmentEventType,
  orderId: string,
  qualifier?: string | number | null,
): string {
  switch (eventType) {
    case 'order.fulfilled':
      return `fulfill:${orderId}`
    case 'order.partially_refunded':
    case 'order.refunded':
      return `refund:${orderId}:${qualifier ?? 0}`
    case 'order.disputed':
      return `dispute:${orderId}:${qualifier ?? 'dispute'}`
    case 'subscription.renewed':
      return `sub_renew:${orderId}:${qualifier ?? 0}`
    case 'subscription.past_due':
      return `sub_past_due:${orderId}:${qualifier ?? 0}`
    case 'subscription.updated':
      return `sub_update:${orderId}:${qualifier ?? 0}`
    case 'subscription.expired':
      return `sub_expire:${orderId}`
  }
}

function parseMetadataJson(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    // ignore malformed metadata json
  }
  return {}
}

export function buildFulfillmentOrderPayload(
  order: Order,
  planName?: string | null,
): FulfillmentOrderPayload {
  return {
    id: order.id,
    sessionId: order.stripe_session_id,
    productId: order.product_id,
    planCode: order.plan_code,
    planName: planName ?? null,
    kind: order.kind,
    mode: order.mode,
    status: order.status,
    email: order.email,
    clientReferenceId: order.client_reference_id,
    externalItemId: order.external_item_id,
    externalItemName: order.external_item_name,
    quantity: order.quantity,
    amountSubtotal: order.amount_subtotal,
    amountTotal: order.amount_total,
    amountRefunded: order.amount_refunded,
    currency: order.currency,
    entitlements: parseEntitlements(order.entitlements),
    metadata: parseMetadataJson(order.metadata_json),
    items: [
      {
        externalItemId: order.external_item_id,
        externalItemName: order.external_item_name,
        planCode: order.plan_code,
        quantity: order.quantity,
        amountSubtotal: order.amount_subtotal,
      },
    ],
    stripeSubId: order.stripe_sub_id,
    currentPeriodEnd: order.current_period_end,
    cancelAtPeriodEnd: order.cancel_at_period_end === 1,
    fulfilledAt: order.fulfilled_at,
  }
}

export function buildFulfillmentWebhookPayload(params: {
  eventId: string
  event: FulfillmentEventType
  order: Order
  planName?: string | null
  occurredAt?: string
}): FulfillmentWebhookPayload {
  return {
    eventId: params.eventId,
    event: params.event,
    occurredAt: params.occurredAt ?? new Date().toISOString(),
    order: buildFulfillmentOrderPayload(params.order, params.planName),
  }
}

export interface DeliverFulfillmentResult {
  status: 'delivered' | 'failed' | 'already_delivered' | 'locked' | 'skipped'
  eventId: string
  httpStatus?: number | null
  failureKind?: 'retryable' | 'permanent'
  error?: string | null
  delivery?: FulfillmentDelivery | null
}

export function isRetryableFulfillmentFailure(result: DeliverFulfillmentResult | null | undefined): boolean {
  if (!result) return false
  if (result.status === 'locked') return true
  if (result.status !== 'failed') return false
  if (result.failureKind === 'retryable') return true
  if (result.failureKind === 'permanent') return false
  if (result.httpStatus === null || result.httpStatus === undefined) return true
  return result.httpStatus === 429 || result.httpStatus >= 500
}

async function failDeliveryAndOrder(
  db: D1Database,
  eventId: string,
  orderId: string,
  eventType: FulfillmentEventType,
  httpStatus: number | null,
  error: string,
  failureKind: 'retryable' | 'permanent',
): Promise<DeliverFulfillmentResult> {
  await markFulfillmentDeliveryResult(db, eventId, {
    delivered: false,
    httpStatus,
    error,
  })
  // Never let subsequent lifecycle webhook failures (renewed/refunded/disputed/etc.)
  // overwrite an order's initial fulfillment_status='delivered' state.
  if (eventType === 'order.fulfilled') {
    await db
      .prepare(
        `UPDATE orders
         SET fulfillment_status = 'failed', updated_at = datetime('now')
         WHERE id = ? AND fulfillment_status != 'delivered'`,
      )
      .bind(orderId)
      .run()
  }
  const updated = await getFulfillmentDelivery(db, eventId)
  return {
    status: 'failed',
    eventId,
    httpStatus,
    failureKind,
    error,
    delivery: updated,
  }
}

export async function deliverFulfillmentByEventId(
  db: D1Database,
  params: {
    eventId: string
    product: Pick<Product, 'id' | 'fulfillment_webhook_url' | 'fulfillment_secret_enc'>
    masterKey?: string
    fetchImpl?: FetchLike
    nowSec?: number
    leaseSeconds?: number
    timeoutMs?: number
    allowLocalhost?: boolean
  },
): Promise<DeliverFulfillmentResult> {
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000)
  const leaseSeconds = params.leaseSeconds ?? DEFAULT_FULFILLMENT_LEASE_SECONDS
  const timeoutMs = params.timeoutMs ?? DEFAULT_FULFILLMENT_TIMEOUT_MS
  const fetchFn: FetchLike = params.fetchImpl ?? ((input, init) => fetch(input, init))

  const existing = await getFulfillmentDelivery(db, params.eventId)
  if (!existing) {
    return {
      status: 'skipped',
      eventId: params.eventId,
      error: 'Delivery record not found',
      delivery: null,
    }
  }
  if (existing.status === 'delivered') {
    return {
      status: 'already_delivered',
      eventId: params.eventId,
      httpStatus: existing.last_http_status,
      delivery: existing,
    }
  }

  const claimed = await claimFulfillmentDelivery(db, params.eventId, nowSec, leaseSeconds)
  if (!claimed) {
    const current = await getFulfillmentDelivery(db, params.eventId)
    if (current?.status === 'delivered') {
      return {
        status: 'already_delivered',
        eventId: params.eventId,
        httpStatus: current.last_http_status,
        delivery: current,
      }
    }
    return {
      status: 'locked',
      eventId: params.eventId,
      delivery: current,
    }
  }

  const safeTargetUrl = validateFulfillmentWebhookUrl(claimed.target_url, {
    allowLocalhost: params.allowLocalhost,
  })
  if (!safeTargetUrl) {
    return failDeliveryAndOrder(
      db,
      claimed.event_id,
      claimed.order_id,
      claimed.event_type,
      null,
      'Invalid or blocked webhook target URL',
      'permanent',
    )
  }

  if (!params.product.fulfillment_secret_enc || !params.masterKey?.trim()) {
    return failDeliveryAndOrder(
      db,
      claimed.event_id,
      claimed.order_id,
      claimed.event_type,
      null,
      'Missing encrypted project secret or FULFILLMENT_MASTER_KEY',
      'permanent',
    )
  }

  let secret: string
  try {
    secret = await decryptProjectSecret(params.product.fulfillment_secret_enc, params.masterKey)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to decrypt project secret'
    return failDeliveryAndOrder(
      db,
      claimed.event_id,
      claimed.order_id,
      claimed.event_type,
      null,
      message,
      'permanent',
    )
  }

  let signature: string
  try {
    signature = await signFulfillmentWebhook(secret, claimed.payload_json, nowSec)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to sign webhook payload'
    return failDeliveryAndOrder(
      db,
      claimed.event_id,
      claimed.order_id,
      claimed.event_type,
      null,
      message,
      'permanent',
    )
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetchFn(safeTargetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Stripe-V2-Event-Id': claimed.event_id,
        'X-Stripe-V2-Signature': signature,
      },
      body: claimed.payload_json,
      redirect: 'error',
      signal: controller.signal,
    })

    if (response.ok) {
      await markFulfillmentDeliveryResult(db, claimed.event_id, {
        delivered: true,
        httpStatus: response.status,
        error: null,
      })
      if (claimed.event_type === 'order.fulfilled') {
        const fulfilledAt = new Date(nowSec * 1000).toISOString()
        await updateOrderFulfillmentStatus(db, claimed.order_id, 'delivered', fulfilledAt)
      }
      const updated = await getFulfillmentDelivery(db, claimed.event_id)
      return {
        status: 'delivered',
        eventId: claimed.event_id,
        httpStatus: response.status,
        delivery: updated,
      }
    }

    let responseSnippet = ''
    try {
      const text = await response.text()
      responseSnippet = text.trim().slice(0, 300)
    } catch {
      // ignore body read error
    }
    const errMsg = responseSnippet
      ? `HTTP ${response.status}: ${responseSnippet}`
      : `HTTP ${response.status}`
    const failureKind = response.status === 429 || response.status >= 500 ? 'retryable' : 'permanent'
    return failDeliveryAndOrder(
      db,
      claimed.event_id,
      claimed.order_id,
      claimed.event_type,
      response.status,
      errMsg,
      failureKind,
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return failDeliveryAndOrder(
      db,
      claimed.event_id,
      claimed.order_id,
      claimed.event_type,
      null,
      message,
      'retryable',
    )
  } finally {
    clearTimeout(timer)
  }
}

export async function enqueueAndDeliverFulfillment(
  db: D1Database,
  params: {
    product: Pick<Product, 'id' | 'fulfillment_webhook_url' | 'fulfillment_secret_enc'>
    order: Order
    eventType: FulfillmentEventType
    eventId?: string
    qualifier?: string | number | null
    planName?: string | null
    occurredAt?: string
    masterKey?: string
    fetchImpl?: FetchLike
    nowSec?: number
    leaseSeconds?: number
    timeoutMs?: number
    allowLocalhost?: boolean
  },
): Promise<DeliverFulfillmentResult> {
  const eventId =
    params.eventId ?? buildFulfillmentEventId(params.eventType, params.order.id, params.qualifier)
  const targetUrl = validateFulfillmentWebhookUrl(params.product.fulfillment_webhook_url, {
    allowLocalhost: params.allowLocalhost,
  })
  if (!targetUrl) {
    return {
      status: 'skipped',
      eventId,
      error: params.product.fulfillment_webhook_url
        ? 'Invalid or blocked fulfillment_webhook_url'
        : 'No fulfillment_webhook_url configured',
      delivery: null,
    }
  }

  const payload = buildFulfillmentWebhookPayload({
    eventId,
    event: params.eventType,
    order: params.order,
    planName: params.planName,
    occurredAt: params.occurredAt,
  })
  const payloadJson = JSON.stringify(payload)

  const { delivery, created } = await insertFulfillmentDelivery(db, {
    eventId,
    orderId: params.order.id,
    productId: params.product.id,
    eventType: params.eventType,
    targetUrl,
    payloadJson,
    status: 'pending',
  })

  if (!created && delivery.status === 'delivered') {
    return {
      status: 'already_delivered',
      eventId,
      httpStatus: delivery.last_http_status,
      delivery,
    }
  }

  if (created && params.order.fulfillment_status === 'not_applicable') {
    await updateOrderFulfillmentStatus(db, params.order.id, 'pending')
  }

  return deliverFulfillmentByEventId(db, {
    eventId,
    product: params.product,
    masterKey: params.masterKey,
    fetchImpl: params.fetchImpl,
    nowSec: params.nowSec,
    leaseSeconds: params.leaseSeconds,
    timeoutMs: params.timeoutMs,
    allowLocalhost: params.allowLocalhost,
  })
}
