import { Hono } from 'hono'
import type { Context } from 'hono'
import { adminPage } from '../admin-page.ts'
import {
  countActivationsByLicense,
  createPlan,
  createProduct,
  deactivatePlan,
  deactivateProduct,
  deleteActivationById,
  getFulfillmentDelivery,
  getLicenseByKeyGlobal,
  getPlanByCode,
  getPlanById,
  getProduct,
  insertLicense,
  listActivationsByLicense,
  listAdminAuditLogs,
  listDonations,
  listFulfillmentDeliveries,
  listLicenses,
  listOrders,
  listPlansByProduct,
  listProducts,
  productHasHistory,
  updateLicenseStatusByKey,
  updatePlan,
  updateProduct,
  writeAdminAuditLog,
} from '../db.ts'
import {
  clearAdminSession,
  isAdminRequest,
  isSameOriginAdminRequest,
  revokeAdminSession,
  setAdminSession,
} from '../services/admin-auth.ts'
import { deliverFulfillmentByEventId } from '../services/fulfillment.ts'
import { generateKey } from '../services/license-keys.ts'
import {
  computeDefaultLicenseExpiresAt,
  formatPlanPrice,
  normalizeCurrency,
  parseBillingInterval,
  parseBillingIntervalCount,
  parseMajorAmountToMinor,
} from '../services/pricing.ts'
import {
  checkRateLimit,
  encryptProjectSecret,
  getClientIp,
  isFulfillmentSecretApiAuthAllowed,
  isValidSlug,
  normalizeMaxActivations,
  normalizePrefix,
  parseAllowedOrigins,
  parseEntitlements,
  timingSafeEqual,
  validateActivationTemplate,
  validateFulfillmentRedirectUrl,
  validateFulfillmentWebhookUrl,
} from '../services/security.ts'
import {
  createStripePriceForPlan,
  mkStripe,
  retrieveStripePriceMetadata,
} from '../services/stripe.ts'
import type {
  AppEnv,
  BillingInterval,
  CheckoutMode,
  FulfillmentDeliveryStatus,
  Order,
  OrderStatus,
  Plan,
  Product,
  ProductKind,
} from '../types.ts'
import type { RouteDeps } from './v1.ts'

const VALID_ORDER_STATUSES = new Set<OrderStatus>([
  'paid',
  'past_due',
  'partially_refunded',
  'refunded',
  'disputed',
  'expired',
])
const VALID_FULFILLMENT_DELIVERY_STATUSES = new Set<FulfillmentDeliveryStatus>([
  'pending',
  'delivered',
  'failed',
])

function parseProductKind(value: unknown): ProductKind | null {
  return value === 'license' || value === 'digital' || value === 'donation' ? value : null
}

function normalizeDisplayName(value: string | null | undefined): string | null {
  const trimmed = typeof value === 'string' ? value.trim().slice(0, 100) : ''
  return trimmed || null
}

function normalizeDescriptor(value: string | null | undefined): string | null {
  const trimmed = typeof value === 'string' ? value.trim() : ''
  return trimmed || null
}

function isValidDescriptor(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    /^[A-Za-z0-9 .\-]{5,22}$/.test(value.trim()) &&
    /[A-Za-z]/.test(value)
  )
}

function parseBinaryFlag(value: unknown): 0 | 1 | 'invalid' {
  if (value === true || value === 1 || value === '1') return 1
  if (value === false || value === 0 || value === '0') return 0
  return 'invalid'
}

function serializeProduct(product: Product) {
  const { fulfillment_secret_enc, api_key_enc, ...rest } = product
  return {
    ...rest,
    has_fulfillment_secret: Boolean(fulfillment_secret_enc),
    has_api_key: Boolean(api_key_enc),
  }
}

function parseCheckoutMode(value: unknown): CheckoutMode | null {
  return value === 'payment' || value === 'subscription' ? value : null
}

function parseLimit(value: string | undefined): number {
  const parsed = parseInt(value ?? '50', 10)
  if (Number.isNaN(parsed) || parsed < 1) return 50
  return Math.min(parsed, 200)
}

function parseOptionalExpiresAt(value: unknown, now: Date = new Date()): string | null | 'invalid' {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string') return 'invalid'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'invalid'
  if (date <= now) return 'invalid'
  return date.toISOString()
}

function serializePlan(plan: Plan) {
  return {
    ...plan,
    entitlements: parseEntitlements(plan.entitlements),
    formatted_price: formatPlanPrice(plan, 'zh')?.fullText ?? null,
    formatted_price_en: formatPlanPrice(plan, 'en')?.fullText ?? null,
  }
}

export function createAdminRoutes(deps?: RouteDeps): Hono<AppEnv> {
  const createStripe = deps?.createStripe ?? mkStripe
  const nowFn = deps?.now ?? (() => new Date())
  const router = new Hono<AppEnv>()

  const requireAdmin = async (c: Context<AppEnv>): Promise<Response | null> => {
    if (!(await isAdminRequest(c))) {
      return c.json({ error: 'Forbidden' }, 403)
    }
    if (!isSameOriginAdminRequest(c)) {
      return c.json({ error: 'Forbidden: cross-origin admin request blocked.', code: 'CSRF_ORIGIN_MISMATCH' }, 403)
    }
    return null
  }

  const logAudit = async (
    c: Context<AppEnv>,
    action: string,
    targetType: string,
    targetId?: string | null,
    detail?: Record<string, unknown>,
  ) => {
    try {
      await writeAdminAuditLog(c.env.DB, {
        action,
        targetType,
        targetId,
        detail,
        ip: getClientIp(c),
      })
    } catch (err) {
      console.error('[admin/audit]', err)
    }
  }

  router.get('/admin', async (c) => c.html(adminPage(await isAdminRequest(c))))

  router.post('/admin/login', async (c) => {
    if (!isSameOriginAdminRequest(c)) {
      return c.json({ error: 'Forbidden: cross-origin admin request blocked.', code: 'CSRF_ORIGIN_MISMATCH' }, 403)
    }
    const ip = getClientIp(c)
    const rl = await checkRateLimit(c.env.DB, `admin_login:${ip}`, 10, 15 * 60, nowFn().getTime())
    if (!rl.allowed) {
      return c.json({ error: 'Too many login attempts. Please try again later.' }, 429)
    }

    const body = await c.req.json<{ secret?: string }>().catch(() => ({ secret: undefined }))
    if (!body.secret || !c.env.ADMIN_SECRET || !timingSafeEqual(body.secret, c.env.ADMIN_SECRET)) {
      return c.json({ error: 'Forbidden' }, 403)
    }

    await setAdminSession(c)
    await logAudit(c, 'admin.login', 'session', null)
    return c.json({ ok: true })
  })

  router.post('/admin/logout', async (c) => {
    if (!isSameOriginAdminRequest(c)) {
      return c.json({ error: 'Forbidden: cross-origin admin request blocked.', code: 'CSRF_ORIGIN_MISMATCH' }, 403)
    }
    await revokeAdminSession(c)
    clearAdminSession(c)
    await logAudit(c, 'admin.logout', 'session', null)
    return c.json({ ok: true })
  })

  router.get('/admin/session', async (c) => c.json({ authenticated: await isAdminRequest(c) }))

  // ── Products CRUD ──────────────────────────────────────────────────────────

  router.get('/admin/api/products', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const products = await listProducts(c.env.DB)
    const enriched = await Promise.all(
      products.map(async (product) => ({
        ...serializeProduct(product),
        plans: (await listPlansByProduct(c.env.DB, product.id)).map(serializePlan),
      })),
    )
    return c.json({ products: enriched })
  })

  router.get('/admin/api/products/:id', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const product = await getProduct(c.env.DB, c.req.param('id'))
    if (!product) return c.json({ error: 'Product not found.' }, 404)
    const plans = await listPlansByProduct(c.env.DB, product.id)
    return c.json({ ...serializeProduct(product), plans: plans.map(serializePlan) })
  })

  router.post('/admin/api/products', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const body = await c.req.json<{
      id?: string
      name?: string
      kind?: string
      key_prefix?: string
      allowed_origins?: string | string[]
      from_name?: string | null
      support_email?: string | null
      max_activations?: number | string | null
      activation_redirect_template?: string | null
      send_buyer_email?: boolean | number | string
      fulfillment_webhook_url?: string | null
      fulfillment_redirect_url?: string | null
      public_checkout?: boolean | number | string
      checkout_display_name?: string | null
      statement_descriptor?: string | null
    }>()

    const id = body.id?.trim().toLowerCase() ?? ''
    const name = body.name?.trim() ?? ''
    if (!id || !isValidSlug(id)) {
      return c.json({ error: 'id must be a URL-safe lowercase slug (a-z, 0-9, -).' }, 400)
    }
    if (!name) return c.json({ error: 'name is required.' }, 400)

    const kind = parseProductKind(body.kind ?? 'license')
    if (!kind) return c.json({ error: 'kind must be license, digital, or donation.' }, 400)

    const maxActivations = normalizeMaxActivations(body.max_activations)
    if (maxActivations === 'invalid') {
      return c.json({ error: 'max_activations must be null or an integer between 1 and 1000.' }, 400)
    }

    let redirectTemplate: string | null = null
    if (typeof body.activation_redirect_template === 'string' && body.activation_redirect_template.trim()) {
      const validated = validateActivationTemplate(body.activation_redirect_template)
      if (validated === null) {
        return c.json({ error: 'activation_redirect_template must be a valid safe URL template.' }, 400)
      }
      redirectTemplate = validated
    }

    let sendBuyerEmail: 0 | 1 = 1
    if (body.send_buyer_email !== undefined) {
      const parsedFlag = parseBinaryFlag(body.send_buyer_email)
      if (parsedFlag === 'invalid') {
        return c.json({ error: 'send_buyer_email must be a boolean or 0/1.' }, 400)
      }
      sendBuyerEmail = parsedFlag
    }

    let publicCheckout: 0 | 1 = 1
    if (body.public_checkout !== undefined) {
      const parsedFlag = parseBinaryFlag(body.public_checkout)
      if (parsedFlag === 'invalid') {
        return c.json({ error: 'public_checkout must be a boolean or 0/1.' }, 400)
      }
      if (parsedFlag === 0) {
        return c.json(
          {
            error: 'Generate a fulfillment secret before enabling API-only checkout.',
            code: 'FULFILLMENT_SECRET_REQUIRED',
          },
          400,
        )
      }
      publicCheckout = parsedFlag
    }

    let fulfillmentWebhookUrl: string | null = null
    if (typeof body.fulfillment_webhook_url === 'string' && body.fulfillment_webhook_url.trim()) {
      const validated = validateFulfillmentWebhookUrl(body.fulfillment_webhook_url, {
        allowLocalhost: deps?.allowLocalhostWebhook,
      })
      if (validated === null) {
        return c.json({ error: 'fulfillment_webhook_url must be a valid safe HTTPS webhook URL.' }, 400)
      }
      fulfillmentWebhookUrl = validated
    } else if (body.fulfillment_webhook_url !== undefined && body.fulfillment_webhook_url !== null && body.fulfillment_webhook_url !== '') {
      return c.json({ error: 'fulfillment_webhook_url must be a string or null.' }, 400)
    }

    let fulfillmentRedirectUrl: string | null = null
    if (typeof body.fulfillment_redirect_url === 'string' && body.fulfillment_redirect_url.trim()) {
      const validated = validateFulfillmentRedirectUrl(body.fulfillment_redirect_url)
      if (validated === null) {
        return c.json({ error: 'fulfillment_redirect_url must be a valid safe URL.' }, 400)
      }
      fulfillmentRedirectUrl = validated
    } else if (body.fulfillment_redirect_url !== undefined && body.fulfillment_redirect_url !== null && body.fulfillment_redirect_url !== '') {
      return c.json({ error: 'fulfillment_redirect_url must be a string or null.' }, 400)
    }

    const originsRaw = Array.isArray(body.allowed_origins)
      ? body.allowed_origins.join(',')
      : (body.allowed_origins ?? '')
    const normalizedOrigins = parseAllowedOrigins(originsRaw).join(',')

    if (body.statement_descriptor !== undefined && body.statement_descriptor !== null && body.statement_descriptor !== '' && !isValidDescriptor(body.statement_descriptor)) {
      return c.json({ error: 'statement_descriptor must be 5-22 Latin characters with at least one letter.' }, 400)
    }

    const existing = await getProduct(c.env.DB, id)
    if (existing) return c.json({ error: 'Product id already exists.' }, 409)

    await createProduct(c.env.DB, {
      id,
      name,
      kind,
      key_prefix: normalizePrefix(body.key_prefix),
      allowed_origins: normalizedOrigins,
      from_name: body.from_name?.trim() || null,
      support_email: body.support_email?.trim() || null,
      max_activations: maxActivations,
      activation_redirect_template: redirectTemplate,
      send_buyer_email: sendBuyerEmail,
      fulfillment_webhook_url: fulfillmentWebhookUrl,
      fulfillment_redirect_url: fulfillmentRedirectUrl,
      public_checkout: publicCheckout,
      checkout_display_name: normalizeDisplayName(body.checkout_display_name),
      statement_descriptor: normalizeDescriptor(body.statement_descriptor),
    })

    return c.json({ ok: true, id }, 201)
  })

  router.patch('/admin/api/products/:id', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const id = c.req.param('id')
    const existing = await getProduct(c.env.DB, id)
    if (!existing) return c.json({ error: 'Product not found.' }, 404)

    const body = await c.req.json<Record<string, unknown>>()
    const fields: string[] = []
    const values: unknown[] = []

    if ('name' in body) {
      const name = typeof body.name === 'string' ? body.name.trim() : ''
      if (!name) return c.json({ error: 'name cannot be empty.' }, 400)
      fields.push('name')
      values.push(name)
    }
    if ('kind' in body) {
      const kind = parseProductKind(body.kind)
      if (!kind) return c.json({ error: 'kind must be license, digital, or donation.' }, 400)
      if (kind !== existing.kind && (await productHasHistory(c.env.DB, id))) {
        return c.json(
          {
            error: 'Cannot change product kind after orders, licenses, or donations exist.',
            code: 'PRODUCT_HAS_HISTORY',
          },
          409,
        )
      }
      fields.push('kind')
      values.push(kind)
    }
    if ('key_prefix' in body) {
      fields.push('key_prefix')
      values.push(normalizePrefix(typeof body.key_prefix === 'string' ? body.key_prefix : undefined))
    }
    if ('allowed_origins' in body) {
      const raw = Array.isArray(body.allowed_origins)
        ? body.allowed_origins.join(',')
        : typeof body.allowed_origins === 'string'
          ? body.allowed_origins
          : ''
      fields.push('allowed_origins')
      values.push(parseAllowedOrigins(raw).join(','))
    }
    if ('from_name' in body) {
      fields.push('from_name')
      values.push(typeof body.from_name === 'string' && body.from_name.trim() ? body.from_name.trim() : null)
    }
    if ('support_email' in body) {
      fields.push('support_email')
      values.push(
        typeof body.support_email === 'string' && body.support_email.trim() ? body.support_email.trim() : null,
      )
    }
    if ('max_activations' in body) {
      const maxAct = normalizeMaxActivations(body.max_activations)
      if (maxAct === 'invalid') {
        return c.json({ error: 'max_activations must be null or an integer between 1 and 1000.' }, 400)
      }
      fields.push('max_activations')
      values.push(maxAct)
    }
    if ('activation_redirect_template' in body) {
      const raw = typeof body.activation_redirect_template === 'string' ? body.activation_redirect_template : ''
      if (raw.trim()) {
        const validated = validateActivationTemplate(raw)
        if (validated === null) {
          return c.json({ error: 'activation_redirect_template is invalid.' }, 400)
        }
        fields.push('activation_redirect_template')
        values.push(validated)
      } else {
        fields.push('activation_redirect_template')
        values.push(null)
      }
    }
    if ('send_buyer_email' in body) {
      const parsedFlag = parseBinaryFlag(body.send_buyer_email)
      if (parsedFlag === 'invalid') {
        return c.json({ error: 'send_buyer_email must be a boolean or 0/1.' }, 400)
      }
      fields.push('send_buyer_email')
      values.push(parsedFlag)
    }
    if ('fulfillment_webhook_url' in body) {
      if (body.fulfillment_webhook_url === null || body.fulfillment_webhook_url === '') {
        fields.push('fulfillment_webhook_url')
        values.push(null)
      } else if (typeof body.fulfillment_webhook_url === 'string') {
        const trimmed = body.fulfillment_webhook_url.trim()
        if (!trimmed) {
          fields.push('fulfillment_webhook_url')
          values.push(null)
        } else {
          const validated = validateFulfillmentWebhookUrl(trimmed, {
            allowLocalhost: deps?.allowLocalhostWebhook,
          })
          if (validated === null) {
            return c.json({ error: 'fulfillment_webhook_url must be a valid safe HTTPS webhook URL.' }, 400)
          }
          fields.push('fulfillment_webhook_url')
          values.push(validated)
        }
      } else {
        return c.json({ error: 'fulfillment_webhook_url must be a string or null.' }, 400)
      }
    }
    if ('fulfillment_redirect_url' in body) {
      if (body.fulfillment_redirect_url === null || body.fulfillment_redirect_url === '') {
        fields.push('fulfillment_redirect_url')
        values.push(null)
      } else if (typeof body.fulfillment_redirect_url === 'string') {
        const trimmed = body.fulfillment_redirect_url.trim()
        if (!trimmed) {
          fields.push('fulfillment_redirect_url')
          values.push(null)
        } else {
          const validated = validateFulfillmentRedirectUrl(trimmed)
          if (validated === null) {
            return c.json({ error: 'fulfillment_redirect_url must be a valid safe URL.' }, 400)
          }
          fields.push('fulfillment_redirect_url')
          values.push(validated)
        }
      } else {
        return c.json({ error: 'fulfillment_redirect_url must be a string or null.' }, 400)
      }
    }
    if ('checkout_display_name' in body) {
      fields.push('checkout_display_name')
      values.push(normalizeDisplayName(body.checkout_display_name as string | null))
    }
    if ('statement_descriptor' in body) {
      const raw = body.statement_descriptor
      if (raw !== null && raw !== '' && !isValidDescriptor(raw)) {
        return c.json({ error: 'statement_descriptor must be 5-22 Latin characters with at least one letter.' }, 400)
      }
      fields.push('statement_descriptor')
      values.push(normalizeDescriptor(raw as string | null))
    }
    if ('public_checkout' in body) {
      const parsedFlag = parseBinaryFlag(body.public_checkout)
      if (parsedFlag === 'invalid') {
        return c.json({ error: 'public_checkout must be a boolean or 0/1.' }, 400)
      }
      const hasApiAuthSecret =
        Boolean(existing.api_key_enc) ||
        (isFulfillmentSecretApiAuthAllowed(c.env) && Boolean(existing.fulfillment_secret_enc))
      if (parsedFlag === 0 && !hasApiAuthSecret) {
        return c.json(
          {
            error: 'Generate an API key or fulfillment secret before enabling API-only checkout.',
            code: 'FULFILLMENT_SECRET_REQUIRED',
          },
          400,
        )
      }
      fields.push('public_checkout')
      values.push(parsedFlag)
    }
    if ('active' in body) {
      const active = body.active === 1 || body.active === true || body.active === '1' ? 1 : 0
      fields.push('active')
      values.push(active)
    }

    if (fields.length === 0) return c.json({ error: 'No valid fields to update.' }, 400)

    await updateProduct(c.env.DB, id, fields, values)
    await logAudit(c, 'product.update', 'product', id, { fields })
    return c.json({ ok: true })
  })

  router.post('/admin/api/products/:id/fulfillment-secret', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const id = c.req.param('id')
    const product = await getProduct(c.env.DB, id)
    if (!product) return c.json({ error: 'Product not found.' }, 404)

    const masterKey = c.env.FULFILLMENT_MASTER_KEY?.trim()
    if (!masterKey) {
      return c.json(
        { error: 'FULFILLMENT_MASTER_KEY is not configured.', code: 'MISSING_MASTER_KEY' },
        500,
      )
    }

    const randomBytes = crypto.getRandomValues(new Uint8Array(24))
    const secretHex = Array.from(randomBytes, (b) => b.toString(16).padStart(2, '0')).join('')
    const secret = `whsec_v2_${secretHex}`
    const encrypted = await encryptProjectSecret(secret, masterKey)

    await updateProduct(c.env.DB, id, ['fulfillment_secret_enc'], [encrypted])
    await logAudit(c, 'product.rotate_fulfillment_secret', 'product', id)
    return c.json({ ok: true, productId: id, secret })
  })

  router.post('/admin/api/products/:id/api-key', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const id = c.req.param('id')
    const product = await getProduct(c.env.DB, id)
    if (!product) return c.json({ error: 'Product not found.' }, 404)

    const masterKey = c.env.FULFILLMENT_MASTER_KEY?.trim()
    if (!masterKey) {
      return c.json(
        { error: 'FULFILLMENT_MASTER_KEY is not configured.', code: 'MISSING_MASTER_KEY' },
        500,
      )
    }

    const randomBytes = crypto.getRandomValues(new Uint8Array(24))
    const secretHex = Array.from(randomBytes, (b) => b.toString(16).padStart(2, '0')).join('')
    const apiKey = `sk_v2_${secretHex}`
    const prefix = apiKey.slice(0, 14)
    const encrypted = await encryptProjectSecret(apiKey, masterKey)

    await updateProduct(c.env.DB, id, ['api_key_enc', 'api_key_prefix'], [encrypted, prefix])
    await logAudit(c, 'product.rotate_api_key', 'product', id, { prefix })
    return c.json({ ok: true, productId: id, apiKey, prefix })
  })

  router.delete('/admin/api/products/:id', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    await deactivateProduct(c.env.DB, c.req.param('id'))
    await logAudit(c, 'product.delete', 'product', c.req.param('id'))
    return c.json({ ok: true })
  })

  // ── Plans CRUD ─────────────────────────────────────────────────────────────

  router.get('/admin/api/products/:productId/plans', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const product = await getProduct(c.env.DB, c.req.param('productId'))
    if (!product) return c.json({ error: 'Product not found.' }, 404)

    const plans = await listPlansByProduct(c.env.DB, product.id)
    return c.json({ plans: plans.map(serializePlan) })
  })

  router.post('/admin/api/products/:productId/plans', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const productId = c.req.param('productId')
    const product = await getProduct(c.env.DB, productId)
    if (!product) return c.json({ error: 'Product not found.' }, 404)

    const body = await c.req.json<{
      code?: string
      name?: string
      mode?: string
      stripe_price_id?: string
      amount?: number | string
      unit_amount?: number | string
      currency?: string
      billing_interval?: string | null
      billing_interval_count?: number | string
      sync_from_stripe?: boolean
      entitlements?: string[] | string
      max_activations?: number | string | null
      sort_order?: number
      is_public?: boolean | number | string
    }>()

    const code = body.code?.trim().toLowerCase() ?? ''
    const name = body.name?.trim() ?? ''
    let mode = parseCheckoutMode(body.mode)
    let stripePriceId = body.stripe_price_id?.trim() ?? ''

    if (!code || !isValidSlug(code)) {
      return c.json({ error: 'code must be a URL-safe lowercase slug.' }, 400)
    }
    if (!name || !mode) {
      return c.json({ error: 'name and mode (payment|subscription) are required.' }, 400)
    }

    const maxAct = normalizeMaxActivations(body.max_activations)
    if (maxAct === 'invalid') {
      return c.json({ error: 'max_activations must be null or an integer between 1 and 1000.' }, 400)
    }

    const existing = await getPlanByCode(c.env.DB, productId, code)
    if (existing) return c.json({ error: 'Plan code already exists for this product.' }, 409)

    let unitAmount: number | null = null
    let currency: string | null = null
    let billingInterval: BillingInterval | null = null
    let billingIntervalCount = 1

    const hasDirectAmount =
      (body.amount !== undefined && body.amount !== null && String(body.amount).trim() !== '') ||
      (body.unit_amount !== undefined && body.unit_amount !== null && String(body.unit_amount).trim() !== '')

    if (!stripePriceId) {
      if (!hasDirectAmount) {
        return c.json(
          { error: 'Either stripe_price_id or pricing amount + currency is required.' },
          400,
        )
      }
      currency = normalizeCurrency(body.currency ?? 'usd')
      if (!currency) {
        return c.json({ error: 'currency must be a valid 3-letter ISO code (e.g. usd, cny).' }, 400)
      }
      if (body.unit_amount !== undefined && body.unit_amount !== null && String(body.unit_amount).trim() !== '') {
        const parsedMinor = Number(body.unit_amount)
        if (!Number.isSafeInteger(parsedMinor) || parsedMinor <= 0 || parsedMinor > 99_999_999) {
          return c.json({ error: 'unit_amount must be a positive integer.' }, 400)
        }
        unitAmount = parsedMinor
      } else {
        unitAmount = parseMajorAmountToMinor(body.amount, currency)
        if (unitAmount === null) {
          return c.json({ error: 'amount must be a valid positive price for the selected currency.' }, 400)
        }
      }

      if (mode === 'subscription') {
        billingInterval = parseBillingInterval(body.billing_interval ?? 'month')
        if (!billingInterval) {
          return c.json({ error: 'billing_interval must be day, week, month, or year.' }, 400)
        }
        const parsedCount = parseBillingIntervalCount(body.billing_interval_count)
        if (parsedCount === null) {
          return c.json({ error: 'billing_interval_count must be an integer between 1 and 365.' }, 400)
        }
        billingIntervalCount = parsedCount
      }

      try {
        const stripe = createStripe(c.env.STRIPE_SECRET_KEY)
        const createdPrice = await createStripePriceForPlan(c.env.DB, stripe, {
          product,
          code,
          name,
          mode,
          unitAmount,
          currency,
          billingInterval,
          billingIntervalCount,
        })
        stripePriceId = createdPrice.stripePriceId
      } catch (err) {
        console.error('[admin/create-plan-stripe-price]', err)
        return c.json(
          { error: `Failed to create Stripe Price: ${err instanceof Error ? err.message : String(err)}` },
          502,
        )
      }
    } else {
      if (body.sync_from_stripe) {
        try {
          const stripe = createStripe(c.env.STRIPE_SECRET_KEY)
          const meta = await retrieveStripePriceMetadata(stripe, stripePriceId)
          unitAmount = meta.unitAmount
          currency = meta.currency
          mode = meta.mode
          billingInterval = meta.billingInterval
          billingIntervalCount = meta.billingIntervalCount
          if (!product.stripe_product_id && meta.stripeProductId) {
            await updateProduct(c.env.DB, product.id, ['stripe_product_id'], [meta.stripeProductId])
          }
        } catch (err) {
          console.error('[admin/sync-stripe-price]', err)
          return c.json(
            { error: `Failed to retrieve Stripe Price ${stripePriceId}: ${err instanceof Error ? err.message : String(err)}` },
            502,
          )
        }
      } else if (hasDirectAmount) {
        currency = normalizeCurrency(body.currency ?? 'usd')
        if (!currency) {
          return c.json({ error: 'currency must be a valid 3-letter ISO code.' }, 400)
        }
        unitAmount =
          body.unit_amount !== undefined && body.unit_amount !== null && String(body.unit_amount).trim() !== ''
            ? Number(body.unit_amount)
            : parseMajorAmountToMinor(body.amount, currency)
        if (unitAmount === null || !Number.isSafeInteger(unitAmount) || unitAmount <= 0) {
          return c.json({ error: 'Invalid price amount.' }, 400)
        }
        if (mode === 'subscription') {
          billingInterval = parseBillingInterval(body.billing_interval ?? 'month')
          const parsedCount = parseBillingIntervalCount(body.billing_interval_count)
          if (!billingInterval || parsedCount === null) {
            return c.json({ error: 'Invalid subscription billing interval.' }, 400)
          }
          billingIntervalCount = parsedCount
        }
      }
    }

    const id = `${productId}:${code}`
    const entitlements = parseEntitlements(body.entitlements)
    const sortOrder = typeof body.sort_order === 'number' && Number.isFinite(body.sort_order) ? body.sort_order : 0

    let isPublic: 0 | 1 = 1
    if (body.is_public !== undefined) {
      const parsedFlag = parseBinaryFlag(body.is_public)
      if (parsedFlag === 'invalid') {
        return c.json({ error: 'is_public must be a boolean or 0/1.' }, 400)
      }
      isPublic = parsedFlag
    }

    await createPlan(c.env.DB, {
      id,
      product_id: productId,
      code,
      name,
      mode,
      stripe_price_id: stripePriceId,
      unit_amount: unitAmount,
      currency,
      billing_interval: billingInterval,
      billing_interval_count: billingIntervalCount,
      entitlements,
      max_activations: maxAct,
      sort_order: sortOrder,
      is_public: isPublic,
    })

    const formatted = formatPlanPrice(
      {
        mode,
        unit_amount: unitAmount,
        currency,
        billing_interval: billingInterval,
        billing_interval_count: billingIntervalCount,
      },
      'zh',
    )

    return c.json(
      {
        ok: true,
        id,
        code,
        stripe_price_id: stripePriceId,
        unit_amount: unitAmount,
        currency,
        billing_interval: billingInterval,
        billing_interval_count: billingIntervalCount,
        is_public: isPublic,
        formatted_price: formatted?.fullText ?? null,
      },
      201,
    )
  })

  router.patch('/admin/api/plans/:planId', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const planId = c.req.param('planId')
    const existing = await getPlanById(c.env.DB, planId)
    if (!existing) return c.json({ error: 'Plan not found.' }, 404)

    const body = await c.req.json<Record<string, unknown>>()
    const fields: string[] = []
    const values: unknown[] = []

    let nextName = existing.name
    let nextMode: CheckoutMode = existing.mode
    let nextStripePriceId = existing.stripe_price_id

    if ('name' in body) {
      const name = typeof body.name === 'string' ? body.name.trim() : ''
      if (!name) return c.json({ error: 'name cannot be empty.' }, 400)
      nextName = name
      fields.push('name')
      values.push(name)
    }

    const hasExplicitPriceId =
      typeof body.stripe_price_id === 'string' && body.stripe_price_id.trim().length > 0
    const hasRepriceFields =
      ('amount' in body && body.amount !== undefined && body.amount !== null && String(body.amount).trim() !== '') ||
      ('unit_amount' in body && body.unit_amount !== undefined && body.unit_amount !== null && String(body.unit_amount).trim() !== '') ||
      'currency' in body ||
      'billing_interval' in body ||
      'billing_interval_count' in body

    if ('mode' in body) {
      const mode = parseCheckoutMode(body.mode)
      if (!mode) return c.json({ error: 'mode must be payment or subscription.' }, 400)
      nextMode = mode
      fields.push('mode')
      values.push(mode)
    }

    if (hasExplicitPriceId && !hasRepriceFields) {
      const priceId = (body.stripe_price_id as string).trim()
      nextStripePriceId = priceId
      fields.push('stripe_price_id')
      values.push(priceId)
      if (body.sync_from_stripe === true) {
        try {
          const stripe = createStripe(c.env.STRIPE_SECRET_KEY)
          const meta = await retrieveStripePriceMetadata(stripe, priceId)
          fields.push('unit_amount', 'currency', 'billing_interval', 'billing_interval_count')
          values.push(meta.unitAmount, meta.currency, meta.billingInterval, meta.billingIntervalCount)
          if (!('mode' in body)) {
            fields.push('mode')
            values.push(meta.mode)
            nextMode = meta.mode
          }
        } catch (err) {
          return c.json(
            { error: `Failed to sync Stripe Price: ${err instanceof Error ? err.message : String(err)}` },
            502,
          )
        }
      }
    } else if (hasRepriceFields) {
      const currency = normalizeCurrency(body.currency ?? existing.currency ?? 'usd')
      if (!currency) return c.json({ error: 'currency must be a valid 3-letter ISO code.' }, 400)

      let nextUnitAmount: number | null = existing.unit_amount
      if ('unit_amount' in body && body.unit_amount !== undefined && body.unit_amount !== null && String(body.unit_amount).trim() !== '') {
        const parsed = Number(body.unit_amount)
        if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > 99_999_999) {
          return c.json({ error: 'unit_amount must be a positive integer.' }, 400)
        }
        nextUnitAmount = parsed
      } else if ('amount' in body && body.amount !== undefined && body.amount !== null && String(body.amount).trim() !== '') {
        nextUnitAmount = parseMajorAmountToMinor(body.amount, currency)
        if (nextUnitAmount === null) {
          return c.json({ error: 'amount must be a valid positive price for the selected currency.' }, 400)
        }
      }
      if (nextUnitAmount === null) {
        return c.json({ error: 'amount is required when updating plan pricing.' }, 400)
      }

      let nextInterval: BillingInterval | null = null
      let nextIntervalCount = 1
      if (nextMode === 'subscription') {
        nextInterval = parseBillingInterval(body.billing_interval ?? existing.billing_interval ?? 'month')
        if (!nextInterval) {
          return c.json({ error: 'billing_interval must be day, week, month, or year.' }, 400)
        }
        const parsedCount = parseBillingIntervalCount(
          body.billing_interval_count ?? existing.billing_interval_count ?? 1,
        )
        if (parsedCount === null) {
          return c.json({ error: 'billing_interval_count must be an integer between 1 and 365.' }, 400)
        }
        nextIntervalCount = parsedCount
      }

      const priceChanged =
        nextUnitAmount !== existing.unit_amount ||
        currency !== existing.currency ||
        nextMode !== existing.mode ||
        nextInterval !== existing.billing_interval ||
        nextIntervalCount !== existing.billing_interval_count

      if (priceChanged) {
        const product = await getProduct(c.env.DB, existing.product_id)
        if (!product) return c.json({ error: 'Product not found.' }, 404)
        try {
          const stripe = createStripe(c.env.STRIPE_SECRET_KEY)
          const created = await createStripePriceForPlan(c.env.DB, stripe, {
            product,
            code: existing.code,
            name: nextName,
            mode: nextMode,
            unitAmount: nextUnitAmount,
            currency,
            billingInterval: nextInterval,
            billingIntervalCount: nextIntervalCount,
          })
          nextStripePriceId = created.stripePriceId
          if (
            existing.stripe_price_id &&
            existing.stripe_price_id !== nextStripePriceId &&
            typeof stripe.prices?.update === 'function'
          ) {
            await stripe.prices.update(existing.stripe_price_id, { active: false }).catch(() => {})
          }
        } catch (err) {
          console.error('[admin/reprice-plan]', err)
          return c.json(
            { error: `Failed to create replacement Stripe Price: ${err instanceof Error ? err.message : String(err)}` },
            502,
          )
        }
        fields.push('stripe_price_id', 'unit_amount', 'currency', 'billing_interval', 'billing_interval_count')
        values.push(nextStripePriceId, nextUnitAmount, currency, nextInterval, nextIntervalCount)
      }
    }

    if ('entitlements' in body) {
      fields.push('entitlements')
      values.push(JSON.stringify(parseEntitlements(body.entitlements as string[] | string | undefined)))
    }
    if ('max_activations' in body) {
      const maxAct = normalizeMaxActivations(body.max_activations)
      if (maxAct === 'invalid') {
        return c.json({ error: 'max_activations must be null or an integer between 1 and 1000.' }, 400)
      }
      fields.push('max_activations')
      values.push(maxAct)
    }
    if ('sort_order' in body) {
      const order = Number(body.sort_order)
      if (!Number.isSafeInteger(order)) return c.json({ error: 'sort_order must be an integer.' }, 400)
      fields.push('sort_order')
      values.push(order)
    }
    if ('is_public' in body) {
      const parsedFlag = parseBinaryFlag(body.is_public)
      if (parsedFlag === 'invalid') {
        return c.json({ error: 'is_public must be a boolean or 0/1.' }, 400)
      }
      fields.push('is_public')
      values.push(parsedFlag)
    }
    if ('active' in body) {
      const active = body.active === 1 || body.active === true || body.active === '1' ? 1 : 0
      fields.push('active')
      values.push(active)
    }

    if (fields.length === 0) return c.json({ error: 'No valid fields to update.' }, 400)

    await updatePlan(c.env.DB, planId, fields, values)
    return c.json({ ok: true, stripe_price_id: nextStripePriceId })
  })

  router.post('/admin/api/plans/:planId/sync-price', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const planId = c.req.param('planId')
    const existing = await getPlanById(c.env.DB, planId)
    if (!existing) return c.json({ error: 'Plan not found.' }, 404)

    try {
      const stripe = createStripe(c.env.STRIPE_SECRET_KEY)
      const meta = await retrieveStripePriceMetadata(stripe, existing.stripe_price_id)
      await updatePlan(
        c.env.DB,
        planId,
        ['unit_amount', 'currency', 'mode', 'billing_interval', 'billing_interval_count'],
        [meta.unitAmount, meta.currency, meta.mode, meta.billingInterval, meta.billingIntervalCount],
      )
      if (meta.stripeProductId) {
        const product = await getProduct(c.env.DB, existing.product_id)
        if (product && !product.stripe_product_id) {
          await updateProduct(c.env.DB, product.id, ['stripe_product_id'], [meta.stripeProductId])
        }
      }
      const updated = await getPlanById(c.env.DB, planId)
      return c.json({ ok: true, plan: updated ? serializePlan(updated) : null })
    } catch (err) {
      console.error('[admin/sync-price]', err)
      return c.json(
        { error: `Failed to sync Stripe Price: ${err instanceof Error ? err.message : String(err)}` },
        502,
      )
    }
  })

  router.delete('/admin/api/plans/:planId', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    await deactivatePlan(c.env.DB, c.req.param('planId'))
    return c.json({ ok: true })
  })

  // ── Licenses & Activations ─────────────────────────────────────────────────

  router.get('/admin/api/licenses', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const rows = await listLicenses(c.env.DB, {
      productId: c.req.query('productId') || undefined,
      email: c.req.query('email') || undefined,
      status: c.req.query('status') || undefined,
      limit: parseLimit(c.req.query('limit')),
    })

    const licenses = await Promise.all(
      rows.map(async (row) => ({
        ...row,
        entitlements: parseEntitlements(row.entitlements),
        activation_count: await countActivationsByLicense(c.env.DB, row.key),
      })),
    )

    return c.json({ licenses, count: licenses.length })
  })

  router.post('/admin/api/licenses', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const body = await c.req.json<{
      productId?: string
      planCode?: string
      email?: string
      entitlements?: string[] | string
      maxActivations?: number | string | null
      expiresAt?: string | null
    }>()

    const now = nowFn()
    const productId = body.productId?.trim() ?? ''
    const email = body.email?.trim().toLowerCase() ?? ''
    const hasExplicitExpiresAt =
      Object.prototype.hasOwnProperty.call(body, 'expiresAt') && body.expiresAt !== undefined
    const parsedExpiresAt = hasExplicitExpiresAt ? parseOptionalExpiresAt(body.expiresAt, now) : null

    if (!productId || !email) {
      return c.json({ error: 'productId and email are required.' }, 400)
    }
    if (parsedExpiresAt === 'invalid') {
      return c.json({ error: 'expiresAt must be omitted/null or a valid future ISO date.' }, 400)
    }

    const product = await getProduct(c.env.DB, productId)
    if (!product) return c.json({ error: 'Product not found.' }, 404)
    if (product.kind !== 'license') {
      return c.json({ error: 'Only license products can issue license keys.', code: 'NOT_A_LICENSE_PRODUCT' }, 400)
    }

    const plans = await listPlansByProduct(c.env.DB, productId)
    const plan = body.planCode?.trim()
      ? plans.find((p) => p.code === body.planCode?.trim()) ?? null
      : plans[0] ?? null

    if (body.planCode?.trim() && !plan) {
      return c.json({ error: 'Specified planCode not found for this product.' }, 404)
    }

    const overrideMax = normalizeMaxActivations(body.maxActivations)
    if (overrideMax === 'invalid') {
      return c.json({ error: 'maxActivations must be null or an integer between 1 and 1000.' }, 400)
    }

    const entitlements =
      body.entitlements !== undefined
        ? parseEntitlements(body.entitlements)
        : parseEntitlements(plan?.entitlements)
    const effectiveMax =
      body.maxActivations !== undefined ? overrideMax : (plan?.max_activations ?? product.max_activations ?? null)
    const planCode = plan?.code ?? 'manual'
    const mode = plan?.mode ?? 'payment'
    const expiresAt = hasExplicitExpiresAt ? parsedExpiresAt : computeDefaultLicenseExpiresAt(plan, now)
    const key = generateKey(product.key_prefix)

    const inserted = await insertLicense(c.env.DB, {
      key,
      productId,
      planId: plan?.id ?? null,
      planCode,
      entitlements,
      email,
      status: 'active',
      mode,
      maxActivations: effectiveMax,
      stripeSessionId: `manual_${crypto.randomUUID()}`,
      stripePaymentIntentId: null,
      stripeCustomerId: null,
      stripeSubId: null,
      expiresAt,
    })

    if (!inserted) return c.json({ error: 'License could not be created.' }, 409)
    await logAudit(c, 'license.issue', 'license', key, { productId, planCode, mode })
    return c.json(
      { ok: true, key, productId, planCode, mode, entitlements, email, maxActivations: effectiveMax, expiresAt },
      201,
    )
  })

  router.post('/admin/api/licenses/:key/revoke', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const key = c.req.param('key').trim().toUpperCase()
    const changes = await updateLicenseStatusByKey(c.env.DB, key, 'revoked')
    if (!changes) return c.json({ error: 'License key not found.' }, 404)
    await logAudit(c, 'license.revoke', 'license', key)
    return c.json({ ok: true })
  })

  router.post('/admin/api/licenses/:key/restore', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const key = c.req.param('key').trim().toUpperCase()
    const changes = await updateLicenseStatusByKey(c.env.DB, key, 'active')
    if (!changes) return c.json({ error: 'License key not found.' }, 404)
    await logAudit(c, 'license.restore', 'license', key)
    return c.json({ ok: true })
  })

  router.get('/admin/api/licenses/:key/activations', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const key = c.req.param('key').trim().toUpperCase()
    const license = await getLicenseByKeyGlobal(c.env.DB, key)
    if (!license) return c.json({ error: 'License key not found.' }, 404)

    const activations = await listActivationsByLicense(c.env.DB, key)
    return c.json({ activations, count: activations.length, max: license.max_activations })
  })

  router.delete('/admin/api/activations/:id', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const changes = await deleteActivationById(c.env.DB, c.req.param('id'))
    if (!changes) return c.json({ error: 'Activation not found.' }, 404)
    await logAudit(c, 'activation.delete', 'activation', c.req.param('id'))
    return c.json({ ok: true })
  })

  // ── Orders & Fulfillments ──────────────────────────────────────────────────

  router.get('/admin/api/orders', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const statusParam = c.req.query('status')?.trim()
    if (statusParam && !VALID_ORDER_STATUSES.has(statusParam as OrderStatus)) {
      return c.json({ error: 'Invalid status filter.' }, 400)
    }
    const fulfillmentStatusParam = c.req.query('fulfillmentStatus')?.trim()
    if (
      fulfillmentStatusParam &&
      fulfillmentStatusParam !== 'not_applicable' &&
      !VALID_FULFILLMENT_DELIVERY_STATUSES.has(fulfillmentStatusParam as FulfillmentDeliveryStatus)
    ) {
      return c.json({ error: 'Invalid fulfillmentStatus filter.' }, 400)
    }

    const orders = await listOrders(c.env.DB, {
      productId: c.req.query('productId')?.trim() || undefined,
      email: c.req.query('email')?.trim() || undefined,
      status: (statusParam as OrderStatus | undefined) || undefined,
      fulfillmentStatus:
        (fulfillmentStatusParam as Order['fulfillment_status'] | undefined) || undefined,
      limit: parseLimit(c.req.query('limit')),
    })
    const enriched = await Promise.all(
      orders.map(async (order) => ({
        ...order,
        deliveries: await listFulfillmentDeliveries(c.env.DB, { orderId: order.id, limit: 10 }),
      })),
    )
    return c.json({ orders: enriched, count: enriched.length })
  })

  router.get('/admin/api/fulfillments', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const statusParam = c.req.query('status')?.trim()
    if (statusParam && !VALID_FULFILLMENT_DELIVERY_STATUSES.has(statusParam as FulfillmentDeliveryStatus)) {
      return c.json({ error: 'Invalid status filter.' }, 400)
    }

    const deliveries = await listFulfillmentDeliveries(c.env.DB, {
      orderId: c.req.query('orderId')?.trim() || undefined,
      productId: c.req.query('productId')?.trim() || undefined,
      status: (statusParam as FulfillmentDeliveryStatus | undefined) || undefined,
      limit: parseLimit(c.req.query('limit')),
    })
    return c.json({ deliveries, count: deliveries.length })
  })

  router.post('/admin/api/fulfillments/:eventId/retry', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const eventId = c.req.param('eventId').trim()
    const delivery = await getFulfillmentDelivery(c.env.DB, eventId)
    if (!delivery) return c.json({ error: 'Fulfillment delivery not found.' }, 404)

    const product = await getProduct(c.env.DB, delivery.product_id)
    if (!product) return c.json({ error: 'Product not found.' }, 404)

    const result = await deliverFulfillmentByEventId(c.env.DB, {
      eventId,
      product,
      masterKey: c.env.FULFILLMENT_MASTER_KEY,
      fetchImpl: deps?.fetchImpl,
      allowLocalhost: deps?.allowLocalhostWebhook,
      nowSec: Math.floor(nowFn().getTime() / 1000),
    })

    return c.json({
      ok: result.status === 'delivered' || result.status === 'already_delivered',
      result,
    })
  })

  router.get('/admin/api/audit-logs', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const logs = await listAdminAuditLogs(c.env.DB, parseLimit(c.req.query('limit')))
    return c.json({ logs, count: logs.length })
  })

  // ── Donations ──────────────────────────────────────────────────────────────

  router.get('/admin/api/donations', async (c) => {
    const denied = await requireAdmin(c)
    if (denied) return denied

    const donations = await listDonations(c.env.DB, {
      productId: c.req.query('productId') || undefined,
      email: c.req.query('email') || undefined,
      limit: parseLimit(c.req.query('limit')),
    })
    return c.json({ donations, count: donations.length })
  })

  return router
}
