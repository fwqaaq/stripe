import type { Bindings, CheckoutMode, Order, Product } from '../types.ts'
import { formatMoney } from './pricing.ts'
import { escapeHtml, renderActivationUrl, renderFulfillmentRedirectUrl } from './security.ts'

export type EmailMessage = {
  from: string
  to: string
  subject: string
  html: string
  text?: string
  replyTo?: string
  idempotencyKey?: string
}

export type EmailSender = (env: Bindings, message: EmailMessage) => Promise<void>

export interface SendEmailDeps {
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}

const RETRY_DELAYS_MS = [600, 1500] as const

class NonRetryableEmailError extends Error {}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500
}

function resolveReplyTo(env: Bindings, product: Product): string | undefined {
  const value = (product.support_email ?? env.SUPPORT_EMAIL)?.trim()
  return value || undefined
}

function resolveFromAddress(env: Bindings, product: Product): string {
  const displayName = (product.from_name?.trim() || product.name || env.RESEND_FROM_NAME || 'Billing')
    .replace(/[\r\n<>"]/g, ' ')
    .trim()

  let email = env.RESEND_FROM_EMAIL?.trim()
  if (!email && env.RESEND_FROM) {
    const match = env.RESEND_FROM.match(/<([^>]+)>/)
    email = (match?.[1] ?? env.RESEND_FROM).trim()
  }
  email = email || 'noreply@example.com'
  return `${displayName} <${email}>`
}

export async function sendLicenseEmail(
  env: Bindings,
  options: {
    to: string
    key: string
    product: Product
    planName: string
    mode: CheckoutMode
    idempotencyKey?: string
  },
  sender: EmailSender = defaultSendEmail,
): Promise<void> {
  const { to, key, product, planName, mode, idempotencyKey } = options
  const baseUrl = env.BASE_URL.replace(/\/+$/, '')
  const resendUrl = `${baseUrl}/p/${encodeURIComponent(product.id)}/resend-key`
  const portalUrl = mode === 'subscription' ? `${baseUrl}/p/${encodeURIComponent(product.id)}/portal` : null
  const activationUrl = renderActivationUrl(product.activation_redirect_template, key)
  const supportEmail = product.support_email ?? env.SUPPORT_EMAIL

  await sender(env, {
    from: resolveFromAddress(env, product),
    to,
    subject: `Your ${product.name} License Key`,
    replyTo: resolveReplyTo(env, product),
    idempotencyKey,
    text: licenseEmailText({
      key,
      email: to,
      productName: product.name,
      planName,
      resendUrl,
      portalUrl,
      activationUrl,
      supportEmail,
    }),
    html: licenseEmailHtml({
      key,
      email: to,
      productName: product.name,
      planName,
      resendUrl,
      portalUrl,
      activationUrl,
      supportEmail,
    }),
  })
}

export async function sendDonationEmail(
  env: Bindings,
  options: {
    to: string
    product: Product
    planName: string
    idempotencyKey?: string
  },
  sender: EmailSender = defaultSendEmail,
): Promise<void> {
  const { to, product, planName, idempotencyKey } = options
  const supportEmail = product.support_email ?? env.SUPPORT_EMAIL
  await sender(env, {
    from: resolveFromAddress(env, product),
    to,
    subject: `Thank you for supporting ${product.name}`,
    replyTo: resolveReplyTo(env, product),
    idempotencyKey,
    text: donationEmailText({
      email: to,
      productName: product.name,
      planName,
      supportEmail,
    }),
    html: donationEmailHtml({
      email: to,
      productName: product.name,
      planName,
      supportEmail,
    }),
  })
}

export async function sendDigitalOrderEmail(
  env: Bindings,
  options: {
    to: string
    product: Product
    planName: string
    order: Order
    idempotencyKey?: string
  },
  sender: EmailSender = defaultSendEmail,
): Promise<void> {
  const { to, product, planName, order, idempotencyKey } = options
  const baseUrl = env.BASE_URL.replace(/\/+$/, '')
  const portalUrl =
    order.mode === 'subscription' ? `${baseUrl}/p/${encodeURIComponent(product.id)}/portal` : null
  const redirectUrl = renderFulfillmentRedirectUrl(product.fulfillment_redirect_url, order)
  const formattedAmount =
    order.amount_total !== null && order.currency
      ? formatMoney(order.amount_total, order.currency)
      : null
  const supportEmail = product.support_email ?? env.SUPPORT_EMAIL

  await sender(env, {
    from: resolveFromAddress(env, product),
    to,
    subject: `Order Confirmed — ${product.name} (${order.id})`,
    replyTo: resolveReplyTo(env, product),
    idempotencyKey: idempotencyKey ?? `digital-order:${order.id}`,
    text: digitalOrderEmailText({
      email: to,
      productName: product.name,
      planName,
      orderId: order.id,
      itemName: order.external_item_name,
      formattedAmount,
      redirectUrl,
      portalUrl,
      supportEmail,
    }),
    html: digitalOrderEmailHtml({
      email: to,
      productName: product.name,
      planName,
      orderId: order.id,
      itemName: order.external_item_name,
      formattedAmount,
      redirectUrl,
      portalUrl,
      supportEmail,
    }),
  })
}

export async function sendResendEmail(
  env: Bindings,
  message: EmailMessage,
  deps: SendEmailDeps = {},
): Promise<void> {
  if (!env.RESEND_API_KEY) return

  const fetchImpl = deps.fetchImpl ?? fetch
  const sleep = deps.sleep ?? defaultSleep
  const idempotencyKey = message.idempotencyKey?.trim() || crypto.randomUUID()

  const payload: Record<string, unknown> = {
    from: message.from,
    to: message.to,
    subject: message.subject,
    html: message.html,
  }
  if (message.text) {
    payload.text = message.text
  }
  if (message.replyTo) {
    payload.reply_to = message.replyTo
  }

  let lastError: unknown = null
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(payload),
      })

      if (res.ok) return

      const body = await res.text().catch(() => '')
      const msg = `Resend failed with status ${res.status}: ${body.slice(0, 300)}`
      console.error('[email]', msg)

      if (!isRetryableStatus(res.status)) {
        throw new NonRetryableEmailError(msg)
      }
      lastError = new Error(msg)
    } catch (err) {
      if (err instanceof NonRetryableEmailError) {
        throw err
      }
      lastError = err
      const errMsg = err instanceof Error ? err.message : String(err)
      if (!errMsg.startsWith('Resend failed with status ')) {
        console.error('[email] Resend request error:', errMsg)
      }
    }

    if (attempt < RETRY_DELAYS_MS.length) {
      await sleep(RETRY_DELAYS_MS[attempt])
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError))
}

export async function defaultSendEmail(env: Bindings, message: EmailMessage): Promise<void> {
  await sendResendEmail(env, message)
}

function licenseEmailHtml(params: {
  key: string
  email: string
  productName: string
  planName: string
  resendUrl: string
  portalUrl: string | null
  activationUrl: string | null
  supportEmail: string
}): string {
  const safeProduct = escapeHtml(params.productName)
  const safePlan = escapeHtml(params.planName)
  const safeKey = escapeHtml(params.key)
  const safeEmail = escapeHtml(params.email)
  const safeResend = escapeHtml(params.resendUrl)
  const safeSupport = escapeHtml(params.supportEmail)
  const activateBtn = params.activationUrl
    ? `<p style="text-align:center;margin:20px 0"><a href="${escapeHtml(params.activationUrl)}" style="display:inline-block;background:#0969da;color:#fff;text-decoration:none;padding:10px 20px;border-radius:6px;font-weight:600">Activate in ${safeProduct}</a></p>`
    : ''
  const portalNote = params.portalUrl
    ? ` &middot; <a href="${escapeHtml(params.portalUrl)}">Manage subscription</a>`
    : ''

  return `<div style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;max-width:560px;margin:0 auto">
  <h2 style="color:#1a7f37">Thank you for your purchase!</h2>
  <p>Your <strong>${safeProduct}</strong> (${safePlan}) license key is:</p>
  <div style="background:#f6f8fa;border:1px solid #d0d7de;border-radius:8px;
              padding:16px;font-family:monospace;font-size:18px;
              letter-spacing:2px;text-align:center;margin:16px 0">${safeKey}</div>
  ${activateBtn}
  <p><strong>How to activate:</strong></p>
  <ol style="text-align:left;padding-left:20px;font-size:14px;line-height:1.8">
    <li>Open <strong>${safeProduct}</strong></li>
    <li>Paste the license key above to unlock your plan</li>
  </ol>
  <p style="color:#6e7781;font-size:12px;margin-top:24px">
    Sent to ${safeEmail}. <a href="${safeResend}">Resend key</a>${portalNote} &middot; <a href="mailto:${safeSupport}">${safeSupport}</a>
  </p>
</div>`
}

function digitalOrderEmailHtml(params: {
  email: string
  productName: string
  planName: string
  orderId: string
  itemName: string | null
  formattedAmount: string | null
  redirectUrl: string | null
  portalUrl: string | null
  supportEmail: string
}): string {
  const safeProduct = escapeHtml(params.productName)
  const safePlan = escapeHtml(params.planName)
  const safeOrderId = escapeHtml(params.orderId)
  const safeEmail = escapeHtml(params.email)
  const safeSupport = escapeHtml(params.supportEmail)
  const itemRow = params.itemName
    ? `<div><strong>Item:</strong> ${escapeHtml(params.itemName)}</div>`
    : ''
  const amountRow = params.formattedAmount
    ? `<div><strong>Total Paid:</strong> ${escapeHtml(params.formattedAmount)}</div>`
    : ''
  const redirectBtn = params.redirectUrl
    ? `<p style="text-align:center;margin:20px 0"><a href="${escapeHtml(params.redirectUrl)}" style="display:inline-block;background:#0969da;color:#fff;text-decoration:none;padding:10px 20px;border-radius:6px;font-weight:600">Continue to ${safeProduct}</a></p>`
    : ''
  const portalNote = params.portalUrl
    ? ` &middot; <a href="${escapeHtml(params.portalUrl)}">Manage subscription</a>`
    : ''

  return `<div style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;max-width:560px;margin:0 auto">
  <h2 style="color:#1a7f37">Order Confirmed</h2>
  <p>Thank you for your purchase from <strong>${safeProduct}</strong> (${safePlan}). No license key is required for this digital order.</p>
  <div style="background:#f6f8fa;border:1px solid #d0d7de;border-radius:8px;padding:14px 16px;font-size:14px;line-height:1.7;margin:16px 0">
    <div><strong>Order ID:</strong> <span style="font-family:monospace">${safeOrderId}</span></div>
    <div><strong>Product:</strong> ${safeProduct} (${safePlan})</div>
    ${itemRow}
    ${amountRow}
  </div>
  ${redirectBtn}
  <p style="color:#6e7781;font-size:12px;margin-top:24px">
    Sent to ${safeEmail}${portalNote} &middot; <a href="mailto:${safeSupport}">${safeSupport}</a>
  </p>
</div>`
}

function donationEmailHtml(params: {
  email: string
  productName: string
  planName: string
  supportEmail: string
}): string {
  const safeProduct = escapeHtml(params.productName)
  const safePlan = escapeHtml(params.planName)
  const safeEmail = escapeHtml(params.email)
  const safeSupport = escapeHtml(params.supportEmail)
  return `<div style="font-family:-apple-system,BlinkMacSystemFont,sans-serif;max-width:560px;margin:0 auto">
  <h2 style="color:#1a7f37">Thank you for your support!</h2>
  <p>Your contribution (${safePlan}) to <strong>${safeProduct}</strong> has been received.</p>
  <p>There is no license key for this donation. Stripe will also send the payment receipt when configured.</p>
  <p style="color:#6e7781;font-size:12px;margin-top:24px">
    Sent to ${safeEmail}. Need help? <a href="mailto:${safeSupport}">${safeSupport}</a>
  </p>
</div>`
}

function licenseEmailText(params: {
  key: string
  email: string
  productName: string
  planName: string
  resendUrl: string
  portalUrl: string | null
  activationUrl: string | null
  supportEmail: string
}): string {
  const lines = [
    'Thank you for your purchase!',
    `Your ${params.productName} (${params.planName}) license key is: ${params.key}`,
  ]
  if (params.activationUrl) {
    lines.push(`Activate in ${params.productName}: ${params.activationUrl}`)
  }
  lines.push(
    '',
    'How to activate:',
    `1. Open ${params.productName}`,
    '2. Paste the license key above to unlock your plan',
    '',
    `Sent to ${params.email}`,
    `Resend key: ${params.resendUrl}`,
  )
  if (params.portalUrl) {
    lines.push(`Manage subscription: ${params.portalUrl}`)
  }
  if (params.supportEmail) {
    lines.push(`Support: ${params.supportEmail}`)
  }
  return lines.join('\n')
}

function digitalOrderEmailText(params: {
  email: string
  productName: string
  planName: string
  orderId: string
  itemName: string | null
  formattedAmount: string | null
  redirectUrl: string | null
  portalUrl: string | null
  supportEmail: string
}): string {
  const lines = [
    'Order Confirmed',
    `Thank you for your purchase from ${params.productName} (${params.planName}). No license key is required for this digital order.`,
    '',
    `Order ID: ${params.orderId}`,
    `Product: ${params.productName} (${params.planName})`,
  ]
  if (params.itemName) {
    lines.push(`Item: ${params.itemName}`)
  }
  if (params.formattedAmount) {
    lines.push(`Total Paid: ${params.formattedAmount}`)
  }
  if (params.redirectUrl) {
    lines.push(`Continue to ${params.productName}: ${params.redirectUrl}`)
  }
  lines.push('', `Sent to ${params.email}`)
  if (params.portalUrl) {
    lines.push(`Manage subscription: ${params.portalUrl}`)
  }
  if (params.supportEmail) {
    lines.push(`Support: ${params.supportEmail}`)
  }
  return lines.join('\n')
}

function donationEmailText(params: {
  email: string
  productName: string
  planName: string
  supportEmail: string
}): string {
  const lines = [
    'Thank you for your support!',
    `Your contribution (${params.planName}) to ${params.productName} has been received.`,
    'There is no license key for this donation. Stripe will also send the payment receipt when configured.',
    '',
    `Sent to ${params.email}`,
  ]
  if (params.supportEmail) {
    lines.push(`Need help? ${params.supportEmail}`)
  }
  return lines.join('\n')
}
