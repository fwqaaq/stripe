import { Hono } from 'hono'
import { getActiveProduct } from './db.ts'
import { createAdminRoutes } from './routes/admin.ts'
import { createPublicPageRoutes } from './routes/public.ts'
import { createV1Routes, type RouteDeps } from './routes/v1.ts'
import { createWebhookRoutes } from './routes/webhook.ts'
import { isOriginAllowed, parseAllowedOrigins } from './services/security.ts'
import type { AppEnv } from './types.ts'

async function resolveRequestProductId(
  path: string,
  queryProductId: string | undefined,
  headerProductId: string | undefined,
  req: Request,
): Promise<string | null> {
  const pathMatch = path.match(/^\/v1\/(?:products|checkout)\/([^/]+)/)
  if (pathMatch?.[1]) return decodeURIComponent(pathMatch[1])
  if (queryProductId?.trim()) return queryProductId.trim()
  if (headerProductId?.trim()) return headerProductId.trim()

  if (req.method === 'POST') {
    const contentType = req.headers.get('content-type') ?? ''
    if (contentType.includes('application/json')) {
      try {
        const cloned = await req.clone().json<{ productId?: unknown }>()
        if (typeof cloned?.productId === 'string' && cloned.productId.trim()) {
          return cloned.productId.trim()
        }
      } catch {
        // Ignore malformed JSON here; route handler will return 400
      }
    }
  }
  return null
}

export function createApp(deps?: RouteDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>()

  app.use('/v1/*', async (c, next) => {
    const origin = c.req.header('origin') ?? ''

    if (c.req.method === 'OPTIONS') {
      if (origin) {
        const productId = await resolveRequestProductId(
          c.req.path,
          c.req.query('productId'),
          c.req.header('x-product-id'),
          c.req.raw,
        )
        let allowPreflight = true
        if (productId) {
          const product = await getActiveProduct(c.env.DB, productId)
          const allowed = parseAllowedOrigins(product?.allowed_origins)
          allowPreflight = isOriginAllowed(origin, allowed)
        }
        if (allowPreflight) {
          c.header('Access-Control-Allow-Origin', origin)
          c.header('Vary', 'Origin')
          c.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
          c.header('Access-Control-Allow-Headers', 'Content-Type, X-Product-Id')
          c.header('Access-Control-Max-Age', '86400')
        }
      }
      return c.body(null, 204)
    }

    if (origin) {
      const productId = await resolveRequestProductId(
        c.req.path,
        c.req.query('productId'),
        c.req.header('x-product-id'),
        c.req.raw,
      )
      if (productId) {
        const product = await getActiveProduct(c.env.DB, productId)
        const allowed = parseAllowedOrigins(product?.allowed_origins)
        if (isOriginAllowed(origin, allowed)) {
          c.header('Access-Control-Allow-Origin', origin)
          c.header('Vary', 'Origin')
          c.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
          c.header('Access-Control-Allow-Headers', 'Content-Type, X-Product-Id')
        }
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
