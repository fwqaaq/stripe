import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, it } from 'node:test'
import type Stripe from 'stripe'
import {
  claimFulfillmentDelivery,
  createPlan,
  createProduct,
  getFulfillmentDelivery,
  getOrderByPaymentIntent,
  getOrderBySession,
  getOrderBySubId,
  getProduct,
  insertFulfillmentDelivery,
  insertOrderIdempotent,
  listFulfillmentDeliveries,
  listOrders,
  updateOrderStatus,
  updateOrderStatusBySubId,
  updateProduct,
} from '../src/db.ts'
import { createApp } from '../src/index.ts'
import {
  buildFulfillmentEventId,
  enqueueAndDeliverFulfillment,
} from '../src/services/fulfillment.ts'
import {
  addBillingInterval,
  computeDefaultLicenseExpiresAt,
  resolvePlanBillingCycle,
} from '../src/services/pricing.ts'
import {
  checkRateLimit,
  decryptProjectSecret,
  encryptProjectSecret,
  signFulfillmentWebhook,
  validateFulfillmentWebhookUrl,
  verifyBearerSecret,
  verifyFulfillmentWebhookSignature,
} from '../src/services/security.ts'
import { activateLicense } from '../src/services/license-service.ts'
import type { Bindings } from '../src/types.ts'

const MIGRATION_0001 = readFileSync(resolve(process.cwd(), 'migrations/0001_v2_initial.sql'), 'utf8')
const MIGRATION_0002 = readFileSync(resolve(process.cwd(), 'migrations/0002_plan_pricing.sql'), 'utf8')
const MIGRATION_0003 = readFileSync(resolve(process.cwd(), 'migrations/0003_orders_and_fulfillment.sql'), 'utf8')
const MIGRATION_0004 = readFileSync(resolve(process.cwd(), 'migrations/0004_order_email_sent_at.sql'), 'utf8')
const MIGRATION_0005 = readFileSync(resolve(process.cwd(), 'migrations/0005_checkout_visibility.sql'), 'utf8')
const MIGRATION_0006 = readFileSync(resolve(process.cwd(), 'migrations/0006_checkout_branding.sql'), 'utf8')
const MIGRATION_0007 = readFileSync(resolve(process.cwd(), 'migrations/0007_product_api_key.sql'), 'utf8')
const MIGRATION_0008 = readFileSync(resolve(process.cwd(), 'migrations/0008_admin_audit_and_revocation.sql'), 'utf8')

const MIGRATION_SQL = [
  MIGRATION_0001,
  MIGRATION_0002,
  MIGRATION_0003,
  MIGRATION_0004,
  MIGRATION_0005,
  MIGRATION_0006,
  MIGRATION_0007,
  MIGRATION_0008,
].join('\n')

function createMockD1(): D1Database {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec('PRAGMA foreign_keys = ON;')
  sqlite.exec(MIGRATION_SQL)

  const makeStatement = (sql: string, bound: unknown[] = []) => ({
    bind(...params: unknown[]) {
      return makeStatement(sql, params)
    },
    async first<T = Record<string, unknown>>(): Promise<T | null> {
      const stmt = sqlite.prepare(sql)
      const row = stmt.get(...(bound as never[]))
      return (row as T | undefined) ?? null
    },
    async all<T = Record<string, unknown>>(): Promise<{ results: T[] }> {
      const stmt = sqlite.prepare(sql)
      const rows = stmt.all(...(bound as never[]))
      return { results: rows as T[] }
    },
    async run(): Promise<{ meta: { changes: number } }> {
      const stmt = sqlite.prepare(sql)
      const res = stmt.run(...(bound as never[]))
      return { meta: { changes: Number(res.changes ?? 0) } }
    },
  })

  return {
    prepare(sql: string) {
      return makeStatement(sql)
    },
  } as unknown as D1Database
}

function createHarness(options?: {
  now?: () => Date
  fetchImpl?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  allowLocalhostWebhook?: boolean
  masterKey?: string
}) {
  const db = createMockD1()
  const sentEmails: Array<{ from: string; to: string; subject: string; html: string }> = []
  const checkoutSessions = new Map<string, Record<string, unknown>>()
  const subscriptions = new Map<string, Record<string, unknown>>()
  const paymentIntents = new Map<string, Record<string, unknown>>()
  const charges = new Map<string, Record<string, unknown>>()
  const invoices = new Map<string, Record<string, unknown>>()
  const createdSessions: Array<Record<string, unknown>> = []
  const createdPortals: Array<Record<string, unknown>> = []
  const createdStripeProducts: Array<Record<string, unknown>> = []
  const createdStripePrices: Array<Record<string, unknown>> = []
  const updatedStripePrices: Array<{ id: string; params: Record<string, unknown> }> = []
  const stripePricesById = new Map<string, Record<string, unknown>>()
  let nextEvent: Record<string, unknown> | null = null

  const mockStripe = {
    products: {
      async create(params: Record<string, unknown>) {
        const id = `prod_auto_${createdStripeProducts.length + 1}`
        const obj = { id, ...params }
        createdStripeProducts.push(obj)
        return obj
      },
    },
    prices: {
      async create(params: Record<string, unknown>) {
        const id = `price_auto_${createdStripePrices.length + 1}`
        const obj = { id, active: true, ...params }
        createdStripePrices.push(obj)
        stripePricesById.set(id, obj)
        return obj
      },
      async retrieve(id: string) {
        const found = stripePricesById.get(id)
        if (!found) throw new Error(`Price not found: ${id}`)
        return found
      },
      async update(id: string, params: Record<string, unknown>) {
        updatedStripePrices.push({ id, params })
        const found = stripePricesById.get(id)
        if (found) Object.assign(found, params)
        return { id, ...params }
      },
    },
    checkout: {
      sessions: {
        async create(params: Record<string, unknown>) {
          const id = `cs_test_${createdSessions.length + 1}`
          createdSessions.push({ id, ...params })
          return { id, url: `https://checkout.stripe.test/pay/${id}` }
        },
        async retrieve(id: string) {
          const found = checkoutSessions.get(id)
          if (!found) throw new Error(`Session not found: ${id}`)
          return found
        },
      },
    },
    subscriptions: {
      async retrieve(id: string) {
        const found = subscriptions.get(id)
        if (!found) throw new Error(`Subscription not found: ${id}`)
        return found
      },
    },
    paymentIntents: {
      async retrieve(id: string) {
        const found = paymentIntents.get(id)
        if (!found) throw new Error(`PaymentIntent not found: ${id}`)
        return found
      },
    },
    charges: {
      async retrieve(id: string) {
        const found = charges.get(id)
        if (!found) throw new Error(`Charge not found: ${id}`)
        return found
      },
    },
    invoices: {
      async retrieve(id: string) {
        const found = invoices.get(id)
        if (!found) throw new Error(`Invoice not found: ${id}`)
        return found
      },
    },
    billingPortal: {
      sessions: {
        async create(params: Record<string, unknown>) {
          createdPortals.push(params)
          return { url: `https://billing.stripe.test/session/${createdPortals.length}` }
        },
      },
    },
    webhooks: {
      async constructEventAsync(_body: string, sig: string) {
        if (sig !== 'valid_sig') throw new Error('Invalid signature')
        if (!nextEvent) throw new Error('No mock event configured')
        return nextEvent
      },
    },
  } as unknown as Stripe

  const env: Bindings = {
    DB: db,
    STRIPE_SECRET_KEY: 'sk_test_mock',
    STRIPE_WEBHOOK_SECRET: 'whsec_test_mock',
    BASE_URL: 'https://stripe.test.dev',
    RESEND_API_KEY: 're_test_mock',
    RESEND_FROM_EMAIL: 'noreply@fwqaaq.com',
    RESEND_FROM_NAME: 'Billing',
    ADMIN_SECRET: 'super-admin-secret',
    SUPPORT_EMAIL: 'support@fwqaaq.com',
    FULFILLMENT_MASTER_KEY: options?.masterKey,
  }

  const app = createApp({
    createStripe: () => mockStripe,
    emailSender: async (_e, message) => {
      sentEmails.push(message)
    },
    now: options?.now,
    fetchImpl: options?.fetchImpl,
    allowLocalhostWebhook: options?.allowLocalhostWebhook,
  })

  const req = (path: string, init?: RequestInit) => app.request(path, init, env)

  return {
    app,
    env,
    req,
    sentEmails,
    checkoutSessions,
    subscriptions,
    paymentIntents,
    charges,
    invoices,
    createdSessions,
    createdPortals,
    createdStripeProducts,
    createdStripePrices,
    updatedStripePrices,
    stripePricesById,
    setNextEvent(event: Record<string, unknown>) {
      nextEvent = event
    },
  }
}

describe('Stripe Billing Platform v2', () => {
  it('supports product & multi-plan CRUD, generic allowed_origins CORS, and landing page XSS safety', async () => {
    const h = createHarness()

    // Unauthenticated admin request -> 403
    const denied = await h.req('/admin/api/products')
    assert.equal(denied.status, 403)

    // Create product with XSS-prone name and multi-origin allowlist
    const createProd = await h.req('/admin/api/products', {
      method: 'POST',
      headers: {
        'X-Admin-Secret': 'super-admin-secret',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        id: 'icloud-bili',
        name: 'Bilibili <script>alert(1)</script> Pro',
        kind: 'license',
        key_prefix: 'BILI',
        allowed_origins: 'https://bili.example.com, chrome-extension://abcdef123',
        from_name: 'Bilibili Downloader',
        max_activations: 2,
        activation_redirect_template:
          'shortcuts://run-shortcut?name=bilibili&input=text&text=ACTIVATE:{{key}}',
      }),
    })
    assert.equal(createProd.status, 201)

    // Add 2 plans: monthly subscription & lifetime one-time
    const p1 = await h.req('/admin/api/products/icloud-bili/plans', {
      method: 'POST',
      headers: {
        'X-Admin-Secret': 'super-admin-secret',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: 'pro-monthly',
        name: 'Pro Monthly',
        mode: 'subscription',
        stripe_price_id: 'price_monthly_1',
        entitlements: ['pro', 'hd_1080p'],
        sort_order: 1,
      }),
    })
    assert.equal(p1.status, 201)

    const p2 = await h.req('/admin/api/products/icloud-bili/plans', {
      method: 'POST',
      headers: {
        'X-Admin-Secret': 'super-admin-secret',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: 'ultra-lifetime',
        name: 'Ultra Lifetime',
        mode: 'payment',
        stripe_price_id: 'price_ultra_1',
        entitlements: ['pro', 'hd_4k'],
        max_activations: 5,
        sort_order: 2,
      }),
    })
    assert.equal(p2.status, 201)

    // Public product catalog respects allowed_origins CORS
    const okCors = await h.req('/v1/products/icloud-bili', {
      headers: { Origin: 'https://bili.example.com' },
    })
    assert.equal(okCors.status, 200)
    assert.equal(okCors.headers.get('access-control-allow-origin'), 'https://bili.example.com')
    const catalog = (await okCors.json()) as { plans: Array<{ code: string; entitlements: string[] }> }
    assert.equal(catalog.plans.length, 2)
    assert.deepEqual(catalog.plans[0].entitlements, ['pro', 'hd_1080p'])

    const badCors = await h.req('/v1/products/icloud-bili', {
      headers: { Origin: 'https://evil.example.org' },
    })
    assert.equal(badCors.status, 200)
    assert.equal(badCors.headers.get('access-control-allow-origin'), null)

    // Landing page escapes HTML safely
    const page = await h.req('/p/icloud-bili')
    assert.equal(page.status, 200)
    const html = await page.text()
    assert.equal(html.includes('<script>alert(1)</script>'), false)
    assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
    assert.ok(html.includes('/v1/checkout/icloud-bili/pro-monthly'))
    assert.ok(html.includes('/v1/checkout/icloud-bili/ultra-lifetime'))
  })

  it('handles checkout, success fallback fulfillment, webhook idempotency, subscription lifecycle, refunds, and portal', async () => {
    const h = createHarness()

    await h.req('/admin/api/products', {
      method: 'POST',
      headers: { 'X-Admin-Secret': 'super-admin-secret', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'app-x',
        name: 'App X',
        kind: 'license',
        key_prefix: 'APPX',
        allowed_origins: 'https://appx.example.com',
        from_name: 'App X Team',
        activation_redirect_template: 'shortcuts://run-shortcut?name=AppX&input=text&text=ACTIVATE:{{key}}',
      }),
    })
    await h.req('/admin/api/products/app-x/plans', {
      method: 'POST',
      headers: { 'X-Admin-Secret': 'super-admin-secret', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'pro-monthly',
        name: 'Pro Monthly',
        mode: 'subscription',
        stripe_price_id: 'price_pro_m',
        entitlements: ['pro'],
      }),
    })
    await h.req('/admin/api/products/app-x/plans', {
      method: 'POST',
      headers: { 'X-Admin-Secret': 'super-admin-secret', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'ultra-monthly',
        name: 'Ultra Monthly',
        mode: 'subscription',
        stripe_price_id: 'price_ultra_m',
        entitlements: ['pro', 'ultra'],
      }),
    })

    // Reject disallowed redirect origin in POST /v1/checkout-sessions
    const badRedirect = await h.req('/v1/checkout-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: 'app-x',
        planCode: 'pro-monthly',
        successUrl: 'https://phishing.evil/steal',
      }),
    })
    assert.equal(badRedirect.status, 400)

    // Create valid checkout session
    const checkoutRes = await h.req('/v1/checkout/app-x/pro-monthly')
    assert.equal(checkoutRes.status, 303)
    assert.match(checkoutRes.headers.get('location') ?? '', /^https:\/\/checkout\.stripe\.test\/pay\/cs_test_1/)

    const futureUnix = Math.floor(Date.now() / 1000) + 30 * 86400
    h.subscriptions.set('sub_123', {
      id: 'sub_123',
      status: 'active',
      cancel_at_period_end: false,
      items: { data: [{ current_period_end: futureUnix, price: { id: 'price_pro_m' } }] },
    })

    const paidSession = {
      id: 'cs_test_1',
      mode: 'subscription',
      payment_status: 'paid',
      customer_details: { email: 'Alice@Example.com' },
      customer: 'cus_123',
      subscription: 'sub_123',
      payment_intent: 'pi_123',
      line_items: { data: [{ price: { id: 'price_pro_m' }, quantity: 1 }] },
      metadata: { product_id: 'app-x', plan_code: 'pro-monthly', plan_id: 'app-x:pro-monthly', plan_name: 'Pro Monthly' },
    }
    h.checkoutSessions.set('cs_test_1', paidSession)

    // User lands on /p/app-x/success BEFORE webhook arrives -> fallback fulfillment immediately issues key!
    const successRes = await h.req('/p/app-x/success?session_id=cs_test_1')
    assert.equal(successRes.status, 200)
    const successHtml = await successRes.text()
    const keyMatch = successHtml.match(/APPX-[0-9A-F]{8}-[0-9A-F]{8}-[0-9A-F]{8}-[0-9A-F]{8}/)
    assert.ok(keyMatch, 'expected generated license key on success page')
    const licenseKey = keyMatch[0]
    assert.ok(successHtml.includes(`ACTIVATE:${encodeURIComponent(licenseKey)}`))
    assert.equal(h.sentEmails.length, 1)
    assert.equal(h.sentEmails[0].from, 'App X Team <noreply@fwqaaq.com>')

    // Late webhook checkout.session.completed arrives -> idempotent, NO duplicate key or email
    h.setNextEvent({
      id: 'evt_checkout_1',
      type: 'checkout.session.completed',
      data: { object: paidSession },
    })
    const wh1 = await h.req('/webhook', {
      method: 'POST',
      headers: { 'stripe-signature': 'valid_sig' },
      body: '{}',
    })
    assert.equal(wh1.status, 200)
    assert.equal(h.sentEmails.length, 1)

    // Customer portal works for the issued license
    const portalRes = await h.req('/v1/portal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'app-x', licenseKey }),
    })
    assert.equal(portalRes.status, 200)
    const portalJson = (await portalRes.json()) as { url: string }
    assert.match(portalJson.url, /^https:\/\/billing\.stripe\.test\/session\//)

    // Subscription upgraded to ultra via customer.subscription.updated
    h.setNextEvent({
      id: 'evt_sub_upd_1',
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: 'sub_123',
          status: 'active',
          cancel_at_period_end: true,
          items: { data: [{ current_period_end: futureUnix + 86400, price: { id: 'price_ultra_m' } }] },
        },
      },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })

    const verifyUltra = await h.req('/v1/licenses/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'app-x', licenseKey, requiredEntitlement: 'ultra' }),
    })
    const ultraJson = (await verifyUltra.json()) as {
      valid: boolean
      planCode: string
      cancelAtPeriodEnd: boolean
      entitlements: string[]
    }
    assert.equal(ultraJson.valid, true)
    assert.equal(ultraJson.planCode, 'ultra-monthly')
    assert.equal(ultraJson.cancelAtPeriodEnd, true)
    assert.deepEqual(ultraJson.entitlements, ['pro', 'ultra'])

    // Payment failed -> past_due blocks verification
    h.setNextEvent({
      id: 'evt_inv_fail_1',
      type: 'invoice.payment_failed',
      data: { object: { parent: { subscription_details: { subscription: 'sub_123' } } } },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })

    const verifyPastDue = await h.req('/v1/licenses/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'app-x', licenseKey }),
    })
    assert.equal(((await verifyPastDue.json()) as { code: string }).code, 'SUBSCRIPTION_PAST_DUE')

    // Full refund -> refunded blocks verification permanently
    h.setNextEvent({
      id: 'evt_refund_1',
      type: 'charge.refunded',
      data: { object: { refunded: true, amount: 1000, amount_refunded: 1000, payment_intent: 'pi_123' } },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })

    const verifyRefunded = await h.req('/v1/licenses/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'app-x', licenseKey }),
    })
    assert.equal(((await verifyRefunded.json()) as { code: string }).code, 'LICENSE_REFUNDED')
  })

  it('enforces device max_activations, entitlement checks, and rate limits on login & resend-key', async () => {
    const h = createHarness()

    await h.req('/admin/api/products', {
      method: 'POST',
      headers: { 'X-Admin-Secret': 'super-admin-secret', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'desktop-pro',
        name: 'Desktop Pro',
        kind: 'license',
        key_prefix: 'DESK',
        max_activations: 1,
      }),
    })
    await h.req('/admin/api/products/desktop-pro/plans', {
      method: 'POST',
      headers: { 'X-Admin-Secret': 'super-admin-secret', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'standard',
        name: 'Standard',
        mode: 'payment',
        stripe_price_id: 'price_std',
        entitlements: ['core'],
      }),
    })

    const issueRes = await h.req('/admin/api/licenses', {
      method: 'POST',
      headers: { 'X-Admin-Secret': 'super-admin-secret', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: 'desktop-pro',
        planCode: 'standard',
        email: 'dev@example.com',
      }),
    })
    assert.equal(issueRes.status, 201)
    const { key } = (await issueRes.json()) as { key: string }

    // Device-limited license requires instanceId on verify
    const missingInst = await h.req('/v1/licenses/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'desktop-pro', licenseKey: key }),
    })
    assert.equal(missingInst.status, 400)
    assert.equal(((await missingInst.json()) as { code: string }).code, 'INSTANCE_REQUIRED')

    // Activate device 1 succeeds
    const act1 = await h.req('/v1/licenses/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'desktop-pro', licenseKey: key, instanceId: 'mac-1', instanceName: 'MacBook' }),
    })
    assert.equal(act1.status, 200)
    assert.equal(((await act1.json()) as { valid: boolean }).valid, true)

    // Activate device 2 exceeds max_activations (1) -> 409 ACTIVATION_LIMIT_REACHED
    const act2 = await h.req('/v1/licenses/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'desktop-pro', licenseKey: key, instanceId: 'mac-2' }),
    })
    assert.equal(act2.status, 409)
    assert.equal(((await act2.json()) as { code: string }).code, 'ACTIVATION_LIMIT_REACHED')

    // Verify with missing entitlement -> ENTITLEMENT_MISSING
    const badEnt = await h.req('/v1/licenses/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: 'desktop-pro',
        licenseKey: key,
        instanceId: 'mac-1',
        requiredEntitlement: 'hd_4k',
      }),
    })
    assert.equal(((await badEnt.json()) as { code: string }).code, 'ENTITLEMENT_MISSING')

    // Deactivate device 1 frees slot for device 2
    const deact = await h.req('/v1/licenses/deactivate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'desktop-pro', licenseKey: key, instanceId: 'mac-1' }),
    })
    assert.equal(deact.status, 200)
    const act2Retry = await h.req('/v1/licenses/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'desktop-pro', licenseKey: key, instanceId: 'mac-2' }),
    })
    assert.equal(act2Retry.status, 200)

    // Rate limit on resend-key (max 3 per 15 min per email)
    for (let i = 0; i < 3; i += 1) {
      const form = new URLSearchParams({ email: 'dev@example.com' })
      const r = await h.req('/p/desktop-pro/resend-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'cf-connecting-ip': '203.0.113.1' },
        body: form.toString(),
      })
      assert.equal(r.status, 200)
    }
    const blockedResend = await h.req('/p/desktop-pro/resend-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'cf-connecting-ip': '203.0.113.1' },
      body: new URLSearchParams({ email: 'dev@example.com' }).toString(),
    })
    assert.equal(blockedResend.status, 429)
  })

  it('auto-creates Stripe Product & Prices from direct pricing, supports seamless re-pricing, sync-price, and renders upgraded UI safely', async () => {
    const h = createHarness()
    const adminHeaders = {
      'X-Admin-Secret': 'super-admin-secret',
      'Content-Type': 'application/json',
    }

    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'shortcut-pro',
        name: 'Shortcut Pro',
        kind: 'license',
        key_prefix: 'SHRT',
      }),
    })

    // 1. Direct monthly subscription pricing -> auto-creates Stripe Product + Price
    const monthly = await h.req('/admin/api/products/shortcut-pro/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'pro-monthly',
        name: 'Pro Monthly',
        mode: 'subscription',
        amount: '4.99',
        currency: 'usd',
        billing_interval: 'month',
        billing_interval_count: 1,
        entitlements: ['pro', 'hd_1080p'],
      }),
    })
    assert.equal(monthly.status, 201)
    const monthlyJson = (await monthly.json()) as {
      stripe_price_id: string
      unit_amount: number
      currency: string
      billing_interval: string
    }
    assert.equal(monthlyJson.stripe_price_id, 'price_auto_1')
    assert.equal(monthlyJson.unit_amount, 499)
    assert.equal(monthlyJson.currency, 'usd')
    assert.equal(monthlyJson.billing_interval, 'month')
    assert.equal(h.createdStripeProducts.length, 1)
    assert.equal(h.createdStripePrices.length, 1)
    assert.deepEqual(h.createdStripePrices[0].recurring, { interval: 'month', interval_count: 1 })

    // 2. Direct quarterly CNY pricing -> reuses existing Stripe Product!
    const quarterly = await h.req('/admin/api/products/shortcut-pro/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'pro-quarter',
        name: 'Pro Quarterly',
        mode: 'subscription',
        amount: '29.90',
        currency: 'cny',
        billing_interval: 'month',
        billing_interval_count: 3,
        entitlements: ['pro'],
      }),
    })
    assert.equal(quarterly.status, 201)
    assert.equal(h.createdStripeProducts.length, 1)
    assert.equal(h.createdStripePrices.length, 2)
    assert.equal(h.createdStripePrices[1].unit_amount, 2990)
    assert.deepEqual(h.createdStripePrices[1].recurring, { interval: 'month', interval_count: 3 })

    // 3. Direct one-time buy-out in zero-decimal currency (JPY)
    const lifetime = await h.req('/admin/api/products/shortcut-pro/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'lifetime',
        name: 'Lifetime Pass',
        mode: 'payment',
        amount: '1500',
        currency: 'jpy',
        entitlements: ['pro', 'hd_4k'],
        max_activations: 3,
      }),
    })
    assert.equal(lifetime.status, 201)
    assert.equal(h.createdStripePrices[2].unit_amount, 1500)
    assert.equal(h.createdStripePrices[2].recurring, undefined)

    // 4. Seamless re-pricing via PATCH creates a replacement Price ID and archives old one
    const reprice = await h.req('/admin/api/plans/shortcut-pro:pro-monthly', {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({
        amount: '6.99',
        currency: 'usd',
        mode: 'subscription',
        billing_interval: 'month',
        billing_interval_count: 1,
      }),
    })
    assert.equal(reprice.status, 200)
    const repriceJson = (await reprice.json()) as { stripe_price_id: string }
    assert.equal(repriceJson.stripe_price_id, 'price_auto_4')
    assert.equal(h.updatedStripePrices.length, 1)
    assert.equal(h.updatedStripePrices[0].id, 'price_auto_1')
    assert.deepEqual(h.updatedStripePrices[0].params, { active: false })

    // 5. Binding existing Price ID with sync_from_stripe imports real pricing metadata
    h.stripePricesById.set('price_existing_99', {
      id: 'price_existing_99',
      product: 'prod_auto_1',
      unit_amount: 1999,
      currency: 'usd',
      recurring: { interval: 'year', interval_count: 1 },
    })
    const synced = await h.req('/admin/api/products/shortcut-pro/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'pro-yearly',
        name: 'Pro Yearly',
        mode: 'subscription',
        stripe_price_id: 'price_existing_99',
        sync_from_stripe: true,
        entitlements: ['pro'],
      }),
    })
    assert.equal(synced.status, 201)
    const syncedJson = (await synced.json()) as { unit_amount: number; billing_interval: string }
    assert.equal(syncedJson.unit_amount, 1999)
    assert.equal(syncedJson.billing_interval, 'year')

    // Public catalog exposes formatted pricing fields
    const catalogRes = await h.req('/v1/products/shortcut-pro')
    assert.equal(catalogRes.status, 200)
    const catalog = (await catalogRes.json()) as {
      plans: Array<{ code: string; unitAmount: number; currency: string; formattedPrice: string }>
    }
    const monthlyPub = catalog.plans.find((p) => p.code === 'pro-monthly')
    const quarterPub = catalog.plans.find((p) => p.code === 'pro-quarter')
    const lifePub = catalog.plans.find((p) => p.code === 'lifetime')
    assert.equal(monthlyPub?.formattedPrice, '$6.99 / month')
    assert.equal(quarterPub?.formattedPrice, '¥29.90 / quarter')
    assert.equal(lifePub?.formattedPrice, '¥1,500 one-time')

    // Buyer landing & subpages render pricing, focal highlight, accessibility hooks, and wayfinding back links
    const landingHtml = await (await h.req('/p/shortcut-pro')).text()
    assert.ok(landingHtml.includes('$6.99'))
    assert.ok(landingHtml.includes('¥29.90'))
    assert.ok(landingHtml.includes('¥1,500'))
    assert.ok(landingHtml.includes('Recommended'))
    assert.ok(landingHtml.includes('prefers-reduced-motion'))
    assert.ok(landingHtml.includes('Secured by Stripe'))

    for (const subPath of ['/p/shortcut-pro/cancel', '/p/shortcut-pro/resend-key', '/p/shortcut-pro/portal', '/p/shortcut-pro/privacy']) {
      const subRes = await h.req(subPath)
      assert.equal(subRes.status, 200)
      const subHtml = await subRes.text()
      assert.ok(subHtml.includes('/p/shortcut-pro'), `expected back link on ${subPath}`)
    }

    // Admin login & management pages render Chinese Apple Sequoia console with valid inline JS
    const assertValidInlineScripts = (html: string, label: string) => {
      const matches = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
      assert.ok(matches.length > 0, `expected script block in ${label}`)
      for (const m of matches) {
        assert.doesNotThrow(() => new Function(m[1]), `invalid JS syntax in ${label}`)
      }
    }

    const adminLoginHtml = await (await h.req('/admin')).text()
    assert.ok(adminLoginHtml.includes('支付与授权控制台'))
    assert.ok(adminLoginHtml.includes('createSpring'))
    assert.ok(adminLoginHtml.includes('islandToast'))
    assertValidInlineScripts(adminLoginHtml, 'admin login')

    const adminMgmtHtml = await (
      await h.req('/admin', { headers: { 'X-Admin-Secret': 'super-admin-secret' } })
    ).text()
    assert.ok(adminMgmtHtml.includes('直接定价（自动生成）'))
    assert.ok(adminMgmtHtml.includes('tierMatrix'))
    assert.ok(adminMgmtHtml.includes('saveMatrixBtn'))
    assert.ok(adminMgmtHtml.includes('customPlanDialog'))
    assert.ok(adminMgmtHtml.includes('money-group'))
    assert.ok(adminMgmtHtml.includes('detailSubTabs'))
    assert.ok(adminMgmtHtml.includes('spotlightCard'))
    assert.ok(adminMgmtHtml.includes('activationsDialog'))
    assert.ok(adminMgmtHtml.includes('editPlanDialog'))
    assert.ok(adminMgmtHtml.includes('projectMomentum'))
    assert.ok(adminMgmtHtml.includes('PLAN_PRESETS'))
    assert.ok(adminMgmtHtml.includes('<select class="ctl" name="planCode" id="issuePlanCode">'))
    assert.ok(adminMgmtHtml.includes('id="issueExpiresTrigger"'))
    assert.ok(adminMgmtHtml.includes('id="issueDatePopover"'))
    assert.ok(adminMgmtHtml.includes('dtp-popover'))
    assert.ok(adminMgmtHtml.includes('id="dtpPresets"'))
    assert.ok(adminMgmtHtml.includes('id="dtpGrid"'))
    assert.ok(adminMgmtHtml.includes('id="dtpEodBtn"'))
    assert.ok(adminMgmtHtml.includes('openDatePopover'))
    assert.ok(adminMgmtHtml.includes('issueExpiryBar'))
    assert.ok(adminMgmtHtml.includes('issueExpiresHint'))
    assert.ok(adminMgmtHtml.includes('applyDefaultIssueExpiry'))
    // Phase H3: 3-segment kind control, digital fulfillment config, one-time secret dialog, and Orders & Fulfillments tab
    assert.ok(adminMgmtHtml.includes('data-kind="license"'))
    assert.ok(adminMgmtHtml.includes('data-kind="digital"'))
    assert.ok(adminMgmtHtml.includes('data-kind="donation"'))
    assert.ok(adminMgmtHtml.includes('data-tab="orders"'))
    assert.ok(adminMgmtHtml.includes('id="view-orders"'))
    assert.ok(adminMgmtHtml.includes('id="digitalFulfillmentPanel"'))
    assert.ok(adminMgmtHtml.includes('id="prodSendBuyerEmail"'))
    assert.ok(adminMgmtHtml.includes('id="prodFulfillmentWebhookUrl"'))
    assert.ok(adminMgmtHtml.includes('id="prodFulfillmentRedirectUrl"'))
    assert.ok(adminMgmtHtml.includes('id="fulfillmentSecretBtn"'))
    assert.ok(adminMgmtHtml.includes('id="fulfillmentSecretDialog"'))
    assert.ok(adminMgmtHtml.includes('仅显示一次'))
    assert.ok(adminMgmtHtml.includes('digital-monthly'))
    assert.ok(adminMgmtHtml.includes('id="orderList"'))
    assert.ok(adminMgmtHtml.includes('id="fulfillmentDeliveryList"'))
    assertValidInlineScripts(adminMgmtHtml, 'admin management')
  })

  it('derives default manual license expiration by plan billing cycle and supports explicit lifetime or custom overrides', async () => {
    // Pure helper unit assertions including month-end and leap-year clamping
    assert.equal(
      addBillingInterval(new Date('2026-01-31T08:00:00.000Z'), 'month', 1).toISOString(),
      '2026-02-28T08:00:00.000Z',
    )
    assert.equal(
      addBillingInterval(new Date('2024-01-31T08:00:00.000Z'), 'month', 1).toISOString(),
      '2024-02-29T08:00:00.000Z',
    )
    assert.equal(
      addBillingInterval(new Date('2024-02-29T08:00:00.000Z'), 'year', 1).toISOString(),
      '2025-02-28T08:00:00.000Z',
    )
    assert.deepEqual(
      resolvePlanBillingCycle({ code: 'proMonthly', mode: 'subscription', billing_interval: null }),
      { interval: 'month', count: 1, source: 'code' },
    )
    assert.deepEqual(
      resolvePlanBillingCycle({ code: 'pro-quarter', mode: 'subscription', billing_interval: null }),
      { interval: 'month', count: 3, source: 'code' },
    )
    assert.equal(
      computeDefaultLicenseExpiresAt(
        { code: 'pro-lifetime', mode: 'payment', billing_interval: null },
        new Date('2026-01-31T08:00:00.000Z'),
      ),
      null,
    )

    let currentNow = new Date('2026-01-31T08:00:00.000Z')
    const h = createHarness({ now: () => new Date(currentNow.getTime()) })
    const adminHeaders = {
      'X-Admin-Secret': 'super-admin-secret',
      'Content-Type': 'application/json',
    }

    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'expiry-demo',
        name: 'Expiry Demo',
        kind: 'license',
        key_prefix: 'EXPD',
      }),
    })

    const planPayloads = [
      {
        code: 'pro-weekly',
        name: 'Pro Weekly',
        mode: 'subscription',
        amount: '1.99',
        currency: 'usd',
        billing_interval: 'week',
        billing_interval_count: 1,
        entitlements: ['pro'],
        sort_order: 10,
      },
      {
        code: 'pro-monthly',
        name: 'Pro Monthly',
        mode: 'subscription',
        amount: '4.99',
        currency: 'usd',
        billing_interval: 'month',
        billing_interval_count: 1,
        entitlements: ['pro'],
        sort_order: 20,
      },
      {
        code: 'pro-quarterly',
        name: 'Pro Quarterly',
        mode: 'subscription',
        amount: '12.99',
        currency: 'usd',
        billing_interval: 'month',
        billing_interval_count: 3,
        entitlements: ['pro'],
        sort_order: 30,
      },
      {
        code: 'pro-yearly',
        name: 'Pro Yearly',
        mode: 'subscription',
        amount: '39.99',
        currency: 'usd',
        billing_interval: 'year',
        billing_interval_count: 1,
        entitlements: ['pro'],
        sort_order: 40,
      },
      {
        code: 'pro-legacy-yearly',
        name: 'Legacy Yearly',
        mode: 'subscription',
        stripe_price_id: 'price_legacy_yr',
        entitlements: ['pro'],
        sort_order: 45,
      },
      {
        code: 'pro-lifetime',
        name: 'Pro Lifetime',
        mode: 'payment',
        amount: '49.99',
        currency: 'usd',
        entitlements: ['pro'],
        sort_order: 50,
      },
    ]

    for (const payload of planPayloads) {
      const res = await h.req('/admin/api/products/expiry-demo/plans', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify(payload),
      })
      assert.equal(res.status, 201, `failed creating plan ${payload.code}`)
    }

    const issue = async (body: Record<string, unknown>) =>
      h.req('/admin/api/licenses', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ productId: 'expiry-demo', email: 'buyer@example.com', ...body }),
      })

    // 1. Auto-derived expirations when expiresAt is omitted
    const weekly = (await (await issue({ planCode: 'pro-weekly' })).json()) as {
      key: string
      mode: string
      expiresAt: string | null
    }
    assert.equal(weekly.mode, 'subscription')
    assert.equal(weekly.expiresAt, '2026-02-07T08:00:00.000Z')

    const monthly = (await (await issue({ planCode: 'pro-monthly' })).json()) as {
      key: string
      mode: string
      expiresAt: string | null
    }
    assert.equal(monthly.mode, 'subscription')
    assert.equal(monthly.expiresAt, '2026-02-28T08:00:00.000Z')

    const quarterly = (await (await issue({ planCode: 'pro-quarterly' })).json()) as {
      expiresAt: string | null
    }
    assert.equal(quarterly.expiresAt, '2026-04-30T08:00:00.000Z')

    const yearly = (await (await issue({ planCode: 'pro-yearly' })).json()) as {
      expiresAt: string | null
    }
    assert.equal(yearly.expiresAt, '2027-01-31T08:00:00.000Z')

    const legacyYearly = (await (await issue({ planCode: 'pro-legacy-yearly' })).json()) as {
      expiresAt: string | null
    }
    assert.equal(legacyYearly.expiresAt, '2027-01-31T08:00:00.000Z')

    const lifetime = (await (await issue({ planCode: 'pro-lifetime' })).json()) as {
      mode: string
      expiresAt: string | null
    }
    assert.equal(lifetime.mode, 'payment')
    assert.equal(lifetime.expiresAt, null)

    // 2. Explicit expiresAt: null forces lifetime even on a subscription plan
    const compedLifetime = (await (await issue({ planCode: 'pro-monthly', expiresAt: null })).json()) as {
      expiresAt: string | null
    }
    assert.equal(compedLifetime.expiresAt, null)

    // 3. Explicit custom future expiresAt overrides plan default; past date returns 400
    const customRes = await issue({
      planCode: 'pro-monthly',
      expiresAt: '2026-06-15T12:00:00.000Z',
    })
    assert.equal(customRes.status, 201)
    assert.equal(((await customRes.json()) as { expiresAt: string }).expiresAt, '2026-06-15T12:00:00.000Z')

    const pastRes = await issue({
      planCode: 'pro-monthly',
      expiresAt: '2026-01-31T07:59:59.000Z',
    })
    assert.equal(pastRes.status, 400)

    // 4. Verify honors the auto-derived expiration timestamp
    const verifyValid = await h.req('/v1/licenses/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'expiry-demo', licenseKey: weekly.key }),
    })
    assert.equal(((await verifyValid.json()) as { valid: boolean }).valid, true)

    currentNow = new Date('2026-02-07T08:00:01.000Z')
    const verifyExpired = await h.req('/v1/licenses/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'expiry-demo', licenseKey: weekly.key }),
    })
    assert.equal(((await verifyExpired.json()) as { code: string }).code, 'SUBSCRIPTION_EXPIRED')
  })
})

describe('Phase H1: Data Foundation & Fulfillment Kernel', () => {
  it('preserves existing products, plans, licenses, activations, donations, and FKs across 0001 -> 0002 -> 0003 migration', () => {
    const sqlite = new DatabaseSync(':memory:')
    sqlite.exec('PRAGMA foreign_keys = ON;')
    sqlite.exec(MIGRATION_0001)
    sqlite.exec(MIGRATION_0002)

    sqlite.exec(`
      INSERT INTO products (id, name, kind, key_prefix, stripe_product_id)
      VALUES ('app-x', 'App X', 'license', 'APPX', 'prod_appx');
      INSERT INTO products (id, name, kind, key_prefix)
      VALUES ('tip-jar', 'Tip Jar', 'donation', 'TIP');
      INSERT INTO plans (id, product_id, code, name, mode, stripe_price_id, unit_amount, currency)
      VALUES ('app-x:pro', 'app-x', 'pro', 'Pro', 'payment', 'price_pro', 1900, 'usd');
      INSERT INTO licenses (key, product_id, plan_id, plan_code, email, mode)
      VALUES ('APPX-1111-2222', 'app-x', 'app-x:pro', 'pro', 'buyer@example.com', 'payment');
      INSERT INTO license_activations (id, license_key, instance_id, instance_name)
      VALUES ('act-1', 'APPX-1111-2222', 'mac-1', 'MacBook');
      INSERT INTO donations (stripe_session_id, product_id, plan_code, email, mode, amount_total, currency)
      VALUES ('cs_tip_1', 'tip-jar', 'coffee', 'fan@example.com', 'payment', 500, 'usd');
    `)

    sqlite.exec(MIGRATION_0003)

    const fkErrors = sqlite.prepare('PRAGMA foreign_key_check').all()
    assert.equal(fkErrors.length, 0)

    const prod = sqlite
      .prepare('SELECT id, kind, send_buyer_email, fulfillment_webhook_url FROM products WHERE id = ?')
      .get('app-x') as { id: string; kind: string; send_buyer_email: number; fulfillment_webhook_url: string | null }
    assert.equal(prod.id, 'app-x')
    assert.equal(prod.kind, 'license')
    assert.equal(prod.send_buyer_email, 1)
    assert.equal(prod.fulfillment_webhook_url, null)

    const plan = sqlite.prepare('SELECT id, unit_amount FROM plans WHERE id = ?').get('app-x:pro') as {
      id: string
      unit_amount: number
    }
    assert.equal(plan.unit_amount, 1900)

    const lic = sqlite.prepare('SELECT key, product_id FROM licenses WHERE key = ?').get('APPX-1111-2222') as {
      key: string
      product_id: string
    }
    assert.equal(lic.product_id, 'app-x')

    const act = sqlite.prepare('SELECT id, license_key FROM license_activations WHERE id = ?').get('act-1') as {
      id: string
      license_key: string
    }
    assert.equal(act.license_key, 'APPX-1111-2222')

    const don = sqlite.prepare('SELECT stripe_session_id, amount_total FROM donations WHERE stripe_session_id = ?').get('cs_tip_1') as {
      stripe_session_id: string
      amount_total: number
    }
    assert.equal(don.amount_total, 500)

    // Verify FK enforcement remains intact after table rebuild
    assert.throws(() => {
      sqlite
        .prepare(
          `INSERT INTO plans (id, product_id, code, name, mode) VALUES ('orphan:p', 'missing-prod', 'p', 'P', 'payment')`,
        )
        .run()
    })
  })

  it('creates and updates digital products and enforces idempotent orders & queries', async () => {
    const db = createMockD1()
    const masterKey = 'h1-test-master-key-32-bytes-minimum'
    const encSecret = await encryptProjectSecret('whsec_proj_secret_123', masterKey)

    await createProduct(db, {
      id: 'shopanything',
      name: 'ShopAnything',
      kind: 'digital',
      send_buyer_email: 0,
      fulfillment_webhook_url: 'https://shopanything.fwqaaq.com/api/billing/webhook',
      fulfillment_secret_enc: encSecret,
      fulfillment_redirect_url: 'https://shopanything.fwqaaq.com/success?session_id={CHECKOUT_SESSION_ID}',
    })

    const created = await getProduct(db, 'shopanything')
    assert.ok(created)
    assert.equal(created.kind, 'digital')
    assert.equal(created.send_buyer_email, 0)
    assert.equal(created.fulfillment_webhook_url, 'https://shopanything.fwqaaq.com/api/billing/webhook')
    assert.equal(created.fulfillment_secret_enc, encSecret)
    assert.equal(
      created.fulfillment_redirect_url,
      'https://shopanything.fwqaaq.com/success?session_id={CHECKOUT_SESSION_ID}',
    )

    // Default send_buyer_email when omitted should be 1
    await createProduct(db, {
      id: 'digital-default',
      name: 'Digital Default',
      kind: 'digital',
    })
    const defaultProd = await getProduct(db, 'digital-default')
    assert.equal(defaultProd?.send_buyer_email, 1)

    await updateProduct(db, 'digital-default', ['send_buyer_email'], [0])
    assert.equal((await getProduct(db, 'digital-default'))?.send_buyer_email, 0)

    await createPlan(db, {
      id: 'shopanything:tier-1900',
      product_id: 'shopanything',
      code: 'tier-1900',
      name: 'Digital Tier $19',
      mode: 'payment',
      stripe_price_id: 'price_tier_1900',
      unit_amount: 1900,
      currency: 'usd',
      entitlements: ['download'],
    })

    // Idempotent order insertion by stripe_session_id
    const first = await insertOrderIdempotent(db, {
      productId: 'shopanything',
      planId: 'shopanything:tier-1900',
      planCode: 'tier-1900',
      kind: 'digital',
      mode: 'payment',
      status: 'paid',
      fulfillmentStatus: 'pending',
      email: 'Buyer@Example.com ',
      clientReferenceId: 'user_42',
      externalItemId: 'wlop-2026',
      externalItemName: 'WLOP 2026 Collection',
      quantity: 1,
      amountSubtotal: 1900,
      amountTotal: 1520,
      currency: 'usd',
      entitlements: ['download'],
      metadata: { category: 'artbook' },
      stripeSessionId: 'cs_digital_1',
      stripePaymentIntentId: 'pi_digital_1',
      stripeCustomerId: 'cus_digital_1',
      stripeSubId: 'sub_digital_1',
    })
    assert.equal(first.created, true)
    assert.equal(first.order.email, 'buyer@example.com')

    const duplicate = await insertOrderIdempotent(db, {
      productId: 'shopanything',
      planId: 'shopanything:tier-1900',
      planCode: 'tier-1900',
      kind: 'digital',
      mode: 'payment',
      email: 'other@example.com',
      entitlements: [],
      stripeSessionId: 'cs_digital_1',
    })
    assert.equal(duplicate.created, false)
    assert.equal(duplicate.order.id, first.order.id)

    const allOrders = await listOrders(db, { productId: 'shopanything', limit: 20 })
    assert.equal(allOrders.length, 1)

    assert.equal((await getOrderBySession(db, 'cs_digital_1'))?.id, first.order.id)
    assert.equal((await getOrderByPaymentIntent(db, 'pi_digital_1'))?.id, first.order.id)
    assert.equal((await getOrderBySubId(db, 'sub_digital_1'))?.id, first.order.id)

    await updateOrderStatus(db, first.order.id, {
      status: 'partially_refunded',
      amountRefunded: 500,
    })
    const afterRefund = await getOrderBySession(db, 'cs_digital_1')
    assert.equal(afterRefund?.status, 'partially_refunded')
    assert.equal(afterRefund?.amount_refunded, 500)

    await updateOrderStatusBySubId(db, 'sub_digital_1', {
      status: 'past_due',
      currentPeriodEnd: '2027-01-01T00:00:00.000Z',
      cancelAtPeriodEnd: 1,
    })
    const afterSub = await getOrderBySubId(db, 'sub_digital_1')
    assert.equal(afterSub?.status, 'past_due')
    assert.equal(afterSub?.current_period_end, '2027-01-01T00:00:00.000Z')
    assert.equal(afterSub?.cancel_at_period_end, 1)
  })

  it('enforces deterministic event_id deduplication and lease mutex on fulfillment_deliveries', async () => {
    const db = createMockD1()
    await createProduct(db, {
      id: 'shopanything',
      name: 'ShopAnything',
      kind: 'digital',
    })
    await createPlan(db, {
      id: 'shopanything:tier-1900',
      product_id: 'shopanything',
      code: 'tier-1900',
      name: 'Digital Tier $19',
      mode: 'payment',
      stripe_price_id: 'price_tier_1900',
      entitlements: ['artbook'],
    })
    const { order } = await insertOrderIdempotent(db, {
      productId: 'shopanything',
      planId: 'shopanything:tier-1900',
      planCode: 'tier-1900',
      kind: 'digital',
      mode: 'payment',
      email: 'buyer@example.com',
      entitlements: [],
      stripeSessionId: 'cs_lease_1',
    })

    const eventId = buildFulfillmentEventId('order.fulfilled', order.id)
    assert.equal(eventId, `fulfill:${order.id}`)

    const ins1 = await insertFulfillmentDelivery(db, {
      eventId,
      orderId: order.id,
      productId: 'shopanything',
      eventType: 'order.fulfilled',
      targetUrl: 'https://shopanything.fwqaaq.com/api/billing/webhook',
      payloadJson: '{"ok":true}',
    })
    assert.equal(ins1.created, true)

    const ins2 = await insertFulfillmentDelivery(db, {
      eventId,
      orderId: order.id,
      productId: 'shopanything',
      eventType: 'order.fulfilled',
      targetUrl: 'https://shopanything.fwqaaq.com/api/billing/webhook',
      payloadJson: '{"ok":false}',
    })
    assert.equal(ins2.created, false)
    assert.equal(ins2.delivery.payload_json, '{"ok":true}')

    // Worker 1 claims lease at t=1000 for 15s (locked_until=1015)
    const claim1 = await claimFulfillmentDelivery(db, eventId, 1000, 15)
    assert.ok(claim1)
    assert.equal(claim1.attempt_count, 1)
    assert.equal(claim1.locked_until, 1015)

    // Worker 2 cannot claim while lease is active (t=1010 < 1015)
    const claim2 = await claimFulfillmentDelivery(db, eventId, 1010, 15)
    assert.equal(claim2, null)

    // Once lease expires (t=1015), another worker can reclaim
    const claim3 = await claimFulfillmentDelivery(db, eventId, 1015, 15)
    assert.ok(claim3)
    assert.equal(claim3.attempt_count, 2)

    const listed = await listFulfillmentDeliveries(db, { orderId: order.id, limit: 10 })
    assert.equal(listed.length, 1)
  })

  it('validates SSRF webhook URLs, AES-GCM secret roundtrip, HMAC signing, and Bearer verification', async () => {
    // Allowed public HTTPS URLs
    assert.equal(
      validateFulfillmentWebhookUrl('https://shopanything.fwqaaq.com/api/billing/webhook'),
      'https://shopanything.fwqaaq.com/api/billing/webhook',
    )
    assert.equal(
      validateFulfillmentWebhookUrl('https://example.com:8443/hook?v=1'),
      'https://example.com:8443/hook?v=1',
    )

    // Blocked URLs (non-HTTPS, loopback, RFC1918, link-local metadata, IPv6 local, .internal/.local)
    const blocked = [
      'http://shopanything.fwqaaq.com/api/billing/webhook',
      'https://localhost/webhook',
      'https://127.0.0.1/webhook',
      'https://127.0.1.1/webhook',
      'https://10.0.0.5/webhook',
      'https://172.16.0.1/webhook',
      'https://172.31.255.254/webhook',
      'https://192.168.1.10/webhook',
      'https://169.254.169.254/latest/meta-data',
      'https://[::1]/webhook',
      'https://[fe80::1]/webhook',
      'https://[fc00::1]/webhook',
      'https://[fd12:3456::1]/webhook',
      'https://[::ffff:127.0.0.1]/webhook',
      'https://billing.internal/webhook',
      'https://my-app.local/webhook',
      'https://user:pass@example.com/webhook',
      'not-a-url',
    ]
    for (const url of blocked) {
      assert.equal(validateFulfillmentWebhookUrl(url), null, `Expected blocked URL: ${url}`)
    }

    // AES-256-GCM encryption/decryption roundtrip
    const masterKey = 'super-strong-master-key-for-h1-test'
    const plaintext = 'whsec_test_project_secret_abcdef'
    const enc1 = await encryptProjectSecret(plaintext, masterKey)
    const enc2 = await encryptProjectSecret(plaintext, masterKey)
    assert.notEqual(enc1, enc2, 'Distinct random IVs should produce distinct ciphertexts')
    assert.equal(await decryptProjectSecret(enc1, masterKey), plaintext)
    assert.equal(await decryptProjectSecret(enc2, masterKey), plaintext)

    await assert.rejects(() => decryptProjectSecret(enc1, 'wrong-master-key'))
    const tamperedEnc = enc1.slice(0, -4) + (enc1.endsWith('AAAA') ? 'BBBB' : 'AAAA')
    await assert.rejects(() => decryptProjectSecret(tamperedEnc, masterKey))

    // HMAC-SHA256 signing & verification
    const rawBody = JSON.stringify({ eventId: 'fulfill:ord_1', event: 'order.fulfilled' })
    const nowSec = 1765900000
    const sigHeader = await signFulfillmentWebhook(plaintext, rawBody, nowSec)
    assert.match(sigHeader, /^t=1765900000,v1=[0-9a-f]{64}$/)

    assert.equal(
      await verifyFulfillmentWebhookSignature(plaintext, rawBody, sigHeader, { nowSec }),
      true,
    )
    assert.equal(
      await verifyFulfillmentWebhookSignature(plaintext, `${rawBody} `, sigHeader, { nowSec }),
      false,
    )
    assert.equal(
      await verifyFulfillmentWebhookSignature('wrong_secret', rawBody, sigHeader, { nowSec }),
      false,
    )
    assert.equal(
      await verifyFulfillmentWebhookSignature(plaintext, rawBody, sigHeader, { nowSec: nowSec + 600 }),
      false,
    )

    // Constant-time Bearer api_key verification
    assert.equal(verifyBearerSecret(`Bearer ${plaintext}`, plaintext), true)
    assert.equal(verifyBearerSecret(`bearer ${plaintext}`, plaintext), true)
    assert.equal(verifyBearerSecret('Bearer wrong', plaintext), false)
    assert.equal(verifyBearerSecret(plaintext, plaintext), false)
    assert.equal(verifyBearerSecret(undefined, plaintext), false)
  })

  it('delivers fulfillment webhook via mock fetch, signs headers, updates delivery & order status on failure and retry success', async () => {
    const db = createMockD1()
    const masterKey = 'master-key-delivery-test'
    const projectSecret = 'whsec_shopanything_secret'
    const encSecret = await encryptProjectSecret(projectSecret, masterKey)

    await createProduct(db, {
      id: 'shopanything',
      name: 'ShopAnything',
      kind: 'digital',
      send_buyer_email: 0,
      fulfillment_webhook_url: 'https://shopanything.fwqaaq.com/api/billing/webhook',
      fulfillment_secret_enc: encSecret,
    })
    await createPlan(db, {
      id: 'shopanything:tier-1900',
      product_id: 'shopanything',
      code: 'tier-1900',
      name: 'Digital Tier $19',
      mode: 'payment',
      stripe_price_id: 'price_tier_1900',
      unit_amount: 1900,
      currency: 'usd',
      entitlements: ['artbook'],
    })
    const { order } = await insertOrderIdempotent(db, {
      productId: 'shopanything',
      planId: 'shopanything:tier-1900',
      planCode: 'tier-1900',
      kind: 'digital',
      mode: 'payment',
      status: 'paid',
      fulfillmentStatus: 'pending',
      email: 'buyer@example.com',
      externalItemId: 'wlop-2026-collection',
      externalItemName: 'WLOP 2026 合集',
      quantity: 1,
      amountSubtotal: 1900,
      amountTotal: 1520,
      currency: 'usd',
      entitlements: ['artbook'],
      metadata: { category: 'artbook' },
      stripeSessionId: 'cs_deliver_1',
    })
    const product = (await getProduct(db, 'shopanything'))!

    // 1. Downstream returns 503 -> delivery marked failed, order fulfillment_status = 'failed'
    const failRes = await enqueueAndDeliverFulfillment(db, {
      product,
      order,
      eventType: 'order.fulfilled',
      planName: 'Digital Tier $19',
      masterKey,
      nowSec: 1765900000,
      fetchImpl: async () => new Response('upstream unavailable', { status: 503 }),
    })
    assert.equal(failRes.status, 'failed')
    assert.equal(failRes.httpStatus, 503)

    const failedDelivery = await getFulfillmentDelivery(db, failRes.eventId)
    assert.equal(failedDelivery?.status, 'failed')
    assert.equal(failedDelivery?.last_http_status, 503)
    assert.match(failedDelivery?.last_error ?? '', /503/)
    assert.equal(failedDelivery?.locked_until, null)
    assert.equal((await getOrderBySession(db, 'cs_deliver_1'))?.fulfillment_status, 'failed')

    // 2. Retry succeeds -> verifies headers, redirect: 'error', payload items, and status updates
    let capturedUrl = ''
    let capturedInit: RequestInit | undefined
    const okRes = await enqueueAndDeliverFulfillment(db, {
      product,
      order,
      eventType: 'order.fulfilled',
      planName: 'Digital Tier $19',
      masterKey,
      nowSec: 1765900010,
      fetchImpl: async (input, init) => {
        capturedUrl = typeof input === 'string' ? input : input.toString()
        capturedInit = init
        return new Response(JSON.stringify({ received: true }), { status: 200 })
      },
    })

    assert.equal(okRes.status, 'delivered')
    assert.equal(okRes.httpStatus, 200)
    assert.equal(capturedUrl, 'https://shopanything.fwqaaq.com/api/billing/webhook')
    assert.equal(capturedInit?.redirect, 'error')
    assert.equal(capturedInit?.method, 'POST')

    const headers = capturedInit?.headers as Record<string, string>
    assert.equal(headers['X-Stripe-V2-Event-Id'], `fulfill:${order.id}`)
    const rawBody = String(capturedInit?.body ?? '')
    assert.equal(
      await verifyFulfillmentWebhookSignature(projectSecret, rawBody, headers['X-Stripe-V2-Signature'], {
        nowSec: 1765900010,
      }),
      true,
    )

    const parsedBody = JSON.parse(rawBody) as {
      eventId: string
      event: string
      order: {
        id: string
        items: Array<{ externalItemId: string | null; planCode: string; quantity: number }>
      }
    }
    assert.equal(parsedBody.eventId, `fulfill:${order.id}`)
    assert.equal(parsedBody.event, 'order.fulfilled')
    assert.equal(parsedBody.order.id, order.id)
    assert.equal(parsedBody.order.items.length, 1)
    assert.equal(parsedBody.order.items[0]?.externalItemId, 'wlop-2026-collection')
    assert.equal(parsedBody.order.items[0]?.planCode, 'tier-1900')

    const deliveredOrder = await getOrderBySession(db, 'cs_deliver_1')
    assert.equal(deliveredOrder?.fulfillment_status, 'delivered')
    assert.ok(deliveredOrder?.fulfilled_at)

    // 3. Re-enqueuing same eventId is an idempotent no-op without calling fetch
    let called = false
    const noopRes = await enqueueAndDeliverFulfillment(db, {
      product,
      order: deliveredOrder!,
      eventType: 'order.fulfilled',
      masterKey,
      fetchImpl: async () => {
        called = true
        return new Response('ok', { status: 200 })
      },
    })
    assert.equal(noopRes.status, 'already_delivered')
    assert.equal(called, false)
  })
})

describe('Phase H2: Stripe API & Lifecycle Integration', () => {
  const adminHeaders = {
    'X-Admin-Secret': 'super-admin-secret',
    'Content-Type': 'application/json',
  }
  const h2MasterKey = 'h2-unit-test-master-key-32-bytes'

  it('creates digital product, validates webhook URL & manual license rejection, issues fulfillment secret, and enforces checkout params', async () => {
    const h = createHarness({ masterKey: h2MasterKey })

    // Reject SSRF/HTTP fulfillment_webhook_url
    const badProd = await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'bad-digital',
        name: 'Bad Digital',
        kind: 'digital',
        fulfillment_webhook_url: 'http://127.0.0.1/webhook',
      }),
    })
    assert.equal(badProd.status, 400)

    // Create valid digital product with send_buyer_email = 0
    const createProd = await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'shopanything',
        name: 'ShopAnything <Pro>',
        kind: 'digital',
        allowed_origins: 'https://shopanything.fwqaaq.com',
        send_buyer_email: 0,
        fulfillment_webhook_url: 'https://shopanything.fwqaaq.com/api/billing/webhook',
        fulfillment_redirect_url:
          'https://shopanything.fwqaaq.com/success?session_id={{session_id}}&order_id={{order_id}}&item={{external_item_id}}',
      }),
    })
    assert.equal(createProd.status, 201)

    // Generate fulfillment secret -> returns whsec_v2_* once, hides encrypted field in GET product
    const secRes = await h.req('/admin/api/products/shopanything/fulfillment-secret', {
      method: 'POST',
      headers: adminHeaders,
    })
    assert.equal(secRes.status, 200)
    const secJson = (await secRes.json()) as { ok: boolean; productId: string; secret: string }
    assert.equal(secJson.ok, true)
    assert.match(secJson.secret, /^whsec_v2_[0-9a-f]{48}$/)

    const prodGet = await h.req('/admin/api/products/shopanything', { headers: adminHeaders })
    const prodJson = (await prodGet.json()) as Record<string, unknown>
    assert.equal(prodJson.has_fulfillment_secret, true)
    assert.equal(prodJson.fulfillment_secret_enc, undefined)

    // Missing master key returns 500 MISSING_MASTER_KEY
    const hNoMaster = createHarness()
    await hNoMaster.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ id: 'no-mk', name: 'No MK', kind: 'digital' }),
    })
    const noMkRes = await hNoMaster.req('/admin/api/products/no-mk/fulfillment-secret', {
      method: 'POST',
      headers: adminHeaders,
    })
    assert.equal(noMkRes.status, 500)
    assert.equal(((await noMkRes.json()) as { code: string }).code, 'MISSING_MASTER_KEY')

    // Reject manual license issuance for digital products
    const manualLic = await h.req('/admin/api/licenses', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ productId: 'shopanything', email: 'buyer@example.com' }),
    })
    assert.equal(manualLic.status, 400)
    assert.equal(((await manualLic.json()) as { code: string }).code, 'NOT_A_LICENSE_PRODUCT')

    // Add fixed plan
    const planRes = await h.req('/admin/api/products/shopanything/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'tier-1900',
        name: 'Digital Tier $19',
        mode: 'payment',
        stripe_price_id: 'price_tier_1900',
        unit_amount: 1900,
        currency: 'usd',
        entitlements: ['artbook'],
      }),
    })
    assert.equal(planRes.status, 201)

    // Reject reserved metadata key overwrite
    const badMeta = await h.req('/v1/checkout-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: 'shopanything',
        planCode: 'tier-1900',
        metadata: { product_id: 'evil-prod' },
      }),
    })
    assert.equal(badMeta.status, 400)
    assert.equal(((await badMeta.json()) as { code: string }).code, 'RESERVED_METADATA_KEY')

    // Reject invalid quantity (0 / 10000 / float)
    for (const badQty of [0, -1, 10000, 1.5]) {
      const qtyRes = await h.req('/v1/checkout-sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: 'shopanything', planCode: 'tier-1900', quantity: badQty }),
      })
      assert.equal(qtyRes.status, 400)
    }

    // Reject disallowed successUrl origin (ShopAnything origin check)
    const badOrigin = await h.req('/v1/checkout-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: 'shopanything',
        planCode: 'tier-1900',
        successUrl: 'https://evil.example/done',
      }),
    })
    assert.equal(badOrigin.status, 400)
    assert.equal(((await badOrigin.json()) as { code: string }).code, 'INVALID_REDIRECT_URL')

    // Valid checkout with externalItemId, externalItemName, quantity, allowPromotionCodes, custom metadata, allowed successUrl
    const okCheckout = await h.req('/v1/checkout-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: 'shopanything',
        planCode: 'tier-1900',
        externalItemId: 'wlop-2026',
        externalItemName: 'WLOP 2026 Artbook',
        quantity: 2,
        allowPromotionCodes: true,
        customerEmail: 'buyer@example.com',
        clientReferenceId: 'user_42',
        successUrl: 'https://shopanything.fwqaaq.com/collection?session_id={CHECKOUT_SESSION_ID}',
        metadata: { category: 'artbook', source: 'web' },
      }),
    })
    assert.equal(okCheckout.status, 201)
    assert.equal(h.createdSessions.length, 1)
    const csParams = h.createdSessions[0]!
    assert.deepEqual(csParams.line_items, [{ price: 'price_tier_1900', quantity: 2 }])
    assert.equal(csParams.allow_promotion_codes, true)
    assert.equal(csParams.client_reference_id, 'user_42')
    assert.equal(csParams.success_url, 'https://shopanything.fwqaaq.com/collection?session_id={CHECKOUT_SESSION_ID}')
    assert.deepEqual(csParams.custom_text, { submit: { message: 'WLOP 2026 Artbook' } })
    assert.deepEqual(csParams.payment_intent_data, { description: 'WLOP 2026 Artbook' })
    const csMeta = csParams.metadata as Record<string, string>
    assert.equal(csMeta.product_id, 'shopanything')
    assert.equal(csMeta.product_kind, 'digital')
    assert.equal(csMeta.external_item_id, 'wlop-2026')
    assert.equal(csMeta.external_item_name, 'WLOP 2026 Artbook')
    assert.equal(csMeta.category, 'artbook')
    assert.equal(csMeta.source, 'web')
  })

  it('fulfills digital order with coupon discount, enforces 502 retry & 4xx permanent failure, deduplicates webhook, and sends conditional email', async () => {
    const deliveredRequests: Array<{ url: string; headers: Record<string, string>; body: string }> = []
    let downstreamBehavior: '503' | '400' | '200' = '503'

    const h = createHarness({
      masterKey: h2MasterKey,
      now: () => new Date('2026-06-01T12:00:00.000Z'),
      fetchImpl: async (input, init) => {
        const url = typeof input === 'string' ? input : input.toString()
        const headers = (init?.headers ?? {}) as Record<string, string>
        const body = String(init?.body ?? '')
        deliveredRequests.push({ url, headers, body })
        if (downstreamBehavior === '503') return new Response('down', { status: 503 })
        if (downstreamBehavior === '400') return new Response('bad payload', { status: 400 })
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      },
    })

    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'shopanything',
        name: 'ShopAnything',
        kind: 'digital',
        send_buyer_email: 0,
        fulfillment_webhook_url: 'https://shopanything.fwqaaq.com/api/billing/webhook',
        fulfillment_redirect_url: 'https://shopanything.fwqaaq.com/done?order={{order_id}}&item={{external_item_id}}',
      }),
    })
    const secJson = (await (
      await h.req('/admin/api/products/shopanything/fulfillment-secret', { method: 'POST', headers: adminHeaders })
    ).json()) as { secret: string }
    const apiKeyJson = (await (
      await h.req('/admin/api/products/shopanything/api-key', { method: 'POST', headers: adminHeaders })
    ).json()) as { apiKey: string }
    await h.req('/admin/api/products/shopanything/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'tier-1900',
        name: 'Digital Tier $19',
        mode: 'payment',
        stripe_price_id: 'price_tier_1900',
        unit_amount: 1900,
        currency: 'usd',
        entitlements: ['artbook'],
      }),
    })

    // Discounted digital session: 2 x $19 = $38 subtotal, $30.40 total after 20% coupon
    const paidSession = {
      id: 'cs_dig_1',
      mode: 'payment',
      payment_status: 'paid',
      customer_details: { email: 'Buyer@Example.com' },
      customer: 'cus_dig_1',
      payment_intent: 'pi_dig_1',
      client_reference_id: 'uid_99',
      amount_subtotal: 3800,
      amount_total: 3040,
      currency: 'usd',
      line_items: {
        data: [{ price: { id: 'price_tier_1900', currency: 'usd' }, quantity: 2, amount_subtotal: 3800 }],
      },
      metadata: {
        product_id: 'shopanything',
        plan_id: 'shopanything:tier-1900',
        plan_code: 'tier-1900',
        plan_name: 'Digital Tier $19',
        external_item_id: 'wlop-2026',
        external_item_name: 'WLOP <2026> Artbook',
        category: 'artbook',
      },
    }
    h.checkoutSessions.set('cs_dig_1', paidSession)

    // 1. Downstream returns 503 -> webhook returns 502 so Stripe retries; order is persisted, no email (send_buyer_email=0)
    h.setNextEvent({
      id: 'evt_dig_1',
      type: 'checkout.session.completed',
      data: { object: paidSession },
    })
    const wh502 = await h.req('/webhook', {
      method: 'POST',
      headers: { 'stripe-signature': 'valid_sig' },
      body: '{}',
    })
    assert.equal(wh502.status, 502)
    assert.equal(deliveredRequests.length, 1)
    assert.equal(h.sentEmails.length, 0)

    const ordersRes1 = await h.req('/admin/api/orders?productId=shopanything', { headers: adminHeaders })
    const ordersJson1 = (await ordersRes1.json()) as {
      orders: Array<{
        id: string
        kind: string
        amount_subtotal: number
        amount_total: number
        quantity: number
        fulfillment_status: string
        license_key: string | null
      }>
    }
    assert.equal(ordersJson1.orders.length, 1)
    const order1 = ordersJson1.orders[0]!
    assert.equal(order1.kind, 'digital')
    assert.equal(order1.amount_subtotal, 3800)
    assert.equal(order1.amount_total, 3040)
    assert.equal(order1.quantity, 2)
    assert.equal(order1.fulfillment_status, 'failed')
    assert.equal(order1.license_key, null)

    // Verify no license key was generated in DB
    const licsRes = await h.req('/admin/api/licenses?productId=shopanything', { headers: adminHeaders })
    assert.equal(((await licsRes.json()) as { licenses: unknown[] }).licenses.length, 0)

    // 2. Downstream recovers -> replay same evt_dig_1 succeeds 200, no duplicate order, valid HMAC signature
    downstreamBehavior = '200'
    const wh200 = await h.req('/webhook', {
      method: 'POST',
      headers: { 'stripe-signature': 'valid_sig' },
      body: '{}',
    })
    assert.equal(wh200.status, 200)
    assert.equal(deliveredRequests.length, 2)

    const delivery2 = deliveredRequests[1]!
    const nowSec = Math.floor(new Date('2026-06-01T12:00:00.000Z').getTime() / 1000)
    assert.equal(
      await verifyFulfillmentWebhookSignature(
        secJson.secret,
        delivery2.body,
        delivery2.headers['X-Stripe-V2-Signature'],
        { nowSec },
      ),
      true,
    )
    const whPayload = JSON.parse(delivery2.body) as {
      event: string
      order: {
        id: string
        amountSubtotal: number
        amountTotal: number
        quantity: number
        items: Array<{ externalItemId: string; planCode: string; quantity: number }>
      }
    }
    assert.equal(whPayload.event, 'order.fulfilled')
    assert.equal(whPayload.order.id, order1.id)
    assert.equal(whPayload.order.amountSubtotal, 3800)
    assert.equal(whPayload.order.amountTotal, 3040)
    assert.equal(whPayload.order.quantity, 2)
    assert.equal(whPayload.order.items[0]?.externalItemId, 'wlop-2026')

    // 3. Replaying evt_dig_1 after 200 does NOT re-call fetch or duplicate orders
    const whDup = await h.req('/webhook', {
      method: 'POST',
      headers: { 'stripe-signature': 'valid_sig' },
      body: '{}',
    })
    assert.equal(whDup.status, 200)
    assert.equal(((await whDup.json()) as { duplicate?: boolean }).duplicate, true)
    assert.equal(deliveredRequests.length, 2)

    // 4. Status endpoint requires Bearer api_key (or st token) and returns digital payload without license key
    const unauthStatusRes = await h.req('/v1/checkout-sessions/cs_dig_1/status')
    assert.equal(unauthStatusRes.status, 401)
    const statusRes = await h.req('/v1/checkout-sessions/cs_dig_1/status', {
      headers: { Authorization: `Bearer ${apiKeyJson.apiKey}` },
    })
    assert.equal(statusRes.status, 200)
    const statusJson = (await statusRes.json()) as Record<string, unknown>
    assert.equal(statusJson.status, 'ready')
    assert.equal(statusJson.kind, 'digital')
    assert.equal(statusJson.orderId, order1.id)
    assert.equal(statusJson.fulfillmentStatus, 'delivered')
    assert.equal(statusJson.licenseKey, undefined)
    assert.match(String(statusJson.redirectUrl), new RegExp(`order=${order1.id}&item=wlop-2026`))

    // 5. Downstream 4xx returns 200 (permanent failure) and marks failed, and send_buyer_email=1 sends keyless order email
    await h.req('/admin/api/products/shopanything', {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ send_buyer_email: 1 }),
    })
    downstreamBehavior = '400'
    const paidSession2 = {
      ...paidSession,
      id: 'cs_dig_2',
      payment_intent: 'pi_dig_2',
      amount_subtotal: 1900,
      amount_total: 1900,
      line_items: {
        data: [{ price: { id: 'price_tier_1900', currency: 'usd' }, quantity: 1, amount_subtotal: 1900 }],
      },
    }
    h.checkoutSessions.set('cs_dig_2', paidSession2)
    h.setNextEvent({
      id: 'evt_dig_2',
      type: 'checkout.session.completed',
      data: { object: paidSession2 },
    })
    const wh4xx = await h.req('/webhook', {
      method: 'POST',
      headers: { 'stripe-signature': 'valid_sig' },
      body: '{}',
    })
    assert.equal(wh4xx.status, 200)
    assert.equal(h.sentEmails.length, 1)
    assert.match(h.sentEmails[0]!.subject, /Order Confirmed/)
    assert.ok(h.sentEmails[0]!.html.includes('WLOP &lt;2026&gt; Artbook'))
    assert.ok(h.sentEmails[0]!.html.includes('No license key is required'))
    assert.ok(!h.sentEmails[0]!.html.includes('Your license key'))

    // Admin orders filter & manual retry
    const failedOrders = (await (
      await h.req('/admin/api/orders?productId=shopanything&fulfillmentStatus=failed', { headers: adminHeaders })
    ).json()) as { orders: Array<{ id: string; deliveries: Array<{ event_id: string }> }> }
    assert.equal(failedOrders.orders.length, 1)
    const failedEventId = failedOrders.orders[0]!.deliveries[0]!.event_id

    downstreamBehavior = '200'
    const retryRes = await h.req(`/admin/api/fulfillments/${encodeURIComponent(failedEventId)}/retry`, {
      method: 'POST',
      headers: adminHeaders,
    })
    assert.equal(retryRes.status, 200)
    const retryJson = (await retryRes.json()) as { ok: boolean; result: { status: string } }
    assert.equal(retryJson.ok, true)
    assert.equal(retryJson.result.status, 'delivered')
  })

  it('handles partial refund, full refund, dispute, and subscription lifecycle events on digital orders', async () => {
    const deliveredEvents: Array<{ eventId: string; event: string; order: Record<string, unknown> }> = []
    const h = createHarness({
      masterKey: h2MasterKey,
      now: () => new Date('2026-06-01T12:00:00.000Z'),
      fetchImpl: async (_input, init) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          eventId: string
          event: string
          order: Record<string, unknown>
        }
        deliveredEvents.push(body)
        return new Response('ok', { status: 200 })
      },
    })

    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'shopanything',
        name: 'ShopAnything',
        kind: 'digital',
        send_buyer_email: 0,
        fulfillment_webhook_url: 'https://shopanything.fwqaaq.com/api/billing/webhook',
      }),
    })
    await h.req('/admin/api/products/shopanything/fulfillment-secret', { method: 'POST', headers: adminHeaders })
    await h.req('/admin/api/products/shopanything/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'pro-monthly',
        name: 'Pro Monthly',
        mode: 'subscription',
        stripe_price_id: 'price_sub_pro',
        unit_amount: 1000,
        currency: 'usd',
        billing_interval: 'month',
        entitlements: ['pro'],
      }),
    })
    await h.req('/admin/api/products/shopanything/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'ultra-monthly',
        name: 'Ultra Monthly',
        mode: 'subscription',
        stripe_price_id: 'price_sub_ultra',
        unit_amount: 2000,
        currency: 'usd',
        billing_interval: 'month',
        entitlements: ['pro', 'ultra'],
      }),
    })

    // 1. Subscription checkout -> order.fulfilled
    const futureUnix = Math.floor(Date.now() / 1000) + 30 * 86400
    h.subscriptions.set('sub_dig_1', {
      id: 'sub_dig_1',
      status: 'active',
      cancel_at_period_end: false,
      items: { data: [{ current_period_end: futureUnix, price: { id: 'price_sub_pro' } }] },
    })
    const subSession = {
      id: 'cs_sub_dig_1',
      mode: 'subscription',
      payment_status: 'paid',
      customer_details: { email: 'sub@example.com' },
      customer: 'cus_sub_1',
      subscription: 'sub_dig_1',
      payment_intent: 'pi_sub_1',
      amount_subtotal: 1000,
      amount_total: 1000,
      currency: 'usd',
      line_items: {
        data: [{ price: { id: 'price_sub_pro', currency: 'usd' }, quantity: 1, amount_subtotal: 1000 }],
      },
      metadata: {
        product_id: 'shopanything',
        plan_id: 'shopanything:pro-monthly',
        plan_code: 'pro-monthly',
        plan_name: 'Pro Monthly',
      },
    }
    h.checkoutSessions.set('cs_sub_dig_1', subSession)
    h.setNextEvent({ id: 'evt_sub_cs', type: 'checkout.session.completed', data: { object: subSession } })
    assert.equal(
      (await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })).status,
      200,
    )
    assert.equal(deliveredEvents.at(-1)?.event, 'order.fulfilled')

    // 2. Initial subscription_create invoice must NOT emit order.fulfilled or subscription.renewed
    h.setNextEvent({
      id: 'evt_inv_init',
      type: 'invoice.payment_succeeded',
      data: {
        object: {
          id: 'in_init_1',
          billing_reason: 'subscription_create',
          parent: { subscription_details: { subscription: 'sub_dig_1' } },
        },
      },
    })
    assert.equal(
      (await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })).status,
      200,
    )
    assert.equal(deliveredEvents.length, 1)

    // 3. Payment failed -> past_due + subscription.past_due
    h.setNextEvent({
      id: 'evt_inv_fail',
      type: 'invoice.payment_failed',
      data: {
        object: {
          id: 'in_fail_1',
          parent: { subscription_details: { subscription: 'sub_dig_1' } },
        },
      },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })
    assert.equal(deliveredEvents.at(-1)?.event, 'subscription.past_due')
    assert.equal(deliveredEvents.at(-1)?.order.status, 'past_due')

    // 4. Renewal invoice.payment_succeeded -> back to paid + subscription.renewed
    h.subscriptions.set('sub_dig_1', {
      id: 'sub_dig_1',
      status: 'active',
      cancel_at_period_end: false,
      items: { data: [{ current_period_end: futureUnix + 30 * 86400, price: { id: 'price_sub_pro' } }] },
    })
    h.setNextEvent({
      id: 'evt_inv_renew',
      type: 'invoice.payment_succeeded',
      data: {
        object: {
          id: 'in_renew_1',
          billing_reason: 'subscription_cycle',
          parent: { subscription_details: { subscription: 'sub_dig_1' } },
        },
      },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })
    assert.equal(deliveredEvents.at(-1)?.event, 'subscription.renewed')
    assert.equal(deliveredEvents.at(-1)?.order.status, 'paid')

    // 5. customer.subscription.updated -> syncs planCode/entitlements/cancelAtPeriodEnd + subscription.updated
    h.setNextEvent({
      id: 'evt_sub_upd',
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: 'sub_dig_1',
          status: 'active',
          cancel_at_period_end: true,
          items: { data: [{ current_period_end: futureUnix + 60 * 86400, price: { id: 'price_sub_ultra' } }] },
        },
      },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })
    assert.equal(deliveredEvents.at(-1)?.event, 'subscription.updated')
    assert.equal(deliveredEvents.at(-1)?.order.planCode, 'ultra-monthly')
    assert.equal(deliveredEvents.at(-1)?.order.cancelAtPeriodEnd, true)
    assert.deepEqual(deliveredEvents.at(-1)?.order.entitlements, ['pro', 'ultra'])

    // 6. Subscription deleted -> status expired + subscription.expired
    h.setNextEvent({
      id: 'evt_sub_del',
      type: 'customer.subscription.deleted',
      data: { object: { id: 'sub_dig_1' } },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })
    assert.equal(deliveredEvents.at(-1)?.event, 'subscription.expired')
    assert.equal(deliveredEvents.at(-1)?.order.status, 'expired')

    // Filter orders by status=expired
    const expiredOrders = (await (
      await h.req('/admin/api/orders?productId=shopanything&status=expired', { headers: adminHeaders })
    ).json()) as { orders: Array<{ id: string; status: string }> }
    assert.equal(expiredOrders.orders.length, 1)
    assert.equal(expiredOrders.orders[0]?.status, 'expired')

    // Create a paid one-time order for partial & full refund
    await h.req('/admin/api/products/shopanything/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'pack-one',
        name: 'Pack One',
        mode: 'payment',
        stripe_price_id: 'price_pack_one',
        unit_amount: 1000,
        currency: 'usd',
      }),
    })
    h.setNextEvent({
      id: 'evt_ref_cs',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_ref_1',
          mode: 'payment',
          payment_status: 'paid',
          customer_details: { email: 'refund@example.com' },
          customer: 'cus_ref_1',
          payment_intent: 'pi_ref_1',
          amount_subtotal: 1000,
          amount_total: 1000,
          currency: 'usd',
          line_items: {
            data: [{ price: { id: 'price_pack_one', currency: 'usd' }, quantity: 1, amount_subtotal: 1000 }],
          },
          metadata: { product_id: 'shopanything', plan_id: 'shopanything:pack-one', plan_code: 'pack-one' },
        },
      },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })

    // 7. Partial refund -> status partially_refunded + order.partially_refunded (NOT order.refunded)
    h.setNextEvent({
      id: 'evt_part_ref',
      type: 'charge.refunded',
      data: { object: { refunded: false, amount: 1000, amount_refunded: 400, payment_intent: 'pi_ref_1' } },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })
    assert.equal(deliveredEvents.at(-1)?.event, 'order.partially_refunded')
    assert.equal(deliveredEvents.at(-1)?.order.status, 'partially_refunded')
    assert.equal(deliveredEvents.at(-1)?.order.amountRefunded, 400)

    // 8. Full refund -> status refunded + order.refunded
    h.setNextEvent({
      id: 'evt_full_ref',
      type: 'charge.refunded',
      data: { object: { refunded: true, amount: 1000, amount_refunded: 1000, payment_intent: 'pi_ref_1' } },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })
    assert.equal(deliveredEvents.at(-1)?.event, 'order.refunded')
    assert.equal(deliveredEvents.at(-1)?.order.status, 'refunded')
    assert.equal(deliveredEvents.at(-1)?.order.amountRefunded, 1000)

    // 9. Dispute on another paid order -> status disputed + order.disputed
    h.setNextEvent({
      id: 'evt_disp_cs',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_disp_1',
          mode: 'payment',
          payment_status: 'paid',
          customer_details: { email: 'dispute@example.com' },
          customer: 'cus_disp_1',
          payment_intent: 'pi_disp_1',
          amount_subtotal: 1000,
          amount_total: 1000,
          currency: 'usd',
          line_items: {
            data: [{ price: { id: 'price_pack_one', currency: 'usd' }, quantity: 1, amount_subtotal: 1000 }],
          },
          metadata: { product_id: 'shopanything', plan_id: 'shopanything:pack-one', plan_code: 'pack-one' },
        },
      },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })
    h.setNextEvent({
      id: 'evt_disp',
      type: 'charge.dispute.created',
      data: { object: { payment_intent: 'pi_disp_1' } },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })
    assert.equal(deliveredEvents.at(-1)?.event, 'order.disputed')
    assert.equal(deliveredEvents.at(-1)?.order.status, 'disputed')
  })

  it('authenticates Pull GET /v1/orders/by-session/:sessionId, isolates products, and falls back to Stripe session retrieve', async () => {
    const webhookHits: string[] = []
    const h = createHarness({
      masterKey: h2MasterKey,
      now: () => new Date('2026-06-01T12:00:00.000Z'),
      fetchImpl: async (input) => {
        webhookHits.push(typeof input === 'string' ? input : input.toString())
        return new Response('ok', { status: 200 })
      },
    })

    // Create two digital products with separate api keys
    for (const pid of ['prod-a', 'prod-b']) {
      await h.req('/admin/api/products', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          id: pid,
          name: `Product ${pid}`,
          kind: 'digital',
          send_buyer_email: 0,
          fulfillment_webhook_url: `https://${pid}.example.com/webhook`,
        }),
      })
      await h.req(`/admin/api/products/${pid}/plans`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          code: 'base',
          name: 'Base Plan',
          mode: 'payment',
          stripe_price_id: `price_${pid}`,
          unit_amount: 1500,
          currency: 'usd',
          entitlements: ['download'],
        }),
      })
    }

    // Fulfillment secrets sign the Push webhook; api keys authenticate Pull
    for (const pid of ['prod-a', 'prod-b']) {
      await h.req(`/admin/api/products/${pid}/fulfillment-secret`, { method: 'POST', headers: adminHeaders })
    }
    const keyA = (
      (await (
        await h.req('/admin/api/products/prod-a/api-key', { method: 'POST', headers: adminHeaders })
      ).json()) as { apiKey: string }
    ).apiKey
    const keyB = (
      (await (
        await h.req('/admin/api/products/prod-b/api-key', { method: 'POST', headers: adminHeaders })
      ).json()) as { apiKey: string }
    ).apiKey

    h.checkoutSessions.set('cs_pull_a', {
      id: 'cs_pull_a',
      mode: 'payment',
      payment_status: 'paid',
      customer_details: { email: 'pull@example.com' },
      payment_intent: 'pi_pull_a',
      amount_subtotal: 1500,
      amount_total: 1500,
      currency: 'usd',
      line_items: {
        data: [{ price: { id: 'price_prod-a', currency: 'usd' }, quantity: 1, amount_subtotal: 1500 }],
      },
      metadata: {
        product_id: 'prod-a',
        plan_id: 'prod-a:base',
        plan_code: 'base',
        plan_name: 'Base Plan',
        external_item_id: 'item-a-1',
      },
    })

    // Missing or wrong Bearer token -> 401
    assert.equal((await h.req('/v1/orders/by-session/cs_pull_a')).status, 401)
    assert.equal(
      (await h.req('/v1/orders/by-session/cs_pull_a', { headers: { Authorization: 'Bearer wrong_secret' } })).status,
      401,
    )

    // Cross-product isolation: prod-b api key cannot pull prod-a session -> 404
    const crossPull = await h.req('/v1/orders/by-session/cs_pull_a', {
      headers: { Authorization: `Bearer ${keyB}` },
    })
    assert.equal(crossPull.status, 404)

    // Valid prod-a api key pulls cs_pull_a when not yet in DB -> syncs from Stripe, fulfills, and returns order
    const okPull = await h.req('/v1/orders/by-session/cs_pull_a', {
      headers: { Authorization: `Bearer ${keyA}` },
    })
    assert.equal(okPull.status, 200)
    const pullJson = (await okPull.json()) as {
      order: {
        id: string
        sessionId: string
        productId: string
        externalItemId: string
        items: Array<{ externalItemId: string; planCode: string; quantity: number }>
      }
    }
    assert.ok(pullJson.order.id.startsWith('ord_'))
    assert.equal(pullJson.order.sessionId, 'cs_pull_a')
    assert.equal(pullJson.order.productId, 'prod-a')
    assert.equal(pullJson.order.externalItemId, 'item-a-1')
    assert.equal(pullJson.order.items[0]?.planCode, 'base')
    assert.equal(webhookHits.length, 1)

    // Second Pull hits DB directly without re-pushing webhook
    const okPull2 = await h.req('/v1/orders/by-session/cs_pull_a', {
      headers: { Authorization: `Bearer ${keyA}` },
    })
    assert.equal(okPull2.status, 200)
    assert.equal(webhookHits.length, 1)

    // Cross-product check after DB insertion still returns 404
    const crossPullAfter = await h.req('/v1/orders/by-session/cs_pull_a', {
      headers: { Authorization: `Bearer ${keyB}` },
    })
    assert.equal(crossPullAfter.status, 404)
  })

  it('renders keyless digital landing, success, resend-key, and subscription portal pages safely', async () => {
    const h = createHarness({ masterKey: h2MasterKey })

    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'dig-shop',
        name: 'Digital <Store>',
        kind: 'digital',
        send_buyer_email: 0,
        fulfillment_redirect_url:
          'https://shopanything.fwqaaq.com/done?sid={{session_id}}&oid={{order_id}}&item={{external_item_id}}',
      }),
    })
    await h.req('/admin/api/products/dig-shop/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'one-time',
        name: 'One-time Item',
        mode: 'payment',
        stripe_price_id: 'price_dig_one',
        unit_amount: 1200,
        currency: 'usd',
      }),
    })

    // Landing page for one-time digital product: no device limits, no Resend Key, no Manage Billing
    const landingOneTime = await (await h.req('/p/dig-shop')).text()
    assert.ok(landingOneTime.includes('Digital &lt;Store&gt;'))
    assert.ok(!landingOneTime.includes('Resend Key'))
    assert.ok(!landingOneTime.includes('Manage Billing'))
    assert.ok(!landingOneTime.includes('Up to '))
    assert.ok(!landingOneTime.includes('devices'))

    // Resend-key page for digital gives accurate guidance
    const resendHtml = await (await h.req('/p/dig-shop/resend-key')).text()
    assert.ok(resendHtml.includes('do not use license keys'))

    // Portal GET for one-time digital shows no-portal page
    const portalOneTime = await (await h.req('/p/dig-shop/portal')).text()
    assert.ok(portalOneTime.includes('only offers one-time digital purchases'))

    // Add subscription plan -> landing now shows Manage Billing, portal renders email + orderId form
    await h.req('/admin/api/products/dig-shop/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'vip-sub',
        name: 'VIP Monthly',
        mode: 'subscription',
        stripe_price_id: 'price_dig_sub',
        unit_amount: 900,
        currency: 'usd',
        billing_interval: 'month',
      }),
    })
    const landingWithSub = await (await h.req('/p/dig-shop')).text()
    assert.ok(landingWithSub.includes('Manage Billing'))
    assert.ok(!landingWithSub.includes('Resend Key'))

    const portalFormHtml = await (await h.req('/p/dig-shop/portal')).text()
    assert.ok(portalFormHtml.includes('name="orderId"'))
    assert.ok(portalFormHtml.includes('name="email"'))

    // Digital success fallback page renders order details + escaped redirect button
    h.checkoutSessions.set('cs_dig_page', {
      id: 'cs_dig_page',
      mode: 'subscription',
      payment_status: 'paid',
      customer_details: { email: 'pagebuyer@example.com' },
      customer: 'cus_page_1',
      subscription: 'sub_page_1',
      amount_subtotal: 900,
      amount_total: 900,
      currency: 'usd',
      line_items: {
        data: [{ price: { id: 'price_dig_sub', currency: 'usd' }, quantity: 1, amount_subtotal: 900 }],
      },
      metadata: {
        product_id: 'dig-shop',
        plan_id: 'dig-shop:vip-sub',
        plan_code: 'vip-sub',
        plan_name: 'VIP Monthly',
        external_item_id: 'pack-77',
        external_item_name: 'VIP <Pack>',
      },
    })
    h.subscriptions.set('sub_page_1', {
      id: 'sub_page_1',
      status: 'active',
      cancel_at_period_end: false,
      items: { data: [{ current_period_end: Math.floor(Date.now() / 1000) + 86400 }] },
    })

    const successRes = await h.req('/p/dig-shop/success?session_id=cs_dig_page')
    assert.equal(successRes.status, 200)
    const successHtml = await successRes.text()
    assert.ok(successHtml.includes('Order Confirmed'))
    assert.ok(successHtml.includes('No license key is required'))
    assert.ok(successHtml.includes('VIP &lt;Pack&gt;'))
    assert.ok(successHtml.includes('https://shopanything.fwqaaq.com/done?sid=cs_dig_page&amp;oid=ord_'))
    assert.ok(successHtml.includes('&amp;item=pack-77'))
    assert.ok(successHtml.includes('Manage subscription'))

    // Extract orderId from successHtml and verify POST /p/dig-shop/portal redirects to billing portal
    const orderMatch = successHtml.match(/ord_[0-9a-f]+/)
    assert.ok(orderMatch, 'expected orderId in successHtml')
    const portalSubmit = await h.req('/p/dig-shop/portal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ email: 'pagebuyer@example.com', orderId: orderMatch![0] }).toString(),
    })
    assert.equal(portalSubmit.status, 303)
    assert.match(portalSubmit.headers.get('location') ?? '', /^https:\/\/billing\.stripe\.test\/session\//)
  })
})

describe('Phase H3: Admin Console UI & Fulfillments List', () => {
  const h3MasterKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'

  it('lists and filters fulfillment deliveries via GET /admin/api/fulfillments with admin auth', async () => {
    let downstreamStatus = 503
    const h = createHarness({
      masterKey: h3MasterKey,
      fetchImpl: async () => new Response(downstreamStatus === 200 ? 'ok' : 'down', { status: downstreamStatus }),
    })
    const adminHeaders = { 'X-Admin-Secret': 'super-admin-secret', 'Content-Type': 'application/json' }

    // Unauthenticated request -> 403
    const unauth = await h.req('/admin/api/fulfillments')
    assert.equal(unauth.status, 403)

    // Invalid status filter -> 400
    const badFilter = await h.req('/admin/api/fulfillments?status=unknown', { headers: adminHeaders })
    assert.equal(badFilter.status, 400)

    // Create two digital products and generate fulfillment deliveries (1 failed, 1 delivered)
    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'dig-alpha',
        name: 'Digital Alpha',
        kind: 'digital',
        fulfillment_webhook_url: 'https://shopanything.fwqaaq.com/api/billing/webhook',
      }),
    })
    await h.req('/admin/api/products/dig-alpha/fulfillment-secret', { method: 'POST', headers: adminHeaders })
    await h.req('/admin/api/products/dig-alpha/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'digital-once',
        name: 'Once',
        mode: 'payment',
        stripe_price_id: 'price_dig_alpha',
        unit_amount: 1000,
        currency: 'usd',
      }),
    })
    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'dig-beta',
        name: 'Digital Beta',
        kind: 'digital',
        fulfillment_webhook_url: 'https://shopanything.fwqaaq.com/api/billing/webhook',
      }),
    })
    await h.req('/admin/api/products/dig-beta/fulfillment-secret', { method: 'POST', headers: adminHeaders })
    await h.req('/admin/api/products/dig-beta/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'digital-once',
        name: 'Once',
        mode: 'payment',
        stripe_price_id: 'price_dig_beta',
        unit_amount: 2000,
        currency: 'usd',
      }),
    })

    // Trigger failed delivery for dig-alpha (503 mock)
    h.checkoutSessions.set('cs_ful_a', {
      id: 'cs_ful_a',
      mode: 'payment',
      payment_status: 'paid',
      customer_details: { email: 'a@example.com' },
      payment_intent: 'pi_ful_a',
      amount_subtotal: 1000,
      amount_total: 1000,
      currency: 'usd',
      line_items: {
        data: [{ price: { id: 'price_dig_alpha', currency: 'usd' }, quantity: 1, amount_subtotal: 1000 }],
      },
      metadata: { product_id: 'dig-alpha', plan_code: 'digital-once', plan_name: 'Once', external_item_id: 'item-a' },
    })
    h.setNextEvent({ id: 'evt_ful_a', type: 'checkout.session.completed', data: { object: h.checkoutSessions.get('cs_ful_a') } })
    const whA = await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })
    assert.equal(whA.status, 502)

    // Switch mock to 200 and trigger delivered delivery for dig-beta
    downstreamStatus = 200
    h.checkoutSessions.set('cs_ful_b', {
      id: 'cs_ful_b',
      mode: 'payment',
      payment_status: 'paid',
      customer_details: { email: 'b@example.com' },
      payment_intent: 'pi_ful_b',
      amount_subtotal: 2000,
      amount_total: 2000,
      currency: 'usd',
      line_items: {
        data: [{ price: { id: 'price_dig_beta', currency: 'usd' }, quantity: 1, amount_subtotal: 2000 }],
      },
      metadata: { product_id: 'dig-beta', plan_code: 'digital-once', plan_name: 'Once', external_item_id: 'item-b' },
    })
    h.setNextEvent({ id: 'evt_ful_b', type: 'checkout.session.completed', data: { object: h.checkoutSessions.get('cs_ful_b') } })
    const whB = await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })
    assert.equal(whB.status, 200)

    // List all deliveries
    const allRes = await h.req('/admin/api/fulfillments', { headers: adminHeaders })
    assert.equal(allRes.status, 200)
    const allJson = (await allRes.json()) as {
      deliveries: Array<{ event_id: string; order_id: string; product_id: string; status: string; target_url: string; attempt_count: number }>
      count: number
    }
    assert.equal(allJson.count, 2)
    assert.equal(allJson.deliveries.length, 2)

    // Filter by status=failed
    const failedRes = await h.req('/admin/api/fulfillments?status=failed', { headers: adminHeaders })
    assert.equal(failedRes.status, 200)
    const failedJson = (await failedRes.json()) as typeof allJson
    assert.equal(failedJson.count, 1)
    assert.equal(failedJson.deliveries[0].product_id, 'dig-alpha')
    assert.equal(failedJson.deliveries[0].status, 'failed')
    assert.equal(failedJson.deliveries[0].target_url, 'https://shopanything.fwqaaq.com/api/billing/webhook')
    assert.ok(failedJson.deliveries[0].attempt_count >= 1)

    // Filter by productId & orderId
    const orderIdBeta = allJson.deliveries.find((d) => d.product_id === 'dig-beta')!.order_id
    const byOrderRes = await h.req(
      `/admin/api/fulfillments?productId=dig-beta&orderId=${encodeURIComponent(orderIdBeta)}&limit=1`,
      { headers: adminHeaders },
    )
    assert.equal(byOrderRes.status, 200)
    const byOrderJson = (await byOrderRes.json()) as typeof allJson
    assert.equal(byOrderJson.count, 1)
    assert.equal(byOrderJson.deliveries[0].status, 'delivered')
    assert.equal(byOrderJson.deliveries[0].order_id, orderIdBeta)
  })

  it('enforces dual-layer API-only checkout visibility (public_checkout & is_public) while preserving ShopAnything public flow', async () => {
    const h = createHarness({ masterKey: h3MasterKey })
    const adminHeaders = { 'X-Admin-Secret': 'super-admin-secret', 'Content-Type': 'application/json' }

    // 1. Guard: cannot create or switch product to public_checkout=0 without api_key
    const guardCreate = await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'singbox-wallet',
        name: 'Orbit Panel Wallet',
        kind: 'digital',
        public_checkout: 0,
      }),
    })
    assert.equal(guardCreate.status, 400)
    const guardCreateJson = (await guardCreate.json()) as { code: string }
    assert.equal(guardCreateJson.code, 'API_KEY_REQUIRED')

    // Create singbox-wallet (public_checkout=1 initially), then generate secrets, then switch to public_checkout=0
    const createWallet = await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'singbox-wallet',
        name: 'Orbit Panel Wallet',
        kind: 'digital',
        allowed_origins: 'https://panel.fwqaaq.com',
        fulfillment_webhook_url: 'https://panel.fwqaaq.com/api/webhooks/stripe-v2',
      }),
    })
    assert.equal(createWallet.status, 201)

    const guardPatch = await h.req('/admin/api/products/singbox-wallet', {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ public_checkout: 0 }),
    })
    assert.equal(guardPatch.status, 400)
    assert.equal(((await guardPatch.json()) as { code: string }).code, 'API_KEY_REQUIRED')

    const secRes = await h.req('/admin/api/products/singbox-wallet/fulfillment-secret', {
      method: 'POST',
      headers: adminHeaders,
    })
    assert.equal(secRes.status, 200)
    const { secret: walletSecret } = (await secRes.json()) as { secret: string }
    assert.ok(walletSecret.startsWith('whsec_v2_'))
    const walletKeyRes = await h.req('/admin/api/products/singbox-wallet/api-key', {
      method: 'POST',
      headers: adminHeaders,
    })
    assert.equal(walletKeyRes.status, 200)
    const { apiKey: walletApiKey } = (await walletKeyRes.json()) as { apiKey: string }

    const hideWallet = await h.req('/admin/api/products/singbox-wallet', {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ public_checkout: 0 }),
    })
    assert.equal(hideWallet.status, 200)

    // Create 5 wallet plans with is_public=0 (topup-500/1000/2000/5000 + topup-unit-10)
    const walletPlans = [
      { code: 'topup-unit-10', name: 'Wallet Top-up Unit ($0.10)', amount: 0.1, sort_order: 5 },
      { code: 'topup-500', name: 'Wallet Top-up $5', amount: 5, sort_order: 10 },
      { code: 'topup-1000', name: 'Wallet Top-up $10', amount: 10, sort_order: 20 },
      { code: 'topup-2000', name: 'Wallet Top-up $20', amount: 20, sort_order: 30 },
      { code: 'topup-5000', name: 'Wallet Top-up $50', amount: 50, sort_order: 40 },
    ]
    for (const wp of walletPlans) {
      const pr = await h.req('/admin/api/products/singbox-wallet/plans', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ ...wp, mode: 'payment', currency: 'usd', is_public: 0 }),
      })
      assert.equal(pr.status, 201)
      const prJson = (await pr.json()) as { is_public: number }
      assert.equal(prJson.is_public, 0)
    }

    // Create ShopAnything (public_checkout=1) and another product dig-other (with its own secret) + partial-hidden product
    const createShop = await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'shopanything',
        name: 'ShopAnything',
        kind: 'digital',
        allowed_origins: 'https://shopanything.fwqaaq.com',
        fulfillment_webhook_url: 'https://shopanything.fwqaaq.com/api/billing/webhook',
      }),
    })
    assert.equal(createShop.status, 201)
    assert.equal(
      (await h.req('/admin/api/products/shopanything/plans', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ code: 'digital-once', name: 'Pro Access', mode: 'payment', amount: 9.9, currency: 'usd' }),
      })).status,
      201,
    )

    assert.equal(
      (await h.req('/admin/api/products', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ id: 'dig-other', name: 'Other Product', kind: 'digital' }),
      })).status,
      201,
    )
    const otherSecRes = await h.req('/admin/api/products/dig-other/api-key', {
      method: 'POST',
      headers: adminHeaders,
    })
    const { apiKey: otherSecret } = (await otherSecRes.json()) as { apiKey: string }

    // Partial visibility product: public_checkout=1, one public plan, one internal-tier (is_public=0)
    assert.equal(
      (await h.req('/admin/api/products', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ id: 'mixed-prod', name: 'Mixed Product', kind: 'digital' }),
      })).status,
      201,
    )
    const mixedSecRes = await h.req('/admin/api/products/mixed-prod/api-key', {
      method: 'POST',
      headers: adminHeaders,
    })
    const { apiKey: mixedSecret } = (await mixedSecRes.json()) as { apiKey: string }
    assert.equal(
      (await h.req('/admin/api/products/mixed-prod/plans', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ code: 'public-tier', name: 'Public Tier', mode: 'payment', amount: 12, currency: 'usd', sort_order: 10 }),
      })).status,
      201,
    )
    assert.equal(
      (await h.req('/admin/api/products/mixed-prod/plans', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ code: 'internal-tier', name: 'Internal Tier', mode: 'payment', amount: 5, currency: 'usd', sort_order: 1, is_public: 0 }),
      })).status,
      201,
    )

    // 2. Public landing, discovery, and post-checkout endpoints for hidden api_only product -> all 404 + noindex
    const landingHidden = await h.req('/p/singbox-wallet')
    assert.equal(landingHidden.status, 404, 'expected 404 for /p/singbox-wallet')
    assert.equal(landingHidden.headers.get('X-Robots-Tag'), 'noindex, nofollow')

    for (const path of [
      '/p/singbox-wallet/success',
      '/p/singbox-wallet/cancel',
      '/p/singbox-wallet/resend-key',
      '/p/singbox-wallet/portal',
      '/p/singbox-wallet/privacy',
      '/p/singbox-wallet/support',
    ]) {
      const r = await h.req(path)
      assert.equal(r.status, 404, `expected 404 for ${path}`)
      assert.equal(r.headers.get('X-Robots-Tag'), 'noindex, nofollow')
    }
    const prodApiHidden = await h.req('/v1/products/singbox-wallet')
    assert.equal(prodApiHidden.status, 404)
    assert.equal(((await prodApiHidden.json()) as { code: string }).code, 'PRODUCT_NOT_FOUND')

    // 3. Browser GET checkout redirects blocked with 403 PUBLIC_CHECKOUT_DISABLED
    for (const path of ['/v1/checkout/singbox-wallet', '/v1/checkout/singbox-wallet/topup-500']) {
      const r = await h.req(path)
      assert.equal(r.status, 403, `expected 403 for ${path}`)
      assert.equal(((await r.json()) as { code: string }).code, 'PUBLIC_CHECKOUT_DISABLED')
    }

    // 4. POST /v1/checkout-sessions without auth on hidden product -> 401 CHECKOUT_AUTH_REQUIRED
    const unauthWallet = await h.req('/v1/checkout-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'singbox-wallet', planCode: 'topup-500' }),
    })
    assert.equal(unauthWallet.status, 401)
    assert.equal(((await unauthWallet.json()) as { code: string }).code, 'CHECKOUT_AUTH_REQUIRED')

    // Wrong Bearer or cross-product Bearer -> 401 UNAUTHORIZED
    for (const badAuth of ['Bearer wrong_token', `Bearer ${otherSecret}`]) {
      const r = await h.req('/v1/checkout-sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: badAuth },
        body: JSON.stringify({ productId: 'singbox-wallet', planCode: 'topup-500' }),
      })
      assert.equal(r.status, 401)
      assert.equal(((await r.json()) as { code: string }).code, 'UNAUTHORIZED')
    }

    await updateProduct(h.env.DB, 'singbox-wallet', ['checkout_display_name', 'statement_descriptor'], ['NomadIP', 'NOMADIP'])

    // Valid Bearer on singbox-wallet: fixed tier & high-quantity unit plan (quantity 500 and 9999)
    const okFixed = await h.req('/v1/checkout-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${walletApiKey}` },
      body: JSON.stringify({ productId: 'singbox-wallet', planCode: 'topup-500', quantity: 1 }),
    })
    assert.equal(okFixed.status, 201)
    const branded = h.createdSessions[h.createdSessions.length - 1] as any
    assert.equal(branded.branding_settings?.display_name, 'NomadIP')
    assert.equal(branded.payment_intent_data?.statement_descriptor, 'NOMADIP')
    assert.equal(branded.payment_intent_data?.statement_descriptor_suffix, 'NOMADIP')

    const okUnit500 = await h.req('/v1/checkout-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${walletApiKey}` },
      body: JSON.stringify({ productId: 'singbox-wallet', planCode: 'topup-unit-10', quantity: 500 }),
    })
    assert.equal(okUnit500.status, 201)

    const okUnit9999 = await h.req('/v1/checkout-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${walletApiKey}` },
      body: JSON.stringify({ productId: 'singbox-wallet', planCode: 'topup-unit-10', quantity: 9999 }),
    })
    assert.equal(okUnit9999.status, 201)

    const badQty10000 = await h.req('/v1/checkout-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${walletApiKey}` },
      body: JSON.stringify({ productId: 'singbox-wallet', planCode: 'topup-unit-10', quantity: 10000 }),
    })
    assert.equal(badQty10000.status, 400)
    assert.equal(((await badQty10000.json()) as { code: string }).code, 'INVALID_PARAMETERS')

    // 5. Partial hidden plan (mixed-prod): public_checkout=1, internal-tier is_public=0
    const mixedPage = await h.req('/p/mixed-prod')
    assert.equal(mixedPage.status, 200)
    const mixedHtml = await mixedPage.text()
    assert.ok(mixedHtml.includes('Public Tier'))
    assert.ok(!mixedHtml.includes('Internal Tier'))

    const mixedProdApi = await h.req('/v1/products/mixed-prod')
    assert.equal(mixedProdApi.status, 200)
    const mixedProdJson = (await mixedProdApi.json()) as { plans: Array<{ code: string }> }
    assert.deepEqual(mixedProdJson.plans.map((p) => p.code), ['public-tier'])

    const mixedGetHidden = await h.req('/v1/checkout/mixed-prod/internal-tier')
    assert.equal(mixedGetHidden.status, 403)
    assert.equal(((await mixedGetHidden.json()) as { code: string }).code, 'PUBLIC_CHECKOUT_DISABLED')

    const mixedUnauthHidden = await h.req('/v1/checkout-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'mixed-prod', planCode: 'internal-tier' }),
    })
    assert.equal(mixedUnauthHidden.status, 401)
    assert.equal(((await mixedUnauthHidden.json()) as { code: string }).code, 'CHECKOUT_AUTH_REQUIRED')

    const mixedAuthHidden = await h.req('/v1/checkout-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mixedSecret}` },
      body: JSON.stringify({ productId: 'mixed-prod', planCode: 'internal-tier' }),
    })
    assert.equal(mixedAuthHidden.status, 201)

    // Default plan selection on /v1/checkout/mixed-prod picks public-tier even though internal-tier has lower sort_order
    const mixedDefaultCheckout = await h.req('/v1/checkout/mixed-prod')
    assert.equal(mixedDefaultCheckout.status, 303)
    assert.equal(h.createdSessions[h.createdSessions.length - 1]?.metadata?.plan_code, 'public-tier')

    // 6. ShopAnything completely unaffected (no Authorization header needed)
    assert.equal((await h.req('/p/shopanything')).status, 200)
    assert.equal((await h.req('/v1/products/shopanything')).status, 200)
    assert.equal((await h.req('/v1/checkout/shopanything')).status, 303)
    const shopCheckout = await h.req('/v1/checkout-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'shopanything', planCode: 'digital-once' }),
    })
    assert.equal(shopCheckout.status, 201)
    const shopBody = (await shopCheckout.json()) as { sessionId: string }
    const shopSession = h.createdSessions[h.createdSessions.length - 1] as any
    assert.equal(shopSession.branding_settings, undefined)
    assert.equal(shopSession.payment_intent_data?.statement_descriptor, undefined)

    // 7. Webhook & pull verification for singbox-wallet API-only checkout
    const okUnitJson = (await okUnit500.json()) as { sessionId: string }
    h.checkoutSessions.set(okUnitJson.sessionId, {
      id: okUnitJson.sessionId,
      mode: 'payment',
      payment_status: 'paid',
      customer_details: { email: 'wallet-user@example.com' },
      payment_intent: 'pi_wallet_500',
      amount_subtotal: 5000,
      amount_total: 5000,
      currency: 'usd',
      line_items: {
        data: [{ price: { id: 'price_auto_1', currency: 'usd' }, quantity: 500, amount_subtotal: 5000 }],
      },
      metadata: {
        product_id: 'singbox-wallet',
        plan_code: 'topup-unit-10',
        plan_name: 'Wallet Top Up $0.10',
      },
    })
    h.setNextEvent({
      id: 'evt_wallet_500',
      type: 'checkout.session.completed',
      data: { object: h.checkoutSessions.get(okUnitJson.sessionId) },
    })
    const walletWh = await h.req('/webhook', {
      method: 'POST',
      headers: { 'stripe-signature': 'valid_sig' },
      body: '{}',
    })
    assert.equal(walletWh.status, 200)

    const pullWalletRes = await h.req(`/v1/orders/by-session/${okUnitJson.sessionId}`, {
      headers: { Authorization: `Bearer ${walletApiKey}` },
    })
    assert.equal(pullWalletRes.status, 200)
    assert.equal(((await pullWalletRes.json()) as { order: { quantity: number } }).order.quantity, 500)

    h.checkoutSessions.set(shopBody.sessionId, {
      id: shopBody.sessionId,
      mode: 'payment',
      payment_status: 'paid',
      customer_details: { email: 'shop-user@example.com' },
      payment_intent: 'pi_shop_1',
      amount_subtotal: 990,
      amount_total: 990,
      currency: 'usd',
      line_items: {
        data: [{ price: { id: 'price_auto_6', currency: 'usd' }, quantity: 1, amount_subtotal: 990 }],
      },
      metadata: {
        product_id: 'shopanything',
        plan_code: 'digital-once',
        plan_name: 'Pro Access',
      },
    })
    const pullShopRes = await h.req(`/v1/orders/by-session/${shopBody.sessionId}`, {
      headers: { Authorization: `Bearer ${walletApiKey}` },
    })
    assert.equal(pullShopRes.status, 404)

    // Admin UI includes visibility controls
    const adminHtmlRes = await h.req('/admin', { headers: adminHeaders })
    assert.equal(adminHtmlRes.status, 200)
    const adminHtml = await adminHtmlRes.text()
    assert.ok(adminHtml.includes('prodPublicSeg'))
    assert.ok(adminHtml.includes('editPlanPublic'))
    assert.ok(adminHtml.includes('cpIsPublic'))
    assert.ok(adminHtml.includes('apiOnlyPlansBanner'))
  })
})

describe('Phase 1 Security Fixes', () => {
  const p1MasterKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
  const adminHeaders = { 'X-Admin-Secret': 'super-admin-secret', 'Content-Type': 'application/json' }

  it('P0-1: enforces Bearer or 15-min HMAC st token on /status and blocks cross-product /success (404)', async () => {
    let currentTime = new Date('2026-07-01T10:00:00.000Z')
    const h = createHarness({
      masterKey: p1MasterKey,
      now: () => currentTime,
    })

    for (const [id, pub] of [
      ['prod-pub', 1],
      ['prod-api', 0],
    ] as const) {
      await h.req('/admin/api/products', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          id,
          name: `Product ${id}`,
          kind: 'license',
          key_prefix: id === 'prod-pub' ? 'PUB' : 'API',
          public_checkout: 1,
        }),
      })
      await h.req(`/admin/api/products/${id}/api-key`, { method: 'POST', headers: adminHeaders })
      if (pub === 0) {
        await h.req(`/admin/api/products/${id}`, {
          method: 'PATCH',
          headers: adminHeaders,
          body: JSON.stringify({ public_checkout: 0 }),
        })
      }
      await h.req(`/admin/api/products/${id}/plans`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          code: 'base',
          name: 'Base',
          mode: 'payment',
          stripe_price_id: `price_${id}`,
          unit_amount: 1000,
          currency: 'usd',
        }),
      })
    }

    const keyPub = (
      (await (
        await h.req('/admin/api/products/prod-pub/api-key', { method: 'POST', headers: adminHeaders })
      ).json()) as { apiKey: string }
    ).apiKey
    const keyApi = (
      (await (
        await h.req('/admin/api/products/prod-api/api-key', { method: 'POST', headers: adminHeaders })
      ).json()) as { apiKey: string }
    ).apiKey

    // Unpaid session initially -> /p/prod-pub/success renders pendingPage with ?st=<exp>.<sig>
    h.checkoutSessions.set('cs_p01_pub', {
      id: 'cs_p01_pub',
      mode: 'payment',
      payment_status: 'unpaid',
      customer_details: { email: 'buyer@example.com' },
      payment_intent: 'pi_p01_pub',
      amount_subtotal: 1000,
      amount_total: 1000,
      currency: 'usd',
      line_items: {
        data: [{ price: { id: 'price_prod-pub', currency: 'usd' }, quantity: 1, amount_subtotal: 1000 }],
      },
      metadata: { product_id: 'prod-pub', plan_code: 'base' },
    })

    // Unauthenticated /status -> 401
    assert.equal((await h.req('/v1/checkout-sessions/cs_p01_pub/status')).status, 401)
    // Forged Bearer or wrong product's Bearer -> 401
    assert.equal(
      (
        await h.req('/v1/checkout-sessions/cs_p01_pub/status', {
          headers: { Authorization: 'Bearer forged_secret' },
        })
      ).status,
      401,
    )
    assert.equal(
      (
        await h.req('/v1/checkout-sessions/cs_p01_pub/status', {
          headers: { Authorization: `Bearer ${keyApi}` },
        })
      ).status,
      401,
    )
    // Forged st token -> 401
    assert.equal(
      (
        await h.req(
          `/v1/checkout-sessions/cs_p01_pub/status?st=9999999999.${'0'.repeat(64)}`,
        )
      ).status,
      401,
    )

    // Cross-product /p/prod-api/success?session_id=cs_p01_pub -> 404 (pre-fulfillment)
    assert.equal((await h.req('/p/prod-api/success?session_id=cs_p01_pub')).status, 404)

    // Legit /p/prod-pub/success renders pendingPage with signed statusEndpoint
    const pendingRes = await h.req('/p/prod-pub/success?session_id=cs_p01_pub')
    assert.equal(pendingRes.status, 200)
    const pendingHtml = await pendingRes.text()
    const stMatch = pendingHtml.match(/\/v1\/checkout-sessions\/cs_p01_pub\/status\?st=([0-9]+\.[0-9a-f]+)/)
    assert.ok(stMatch, 'expected st token in pendingPage polling URL')
    const stEndpoint = stMatch![0]
    const stToken = stMatch![1]!

    // Poll while unpaid with valid st -> 200 { status: 'pending' }
    const pollPending = await h.req(stEndpoint)
    assert.equal(pollPending.status, 200)
    assert.equal(((await pollPending.json()) as { status: string }).status, 'pending')

    // Now session is paid -> poll with valid st fulfills & returns ready
    h.checkoutSessions.get('cs_p01_pub')!.payment_status = 'paid'
    const pollReady = await h.req(stEndpoint)
    assert.equal(pollReady.status, 200)
    const readyJson = (await pollReady.json()) as { status: string; productId: string; licenseKey: string }
    assert.equal(readyJson.status, 'ready')
    assert.equal(readyJson.productId, 'prod-pub')
    assert.ok(readyJson.licenseKey.startsWith('PUB-'))

    // Same st token against another session -> 401
    h.checkoutSessions.set('cs_p01_api', {
      id: 'cs_p01_api',
      mode: 'payment',
      payment_status: 'paid',
      customer_details: { email: 'api@example.com' },
      payment_intent: 'pi_p01_api',
      amount_subtotal: 1000,
      amount_total: 1000,
      currency: 'usd',
      line_items: {
        data: [{ price: { id: 'price_prod-api', currency: 'usd' }, quantity: 1, amount_subtotal: 1000 }],
      },
      metadata: { product_id: 'prod-api', plan_code: 'base' },
    })
    assert.equal(
      (await h.req(`/v1/checkout-sessions/cs_p01_api/status?st=${encodeURIComponent(stToken)}`)).status,
      401,
    )

    // Cross-product /p/prod-api/success?session_id=cs_p01_pub -> 404 (post-fulfillment DB check)
    assert.equal((await h.req('/p/prod-api/success?session_id=cs_p01_pub')).status, 404)
    // Cross-product /p/prod-pub/success?session_id=cs_p01_api (api_only product session) -> 404
    assert.equal((await h.req('/p/prod-pub/success?session_id=cs_p01_api')).status, 404)
    // Ensure cs_p01_api was NOT fulfilled by cross-product /success probe
    assert.equal(await getOrderBySession(h.env.DB, 'cs_p01_api'), null)

    // Bearer for prod-pub works on cs_p01_pub, Bearer for prod-api works on cs_p01_api
    assert.equal(
      (
        await h.req('/v1/checkout-sessions/cs_p01_pub/status', {
          headers: { Authorization: `Bearer ${keyPub}` },
        })
      ).status,
      200,
    )
    assert.equal(
      (
        await h.req('/v1/checkout-sessions/cs_p01_api/status', {
          headers: { Authorization: `Bearer ${keyApi}` },
        })
      ).status,
      200,
    )

    // Expired st token (> 15 min) -> 401
    currentTime = new Date('2026-07-01T10:16:00.000Z')
    assert.equal((await h.req(stEndpoint)).status, 401)
  })

  it('P0-2: resolves subscription renewal refunds/disputes via PI->Invoice->Sub, locks disputed state, and handles dispute.closed', async () => {
    const deliveredEvents: Array<{ event: string; order: { id: string; status: string } }> = []
    const h = createHarness({
      masterKey: p1MasterKey,
      fetchImpl: async (_input, init) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          event: string
          order: { id: string; status: string }
        }
        deliveredEvents.push(body)
        return new Response('ok', { status: 200 })
      },
    })

    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'sub-sec',
        name: 'Sub Security',
        kind: 'license',
        key_prefix: 'SUBS',
        send_buyer_email: 0,
        fulfillment_webhook_url: 'https://subsec.example.com/webhook',
      }),
    })
    await h.req('/admin/api/products/sub-sec/fulfillment-secret', { method: 'POST', headers: adminHeaders })
    await h.req('/admin/api/products/sub-sec/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'monthly',
        name: 'Monthly',
        mode: 'subscription',
        stripe_price_id: 'price_sub_sec',
        unit_amount: 1000,
        currency: 'usd',
        billing_interval: 'month',
      }),
    })

    const futureUnix = Math.floor(Date.now() / 1000) + 30 * 86400
    // Sub 1: renewal refund
    h.subscriptions.set('sub_ren_1', {
      id: 'sub_ren_1',
      status: 'active',
      cancel_at_period_end: false,
      items: { data: [{ current_period_end: futureUnix, price: { id: 'price_sub_sec' } }] },
    })
    h.setNextEvent({
      id: 'evt_sub1_cs',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_sub1',
          mode: 'subscription',
          payment_status: 'paid',
          customer_details: { email: 'sub1@example.com' },
          customer: 'cus_sub1',
          subscription: 'sub_ren_1',
          payment_intent: 'pi_sub1_init',
          amount_subtotal: 1000,
          amount_total: 1000,
          currency: 'usd',
          line_items: {
            data: [{ price: { id: 'price_sub_sec', currency: 'usd' }, quantity: 1, amount_subtotal: 1000 }],
          },
          metadata: { product_id: 'sub-sec', plan_code: 'monthly' },
        },
      },
    })
    assert.equal(
      (await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })).status,
      200,
    )

    // Renewal charge pi_sub1_renew2 -> invoice in_sub1_renew2 -> sub_ren_1
    h.paymentIntents.set('pi_sub1_renew2', { id: 'pi_sub1_renew2', invoice: 'in_sub1_renew2' })
    h.invoices.set('in_sub1_renew2', { id: 'in_sub1_renew2', subscription: 'sub_ren_1' })
    h.setNextEvent({
      id: 'evt_sub1_renew_refund',
      type: 'charge.refunded',
      data: {
        object: {
          id: 'ch_sub1_renew2',
          refunded: true,
          amount: 1000,
          amount_refunded: 1000,
          payment_intent: 'pi_sub1_renew2',
        },
      },
    })
    assert.equal(
      (await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })).status,
      200,
    )
    const ord1 = await getOrderBySubId(h.env.DB, 'sub_ren_1')
    assert.equal(ord1?.status, 'refunded')
    const lic1 = await h.req('/admin/api/licenses?productId=sub-sec', { headers: adminHeaders })
    const lic1Json = (await lic1.json()) as { licenses: Array<{ key: string; status: string }> }
    assert.equal(lic1Json.licenses[0]?.status, 'refunded')
    assert.equal(deliveredEvents.at(-1)?.event, 'order.refunded')

    // Sub 2: renewal dispute + terminal lock against late partial/full refund + dispute.closed lost & won
    h.subscriptions.set('sub_disp_2', {
      id: 'sub_disp_2',
      status: 'active',
      cancel_at_period_end: false,
      items: { data: [{ current_period_end: futureUnix, price: { id: 'price_sub_sec' } }] },
    })
    h.setNextEvent({
      id: 'evt_sub2_cs',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_sub2',
          mode: 'subscription',
          payment_status: 'paid',
          customer_details: { email: 'sub2@example.com' },
          customer: 'cus_sub2',
          subscription: 'sub_disp_2',
          payment_intent: 'pi_sub2_init',
          amount_subtotal: 1000,
          amount_total: 1000,
          currency: 'usd',
          line_items: {
            data: [{ price: { id: 'price_sub_sec', currency: 'usd' }, quantity: 1, amount_subtotal: 1000 }],
          },
          metadata: { product_id: 'sub-sec', plan_code: 'monthly' },
        },
      },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })

    h.paymentIntents.set('pi_sub2_renew2', { id: 'pi_sub2_renew2', invoice: 'in_sub2_renew2' })
    h.invoices.set('in_sub2_renew2', {
      id: 'in_sub2_renew2',
      parent: { subscription_details: { subscription: 'sub_disp_2' } },
    })

    // Dispute created on renewal PI
    h.setNextEvent({
      id: 'evt_sub2_disp_created',
      type: 'charge.dispute.created',
      data: { object: { id: 'dp_sub2', payment_intent: 'pi_sub2_renew2', charge: 'ch_sub2_renew2' } },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })

    let ord2 = await getOrderBySubId(h.env.DB, 'sub_disp_2')
    assert.equal(ord2?.status, 'disputed')
    assert.equal(deliveredEvents.at(-1)?.event, 'order.disputed')
    const sub2Lic = (
      (await (await h.req('/admin/api/licenses?productId=sub-sec', { headers: adminHeaders })).json()) as {
        licenses: Array<{ key: string; status: string; stripe_sub_id: string }>
      }
    ).licenses.find((l) => l.stripe_sub_id === 'sub_disp_2')!
    assert.equal(sub2Lic.status, 'revoked')

    // Late partial refund & late full refund MUST NOT downgrade disputed status
    const eventsBeforeLateRefund = deliveredEvents.length
    h.setNextEvent({
      id: 'evt_sub2_late_partial_refund',
      type: 'charge.refunded',
      data: {
        object: {
          id: 'ch_sub2_renew2',
          refunded: false,
          amount: 1000,
          amount_refunded: 400,
          payment_intent: 'pi_sub2_renew2',
        },
      },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })
    ord2 = await getOrderBySubId(h.env.DB, 'sub_disp_2')
    assert.equal(ord2?.status, 'disputed')
    assert.equal(deliveredEvents.length, eventsBeforeLateRefund)

    // Dispute closed lost -> stays disputed & revoked
    h.setNextEvent({
      id: 'evt_sub2_disp_lost',
      type: 'charge.dispute.closed',
      data: { object: { id: 'dp_sub2', status: 'lost', payment_intent: 'pi_sub2_renew2' } },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })
    ord2 = await getOrderBySubId(h.env.DB, 'sub_disp_2')
    assert.equal(ord2?.status, 'disputed')

    // Sub 3: dispute won (with zero refund) restores active/paid
    h.subscriptions.set('sub_won_3', {
      id: 'sub_won_3',
      status: 'active',
      cancel_at_period_end: false,
      items: { data: [{ current_period_end: futureUnix, price: { id: 'price_sub_sec' } }] },
    })
    h.setNextEvent({
      id: 'evt_sub3_cs',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_sub3',
          mode: 'subscription',
          payment_status: 'paid',
          customer_details: { email: 'sub3@example.com' },
          customer: 'cus_sub3',
          subscription: 'sub_won_3',
          payment_intent: 'pi_sub3_init',
          amount_subtotal: 1000,
          amount_total: 1000,
          currency: 'usd',
          line_items: {
            data: [{ price: { id: 'price_sub_sec', currency: 'usd' }, quantity: 1, amount_subtotal: 1000 }],
          },
          metadata: { product_id: 'sub-sec', plan_code: 'monthly' },
        },
      },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })

    h.setNextEvent({
      id: 'evt_sub3_disp_created',
      type: 'charge.dispute.created',
      data: { object: { id: 'dp_sub3', payment_intent: 'pi_sub3_init' } },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })
    assert.equal((await getOrderBySubId(h.env.DB, 'sub_won_3'))?.status, 'disputed')

    h.setNextEvent({
      id: 'evt_sub3_disp_won',
      type: 'charge.dispute.closed',
      data: { object: { id: 'dp_sub3', status: 'won', payment_intent: 'pi_sub3_init' } },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })
    assert.equal((await getOrderBySubId(h.env.DB, 'sub_won_3'))?.status, 'paid')
    const sub3Lic = (
      (await (await h.req('/admin/api/licenses?productId=sub-sec', { headers: adminHeaders })).json()) as {
        licenses: Array<{ key: string; status: string; stripe_sub_id: string }>
      }
    ).licenses.find((l) => l.stripe_sub_id === 'sub_won_3')!
    assert.equal(sub3Lic.status, 'active')
    assert.equal(deliveredEvents.at(-1)?.event, 'subscription.updated')
  })

  it('P1-1: expands line_items and rejects price/currency/quantity/amount mismatches', async () => {
    const h = createHarness({ masterKey: p1MasterKey })
    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ id: 'li-prod', name: 'LineItem Prod', kind: 'digital', send_buyer_email: 0 }),
    })
    await h.req('/admin/api/products/li-prod/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'pro',
        name: 'Pro',
        mode: 'payment',
        stripe_price_id: 'price_expected_1000',
        unit_amount: 1000,
        currency: 'usd',
      }),
    })

    // 1. Webhook event omits line_items, expand via checkout.sessions.retrieve succeeds
    h.checkoutSessions.set('cs_li_expand_ok', {
      id: 'cs_li_expand_ok',
      mode: 'payment',
      payment_status: 'paid',
      customer_details: { email: 'ok@example.com' },
      payment_intent: 'pi_ok',
      amount_subtotal: 2000,
      amount_total: 2000,
      currency: 'usd',
      line_items: {
        data: [{ price: { id: 'price_expected_1000', currency: 'usd' }, quantity: 2, amount_subtotal: 2000 }],
      },
      metadata: { product_id: 'li-prod', plan_code: 'pro', quantity: '2' },
    })
    h.setNextEvent({
      id: 'evt_li_ok',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_li_expand_ok',
          mode: 'payment',
          payment_status: 'paid',
          customer_details: { email: 'ok@example.com' },
          payment_intent: 'pi_ok',
          amount_subtotal: 2000,
          amount_total: 2000,
          currency: 'usd',
          metadata: { product_id: 'li-prod', plan_code: 'pro', quantity: '2' },
        },
      },
    })
    assert.equal(
      (await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })).status,
      200,
    )
    const okOrder = await getOrderBySession(h.env.DB, 'cs_li_expand_ok')
    assert.equal(okOrder?.quantity, 2)

    // 2. Price mismatch -> rejected
    h.checkoutSessions.set('cs_li_bad_price', {
      id: 'cs_li_bad_price',
      mode: 'payment',
      payment_status: 'paid',
      customer_details: { email: 'bad@example.com' },
      payment_intent: 'pi_bad_price',
      amount_subtotal: 1000,
      amount_total: 1000,
      currency: 'usd',
      line_items: {
        data: [{ price: { id: 'price_wrong_100', currency: 'usd' }, quantity: 1, amount_subtotal: 1000 }],
      },
      metadata: { product_id: 'li-prod', plan_code: 'pro' },
    })
    h.setNextEvent({
      id: 'evt_bad_price',
      type: 'checkout.session.completed',
      data: { object: h.checkoutSessions.get('cs_li_bad_price') },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })
    assert.equal(await getOrderBySession(h.env.DB, 'cs_li_bad_price'), null)

    // 3. Currency mismatch -> rejected
    h.checkoutSessions.set('cs_li_bad_cur', {
      id: 'cs_li_bad_cur',
      mode: 'payment',
      payment_status: 'paid',
      customer_details: { email: 'bad@example.com' },
      payment_intent: 'pi_bad_cur',
      amount_subtotal: 1000,
      amount_total: 1000,
      currency: 'jpy',
      line_items: {
        data: [{ price: { id: 'price_expected_1000', currency: 'jpy' }, quantity: 1, amount_subtotal: 1000 }],
      },
      metadata: { product_id: 'li-prod', plan_code: 'pro' },
    })
    h.setNextEvent({
      id: 'evt_bad_cur',
      type: 'checkout.session.completed',
      data: { object: h.checkoutSessions.get('cs_li_bad_cur') },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })
    assert.equal(await getOrderBySession(h.env.DB, 'cs_li_bad_cur'), null)

    // 4. Tampered metadata.quantity vs line_items.quantity -> rejected
    h.checkoutSessions.set('cs_li_bad_qty', {
      id: 'cs_li_bad_qty',
      mode: 'payment',
      payment_status: 'paid',
      customer_details: { email: 'bad@example.com' },
      payment_intent: 'pi_bad_qty',
      amount_subtotal: 1000,
      amount_total: 1000,
      currency: 'usd',
      line_items: {
        data: [{ price: { id: 'price_expected_1000', currency: 'usd' }, quantity: 1, amount_subtotal: 1000 }],
      },
      metadata: { product_id: 'li-prod', plan_code: 'pro', quantity: '99' },
    })
    h.setNextEvent({
      id: 'evt_bad_qty',
      type: 'checkout.session.completed',
      data: { object: h.checkoutSessions.get('cs_li_bad_qty') },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })
    assert.equal(await getOrderBySession(h.env.DB, 'cs_li_bad_qty'), null)

    // 5. Amount mismatch -> rejected
    h.checkoutSessions.set('cs_li_bad_amt', {
      id: 'cs_li_bad_amt',
      mode: 'payment',
      payment_status: 'paid',
      customer_details: { email: 'bad@example.com' },
      payment_intent: 'pi_bad_amt',
      amount_subtotal: 500,
      amount_total: 500,
      currency: 'usd',
      line_items: {
        data: [{ price: { id: 'price_expected_1000', currency: 'usd' }, quantity: 1, amount_subtotal: 500 }],
      },
      metadata: { product_id: 'li-prod', plan_code: 'pro' },
    })
    h.setNextEvent({
      id: 'evt_bad_amt',
      type: 'checkout.session.completed',
      data: { object: h.checkoutSessions.get('cs_li_bad_amt') },
    })
    await h.req('/webhook', { method: 'POST', headers: { 'stripe-signature': 'valid_sig' }, body: '{}' })
    assert.equal(await getOrderBySession(h.env.DB, 'cs_li_bad_amt'), null)
  })

  it('P1-2: blocks CORS cross-product bypass, defaults OPTIONS to deny, and blocks wildcard * on sensitive endpoints', async () => {
    const h = createHarness({ masterKey: p1MasterKey })

    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'cors-a',
        name: 'CORS A',
        kind: 'license',
        allowed_origins: 'https://a.example.com',
      }),
    })
    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'cors-b',
        name: 'CORS B',
        kind: 'license',
        allowed_origins: 'https://b.example.com',
      }),
    })
    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'cors-wild',
        name: 'CORS Wild',
        kind: 'license',
        allowed_origins: '*',
      }),
    })

    // 1. OPTIONS without productId -> default deny (no Access-Control-Allow-Origin)
    const optNoProd = await h.req('/v1/checkout-sessions', {
      method: 'OPTIONS',
      headers: { Origin: 'https://a.example.com' },
    })
    assert.equal(optNoProd.status, 204)
    assert.equal(optNoProd.headers.get('access-control-allow-origin'), null)

    // 2. OPTIONS with conflicting query & header productId -> denied
    const optConflict = await h.req('/v1/checkout-sessions?productId=cors-a', {
      method: 'OPTIONS',
      headers: { Origin: 'https://a.example.com', 'X-Product-Id': 'cors-b' },
    })
    assert.equal(optConflict.status, 204)
    assert.equal(optConflict.headers.get('access-control-allow-origin'), null)

    // 3. POST /v1/checkout-sessions?productId=cors-a with body.productId=cors-b -> rejected 400 + no CORS header
    const postMismatch = await h.req('/v1/checkout-sessions?productId=cors-a', {
      method: 'POST',
      headers: {
        Origin: 'https://a.example.com',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ productId: 'cors-b', planCode: 'base' }),
    })
    assert.equal(postMismatch.status, 400)
    assert.equal(((await postMismatch.json()) as { code: string }).code, 'PRODUCT_ID_MISMATCH')
    assert.equal(postMismatch.headers.get('access-control-allow-origin'), null)

    // 4. POST /v1/licenses/verify with X-Product-Id: cors-a and body.productId: cors-b -> rejected 400 + no CORS
    const verifyMismatch = await h.req('/v1/licenses/verify', {
      method: 'POST',
      headers: {
        Origin: 'https://a.example.com',
        'X-Product-Id': 'cors-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ productId: 'cors-b', licenseKey: 'FAKE-KEY' }),
    })
    assert.equal(verifyMismatch.status, 400)
    assert.equal(verifyMismatch.headers.get('access-control-allow-origin'), null)

    // 5. Wildcard '*' works on public catalog, but NOT reflected on sensitive endpoints or their OPTIONS
    const wildCatalog = await h.req('/v1/products/cors-wild', {
      headers: { Origin: 'https://evil.example.org' },
    })
    assert.equal(wildCatalog.status, 200)
    assert.equal(wildCatalog.headers.get('access-control-allow-origin'), 'https://evil.example.org')

    const wildVerify = await h.req('/v1/licenses/verify', {
      method: 'POST',
      headers: { Origin: 'https://evil.example.org', 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'cors-wild', licenseKey: 'FAKE-KEY' }),
    })
    assert.equal(wildVerify.headers.get('access-control-allow-origin'), null)

    const wildPortalOpt = await h.req('/v1/portal?productId=cors-wild', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example.org' },
    })
    assert.equal(wildPortalOpt.headers.get('access-control-allow-origin'), null)

    const statusCorsProbe = await h.req('/v1/checkout-sessions/cs_any/status?productId=cors-wild', {
      headers: { Origin: 'https://evil.example.org' },
    })
    assert.equal(statusCorsProbe.status, 401)
    assert.equal(statusCorsProbe.headers.get('access-control-allow-origin'), null)
  })
})

describe('Phase 2 Security Hardening', () => {
  const p2MasterKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
  const adminHeaders = { 'X-Admin-Secret': 'super-admin-secret', 'Content-Type': 'application/json' }

  it('atomizes license activation under concurrent requests and prevents max_activations bypass', async () => {
    const h = createHarness({ masterKey: p2MasterKey })
    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ id: 'act-app', name: 'Act App', kind: 'license', max_activations: 2 }),
    })
    await h.req('/admin/api/products/act-app/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'std',
        name: 'Standard',
        mode: 'payment',
        stripe_price_id: 'price_act_std',
        max_activations: 2,
      }),
    })
    const issueRes = await h.req('/admin/api/licenses', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ productId: 'act-app', planCode: 'std', email: 'act@example.com' }),
    })
    const { key } = (await issueRes.json()) as { key: string }

    // 5 concurrent activation requests for 5 different devices with max_activations = 2
    const results = await Promise.all(
      ['dev-1', 'dev-2', 'dev-3', 'dev-4', 'dev-5'].map((instanceId) =>
        activateLicense(h.env.DB, {
          productId: 'act-app',
          licenseKey: key,
          instanceId,
          instanceName: instanceId,
        }),
      ),
    )
    const successes = results.filter((r) => r.valid)
    const rejections = results.filter((r) => !r.valid)
    assert.equal(successes.length, 2)
    assert.equal(rejections.length, 3)
    for (const rej of rejections) {
      assert.equal(rej.code, 'ACTIVATION_LIMIT_REACHED')
      assert.equal(rej.httpStatus, 409)
    }

    // Concurrent re-activation of the same already-active device still succeeds without consuming a new slot
    const sameDeviceRes = await Promise.all(
      [1, 2, 3].map(() =>
        activateLicense(h.env.DB, {
          productId: 'act-app',
          licenseKey: key,
          instanceId: 'dev-1',
          instanceName: 'Updated Dev 1',
        }),
      ),
    )
    for (const r of sameDeviceRes) {
      assert.equal(r.valid, true)
      assert.equal(r.activations?.used, 2)
    }
  })

  it('atomizes checkRateLimit under concurrency and resets cleanly after window expiry', async () => {
    const db = createMockD1()
    const baseMs = new Date('2026-08-01T00:00:00.000Z').getTime()

    const results = await Promise.all(
      Array.from({ length: 10 }, () => checkRateLimit(db, 'atomic:bucket', 3, 60, baseMs)),
    )
    const allowedCount = results.filter((r) => r.allowed).length
    const deniedCount = results.filter((r) => !r.allowed).length
    assert.equal(allowedCount, 3)
    assert.equal(deniedCount, 7)

    // After window expiry, resets atomically
    const afterWindow = await Promise.all(
      Array.from({ length: 5 }, () => checkRateLimit(db, 'atomic:bucket', 3, 60, baseMs + 61_000)),
    )
    assert.equal(afterWindow.filter((r) => r.allowed).length, 3)
    assert.equal(afterWindow.filter((r) => !r.allowed).length, 2)
  })

  it('splits independent api_key from fulfillment secret (api_key-only API auth)', async () => {
    // 1. api_key works for API auth; fulfillment_secret is webhook-signing only
    const h = createHarness({ masterKey: p2MasterKey })
    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'split-prod',
        name: 'Split Prod',
        kind: 'digital',
        send_buyer_email: 0,
        fulfillment_webhook_url: 'https://split.example.com/webhook',
      }),
    })
    const apiKeyRes = await h.req('/admin/api/products/split-prod/api-key', {
      method: 'POST',
      headers: adminHeaders,
    })
    assert.equal(apiKeyRes.status, 200)
    const { apiKey, prefix } = (await apiKeyRes.json()) as { apiKey: string; prefix: string }
    assert.ok(apiKey.startsWith('sk_v2_'))
    assert.equal(prefix, apiKey.slice(0, 14))

    // Product serialization exposes has_api_key + api_key_prefix, never leaks api_key_enc
    const prodDetail = (await (
      await h.req('/admin/api/products/split-prod', { headers: adminHeaders })
    ).json()) as Record<string, unknown>
    assert.equal(prodDetail.has_api_key, true)
    assert.equal(prodDetail.api_key_prefix, prefix)
    assert.equal(prodDetail.api_key_enc, undefined)

    // Can switch to public_checkout=0 with api_key alone (even before fulfillment-secret is generated)
    const hideRes = await h.req('/admin/api/products/split-prod', {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ public_checkout: 0 }),
    })
    assert.equal(hideRes.status, 200)

    await h.req('/admin/api/products/split-prod/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'tier-1',
        name: 'Tier 1',
        mode: 'payment',
        amount: 10,
        currency: 'usd',
        is_public: 0,
      }),
    })

    const fulSecRes = await h.req('/admin/api/products/split-prod/fulfillment-secret', {
      method: 'POST',
      headers: adminHeaders,
    })
    const { secret: fulSecret } = (await fulSecRes.json()) as { secret: string }

    // apiKey works for API auth
    const csApiRes = await h.req('/v1/checkout-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ productId: 'split-prod', planCode: 'tier-1' }),
    })
    assert.equal(csApiRes.status, 201)
    const { sessionId } = (await csApiRes.json()) as { sessionId: string }

    h.checkoutSessions.set(sessionId, {
      id: sessionId,
      mode: 'payment',
      payment_status: 'paid',
      customer_details: { email: 'split@example.com' },
      payment_intent: 'pi_split_1',
      amount_subtotal: 1000,
      amount_total: 1000,
      currency: 'usd',
      line_items: {
        data: [{ price: { id: 'price_auto_1', currency: 'usd' }, quantity: 1, amount_subtotal: 1000 }],
      },
      metadata: { product_id: 'split-prod', plan_code: 'tier-1' },
    })

    assert.equal(
      (
        await h.req(`/v1/orders/by-session/${sessionId}`, {
          headers: { Authorization: `Bearer ${apiKey}` },
        })
      ).status,
      200,
    )
    assert.equal(
      (
        await h.req(`/v1/checkout-sessions/${sessionId}/status`, {
          headers: { Authorization: `Bearer ${fulSecret}` },
        })
      ).status,
      401,
    )

    // 2. fulfillment_secret is REJECTED (401) for API calls, only api_key works
    const hStrict = createHarness({ masterKey: p2MasterKey })
    await hStrict.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'strict-prod',
        name: 'Strict Prod',
        kind: 'digital',
        send_buyer_email: 0,
      }),
    })
    const strictFul = (
      (await (
        await hStrict.req('/admin/api/products/strict-prod/fulfillment-secret', {
          method: 'POST',
          headers: adminHeaders,
        })
      ).json()) as { secret: string }
    ).secret
    // Cannot switch to api_only with only fulfillment_secret
    assert.equal(
      (
        await hStrict.req('/admin/api/products/strict-prod', {
          method: 'PATCH',
          headers: adminHeaders,
          body: JSON.stringify({ public_checkout: 0 }),
        })
      ).status,
      400,
    )
    const strictApi = (
      (await (
        await hStrict.req('/admin/api/products/strict-prod/api-key', {
          method: 'POST',
          headers: adminHeaders,
        })
      ).json()) as { apiKey: string }
    ).apiKey
    assert.equal(
      (
        await hStrict.req('/admin/api/products/strict-prod', {
          method: 'PATCH',
          headers: adminHeaders,
          body: JSON.stringify({ public_checkout: 0 }),
        })
      ).status,
      200,
    )
    await hStrict.req('/admin/api/products/strict-prod/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'tier-1',
        name: 'Tier 1',
        mode: 'payment',
        amount: 10,
        currency: 'usd',
        is_public: 0,
      }),
    })

    // fulfillment_secret rejected on checkout-sessions, status, and orders/by-session
    assert.equal(
      (
        await hStrict.req('/v1/checkout-sessions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${strictFul}` },
          body: JSON.stringify({ productId: 'strict-prod', planCode: 'tier-1' }),
        })
      ).status,
      401,
    )
    const okCsStrict = await hStrict.req('/v1/checkout-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${strictApi}` },
      body: JSON.stringify({ productId: 'strict-prod', planCode: 'tier-1' }),
    })
    assert.equal(okCsStrict.status, 201)
    const { sessionId: strictSid } = (await okCsStrict.json()) as { sessionId: string }

    hStrict.checkoutSessions.set(strictSid, {
      id: strictSid,
      mode: 'payment',
      payment_status: 'paid',
      customer_details: { email: 'strict@example.com' },
      payment_intent: 'pi_strict_1',
      amount_subtotal: 1000,
      amount_total: 1000,
      currency: 'usd',
      line_items: {
        data: [{ price: { id: 'price_auto_1', currency: 'usd' }, quantity: 1, amount_subtotal: 1000 }],
      },
      metadata: { product_id: 'strict-prod', plan_code: 'tier-1' },
    })

    assert.equal(
      (
        await hStrict.req(`/v1/orders/by-session/${strictSid}`, {
          headers: { Authorization: `Bearer ${strictFul}` },
        })
      ).status,
      401,
    )
    assert.equal(
      (
        await hStrict.req(`/v1/checkout-sessions/${strictSid}/status`, {
          headers: { Authorization: `Bearer ${strictFul}` },
        })
      ).status,
      401,
    )
    assert.equal(
      (
        await hStrict.req(`/v1/orders/by-session/${strictSid}`, {
          headers: { Authorization: `Bearer ${strictApi}` },
        })
      ).status,
      200,
    )
    assert.equal(
      (
        await hStrict.req(`/v1/checkout-sessions/${strictSid}/status`, {
          headers: { Authorization: `Bearer ${strictApi}` },
        })
      ).status,
      200,
    )

    // Admin UI includes api_key controls with valid inline JS
    const adminHtml = await (await h.req('/admin', { headers: adminHeaders })).text()
    assert.ok(adminHtml.includes('productApiKeyBtn'))
    const scriptMatches = [...adminHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    for (const m of scriptMatches) {
      assert.doesNotThrow(() => new Function(m[1]!), 'invalid JS syntax in admin UI')
    }
  })

  it('enforces rate limits on sensitive /v1 endpoints and returns 404 on all api_only post-checkout pages', async () => {
    const h = createHarness({ masterKey: p2MasterKey })
    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ id: 'rl-api', name: 'RL API', kind: 'license' }),
    })
    const { apiKey } = (
      (await (
        await h.req('/admin/api/products/rl-api/api-key', { method: 'POST', headers: adminHeaders })
      ).json()) as { apiKey: string }
    )
    await h.req('/admin/api/products/rl-api', {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ public_checkout: 0 }),
    })
    await h.req('/admin/api/products/rl-api/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ code: 'p1', name: 'P1', mode: 'payment', stripe_price_id: 'price_rl' }),
    })

    // All api_only /p/:productId/* pages return 404 + noindex
    for (const [method, path] of [
      ['GET', '/p/rl-api'],
      ['GET', '/p/rl-api/success?session_id=cs_any'],
      ['GET', '/p/rl-api/cancel'],
      ['GET', '/p/rl-api/resend-key'],
      ['POST', '/p/rl-api/resend-key'],
      ['GET', '/p/rl-api/portal'],
      ['POST', '/p/rl-api/portal'],
      ['GET', '/p/rl-api/privacy'],
      ['GET', '/p/rl-api/support'],
    ] as const) {
      const res = await h.req(path, { method })
      assert.equal(res.status, 404, `expected 404 for ${method} ${path}`)
      assert.equal(res.headers.get('X-Robots-Tag'), 'noindex, nofollow')
    }

    // Rate limit on /v1/licenses/activate (limit 30 / 15m)
    for (let i = 0; i < 30; i += 1) {
      const res = await h.req('/v1/licenses/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.10' },
        body: JSON.stringify({ productId: 'rl-api', licenseKey: 'NONE', instanceId: 'd1' }),
      })
      assert.notEqual(res.status, 429)
    }
    const actLimited = await h.req('/v1/licenses/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.10' },
      body: JSON.stringify({ productId: 'rl-api', licenseKey: 'NONE', instanceId: 'd1' }),
    })
    assert.equal(actLimited.status, 429)
    assert.ok(Number(actLimited.headers.get('Retry-After')) >= 1)

    // Rate limit on /v1/licenses/verify (limit 60 / 60s)
    for (let i = 0; i < 60; i += 1) {
      const res = await h.req('/v1/licenses/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.11' },
        body: JSON.stringify({ productId: 'rl-api', licenseKey: 'NONE' }),
      })
      assert.notEqual(res.status, 429)
    }
    const verifyLimited = await h.req('/v1/licenses/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.11' },
      body: JSON.stringify({ productId: 'rl-api', licenseKey: 'NONE' }),
    })
    assert.equal(verifyLimited.status, 429)

    // Rate limit on /v1/checkout-sessions (limit 30 / 60s)
    for (let i = 0; i < 30; i += 1) {
      const res = await h.req('/v1/checkout-sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '198.51.100.12',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ productId: 'rl-api', planCode: 'p1' }),
      })
      assert.equal(res.status, 201)
    }
    const csLimited = await h.req('/v1/checkout-sessions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.12',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ productId: 'rl-api', planCode: 'p1' }),
    })
    assert.equal(csLimited.status, 429)

    // Rate limit on /v1/orders/by-session/:sessionId (limit 60 / 60s)
    for (let i = 0; i < 60; i += 1) {
      const res = await h.req('/v1/orders/by-session/cs_missing', {
        headers: { 'CF-Connecting-IP': '198.51.100.13', Authorization: `Bearer ${apiKey}` },
      })
      assert.notEqual(res.status, 429)
    }
    assert.equal(
      (
        await h.req('/v1/orders/by-session/cs_missing', {
          headers: { 'CF-Connecting-IP': '198.51.100.13', Authorization: `Bearer ${apiKey}` },
        })
      ).status,
      429,
    )

    // Rate limit on /v1/checkout-sessions/:sessionId/status (limit 60 / 5m)
    for (let i = 0; i < 60; i += 1) {
      const res = await h.req('/v1/checkout-sessions/cs_missing/status', {
        headers: { 'CF-Connecting-IP': '198.51.100.14', Authorization: `Bearer ${apiKey}` },
      })
      assert.notEqual(res.status, 429)
    }
    assert.equal(
      (
        await h.req('/v1/checkout-sessions/cs_missing/status', {
          headers: { 'CF-Connecting-IP': '198.51.100.14', Authorization: `Bearer ${apiKey}` },
        })
      ).status,
      429,
    )
  })
})

describe('Stripe v2 Platform — Phase 3 security hardening & governance', () => {
  it('revokes admin JWT on logout, enforces same-origin CSRF check, and records redacted audit logs', async () => {
    const h = createHarness({
      masterKey: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=',
    })

    // 1. Login sets HttpOnly admin session cookie
    const loginRes = await h.req('/admin/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://stripe.test.dev',
      },
      body: JSON.stringify({ secret: h.env.ADMIN_SECRET }),
    })
    assert.equal(loginRes.status, 200)
    const setCookie = loginRes.headers.get('set-cookie') ?? ''
    const cookiePair = setCookie.split(';')[0]
    assert.ok(cookiePair, 'expected admin session cookie')

    // 2. Cookie works for reading products
    const okList = await h.req('/admin/api/products', {
      headers: { Cookie: cookiePair },
    })
    assert.equal(okList.status, 200)

    // 3. Cross-origin mutating request with Cookie is blocked (403 CSRF_ORIGIN_MISMATCH)
    const csrfBlocked = await h.req('/admin/api/products', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        Origin: 'https://evil.example.com',
      },
      body: JSON.stringify({ id: 'csrf-test', name: 'Evil', kind: 'license' }),
    })
    assert.equal(csrfBlocked.status, 403)
    const csrfBody = (await csrfBlocked.json()) as { code?: string }
    assert.equal(csrfBody.code, 'CSRF_ORIGIN_MISMATCH')

    // 4. Same-origin mutating request with Cookie succeeds
    const createRes = await h.req('/admin/api/products', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        Origin: 'https://stripe.test.dev',
      },
      body: JSON.stringify({ id: 'audit-prod', name: 'Audit Prod', kind: 'license', key_prefix: 'AUDP' }),
    })
    assert.equal(createRes.status, 201)

    // 5. Non-browser X-Admin-Secret bypasses same-origin check
    const secretUpdate = await h.req('/admin/api/products/audit-prod', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Secret': h.env.ADMIN_SECRET,
        Origin: 'https://external-cli.example.com',
      },
      body: JSON.stringify({ name: 'Audit Prod Updated' }),
    })
    assert.equal(secretUpdate.status, 200)

    // 6. Rotate API key and verify audit log does NOT store plaintext key
    const rotateRes = await h.req('/admin/api/products/audit-prod/api-key', {
      method: 'POST',
      headers: {
        Cookie: cookiePair,
        Origin: 'https://stripe.test.dev',
      },
    })
    assert.equal(rotateRes.status, 200)
    const rotated = (await rotateRes.json()) as { apiKey: string }
    assert.ok(rotated.apiKey.length > 10)

    // 7. Logout revokes JWT jti
    const logoutRes = await h.req('/admin/logout', {
      method: 'POST',
      headers: {
        Cookie: cookiePair,
        Origin: 'https://stripe.test.dev',
      },
    })
    assert.equal(logoutRes.status, 200)

    // 8. Reusing old Cookie now fails with 403
    const afterLogout = await h.req('/admin/api/products', {
      headers: { Cookie: cookiePair },
    })
    assert.equal(afterLogout.status, 403)

    // 9. Audit logs contain expected actions and no plaintext API key
    const logsRes = await h.req('/admin/api/audit-logs', {
      headers: { 'X-Admin-Secret': h.env.ADMIN_SECRET },
    })
    assert.equal(logsRes.status, 200)
    const logsBody = (await logsRes.json()) as {
      logs: Array<{ action: string; target_type: string; target_id: string | null; detail_json: string }>
    }
    const actions = logsBody.logs.map((l) => l.action)
    assert.ok(actions.includes('admin.login'))
    assert.ok(actions.includes('product.update'))
    assert.ok(actions.includes('product.rotate_api_key'))
    assert.ok(actions.includes('admin.logout'))
    const rawLogs = JSON.stringify(logsBody.logs)
    assert.ok(!rawLogs.includes(rotated.apiKey), 'audit log must not expose plaintext API key')
  })

  it('issues 128-bit license keys while preserving compatibility with legacy 64-bit keys', async () => {
    const h = createHarness()
    const adminHeaders = { 'Content-Type': 'application/json', 'X-Admin-Secret': h.env.ADMIN_SECRET }

    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ id: 'entropy-app', name: 'Entropy App', kind: 'license', key_prefix: 'ENTP' }),
    })

    // New license key is 128-bit: PREFIX-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
    const issueRes = await h.req('/admin/api/licenses', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        productId: 'entropy-app',
        email: 'user@example.com',
        entitlements: ['pro'],
      }),
    })
    assert.equal(issueRes.status, 201)
    const issued = (await issueRes.json()) as { key: string }
    assert.match(issued.key, /^ENTP-[0-9A-F]{8}-[0-9A-F]{8}-[0-9A-F]{8}-[0-9A-F]{8}$/)

    // Verify new key works
    const verifyNew = await h.req('/v1/licenses/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'entropy-app', licenseKey: issued.key }),
    })
    assert.equal(verifyNew.status, 200)
    assert.equal(((await verifyNew.json()) as { valid: boolean }).valid, true)

    // Legacy 64-bit key inserted directly still verifies cleanly
    const legacyKey = 'ENTP-ABCD-1234-EF56-7890'
    await h.env.DB.prepare(
      `INSERT INTO licenses (key, product_id, plan_code, mode, status, email, entitlements, max_activations)
       VALUES (?, 'entropy-app', 'legacy', 'payment', 'active', 'legacy@example.com', '["pro"]', NULL)`,
    )
      .bind(legacyKey)
      .run()

    const verifyLegacy = await h.req('/v1/licenses/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'entropy-app', licenseKey: legacyKey }),
    })
    assert.equal(verifyLegacy.status, 200)
    assert.equal(((await verifyLegacy.json()) as { valid: boolean }).valid, true)
  })

  it('forbids changing product kind when orders, licenses, or donations exist', async () => {
    const h = createHarness()
    const adminHeaders = { 'Content-Type': 'application/json', 'X-Admin-Secret': h.env.ADMIN_SECRET }

    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ id: 'kind-guard', name: 'Kind Guard', kind: 'license', key_prefix: 'KGRD' }),
    })

    // No history yet -> changing kind is allowed
    const allowedPatch = await h.req('/admin/api/products/kind-guard', {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ kind: 'digital' }),
    })
    assert.equal(allowedPatch.status, 200)

    // Switch back to license and issue a license so product now has history
    await h.req('/admin/api/products/kind-guard', {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ kind: 'license' }),
    })
    const issueRes = await h.req('/admin/api/licenses', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ productId: 'kind-guard', email: 'buyer@example.com' }),
    })
    assert.equal(issueRes.status, 201)

    // Changing kind now returns 409 PRODUCT_HAS_HISTORY
    const blockedPatch = await h.req('/admin/api/products/kind-guard', {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ kind: 'digital' }),
    })
    assert.equal(blockedPatch.status, 409)
    const errBody = (await blockedPatch.json()) as { code?: string }
    assert.equal(errBody.code, 'PRODUCT_HAS_HISTORY')
  })

  it('sanitizes 500 responses with requestId without leaking internal error details', async () => {
    const h = createHarness({
      masterKey: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=',
    })
    const adminHeaders = { 'Content-Type': 'application/json', 'X-Admin-Secret': h.env.ADMIN_SECRET }

    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ id: 'err-prod', name: 'Err Prod', kind: 'license', key_prefix: 'ERRP' }),
    })
    await h.req('/admin/api/products/err-prod/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'p1',
        name: 'Plan 1',
        mode: 'payment',
        stripe_price_id: 'price_err_1',
        amount_cents: 500,
        currency: 'usd',
      }),
    })
    const keyRes = await h.req('/admin/api/products/err-prod/api-key', {
      method: 'POST',
      headers: adminHeaders,
    })
    const { apiKey } = (await keyRes.json()) as { apiKey: string }

    // Verify /v1/checkout-sessions sanitizes internal errors with requestId
    const brokenApp = createApp({
      createStripe: () =>
        ({
          checkout: {
            sessions: {
              async create() {
                throw new Error('SECRET_DB_PASSWORD=leaked_value_12345')
              },
            },
          },
        }) as unknown as Stripe,
      emailSender: async () => {},
    })
    const errRes = await brokenApp.request(
      '/v1/checkout-sessions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ productId: 'err-prod', planCode: 'p1' }),
      },
      h.env,
    )
    assert.equal(errRes.status, 500)
    const errJson = (await errRes.json()) as { error: string; code?: string; requestId?: string }
    assert.equal(errJson.code, 'INTERNAL_ERROR')
    assert.equal(errJson.error, 'Internal server error.')
    assert.ok(errJson.requestId && errJson.requestId.length > 10)
    assert.ok(!JSON.stringify(errJson).includes('leaked_value_12345'))
  })

  it('does not overwrite orders.fulfillment_status = delivered when a later lifecycle webhook fails', async () => {
    let downstreamMode: '200' | '500' = '200'
    const h = createHarness({
      masterKey: 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=',
      fetchImpl: async () => new Response(downstreamMode === '200' ? 'ok' : 'down', { status: downstreamMode === '200' ? 200 : 500 }),
    })
    const adminHeaders = { 'Content-Type': 'application/json', 'X-Admin-Secret': h.env.ADMIN_SECRET }

    await h.req('/admin/api/products', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'dig-keep',
        name: 'Digital Keep',
        kind: 'digital',
        fulfillment_webhook_url: 'https://downstream.example.com/hook',
      }),
    })
    await h.req('/admin/api/products/dig-keep/plans', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        code: 'pack',
        name: 'Pack',
        mode: 'payment',
        stripe_price_id: 'price_dig_keep',
        amount_cents: 1000,
        currency: 'usd',
      }),
    })
    const secRes = await h.req('/admin/api/products/dig-keep/fulfillment-secret', {
      method: 'POST',
      headers: adminHeaders,
    })
    assert.equal(secRes.status, 200)

    const session = {
      id: 'cs_keep_1',
      mode: 'payment',
      payment_status: 'paid',
      currency: 'usd',
      amount_subtotal: 1000,
      amount_total: 1000,
      customer_details: { email: 'buyer@example.com' },
      customer: 'cus_keep_1',
      payment_intent: 'pi_keep_1',
      line_items: { data: [{ price: { id: 'price_dig_keep', currency: 'usd' }, quantity: 1, amount_subtotal: 1000 }] },
      metadata: { product_id: 'dig-keep', plan_code: 'pack', plan_id: 'dig-keep:pack', plan_name: 'Pack' },
    }
    h.checkoutSessions.set('cs_keep_1', session)
    h.setNextEvent({
      id: 'evt_keep_fulfill',
      type: 'checkout.session.completed',
      data: { object: session },
    })
    const fulfillRes = await h.req('/webhook', {
      method: 'POST',
      headers: { 'stripe-signature': 'valid_sig' },
      body: '{}',
    })
    assert.equal(fulfillRes.status, 200)

    const beforeOrder = await h.env.DB.prepare(`SELECT id, fulfillment_status FROM orders WHERE stripe_session_id = 'cs_keep_1'`)
      .first<{ id: string; fulfillment_status: string }>()
    assert.equal(beforeOrder?.fulfillment_status, 'delivered')

    // Now downstream fails on refund webhook
    downstreamMode = '500'
    h.charges.set('ch_keep_1', {
      id: 'ch_keep_1',
      payment_intent: 'pi_keep_1',
      amount: 1000,
      amount_refunded: 1000,
    })
    h.setNextEvent({
      id: 'evt_keep_refund',
      type: 'charge.refunded',
      data: { object: { id: 'ch_keep_1', payment_intent: 'pi_keep_1', amount: 1000, amount_refunded: 1000 } },
    })
    const refundRes = await h.req('/webhook', {
      method: 'POST',
      headers: { 'stripe-signature': 'valid_sig' },
      body: '{}',
    })
    assert.equal(refundRes.status, 502)

    // Fulfillment status MUST remain 'delivered'
    const afterOrder = await h.env.DB.prepare(`SELECT fulfillment_status FROM orders WHERE stripe_session_id = 'cs_keep_1'`)
      .first<{ fulfillment_status: string }>()
    assert.equal(afterOrder?.fulfillment_status, 'delivered')
  })
})
