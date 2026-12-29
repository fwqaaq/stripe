import { Hono } from 'hono'
import { getActiveProduct } from './db.ts'
import { createAdminRoutes } from './routes/admin.ts'
import { createPublicPageRoutes } from './routes/public.ts'
import { createV1Routes, type RouteDeps } from './routes/v1.ts'
import { createWebhookRoutes } from './routes/webhook.ts'
import { isOriginAllowed, parseAllowedOrigins } from './services/security.ts'
import type { AppEnv } from './types.ts'

function isCrossOriginDisabledEndpoint(path: string): boolean {
  return /^\/v1\/checkout-sessions\/[^/]+\/status$/.test(path) || path.startsWith('/v1/orders/')
}

function isSensitiveCorsEndpoint(path: string, req: Request): boolean {
  if (isCrossOriginDisabledEndpoint(path)) return true
  if (path === '/v1/portal' || path.startsWith('/v1/licenses/')) return true
  if (req.headers.get('authorization')) return true
  const reqHeaders = req.headers.get('access-control-request-headers')?.toLowerCase() ?? ''
  if (reqHeaders.split(',').some((h) => h.trim() === 'authorization')) return true
  return false
}

async function resolveCorsProductContext(
  path: string,
  queryProductId: string | undefined,
  headerProductId: string | undefined,
  req: Request,
): Promise<{ productId: string | null; conflict: boolean }> {
  const pathMatch = path.match(/^\/v1\/(?:products|checkout)\/([^/]+)/)
  const pathId = pathMatch?.[1] ? decodeURIComponent(pathMatch[1]) : undefined
  const queryId = queryProductId?.trim() || undefined
  const headerId = headerProductId?.trim() || undefined
  let bodyId: string | undefined

  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
    const contentType = req.headers.get('content-type') ?? ''
    if (contentType.includes('application/json')) {
      try {
        const cloned = await req.clone().json<{ productId?: unknown }>()
        if (typeof cloned?.productId === 'string' && cloned.productId.trim()) {
          bodyId = cloned.productId.trim()
        }
      } catch {
        // Ignore malformed JSON here; route handler will return 400
      }
    }
  }

  const provided = [bodyId, pathId, queryId, headerId].filter((v): v is string => Boolean(v))
  const unique = new Set(provided)
  if (unique.size > 1) {
    return { productId: null, conflict: true }
  }

  return { productId: bodyId ?? pathId ?? queryId ?? headerId ?? null, conflict: false }
}

export function createApp(deps?: RouteDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>()

  app.use('/v1/*', async (c, next) => {
    const origin = c.req.header('origin') ?? ''
    const { productId, conflict } = await resolveCorsProductContext(
      c.req.path,
      c.req.query('productId'),
      c.req.header('x-product-id'),
      c.req.raw,
    )

    if (c.req.method === 'OPTIONS') {
      let allowPreflight = false
      if (origin && !conflict && !isCrossOriginDisabledEndpoint(c.req.path) && productId) {
        const product = await getActiveProduct(c.env.DB, productId)
        const allowed = parseAllowedOrigins(product?.allowed_origins)
        const allowWildcard = !isSensitiveCorsEndpoint(c.req.path, c.req.raw)
        allowPreflight = isOriginAllowed(origin, allowed, { allowWildcard })
      }
      if (allowPreflight) {
        c.header('Access-Control-Allow-Origin', origin)
        c.header('Vary', 'Origin')
        c.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        c.header('Access-Control-Allow-Headers', 'Content-Type, X-Product-Id')
        c.header('Access-Control-Max-Age', '86400')
      }
      return c.body(null, 204)
    }

    if (conflict) {
      return c.json(
        { error: 'Conflicting productId across request parameters.', code: 'PRODUCT_ID_MISMATCH' },
        400,
      )
    }

    if (origin && !isCrossOriginDisabledEndpoint(c.req.path) && productId) {
      const product = await getActiveProduct(c.env.DB, productId)
      const allowed = parseAllowedOrigins(product?.allowed_origins)
      const allowWildcard = !isSensitiveCorsEndpoint(c.req.path, c.req.raw)
      if (isOriginAllowed(origin, allowed, { allowWildcard })) {
        c.header('Access-Control-Allow-Origin', origin)
        c.header('Vary', 'Origin')
        c.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        c.header('Access-Control-Allow-Headers', 'Content-Type, X-Product-Id')
      }
    }

    return next()
  })

  app.route('/', createV1Routes(deps))
  app.route('/', createPublicPageRoutes(deps))
  app.route('/', createWebhookRoutes(deps))
  app.route('/', createAdminRoutes(deps))

  return app
}

const app = createApp()
export default app
