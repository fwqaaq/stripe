import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, it } from 'node:test'
import type Stripe from 'stripe'
import { createApp } from '../src/index.ts'
import {
  addBillingInterval,
  computeDefaultLicenseExpiresAt,
  resolvePlanBillingCycle,
} from '../src/services/pricing.ts'
import type { Bindings } from '../src/types.ts'

const MIGRATION_SQL = [
  readFileSync(resolve(process.cwd(), 'migrations/0001_v2_initial.sql'), 'utf8'),
  readFileSync(resolve(process.cwd(), 'migrations/0002_plan_pricing.sql'), 'utf8'),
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

function createHarness(options?: { now?: () => Date }) {
  const db = createMockD1()
  const sentEmails: Array<{ from: string; to: string; subject: string; html: string }> = []
  const checkoutSessions = new Map<string, Record<string, unknown>>()
  const subscriptions = new Map<string, Record<string, unknown>>()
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
  }

  const app = createApp({
    createStripe: () => mockStripe,
    emailSender: async (_e, message) => {
      sentEmails.push(message)
    },
    now: options?.now,
  })

  const req = (path: string, init?: RequestInit) => app.request(path, init, env)

  return {
    app,
    env,
    req,
    sentEmails,
    checkoutSessions,
    subscriptions,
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
      metadata: { product_id: 'app-x', plan_code: 'pro-monthly', plan_id: 'app-x:pro-monthly', plan_name: 'Pro Monthly' },
    }
    h.checkoutSessions.set('cs_test_1', paidSession)

    // User lands on /p/app-x/success BEFORE webhook arrives -> fallback fulfillment immediately issues key!
    const successRes = await h.req('/p/app-x/success?session_id=cs_test_1')
    assert.equal(successRes.status, 200)
    const successHtml = await successRes.text()
    const keyMatch = successHtml.match(/APPX-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}/)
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
