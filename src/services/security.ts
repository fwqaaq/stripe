import type { Context } from 'hono'
import type { AppEnv } from '../types.ts'

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,62}[a-z0-9]?$/
const FORBIDDEN_SCHEMES = new Set(['javascript:', 'data:', 'vbscript:', 'file:'])

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function timingSafeEqual(a: string, b: string): boolean {
  const bytesA = new TextEncoder().encode(a)
  const bytesB = new TextEncoder().encode(b)
  const maxLen = Math.max(bytesA.length, bytesB.length)
  let diff = bytesA.length ^ bytesB.length
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (bytesA[i] ?? 0) ^ (bytesB[i] ?? 0)
  }
  return diff === 0
}

export function isValidSlug(value: string): boolean {
  return SLUG_RE.test(value)
}

export function normalizePrefix(raw?: string): string {
  const cleaned = (raw ?? 'LIC').trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
  return (cleaned || 'LIC').slice(0, 8)
}

export function parseEntitlements(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(
        raw
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter((item) => item.length > 0 && item.length <= 64),
      ),
    )
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return []
    if (trimmed.startsWith('[')) {
      try {
        return parseEntitlements(JSON.parse(trimmed))
      } catch {
        return []
      }
    }
    return parseEntitlements(trimmed.split(','))
  }
  return []
}

export function parseAllowedOrigins(raw?: string | null): string[] {
  if (!raw) return []
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
        .map((item) => (item === '*' ? '*' : item.replace(/\/+$/, ''))),
    ),
  )
}

export function isOriginAllowed(origin: string, allowed: string[]): boolean {
  if (!origin) return false
  if (allowed.length === 0) return false
  if (allowed.includes('*')) return true
  const normalized = origin.trim().replace(/\/+$/, '')
  return allowed.includes(normalized)
}

export function validateRedirectUrl(rawUrl: string, allowedOrigins: string[]): string | null {
  const trimmed = rawUrl.trim()
  if (!trimmed) return null

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return null
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null
  }
  if (!isOriginAllowed(parsed.origin, allowedOrigins)) {
    return null
  }
  return parsed.toString()
}

export function validateActivationTemplate(rawTemplate: string): string | null {
  const trimmed = rawTemplate.trim()
  if (!trimmed) return ''

  const sample = trimmed.replace(/\{\{\s*key\s*\}\}/g, 'SAMPLE-KEY')
  let parsed: URL
  try {
    parsed = new URL(sample)
  } catch {
    return null
  }

  if (FORBIDDEN_SCHEMES.has(parsed.protocol.toLowerCase())) {
    return null
  }
  return trimmed
}

export function renderActivationUrl(template: string | null | undefined, licenseKey: string): string | null {
  if (!template?.trim()) return null
  const validated = validateActivationTemplate(template)
  if (!validated) return null
  return validated.replace(/\{\{\s*key\s*\}\}/g, encodeURIComponent(licenseKey))
}

export function normalizeMaxActivations(value: unknown): number | null | 'invalid' {
  if (value === null || value === undefined || value === '') return null
  const num = typeof value === 'number' ? value : Number(String(value).trim())
  if (!Number.isSafeInteger(num) || num < 1 || num > 1000) return 'invalid'
  return num
}

export function getClientIp(c: Context<AppEnv>): string {
  const cfIp = c.req.header('cf-connecting-ip')?.trim()
  if (cfIp) return cfIp
  const forwarded = c.req.header('x-forwarded-for')?.split(',')[0]?.trim()
  if (forwarded) return forwarded
  return 'unknown'
}

export async function checkRateLimit(
  db: D1Database,
  bucketKey: string,
  limit: number,
  windowSeconds: number,
  nowMs: number = Date.now(),
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const nowSec = Math.floor(nowMs / 1000)
  const existing = await db
    .prepare('SELECT count, reset_at FROM rate_limits WHERE bucket_key = ?')
    .bind(bucketKey)
    .first<{ count: number; reset_at: number }>()

  if (!existing || existing.reset_at <= nowSec) {
    const resetAt = nowSec + windowSeconds
    await db
      .prepare(
        `INSERT INTO rate_limits (bucket_key, count, reset_at)
         VALUES (?, 1, ?)
         ON CONFLICT(bucket_key) DO UPDATE SET count = 1, reset_at = excluded.reset_at`,
      )
      .bind(bucketKey, resetAt)
      .run()
    return { allowed: true, retryAfterSeconds: 0 }
  }

  if (existing.count >= limit) {
    return { allowed: false, retryAfterSeconds: Math.max(1, existing.reset_at - nowSec) }
  }

  await db
    .prepare('UPDATE rate_limits SET count = count + 1 WHERE bucket_key = ?')
    .bind(bucketKey)
    .run()

  return { allowed: true, retryAfterSeconds: 0 }
}
