import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { getOrderBySession } from '../src/db.ts'
import {
  defaultSendEmail,
  sendDigitalOrderEmail,
  sendResendEmail,
  type EmailMessage,
} from '../src/services/email.ts'
import { fulfillCheckoutSession } from '../src/services/stripe.ts'
import type { Bindings } from '../src/types.ts'

const MIGRATION_0001 = readFileSync(resolve(process.cwd(), 'migrations/0001_v2_initial.sql'), 'utf8')
const MIGRATION_0002 = readFileSync(resolve(process.cwd(), 'migrations/0002_plan_pricing.sql'), 'utf8')
const MIGRATION_0003 = readFileSync(resolve(process.cwd(), 'migrations/0003_orders_and_fulfillment.sql'), 'utf8')
const MIGRATION_0004 = readFileSync(resolve(process.cwd(), 'migrations/0004_order_email_sent_at.sql'), 'utf8')
const MIGRATION_SQL = [MIGRATION_0001, MIGRATION_0002, MIGRATION_0003, MIGRATION_0004].join('\n')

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

function makeEnv(db: D1Database): Bindings {
  return {
    DB: db,
    STRIPE_SECRET_KEY: 'sk_test_mock',
    STRIPE_WEBHOOK_SECRET: 'whsec_test_mock',
    BASE_URL: 'https://stripe.test.dev',
    RESEND_API_KEY: 're_secret_should_not_leak',
    RESEND_FROM_EMAIL: 'noreply@fwqaaq.com',
    RESEND_FROM_NAME: 'Billing',
    ADMIN_SECRET: 'admin_secret',
    SUPPORT_EMAIL: 'support@fwqaaq.com',
  }
}

test('sendResendEmail retries 429 and 5xx with stable Idempotency-Key, text, and reply_to', async () => {
  const db = createMockD1()
  const env = makeEnv(db)
  const calls: Array<{ url: string; headers: Record<string, string>; body: Record<string, unknown> }> = []
  const sleepCalls: number[] = []
  let attempt = 0

  await sendResendEmail(
    env,
    {
      from: 'Billing <noreply@fwqaaq.com>',
      to: 'buyer@example.com',
      subject: 'Order Confirmed',
      html: '<p>Hello</p>',
      text: 'Hello plain text',
      replyTo: 'product-support@fwqaaq.com',
      idempotencyKey: 'digital-order:ord_123',
    },
    {
      sleep: async (ms) => {
        sleepCalls.push(ms)
      },
      fetchImpl: async (input, init) => {
        attempt += 1
        const headers = (init?.headers ?? {}) as Record<string, string>
        const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
        calls.push({ url: String(input), headers, body })
        if (attempt === 1) {
          return new Response('rate limited', { status: 429 })
        }
        return new Response(JSON.stringify({ id: 'email_1' }), { status: 200 })
      },
    },
  )

  assert.equal(attempt, 2)
  assert.deepEqual(sleepCalls, [600])
  assert.equal(calls[0].headers['Idempotency-Key'], 'digital-order:ord_123')
  assert.equal(calls[1].headers['Idempotency-Key'], 'digital-order:ord_123')
  assert.equal(calls[1].body.text, 'Hello plain text')
  assert.equal(calls[1].body.reply_to, 'product-support@fwqaaq.com')
})

test('sendResendEmail does not retry non-429 4xx errors', async () => {
  const db = createMockD1()
  const env = makeEnv(db)
  const sleepCalls: number[] = []
  let attempt = 0

  await assert.rejects(
    () =>
      sendResendEmail(
        env,
        {
          from: 'Billing <noreply@fwqaaq.com>',
          to: 'bad@example.com',
          subject: 'Test',
          html: '<p>Hi</p>',
          text: 'Hi',
        },
        {
          sleep: async (ms) => {
            sleepCalls.push(ms)
          },
          fetchImpl: async () => {
            attempt += 1
            return new Response('validation error', { status: 422 })
          },
        },
      ),
    /Resend failed with status 422/,
  )

  assert.equal(attempt, 1)
  assert.deepEqual(sleepCalls, [])
})

test('sendResendEmail retries 5xx up to 2 times then fails and generates UUID idempotency key when omitted', async () => {
  const db = createMockD1()
  const env = makeEnv(db)
  const sleepCalls: number[] = []
  const keys: string[] = []

  await assert.rejects(
    () =>
      sendResendEmail(
        env,
        {
          from: 'Billing <noreply@fwqaaq.com>',
          to: 'buyer@example.com',
          subject: 'Test',
          html: '<p>Hi</p>',
        },
        {
          sleep: async (ms) => {
            sleepCalls.push(ms)
          },
          fetchImpl: async (_input, init) => {
            const headers = (init?.headers ?? {}) as Record<string, string>
            keys.push(headers['Idempotency-Key'])
            return new Response('upstream down', { status: 503 })
          },
        },
      ),
    /Resend failed with status 503/,
  )

  assert.equal(keys.length, 3)
  assert.deepEqual(sleepCalls, [600, 1500])
  assert.ok(keys[0].length > 10)
  assert.equal(keys[0], keys[1])
  assert.equal(keys[1], keys[2])
})

test('sendDigitalOrderEmail populates text body and replyTo from SUPPORT_EMAIL fallback', async () => {
  const db = createMockD1()
  const env = makeEnv(db)
  const captured: EmailMessage[] = []

  await sendDigitalOrderEmail(
    env,
    {
      to: 'buyer@example.com',
      product: {
        id: 'shop',
        name: 'Shop',
        kind: 'digital',
        key_prefix: 'SHP',
        allowed_origins: '[]',
        from_name: null,
        support_email: null,
        max_activations: 1,
        activation_redirect_template: null,
        stripe_product_id: 'prod_1',
        send_buyer_email: 1,
        fulfillment_webhook_url: null,
        fulfillment_webhook_secret: null,
        fulfillment_secret_enc: null,
        fulfillment_redirect_url: 'https://shop.test/done?order_id={{order_id}}',
        active: 1,
        created_at: '',
        updated_at: '',
      },
      planName: 'Digital Tier',
      order: {
        id: 'ord_digital_1',
        product_id: 'shop',
        plan_id: 'pln_1',
        plan_code: 'tier-1',
        kind: 'digital',
        mode: 'payment',
        status: 'paid',
        fulfillment_status: 'not_applicable',
        email: 'buyer@example.com',
        client_reference_id: null,
        external_item_id: 'item_1',
        external_item_name: 'Artbook',
        quantity: 1,
        amount_subtotal: 1900,
        amount_total: 1900,
        amount_refunded: 0,
        currency: 'usd',
        entitlements: '["artbook"]',
        metadata_json: '{}',
        stripe_session_id: 'cs_1',
        stripe_payment_intent_id: 'pi_1',
        stripe_customer_id: 'cus_1',
        stripe_sub_id: null,
        license_key: null,
        current_period_end: null,
        cancel_at_period_end: 0,
        fulfilled_at: null,
        email_sent_at: null,
        created_at: '',
        updated_at: '',
      },
      idempotencyKey: 'digital-order:ord_digital_1',
    },
    async (_env, msg) => {
      captured.push(msg)
    },
  )

  assert.equal(captured.length, 1)
  assert.equal(captured[0].replyTo, 'support@fwqaaq.com')
  assert.equal(captured[0].idempotencyKey, 'digital-order:ord_digital_1')
  assert.ok(captured[0].text?.includes('ord_digital_1'))
  assert.ok(captured[0].text?.includes('Artbook'))
  assert.ok(captured[0].text?.includes('support@fwqaaq.com'))
  assert.equal(typeof defaultSendEmail, 'function')
})

test('stripe digital order backfills email when email_sent_at is null and skips when already sent', async () => {
  const db = createMockD1()
  const env = makeEnv(db)
  await db
    .prepare(
      `INSERT INTO products (id, name, kind, send_buyer_email, active) VALUES ('shop', 'Shop', 'digital', 1, 1)`,
    )
    .run()
  await db
    .prepare(
      `INSERT INTO plans (id, product_id, code, name, mode, stripe_price_id, unit_amount, currency, active)
       VALUES ('pln_1', 'shop', 'tier-1', 'Tier 1', 'payment', 'price_1', 1900, 'usd', 1)`,
    )
    .run()

  const session = {
    id: 'cs_email_backfill',
    mode: 'payment',
    payment_status: 'paid',
    customer_details: { email: 'buyer@example.com' },
    customer_email: 'buyer@example.com',
    customer: 'cus_1',
    payment_intent: 'pi_1',
    subscription: null,
    amount_subtotal: 1900,
    amount_total: 1900,
    currency: 'usd',
    line_items: {
      data: [{ price: { id: 'price_1', currency: 'usd' }, quantity: 1, amount_subtotal: 1900 }],
    },
    client_reference_id: null,
    metadata: {
      product_id: 'shop',
      plan_id: 'pln_1',
      plan_code: 'tier-1',
    },
  } as unknown as import('stripe').default.Checkout.Session

  const mockStripe = {
    checkout: {
      sessions: {
        async retrieve() {
          return session
        },
      },
    },
  } as unknown as import('stripe').default

  let sendAttempt = 0
  const waitUntilTasks: Promise<unknown>[] = []
  const waitUntil = (p: Promise<unknown>) => {
    waitUntilTasks.push(p)
  }

  // 1. Initial fulfillment: email fails -> email_sent_at stays null
  await fulfillCheckoutSession(env, mockStripe, session, {
    waitUntil,
    emailSender: async () => {
      sendAttempt += 1
      throw new Error('temporary resend outage')
    },
  })
  await Promise.allSettled(waitUntilTasks.splice(0))

  assert.equal(sendAttempt, 1)
  let order = await getOrderBySession(db, 'cs_email_backfill')
  assert.ok(order)
  assert.equal(order.email_sent_at, null)

  // 2. Duplicate fulfillment: email_sent_at is null -> backfills email and records email_sent_at
  await fulfillCheckoutSession(env, mockStripe, session, {
    waitUntil,
    emailSender: async () => {
      sendAttempt += 1
    },
  })
  await Promise.allSettled(waitUntilTasks.splice(0))

  assert.equal(sendAttempt, 2)
  order = await getOrderBySession(db, 'cs_email_backfill')
  assert.ok(order?.email_sent_at)

  // 3. Third fulfillment: email_sent_at is already populated -> does not send again
  await fulfillCheckoutSession(env, mockStripe, session, {
    waitUntil,
    emailSender: async () => {
      sendAttempt += 1
    },
  })
  await Promise.allSettled(waitUntilTasks.splice(0))

  assert.equal(sendAttempt, 2)
})
