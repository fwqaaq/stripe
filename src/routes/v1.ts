import { Hono } from 'hono'
import type { Context } from 'hono'
import {
  getActiveProduct,
  getLicenseByKey,
  getPlanByCode,
  listPlansByProduct,
} from '../db.ts'
import { activateLicense, deactivateLicense, verifyLicense } from '../services/license-service.ts'
import { formatPlanPrice } from '../services/pricing.ts'
import {
  checkRateLimit,
  getClientIp,
  parseAllowedOrigins,
  parseEntitlements,
  renderActivationUrl,
  validateRedirectUrl,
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
}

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
    if (!product) return c.json({ error: 'Product not found.', code: 'PRODUCT_NOT_FOUND' }, 404)

    const plans = await listPlansByProduct(c.env.DB, product.id, true)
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
    },
  ) {
    const product = await getActiveProduct(c.env.DB, params.productId)
    if (!product) {
      return { ok: false as const, status: 404 as const, error: 'Product not found.', code: 'PRODUCT_NOT_FOUND' }
    }

    const activePlans = await listPlansByProduct(c.env.DB, product.id, true)
    const plan = params.planCode
      ? activePlans.find((p) => p.code === params.planCode) ?? null
      : activePlans[0] ?? null

    if (!plan) {
      return { ok: false as const, status: 404 as const, error: 'Active plan not found for this product.', code: 'PLAN_NOT_FOUND' }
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

    const stripe = createStripe(c.env.STRIPE_SECRET_KEY)
    const session = await stripe.checkout.sessions.create({
      line_items: [{ price: plan.stripe_price_id, quantity: 1 }],
      mode: plan.mode,
      success_url: successUrl,
      cancel_url: cancelUrl,
      customer_email: params.customerEmail?.trim() || undefined,
      client_reference_id: params.clientReferenceId?.trim() || undefined,
      metadata: {
        product_id: product.id,
        product_kind: product.kind,
        plan_id: plan.id,
        plan_code: plan.code,
        plan_name: plan.name,
      },
    })

    if (!session.url) {
      return { ok: false as const, status: 502 as const, error: 'Stripe did not return a checkout URL.', code: 'STRIPE_ERROR' }
    }

    return { ok: true as const, sessionId: session.id, url: session.url, planCode: plan.code }
  }

  router.get('/v1/checkout/:productId', async (c) => {
    try {
      const res = await createCheckoutSessionForPlan(c, {
        productId: c.req.param('productId'),
        planCode: c.req.query('plan') || undefined,
        customerEmail: c.req.query('email') || undefined,
        clientReferenceId: c.req.query('ref') || undefined,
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
      const res = await createCheckoutSessionForPlan(c, {
        productId: c.req.param('productId'),
        planCode: c.req.param('planCode'),
        customerEmail: c.req.query('email') || undefined,
        clientReferenceId: c.req.query('ref') || undefined,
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
      const body = await c.req.json<{
        productId?: string
        planCode?: string
        customerEmail?: string
        clientReferenceId?: string
        successUrl?: string
        cancelUrl?: string
      }>()
      if (!body.productId?.trim()) {
        return c.json({ error: 'productId is required.', code: 'MISSING_PARAMETERS' }, 400)
      }

      const res = await createCheckoutSessionForPlan(c, {
        productId: body.productId.trim(),
        planCode: body.planCode?.trim() || undefined,
        customerEmail: body.customerEmail,
        clientReferenceId: body.clientReferenceId,
        successUrl: body.successUrl,
        cancelUrl: body.cancelUrl,
      })
      if (!res.ok) return c.json({ error: res.error, code: res.code }, res.status)
      return c.json({ sessionId: res.sessionId, url: res.url, planCode: res.planCode }, 201)
    } catch (err) {
      console.error('[v1/checkout-sessions]', err)
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 500)
    }
  })

  router.get('/v1/checkout-sessions/:sessionId/status', async (c) => {
    try {
      const sessionId = c.req.param('sessionId').trim()
      if (!sessionId) return c.json({ status: 'pending' }, 400)

      const stripe = createStripe(c.env.STRIPE_SECRET_KEY)
      const session = await stripe.checkout.sessions.retrieve(sessionId)
      const result = await fulfillCheckoutSession(c.env, stripe, session, {
        emailSender,
        waitUntil: safeWaitUntil(c),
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

  router.post('/v1/licenses/verify', async (c) => {
    try {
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
      const ip = getClientIp(c)
      const rl = await checkRateLimit(c.env.DB, `portal:${ip}`, 10, 15 * 60, nowFn().getTime())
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
