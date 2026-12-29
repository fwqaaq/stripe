import { Hono } from 'hono'
import type { Context } from 'hono'
import {
  getActiveProduct,
  getDonationBySession,
  getLicenseByKey,
  getLicenseBySession,
  getOrderBySession,
  getPlanByCode,
  getPlanById,
  listPlansByProduct,
  listProductsWithApiAuthSecrets,
} from '../db.ts'
import { activateLicense, deactivateLicense, verifyLicense } from '../services/license-service.ts'
import { buildFulfillmentOrderPayload, type FetchLike } from '../services/fulfillment.ts'
import { formatPlanPrice } from '../services/pricing.ts'
import {
  checkRateLimit,
  decryptProjectSecret,
  getClientIp,
  isFulfillmentSecretApiAuthAllowed,
  parseAllowedOrigins,
  parseEntitlements,
  parseStatusTokenMeta,
  renderActivationUrl,
  renderFulfillmentRedirectUrl,
  validateRedirectUrl,
  verifyBearerSecret,
  verifyStatusToken,
} from '../services/security.ts'
import {
  fulfillCheckoutSession,
  mkStripe,
  type StripeFactory,
} from '../services/stripe.ts'
import { defaultSendEmail, type EmailSender } from '../services/email.ts'
import type { AppEnv, Plan } from '../types.ts'

export type RouteDeps = {
  createStripe?: StripeFactory
  emailSender?: EmailSender
  now?: () => Date
  fetchImpl?: FetchLike
  allowLocalhostWebhook?: boolean
}

const RESERVED_CHECKOUT_METADATA_KEYS = new Set([
  'product_id',
  'product_kind',
  'plan_id',
  'plan_code',
  'plan_name',
  'external_item_id',
  'external_item_name',
])

function serializePublicPlan(plan: Plan) {
  return {
    code: plan.code,
    name: plan.name,
    mode: plan.mode,
    unitAmount: plan.unit_amount,
    currency: plan.currency,
    billingInterval: plan.billing_interval,
    billingIntervalCount: plan.billing_interval_count,
    formattedPrice: formatPlanPrice(plan, 'en')?.fullText ?? null,
    entitlements: parseEntitlements(plan.entitlements),
    maxActivations: plan.max_activations,
  }
}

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

export function createV1Routes(deps?: RouteDeps): Hono<AppEnv> {
  const createStripe = deps?.createStripe ?? mkStripe
  const emailSender = deps?.emailSender ?? defaultSendEmail
  const nowFn = deps?.now ?? (() => new Date())
  const router = new Hono<AppEnv>()

  router.get('/v1/health', (c) => c.json({ ok: true, version: '2.0.0' }))

  router.get('/v1/products/:productId', async (c) => {
    const product = await getActiveProduct(c.env.DB, c.req.param('productId'))
    if (!product || product.public_checkout === 0) {
      c.header('X-Robots-Tag', 'noindex, nofollow')
      return c.json({ error: 'Product not found.', code: 'PRODUCT_NOT_FOUND' }, 404)
    }

    const plans = (await listPlansByProduct(c.env.DB, product.id, true)).filter((p) => p.is_public === 1)
    return c.json({
      id: product.id,
      name: product.name,
      kind: product.kind,
      maxActivations: product.max_activations,
      plans: plans.map(serializePublicPlan),
    })
  })

  async function createCheckoutSessionForPlan(
    c: Context<AppEnv>,
    params: {
      productId: string
      planCode?: string
      customerEmail?: string
      clientReferenceId?: string
      successUrl?: string
      cancelUrl?: string
      externalItemId?: unknown
      externalItemName?: unknown
      quantity?: unknown
      allowPromotionCodes?: unknown
      metadata?: unknown
      authHeader?: string
      isBrowserGet?: boolean
    },
  ) {
    let externalItemId: string | undefined
    if (params.externalItemId !== undefined && params.externalItemId !== null) {
      if (typeof params.externalItemId !== 'string') {
        return { ok: false as const, status: 400 as const, error: 'externalItemId must be a string.', code: 'INVALID_PARAMETERS' }
      }
      const trimmed = params.externalItemId.trim()
      if (trimmed.length > 128) {
        return { ok: false as const, status: 400 as const, error: 'externalItemId must be at most 128 characters.', code: 'INVALID_PARAMETERS' }
      }
      if (trimmed) externalItemId = trimmed
    }

    let externalItemName: string | undefined
    if (params.externalItemName !== undefined && params.externalItemName !== null) {
      if (typeof params.externalItemName !== 'string') {
        return { ok: false as const, status: 400 as const, error: 'externalItemName must be a string.', code: 'INVALID_PARAMETERS' }
      }
      const trimmed = params.externalItemName.trim()
      if (trimmed.length > 200) {
        return { ok: false as const, status: 400 as const, error: 'externalItemName must be at most 200 characters.', code: 'INVALID_PARAMETERS' }
      }
      if (trimmed) externalItemName = trimmed
    }

    let quantity = 1
    if (params.quantity !== undefined && params.quantity !== null) {
      if (typeof params.quantity !== 'number' || !Number.isInteger(params.quantity) || params.quantity < 1 || params.quantity > 9999) {
        return { ok: false as const, status: 400 as const, error: 'quantity must be an integer between 1 and 9999.', code: 'INVALID_PARAMETERS' }
      }
      quantity = params.quantity
    }

    let allowPromotionCodes: boolean | undefined
    if (params.allowPromotionCodes !== undefined && params.allowPromotionCodes !== null) {
      if (typeof params.allowPromotionCodes !== 'boolean') {
        return { ok: false as const, status: 400 as const, error: 'allowPromotionCodes must be a boolean.', code: 'INVALID_PARAMETERS' }
      }
      allowPromotionCodes = params.allowPromotionCodes
    }

    const customMetadata: Record<string, string> = {}
    if (params.metadata !== undefined && params.metadata !== null) {
      if (typeof params.metadata !== 'object' || Array.isArray(params.metadata)) {
        return { ok: false as const, status: 400 as const, error: 'metadata must be a plain string key-value object.', code: 'INVALID_PARAMETERS' }
      }
      const entries = Object.entries(params.metadata as Record<string, unknown>)
      if (entries.length > 40) {
        return { ok: false as const, status: 400 as const, error: 'metadata supports at most 40 custom keys.', code: 'INVALID_PARAMETERS' }
      }
      for (const [rawKey, rawValue] of entries) {
        const key = rawKey.trim()
        if (!key || key.length > 40) {
          return { ok: false as const, status: 400 as const, error: 'metadata keys must be 1 to 40 characters.', code: 'INVALID_PARAMETERS' }
        }
        if (RESERVED_CHECKOUT_METADATA_KEYS.has(key)) {
          return { ok: false as const, status: 400 as const, error: `metadata key '${key}' is reserved.`, code: 'RESERVED_METADATA_KEY' }
        }
        if (typeof rawValue !== 'string' || rawValue.length > 500) {
          return { ok: false as const, status: 400 as const, error: `metadata['${key}'] must be a string up to 500 characters.`, code: 'INVALID_PARAMETERS' }
        }
        customMetadata[key] = rawValue
      }
    }

    const product = await getActiveProduct(c.env.DB, params.productId)
    if (!product) {
      return { ok: false as const, status: 404 as const, error: 'Product not found.', code: 'PRODUCT_NOT_FOUND' }
    }

    let authenticated = false
    if (params.authHeader) {
      const masterKey = c.env.FULFILLMENT_MASTER_KEY?.trim()
      if (!masterKey) {
        return {
          ok: false as const,
          status: 500 as const,
          error: 'FULFILLMENT_MASTER_KEY is not configured.',
          code: 'FULFILLMENT_MASTER_KEY_NOT_CONFIGURED',
        }
      }
      const allowFulfillmentFallback = isFulfillmentSecretApiAuthAllowed(c.env)
      const encryptedSecrets = [
        product.api_key_enc,
        allowFulfillmentFallback ? product.fulfillment_secret_enc : null,
      ].filter((v): v is string => Boolean(v))

      if (encryptedSecrets.length === 0) {
        return {
          ok: false as const,
          status: product.public_checkout === 0 ? (503 as const) : (401 as const),
          error:
            product.public_checkout === 0
              ? 'API key or fulfillment secret is not configured for this API-only product.'
              : 'Unauthorized.',
          code: product.public_checkout === 0 ? 'FULFILLMENT_SECRET_NOT_CONFIGURED' : 'UNAUTHORIZED',
        }
      }

      let matched = false
      let decryptError = false
      for (const encryptedSecret of encryptedSecrets) {
        try {
          const expectedSecret = await decryptProjectSecret(encryptedSecret, masterKey)
          if (verifyBearerSecret(params.authHeader, expectedSecret)) {
            matched = true
          }
        } catch {
          decryptError = true
        }
      }
      if (!matched) {
        if (decryptError) {
          return {
            ok: false as const,
            status: 500 as const,
            error: 'Failed to verify product API key or fulfillment secret.',
            code: 'FULFILLMENT_SECRET_DECRYPT_FAILED',
          }
        }
        return { ok: false as const, status: 401 as const, error: 'Unauthorized.', code: 'UNAUTHORIZED' }
      }
      authenticated = true
    }

    if (!authenticated && product.public_checkout === 0) {
      if (params.isBrowserGet) {
        return {
          ok: false as const,
          status: 403 as const,
          error: 'Public checkout is disabled for this product.',
          code: 'PUBLIC_CHECKOUT_DISABLED',
        }
      }
      return {
        ok: false as const,
        status: 401 as const,
        error: 'Authorization required for API-only checkout.',
        code: 'CHECKOUT_AUTH_REQUIRED',
      }
    }

    const activePlans = await listPlansByProduct(c.env.DB, product.id, true)
    let plan: Plan | null = null
    if (params.planCode) {
      plan = activePlans.find((p) => p.code === params.planCode) ?? null
      if (!plan) {
        return { ok: false as const, status: 404 as const, error: 'Active plan not found for this product.', code: 'PLAN_NOT_FOUND' }
      }
      if (!authenticated && plan.is_public === 0) {
        if (params.isBrowserGet) {
          return {
            ok: false as const,
            status: 403 as const,
            error: 'Public checkout is disabled for this plan.',
            code: 'PUBLIC_CHECKOUT_DISABLED',
          }
        }
        return {
          ok: false as const,
          status: 401 as const,
          error: 'Authorization required for API-only checkout.',
          code: 'CHECKOUT_AUTH_REQUIRED',
        }
      }
    } else {
      if (activePlans.length === 0) {
        return { ok: false as const, status: 404 as const, error: 'Active plan not found for this product.', code: 'PLAN_NOT_FOUND' }
      }
      plan = authenticated ? activePlans[0] : activePlans.find((p) => p.is_public === 1) ?? null
      if (!plan) {
        if (params.isBrowserGet) {
          return {
            ok: false as const,
            status: 403 as const,
            error: 'Public checkout is disabled for this product.',
            code: 'PUBLIC_CHECKOUT_DISABLED',
          }
        }
        return {
          ok: false as const,
          status: 401 as const,
          error: 'Authorization required for API-only checkout.',
          code: 'CHECKOUT_AUTH_REQUIRED',
        }
      }
    }

    const baseUrl = c.env.BASE_URL.replace(/\/+$/, '')
    const defaultSuccess = `${baseUrl}/p/${encodeURIComponent(product.id)}/success?session_id={CHECKOUT_SESSION_ID}`
    const defaultCancel = `${baseUrl}/p/${encodeURIComponent(product.id)}/cancel`
    const allowedOrigins = parseAllowedOrigins(product.allowed_origins)

    let successUrl = defaultSuccess
    if (params.successUrl) {
      const validated = validateRedirectUrl(params.successUrl, allowedOrigins)
      if (!validated) {
        return {
          ok: false as const,
          status: 400 as const,
          error: 'successUrl origin is not allowed for this product.',
          code: 'INVALID_REDIRECT_URL',
        }
      }
      successUrl = validated
    }

    let cancelUrl = defaultCancel
    if (params.cancelUrl) {
      const validated = validateRedirectUrl(params.cancelUrl, allowedOrigins)
      if (!validated) {
        return {
          ok: false as const,
          status: 400 as const,
          error: 'cancelUrl origin is not allowed for this product.',
          code: 'INVALID_REDIRECT_URL',
        }
      }
      cancelUrl = validated
    }

    const sessionMetadata: Record<string, string> = {
      ...customMetadata,
      product_id: product.id,
      product_kind: product.kind,
      plan_id: plan.id,
      plan_code: plan.code,
      plan_name: plan.name,
      quantity: String(quantity),
    }
    if (externalItemId) sessionMetadata.external_item_id = externalItemId
    if (externalItemName) sessionMetadata.external_item_name = externalItemName

    const stripe = createStripe(c.env.STRIPE_SECRET_KEY)
    const displayName = product.checkout_display_name?.trim() || undefined
    const descriptor = product.statement_descriptor?.trim() || undefined
    const paymentIntentData =
      plan.mode === 'payment' && (externalItemName || descriptor)
        ? {
            ...(externalItemName ? { description: externalItemName } : {}),
            ...(descriptor
              ? {
                  // Non-card charges use the full descriptor; card charges
                  // append the suffix to the account statement prefix.
                  statement_descriptor: descriptor,
                  statement_descriptor_suffix: descriptor,
                }
              : {}),
          }
        : undefined
    const session = await stripe.checkout.sessions.create({
      line_items: [{ price: plan.stripe_price_id, quantity }],
      mode: plan.mode,
      success_url: successUrl,
      cancel_url: cancelUrl,
      customer_email: params.customerEmail?.trim() || undefined,
      client_reference_id: params.clientReferenceId?.trim() || undefined,
      ...(allowPromotionCodes !== undefined ? { allow_promotion_codes: allowPromotionCodes } : {}),
      ...(displayName ? { branding_settings: { display_name: displayName } } : {}),
      ...(externalItemName
        ? {
            custom_text: {
              submit: {
                message: externalItemName,
              },
            },
          }
        : {}),
      ...(paymentIntentData ? { payment_intent_data: paymentIntentData } : {}),
      metadata: sessionMetadata,
    })

    if (!session.url) {
      return { ok: false as const, status: 502 as const, error: 'Stripe did not return a checkout URL.', code: 'STRIPE_ERROR' }
    }

    return { ok: true as const, sessionId: session.id, url: session.url, planCode: plan.code }
  }

  async function enforceIpRateLimit(
    c: Context<AppEnv>,
    bucketPrefix: string,
    limit: number,
    windowSeconds: number,
  ): Promise<{ allowed: true } | { allowed: false; retryAfterSeconds: number }> {
    const ip = getClientIp(c)
    const rl = await checkRateLimit(c.env.DB, `${bucketPrefix}:${ip}`, limit, windowSeconds, nowFn().getTime())
    if (!rl.allowed) {
      c.header('Retry-After', String(rl.retryAfterSeconds))
      return { allowed: false, retryAfterSeconds: rl.retryAfterSeconds }
    }
    return { allowed: true }
  }

  router.get('/v1/checkout/:productId', async (c) => {
    try {
      const rl = await enforceIpRateLimit(c, 'checkout:ip', 30, 60)
      if (!rl.allowed) {
        return c.json({ error: 'Too many requests. Please try again later.', code: 'RATE_LIMITED' }, 429)
      }
      const res = await createCheckoutSessionForPlan(c, {
        productId: c.req.param('productId'),
        planCode: c.req.query('plan') || undefined,
        customerEmail: c.req.query('email') || undefined,
        clientReferenceId: c.req.query('ref') || undefined,
        isBrowserGet: true,
      })
      if (!res.ok) return c.json({ error: res.error, code: res.code }, res.status)
      return c.redirect(res.url, 303)
    } catch (err) {
      console.error('[v1/checkout]', err)
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 500)
    }
  })

  router.get('/v1/checkout/:productId/:planCode', async (c) => {
    try {
      const rl = await enforceIpRateLimit(c, 'checkout:ip', 30, 60)
      if (!rl.allowed) {
        return c.json({ error: 'Too many requests. Please try again later.', code: 'RATE_LIMITED' }, 429)
      }
      const res = await createCheckoutSessionForPlan(c, {
        productId: c.req.param('productId'),
        planCode: c.req.param('planCode'),
        customerEmail: c.req.query('email') || undefined,
        clientReferenceId: c.req.query('ref') || undefined,
        isBrowserGet: true,
      })
      if (!res.ok) return c.json({ error: res.error, code: res.code }, res.status)
      return c.redirect(res.url, 303)
    } catch (err) {
      console.error('[v1/checkout/plan]', err)
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 500)
    }
  })

  router.post('/v1/checkout-sessions', async (c) => {
    try {
      const rl = await enforceIpRateLimit(c, 'checkout:ip', 30, 60)
      if (!rl.allowed) {
        return c.json({ error: 'Too many requests. Please try again later.', code: 'RATE_LIMITED' }, 429)
      }
      const body = await c.req.json<{
        productId?: string
        planCode?: string
        customerEmail?: string
        clientReferenceId?: string
        successUrl?: string
        cancelUrl?: string
        externalItemId?: unknown
        externalItemName?: unknown
        quantity?: unknown
        allowPromotionCodes?: unknown
        metadata?: unknown
      }>()
      if (!body.productId?.trim()) {
        return c.json({ error: 'productId is required.', code: 'MISSING_PARAMETERS' }, 400)
      }

      const authHeader = c.req.header('authorization')?.trim() || undefined
      const res = await createCheckoutSessionForPlan(c, {
        productId: body.productId.trim(),
        planCode: body.planCode?.trim() || undefined,
        customerEmail: body.customerEmail,
        clientReferenceId: body.clientReferenceId,
        successUrl: body.successUrl,
        cancelUrl: body.cancelUrl,
        externalItemId: body.externalItemId,
        externalItemName: body.externalItemName,
        quantity: body.quantity,
        allowPromotionCodes: body.allowPromotionCodes,
        metadata: body.metadata,
        authHeader,
      })
      if (!res.ok) return c.json({ error: res.error, code: res.code }, res.status)
      return c.json({ sessionId: res.sessionId, url: res.url, planCode: res.planCode }, 201)
    } catch (err) {
      console.error('[v1/checkout-sessions]', err)
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 500)
    }
  })

  async function authenticateProductBearer(
    db: D1Database,
    env: AppEnv['Bindings'],
    authHeader: string | undefined,
  ): Promise<string | null> {
    const trimmedKey = env.FULFILLMENT_MASTER_KEY?.trim()
    if (!authHeader || !trimmedKey) return null
    const allowFulfillmentFallback = isFulfillmentSecretApiAuthAllowed(env)
    const candidates = await listProductsWithApiAuthSecrets(db)
    let authedProductId: string | null = null
    for (const candidate of candidates) {
      if (candidate.api_key_enc) {
        try {
          const plaintextApiKey = await decryptProjectSecret(candidate.api_key_enc, trimmedKey)
          if (verifyBearerSecret(authHeader, plaintextApiKey)) {
            authedProductId = candidate.id
          }
        } catch {
          // Ignore malformed/unreadable secret entries for non-matching products
        }
      }
      if (allowFulfillmentFallback && candidate.fulfillment_secret_enc) {
        try {
          const plaintextSecret = await decryptProjectSecret(candidate.fulfillment_secret_enc, trimmedKey)
          if (verifyBearerSecret(authHeader, plaintextSecret)) {
            authedProductId = candidate.id
          }
        } catch {
          // Ignore malformed/unreadable secret entries for non-matching products
        }
      }
    }
    return authedProductId
  }

  router.get('/v1/checkout-sessions/:sessionId/status', async (c) => {
    try {
      const rl = await enforceIpRateLimit(c, 'status:ip', 60, 5 * 60)
      if (!rl.allowed) {
        return c.json({ error: 'Too many requests. Please try again later.', code: 'RATE_LIMITED' }, 429)
      }

      const sessionId = c.req.param('sessionId').trim()
      if (!sessionId) return c.json({ error: 'sessionId is required.', code: 'MISSING_PARAMETERS' }, 400)

      const authHeader = c.req.header('authorization')?.trim()
      const statusToken = c.req.query('st')?.trim()
      if (!authHeader && !statusToken) {
        return c.json({ error: 'Unauthorized.', code: 'UNAUTHORIZED' }, 401)
      }

      const nowSec = Math.floor(nowFn().getTime() / 1000)
      let authedProductId: string | null = null
      if (authHeader) {
        authedProductId = await authenticateProductBearer(c.env.DB, c.env, authHeader)
        if (!authedProductId) {
          return c.json({ error: 'Unauthorized.', code: 'UNAUTHORIZED' }, 401)
        }
      } else if (!parseStatusTokenMeta(statusToken, nowSec)) {
        return c.json({ error: 'Unauthorized.', code: 'UNAUTHORIZED' }, 401)
      }

      const existingOrder = await getOrderBySession(c.env.DB, sessionId)
      const existingLicense = existingOrder ? null : await getLicenseBySession(c.env.DB, sessionId)
      const existingDonation =
        existingOrder || existingLicense ? null : await getDonationBySession(c.env.DB, sessionId)
      let sessionProductId =
        existingOrder?.product_id ?? existingLicense?.product_id ?? existingDonation?.product_id ?? null

      const stripe = createStripe(c.env.STRIPE_SECRET_KEY)
      let session: Awaited<ReturnType<typeof stripe.checkout.sessions.retrieve>> | null = null
      try {
        session = await stripe.checkout.sessions.retrieve(sessionId)
        if (!sessionProductId) {
          sessionProductId = session.metadata?.product_id?.trim() || null
        }
      } catch (err) {
        console.error('[v1/checkout-sessions/status retrieve]', err)
      }

      if (authedProductId) {
        if (sessionProductId && sessionProductId !== authedProductId) {
          return c.json({ error: 'Unauthorized.', code: 'UNAUTHORIZED' }, 401)
        }
        if (!sessionProductId && !session) {
          return c.json({ status: 'pending' })
        }
        if (sessionProductId !== authedProductId) {
          return c.json({ error: 'Unauthorized.', code: 'UNAUTHORIZED' }, 401)
        }
      } else {
        if (
          !sessionProductId ||
          !(await verifyStatusToken(c.env, statusToken, sessionId, sessionProductId, nowSec))
        ) {
          return c.json({ error: 'Unauthorized.', code: 'UNAUTHORIZED' }, 401)
        }
      }

      if (!session) {
        return c.json({ status: 'pending' })
      }

      const waitUntil = safeWaitUntil(c)
      const result = await fulfillCheckoutSession(c.env, stripe, session, {
        emailSender,
        waitUntil,
        fetchImpl: deps?.fetchImpl,
        allowLocalhost: deps?.allowLocalhostWebhook,
        nowSec,
      })

      if (result.status !== 'ready') {
        return c.json({ status: 'pending' })
      }
      if (result.kind === 'donation') {
        return c.json({
          status: 'ready',
          kind: 'donation',
          productId: result.product.id,
          planName: result.planName,
          email: result.donation.email,
        })
      }
      if (result.kind === 'digital') {
        return c.json({
          status: 'ready',
          kind: 'digital',
          productId: result.product.id,
          orderId: result.order.id,
          orderStatus: result.order.status,
          fulfillmentStatus: result.order.fulfillment_status,
          planCode: result.order.plan_code,
          planName: result.planName,
          email: result.order.email,
          externalItemId: result.order.external_item_id,
          externalItemName: result.order.external_item_name,
          quantity: result.order.quantity,
          amountSubtotal: result.order.amount_subtotal,
          amountTotal: result.order.amount_total,
          currency: result.order.currency,
          redirectUrl: renderFulfillmentRedirectUrl(result.product.fulfillment_redirect_url, result.order),
        })
      }

      return c.json({
        status: 'ready',
        kind: 'license',
        productId: result.product.id,
        planCode: result.license.plan_code,
        planName: result.planName,
        licenseKey: result.license.key,
        email: result.license.email,
        activationUrl: renderActivationUrl(result.product.activation_redirect_template, result.license.key),
      })
    } catch (err) {
      console.error('[v1/checkout-sessions/status]', err)
      return c.json({ status: 'pending' })
    }
  })

  router.get('/v1/orders/by-session/:sessionId', async (c) => {
    try {
      const rl = await enforceIpRateLimit(c, 'orders_pull:ip', 60, 60)
      if (!rl.allowed) {
        return c.json({ error: 'Too many requests. Please try again later.', code: 'RATE_LIMITED' }, 429)
      }

      const authHeader = c.req.header('authorization')
      const authedProductId = await authenticateProductBearer(
        c.env.DB,
        c.env,
        authHeader,
      )
      if (!authedProductId) {
        return c.json({ error: 'Unauthorized.', code: 'UNAUTHORIZED' }, 401)
      }

      const sessionId = c.req.param('sessionId').trim()
      if (!sessionId) {
        return c.json({ error: 'sessionId is required.', code: 'MISSING_PARAMETERS' }, 400)
      }

      let order = await getOrderBySession(c.env.DB, sessionId)
      let planName: string | null = null

      if (order) {
        if (order.product_id !== authedProductId) {
          return c.json({ error: 'Order not found.', code: 'ORDER_NOT_FOUND' }, 404)
        }
        const plan = order.plan_id
          ? await getPlanById(c.env.DB, order.plan_id)
          : await getPlanByCode(c.env.DB, order.product_id, order.plan_code)
        planName = plan?.name ?? null
      } else {
        const stripe = createStripe(c.env.STRIPE_SECRET_KEY)
        const session = await stripe.checkout.sessions.retrieve(sessionId)
        if (session.metadata?.product_id?.trim() !== authedProductId) {
          return c.json({ error: 'Order not found.', code: 'ORDER_NOT_FOUND' }, 404)
        }
        const result = await fulfillCheckoutSession(c.env, stripe, session, {
          emailSender,
          waitUntil: safeWaitUntil(c),
          fetchImpl: deps?.fetchImpl,
          allowLocalhost: deps?.allowLocalhostWebhook,
          nowSec: Math.floor(nowFn().getTime() / 1000),
        })
        if (result.status === 'unpaid') {
          return c.json({ error: 'Checkout session has not been paid yet.', code: 'SESSION_UNPAID' }, 409)
        }
        if (result.status !== 'ready') {
          return c.json({ error: 'Order not found.', code: 'ORDER_NOT_FOUND' }, 404)
        }
        order = result.order
        planName = result.planName
      }

      return c.json({
        order: buildFulfillmentOrderPayload(order, planName),
      })
    } catch (err) {
      console.error('[v1/orders/by-session]', err)
      return c.json({ error: 'Order not found.', code: 'ORDER_NOT_FOUND' }, 404)
    }
  })

  router.post('/v1/licenses/verify', async (c) => {
    try {
      const rl = await enforceIpRateLimit(c, 'verify:ip', 60, 60)
      if (!rl.allowed) {
        return c.json(
          { valid: false, code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' },
          429,
        )
      }
      const body = await c.req.json<{
        productId?: string
        licenseKey?: string
        instanceId?: string
        requiredEntitlement?: string
      }>()
      const result = await verifyLicense(c.env.DB, body, nowFn())
      if (!result.valid) {
        const { httpStatus, ...payload } = result
        return c.json(payload, httpStatus)
      }
      return c.json(result, 200)
    } catch (err) {
      console.error('[v1/licenses/verify]', err)
      return c.json({ valid: false, code: 'INTERNAL_ERROR', message: 'Invalid JSON or server error.' }, 400)
    }
  })

  router.post('/v1/licenses/activate', async (c) => {
    try {
      const rl = await enforceIpRateLimit(c, 'activate:ip', 30, 15 * 60)
      if (!rl.allowed) {
        return c.json(
          { valid: false, code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' },
          429,
        )
      }
      const body = await c.req.json<{
        productId?: string
        licenseKey?: string
        instanceId?: string
        instanceName?: string
      }>()
      const result = await activateLicense(c.env.DB, body, nowFn())
      if (!result.valid) {
        const { httpStatus, ...payload } = result
        return c.json(payload, httpStatus)
      }
      return c.json(result, 200)
    } catch (err) {
      console.error('[v1/licenses/activate]', err)
      return c.json({ valid: false, code: 'INTERNAL_ERROR', message: 'Invalid JSON or server error.' }, 400)
    }
  })

  router.post('/v1/licenses/deactivate', async (c) => {
    try {
      const rl = await enforceIpRateLimit(c, 'deactivate:ip', 30, 15 * 60)
      if (!rl.allowed) {
        return c.json(
          { ok: false, code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' },
          429,
        )
      }
      const body = await c.req.json<{
        productId?: string
        licenseKey?: string
        instanceId?: string
      }>()
      const result = await deactivateLicense(c.env.DB, body)
      if (!result.ok) {
        const { httpStatus, ...payload } = result
        return c.json(payload, httpStatus)
      }
      return c.json(result, 200)
    } catch (err) {
      console.error('[v1/licenses/deactivate]', err)
      return c.json({ ok: false, code: 'INTERNAL_ERROR', message: 'Invalid JSON or server error.' }, 400)
    }
  })

  router.post('/v1/portal', async (c) => {
    try {
      const rl = await enforceIpRateLimit(c, 'portal', 10, 15 * 60)
      if (!rl.allowed) {
        return c.json({ error: 'Too many requests. Please try again later.', code: 'RATE_LIMITED' }, 429)
      }

      const body = await c.req.json<{
        productId?: string
        licenseKey?: string
        returnUrl?: string
      }>()
      const productId = body.productId?.trim()
      const key = body.licenseKey?.trim().toUpperCase()
      if (!productId || !key) {
        return c.json({ error: 'productId and licenseKey are required.', code: 'MISSING_PARAMETERS' }, 400)
      }

      const product = await getActiveProduct(c.env.DB, productId)
      if (!product) return c.json({ error: 'Product not found.', code: 'PRODUCT_NOT_FOUND' }, 404)

      const license = await getLicenseByKey(c.env.DB, productId, key)
      if (!license || !license.stripe_customer_id) {
        return c.json(
          { error: 'No Stripe billing customer found for this license.', code: 'CUSTOMER_NOT_FOUND' },
          404,
        )
      }

      const baseUrl = c.env.BASE_URL.replace(/\/+$/, '')
      let returnUrl = `${baseUrl}/p/${encodeURIComponent(product.id)}`
      if (body.returnUrl) {
        const allowed = parseAllowedOrigins(product.allowed_origins)
        const validated = validateRedirectUrl(body.returnUrl, allowed)
        if (!validated) {
          return c.json({ error: 'returnUrl origin is not allowed.', code: 'INVALID_REDIRECT_URL' }, 400)
        }
        returnUrl = validated
      }

      const stripe = createStripe(c.env.STRIPE_SECRET_KEY)
      const portal = await stripe.billingPortal.sessions.create({
        customer: license.stripe_customer_id,
        return_url: returnUrl,
      })

      return c.json({ url: portal.url })
    } catch (err) {
      console.error('[v1/portal]', err)
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 500)
    }
  })

  // Keep plan lookup helper referenced cleanly if needed in future
  void getPlanByCode

  return router
}
