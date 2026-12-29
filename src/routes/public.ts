import { Hono } from 'hono'
import type { Context } from 'hono'
import {
  getActiveProduct,
  getDonationBySession,
  getLatestActiveLicenseByEmail,
  getLicenseByKey,
  getLicenseBySession,
  getOrderById,
  getOrderBySession,
  getPlanByCode,
  getPlanById,
  listPlansByProduct,
} from '../db.ts'
import {
  cancelPage,
  digitalNoLicensePage,
  digitalNoPortalPage,
  digitalPortalFormPage,
  digitalSuccessPage,
  donationNoLicensePage,
  donationSuccessPage,
  landingPage,
  pendingPage,
  portalFormPage,
  privacyPage,
  resendKeyPage,
  successPage,
} from '../pages.ts'
import { defaultSendEmail, sendLicenseEmail } from '../services/email.ts'
import {
  checkRateLimit,
  getClientIp,
  renderActivationUrl,
  renderFulfillmentRedirectUrl,
  signStatusToken,
} from '../services/security.ts'
import { fulfillCheckoutSession, mkStripe } from '../services/stripe.ts'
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

export function createPublicPageRoutes(deps?: RouteDeps): Hono<AppEnv> {
  const createStripe = deps?.createStripe ?? mkStripe
  const emailSender = deps?.emailSender ?? defaultSendEmail
  const nowFn = deps?.now ?? (() => new Date())
  const router = new Hono<AppEnv>()

  const rejectApiOnlyProduct = (c: Context<AppEnv>) => {
    c.header('X-Robots-Tag', 'noindex, nofollow')
    return c.json({ error: 'Product not found.', code: 'PRODUCT_NOT_FOUND' }, 404)
  }

  router.get('/p/:productId', async (c) => {
    const product = await getActiveProduct(c.env.DB, c.req.param('productId'))
    if (!product || product.public_checkout === 0) {
      return rejectApiOnlyProduct(c)
    }
    const plans = (await listPlansByProduct(c.env.DB, product.id, true)).filter((p) => p.is_public === 1)
    return c.html(landingPage(product, plans, c.env.BASE_URL))
  })

  router.get('/p/:productId/success', async (c) => {
    const productId = c.req.param('productId')
    const product = await getActiveProduct(c.env.DB, productId)
    if (!product || product.public_checkout === 0) {
      return rejectApiOnlyProduct(c)
    }

    const productName = product.name
    const kind = product.kind
    const sessionId = c.req.query('session_id')?.trim()
    const baseUrl = c.env.BASE_URL.replace(/\/+$/, '')
    const backUrl = `${baseUrl}/p/${encodeURIComponent(product.id)}`

    if (sessionId) {
      const existingOrder = await getOrderBySession(c.env.DB, sessionId)
      if (existingOrder && existingOrder.product_id !== product.id) {
        return c.json({ error: 'Order not found.', code: 'ORDER_NOT_FOUND' }, 404)
      }

      if (kind === 'donation') {
        const existing = await getDonationBySession(c.env.DB, sessionId)
        if (existing) {
          if (existing.product_id !== product.id) {
            return c.json({ error: 'Order not found.', code: 'ORDER_NOT_FOUND' }, 404)
          }
          const plan = await getPlanByCode(c.env.DB, product.id, existing.plan_code)
          return c.html(donationSuccessPage(product.name, existing.email, plan?.name ?? existing.plan_code, backUrl))
        }
      } else if (kind === 'digital') {
        if (existingOrder) {
          const plan = existingOrder.plan_id
            ? await getPlanById(c.env.DB, existingOrder.plan_id)
            : await getPlanByCode(c.env.DB, product.id, existingOrder.plan_code)
          return c.html(
            digitalSuccessPage({
              order: existingOrder,
              productName: product.name,
              planName: plan?.name ?? existingOrder.plan_code,
              redirectUrl: renderFulfillmentRedirectUrl(product.fulfillment_redirect_url, existingOrder),
              portalUrl:
                existingOrder.mode === 'subscription' ? `${baseUrl}/p/${encodeURIComponent(product.id)}/portal` : null,
              backUrl,
            }),
          )
        }
      } else {
        const existing = await getLicenseBySession(c.env.DB, sessionId)
        if (existing) {
          if (existing.product_id !== product.id) {
            return c.json({ error: 'Order not found.', code: 'ORDER_NOT_FOUND' }, 404)
          }
          const plan = await getPlanByCode(c.env.DB, product.id, existing.plan_code)
          return c.html(
            successPage({
              key: existing.key,
              email: existing.email,
              productName: product.name,
              planName: plan?.name ?? existing.plan_code,
              activationUrl: renderActivationUrl(product.activation_redirect_template, existing.key),
              portalUrl: existing.mode === 'subscription' ? `${baseUrl}/p/${encodeURIComponent(product.id)}/portal` : null,
              backUrl,
            }),
          )
        }
      }

      // Synchronous fallback fulfillment if webhook has not arrived yet
      let crossProductMismatch = false
      try {
        const stripe = createStripe(c.env.STRIPE_SECRET_KEY)
        const session = await stripe.checkout.sessions.retrieve(sessionId)
        const sessionProductId = session.metadata?.product_id?.trim()
        if (sessionProductId && sessionProductId !== product.id) {
          crossProductMismatch = true
        } else if (!sessionProductId) {
          crossProductMismatch = true
        } else {
          const result = await fulfillCheckoutSession(c.env, stripe, session, {
            emailSender,
            waitUntil: safeWaitUntil(c),
            fetchImpl: deps?.fetchImpl,
            allowLocalhost: deps?.allowLocalhostWebhook,
            nowSec: Math.floor(nowFn().getTime() / 1000),
          })
          if (result.status === 'ready') {
            if (result.kind === 'donation') {
              return c.html(donationSuccessPage(result.product.name, result.donation.email, result.planName, backUrl))
            }
            if (result.kind === 'digital') {
              return c.html(
                digitalSuccessPage({
                  order: result.order,
                  productName: result.product.name,
                  planName: result.planName,
                  redirectUrl: renderFulfillmentRedirectUrl(result.product.fulfillment_redirect_url, result.order),
                  portalUrl:
                    result.order.mode === 'subscription'
                      ? `${baseUrl}/p/${encodeURIComponent(result.product.id)}/portal`
                      : null,
                  backUrl,
                }),
              )
            }
            return c.html(
              successPage({
                key: result.license.key,
                email: result.license.email,
                productName: result.product.name,
                planName: result.planName,
                activationUrl: renderActivationUrl(result.product.activation_redirect_template, result.license.key),
                portalUrl:
                  result.license.mode === 'subscription'
                    ? `${baseUrl}/p/${encodeURIComponent(result.product.id)}/portal`
                    : null,
                backUrl,
              }),
            )
          }
        }
      } catch (err) {
        console.error('[p/success fallback]', err)
      }
      if (crossProductMismatch) {
        return c.json({ error: 'Order not found.', code: 'ORDER_NOT_FOUND' }, 404)
      }
    }

    const statusToken = sessionId
      ? await signStatusToken(c.env, sessionId, product.id, Math.floor(nowFn().getTime() / 1000))
      : undefined

    return c.html(
      pendingPage({
        productName,
        kind,
        sessionId,
        statusEndpoint:
          sessionId && statusToken
            ? `/v1/checkout-sessions/${encodeURIComponent(sessionId)}/status?st=${encodeURIComponent(statusToken)}`
            : undefined,
        backUrl,
      }),
    )
  })

  router.get('/p/:productId/cancel', async (c) => {
    const product = await getActiveProduct(c.env.DB, c.req.param('productId'))
    if (!product || product.public_checkout === 0) {
      return rejectApiOnlyProduct(c)
    }
    const baseUrl = c.env.BASE_URL.replace(/\/+$/, '')
    const backUrl = `${baseUrl}/p/${encodeURIComponent(product.id)}`
    return c.html(cancelPage(product.kind, { productName: product.name, backUrl }))
  })

  router.get('/p/:productId/resend-key', async (c) => {
    const product = await getActiveProduct(c.env.DB, c.req.param('productId'))
    if (!product || product.public_checkout === 0) {
      return rejectApiOnlyProduct(c)
    }
    const baseUrl = c.env.BASE_URL.replace(/\/+$/, '')
    const backUrl = `${baseUrl}/p/${encodeURIComponent(product.id)}`
    if (product.kind === 'donation') {
      return c.html(donationNoLicensePage(product.name, product.support_email ?? c.env.SUPPORT_EMAIL, backUrl))
    }
    if (product.kind === 'digital') {
      const plans = await listPlansByProduct(c.env.DB, product.id, true)
      const portalUrl = plans.some((p) => p.mode === 'subscription')
        ? `${baseUrl}/p/${encodeURIComponent(product.id)}/portal`
        : null
      return c.html(digitalNoLicensePage(product.name, product.support_email ?? c.env.SUPPORT_EMAIL, backUrl, { portalUrl }))
    }
    return c.html(resendKeyPage({ productName: product.name, backUrl }))
  })

  router.post('/p/:productId/resend-key', async (c) => {
    const productId = c.req.param('productId')
    const product = await getActiveProduct(c.env.DB, productId)
    if (!product || product.public_checkout === 0) {
      return rejectApiOnlyProduct(c)
    }
    const baseUrl = c.env.BASE_URL.replace(/\/+$/, '')
    const backUrl = `${baseUrl}/p/${encodeURIComponent(product.id)}`
    if (product.kind === 'donation') {
      return c.html(donationNoLicensePage(product.name, product.support_email ?? c.env.SUPPORT_EMAIL, backUrl))
    }
    if (product.kind === 'digital') {
      const plans = await listPlansByProduct(c.env.DB, product.id, true)
      const portalUrl = plans.some((p) => p.mode === 'subscription')
        ? `${baseUrl}/p/${encodeURIComponent(product.id)}/portal`
        : null
      return c.html(digitalNoLicensePage(product.name, product.support_email ?? c.env.SUPPORT_EMAIL, backUrl, { portalUrl }))
    }

    const ip = getClientIp(c)
    const ipLimit = await checkRateLimit(c.env.DB, `resend:ip:${ip}`, 10, 15 * 60, nowFn().getTime())
    if (!ipLimit.allowed) {
      return c.html(
        resendKeyPage({ productName: product.name, error: 'Too many requests. Please try again later.', backUrl }),
        429,
      )
    }

    const body = await c.req.parseBody()
    const email = (body['email'] as string | undefined)?.trim().toLowerCase()
    if (!email) {
      return c.html(resendKeyPage({ productName: product.name, error: 'Please enter a valid email address.', backUrl }), 400)
    }

    const emailLimit = await checkRateLimit(
      c.env.DB,
      `resend:email:${productId}:${email}`,
      3,
      15 * 60,
      nowFn().getTime(),
    )
    if (!emailLimit.allowed) {
      return c.html(
        resendKeyPage({ productName: product.name, error: 'Please wait a few minutes before requesting another email.', backUrl }),
        429,
      )
    }

    const license = await getLatestActiveLicenseByEmail(c.env.DB, productId, email)
    if (license) {
      const plan = await getPlanByCode(c.env.DB, product.id, license.plan_code)
      const task = sendLicenseEmail(
        c.env,
        {
          to: license.email,
          key: license.key,
          product,
          planName: plan?.name ?? license.plan_code,
          mode: license.mode,
        },
        emailSender,
      )
      const waitUntil = safeWaitUntil(c)
      if (waitUntil) waitUntil(task)
      else await task
    }

    // Do not leak whether email exists in database
    return c.html(
      resendKeyPage({
        productName: product.name,
        sent: true,
        supportEmail: product.support_email ?? c.env.SUPPORT_EMAIL,
        backUrl,
      }),
    )
  })

  router.get('/p/:productId/portal', async (c) => {
    const product = await getActiveProduct(c.env.DB, c.req.param('productId'))
    if (!product || product.public_checkout === 0) {
      return rejectApiOnlyProduct(c)
    }
    const baseUrl = c.env.BASE_URL.replace(/\/+$/, '')
    const backUrl = `${baseUrl}/p/${encodeURIComponent(product.id)}`
    if (product.kind === 'donation') {
      return c.html(donationNoLicensePage(product.name, product.support_email ?? c.env.SUPPORT_EMAIL, backUrl))
    }
    if (product.kind === 'digital') {
      const plans = await listPlansByProduct(c.env.DB, product.id, true)
      const hasSubPlan = plans.some((p) => p.mode === 'subscription')
      if (!hasSubPlan) {
        return c.html(digitalNoPortalPage(product.name, product.support_email ?? c.env.SUPPORT_EMAIL, backUrl))
      }
      return c.html(digitalPortalFormPage({ productName: product.name, backUrl }))
    }
    return c.html(portalFormPage({ productName: product.name, backUrl }))
  })

  router.post('/p/:productId/portal', async (c) => {
    const productId = c.req.param('productId')
    const product = await getActiveProduct(c.env.DB, productId)
    if (!product || product.public_checkout === 0) {
      return rejectApiOnlyProduct(c)
    }
    const baseUrl = c.env.BASE_URL.replace(/\/+$/, '')
    const backUrl = `${baseUrl}/p/${encodeURIComponent(product.id)}`
    const portalReturnUrl = backUrl
    if (product.kind === 'donation') {
      return c.html(donationNoLicensePage(product.name, product.support_email ?? c.env.SUPPORT_EMAIL, backUrl), 400)
    }

    if (product.kind === 'digital') {
      const plans = await listPlansByProduct(c.env.DB, product.id, true)
      const hasSubPlan = plans.some((p) => p.mode === 'subscription')
      if (!hasSubPlan) {
        return c.html(digitalNoPortalPage(product.name, product.support_email ?? c.env.SUPPORT_EMAIL, backUrl), 400)
      }

      const ip = getClientIp(c)
      const rl = await checkRateLimit(c.env.DB, `portal:${ip}`, 10, 15 * 60, nowFn().getTime())
      if (!rl.allowed) {
        return c.html(digitalPortalFormPage({ productName: product.name, error: 'Too many requests. Please try again later.', backUrl }), 429)
      }

      const body = await c.req.parseBody()
      const email = (body['email'] as string | undefined)?.trim().toLowerCase()
      const orderId = (body['orderId'] as string | undefined)?.trim()
      if (!email || !orderId) {
        return c.html(digitalPortalFormPage({ productName: product.name, error: 'Please enter both your purchase email and Order ID.', backUrl }), 400)
      }

      const order = await getOrderById(c.env.DB, orderId)
      if (
        !order ||
        order.product_id !== productId ||
        order.email.toLowerCase() !== email ||
        order.mode !== 'subscription' ||
        !order.stripe_customer_id
      ) {
        return c.html(
          digitalPortalFormPage({ productName: product.name, error: 'No Stripe subscription billing profile found for that email and Order ID.', backUrl }),
          404,
        )
      }

      const stripe = createStripe(c.env.STRIPE_SECRET_KEY)
      const portal = await stripe.billingPortal.sessions.create({
        customer: order.stripe_customer_id,
        return_url: portalReturnUrl,
      })
      return c.redirect(portal.url, 303)
    }

    const ip = getClientIp(c)
    const rl = await checkRateLimit(c.env.DB, `portal:${ip}`, 10, 15 * 60, nowFn().getTime())
    if (!rl.allowed) {
      return c.html(portalFormPage({ productName: product.name, error: 'Too many requests. Please try again later.', backUrl }), 429)
    }

    const body = await c.req.parseBody()
    const key = (body['licenseKey'] as string | undefined)?.trim().toUpperCase()
    if (!key) {
      return c.html(portalFormPage({ productName: product.name, error: 'Please enter your license key.', backUrl }), 400)
    }

    const license = await getLicenseByKey(c.env.DB, productId, key)
    if (!license || !license.stripe_customer_id) {
      return c.html(
        portalFormPage({ productName: product.name, error: 'No Stripe billing profile found for that license key.', backUrl }),
        404,
      )
    }

    const stripe = createStripe(c.env.STRIPE_SECRET_KEY)
    const portal = await stripe.billingPortal.sessions.create({
      customer: license.stripe_customer_id,
      return_url: portalReturnUrl,
    })
    return c.redirect(portal.url, 303)
  })

  router.get('/p/:productId/privacy', async (c) => {
    const product = await getActiveProduct(c.env.DB, c.req.param('productId'))
    if (!product || product.public_checkout === 0) {
      return rejectApiOnlyProduct(c)
    }
    const baseUrl = c.env.BASE_URL.replace(/\/+$/, '')
    const backUrl = `${baseUrl}/p/${encodeURIComponent(product.id)}`
    return c.html(privacyPage(product, product.support_email ?? c.env.SUPPORT_EMAIL, backUrl))
  })

  router.get('/p/:productId/support', async (c) => {
    const product = await getActiveProduct(c.env.DB, c.req.param('productId'))
    if (!product || product.public_checkout === 0) {
      return rejectApiOnlyProduct(c)
    }
    return c.redirect(`mailto:${product.support_email ?? c.env.SUPPORT_EMAIL}`, 302)
  })

  return router
}
