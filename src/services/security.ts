import type { Context } from 'hono'
import type { AppEnv, Bindings } from '../types.ts'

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

export function isOriginAllowed(
  origin: string,
  allowed: string[],
  options?: { allowWildcard?: boolean },
): boolean {
  if (!origin) return false
  if (allowed.length === 0) return false
  if (allowed.includes('*')) return options?.allowWildcard !== false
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

export function validateFulfillmentRedirectUrl(rawTemplate: string): string | null {
  const trimmed = rawTemplate.trim()
  if (!trimmed) return ''

  const sample = trimmed
    .replace(/\{\{\s*session_id\s*\}\}/g, 'cs_sample')
    .replace(/\{\{\s*order_id\s*\}\}/g, 'ord_sample')
    .replace(/\{\{\s*external_item_id\s*\}\}/g, 'item_sample')

  let parsed: URL
  try {
    parsed = new URL(sample)
  } catch {
    return null
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null
  }
  return trimmed
}

export function renderFulfillmentRedirectUrl(
  template: string | null | undefined,
  order: { id: string; stripe_session_id: string | null; external_item_id: string | null },
): string | null {
  if (!template?.trim()) return null
  const validated = validateFulfillmentRedirectUrl(template)
  if (!validated) return null

  const rendered = validated
    .replace(/\{\{\s*session_id\s*\}\}/g, encodeURIComponent(order.stripe_session_id ?? ''))
    .replace(/\{\{\s*order_id\s*\}\}/g, encodeURIComponent(order.id))
    .replace(/\{\{\s*external_item_id\s*\}\}/g, encodeURIComponent(order.external_item_id ?? ''))

  try {
    const parsed = new URL(rendered)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
    return parsed.toString()
  } catch {
    return null
  }
}

export function normalizeMaxActivations(value: unknown): number | null | 'invalid' {
  if (value === null || value === undefined || value === '') return null
  const num = typeof value === 'number' ? value : Number(String(value).trim())
  if (!Number.isSafeInteger(num) || num < 1 || num > 1000) return 'invalid'
  return num
}

export function safeWaitUntil(c: Context<AppEnv>): ((promise: Promise<unknown>) => void) | undefined {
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
  const normalizedLimit = Math.max(0, Math.floor(limit))
  if (normalizedLimit === 0) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.floor(windowSeconds)) }
  }

  const nowSec = Math.floor(nowMs / 1000)
  const nextResetAt = nowSec + Math.max(1, Math.floor(windowSeconds))
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (bucket_key, count, reset_at)
       VALUES (?, 1, ?)
       ON CONFLICT(bucket_key) DO UPDATE SET
         count = CASE
           WHEN rate_limits.reset_at <= ? THEN 1
           WHEN rate_limits.count >= ? THEN ?
           ELSE rate_limits.count + 1
         END,
         reset_at = CASE
           WHEN rate_limits.reset_at <= ? THEN excluded.reset_at
           ELSE rate_limits.reset_at
         END
       RETURNING count, reset_at`,
    )
    .bind(bucketKey, nextResetAt, nowSec, normalizedLimit, normalizedLimit + 1, nowSec)
    .first<{ count: number; reset_at: number }>()

  if (!row || row.count > normalizedLimit) {
    const resetAt = row?.reset_at ?? nextResetAt
    return { allowed: false, retryAfterSeconds: Math.max(1, resetAt - nowSec) }
  }

  return { allowed: true, retryAfterSeconds: 0 }
}

// ── Fulfillment Security Helpers ──────────────────────────────────────────────

function isBlockedIpv4(a: number, b: number): boolean {
  if (a === 0) return true // 0.0.0.0/8
  if (a === 10) return true // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true // 169.254.0.0/16 (link-local / metadata)
  if (a === 172 && b >= 16 && b <= 31) return true // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 168) return true // 192.168.0.0/16 (RFC1918)
  if (a >= 224) return true // 224.0.0.0/4+ (multicast / reserved)
  return false
}

function parseIpv4Quad(host: string): [number, number, number, number] | null {
  const parts = host.split('.')
  if (parts.length !== 4) return null
  const octets: number[] = []
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null
    const n = Number(part)
    if (n < 0 || n > 255) return null
    octets.push(n)
  }
  return [octets[0]!, octets[1]!, octets[2]!, octets[3]!]
}

function isBlockedIpv6(rawHost: string): boolean {
  const stripped = rawHost.replace(/^\[|\]$/g, '').split('%')[0]!.toLowerCase()
  if (!stripped) return true
  if (stripped === '::' || stripped === '::1') return true
  if (/^0{0,4}(:0{0,4})*:(0{0,4}|0{0,3}1)$/.test(stripped)) return true

  // IPv4-mapped IPv6: ::ffff:a.b.c.d or ::ffff:xxxx:yyyy
  const mappedDotted = stripped.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/)
  if (mappedDotted) {
    const quad = parseIpv4Quad(mappedDotted[1]!)
    return !quad || isBlockedIpv4(quad[0], quad[1])
  }
  const mappedHex = stripped.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
  if (mappedHex) {
    const hi = parseInt(mappedHex[1]!, 16)
    const lo = parseInt(mappedHex[2]!, 16)
    const a = (hi >> 8) & 0xff
    const b = hi & 0xff
    const c = (lo >> 8) & 0xff
    const d = lo & 0xff
    void c
    void d
    return isBlockedIpv4(a, b)
  }

  // Unique local addresses (fc00::/7 -> fc.. or fd..)
  const firstSegment = stripped.split(':')[0] ?? ''
  if (/^f[cd][0-9a-f]{2}$/.test(firstSegment)) return true
  // Link-local (fe80::/10 -> fe80..febf)
  if (/^fe[89ab][0-9a-f]$/.test(firstSegment)) return true

  return false
}

export function validateFulfillmentWebhookUrl(
  rawUrl: string | null | undefined,
  options?: { allowLocalhost?: boolean },
): string | null {
  const trimmed = rawUrl?.trim()
  if (!trimmed) return null

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return null
  }

  if (parsed.username || parsed.password) return null

  const host = parsed.hostname.toLowerCase().replace(/\.+$/, '')
  if (!host) return null

  if (options?.allowLocalhost && parsed.protocol === 'http:' && (host === 'localhost' || host === '127.0.0.1')) {
    return parsed.toString()
  }

  if (parsed.protocol !== 'https:') return null

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localdomain') ||
    host.endsWith('.arpa')
  ) {
    return null
  }

  if (host.includes(':') || host.startsWith('[')) {
    if (isBlockedIpv6(host)) return null
    return parsed.toString()
  }

  const ipv4 = parseIpv4Quad(host)
  if (ipv4) {
    if (isBlockedIpv4(ipv4[0], ipv4[1])) return null
    return parsed.toString()
  }

  // Single-label hostnames without a dot (e.g. intranet services) are unsafe for external webhook targets
  if (!host.includes('.')) return null

  return parsed.toString()
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!)
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4)
  const binary = atob(padded)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = ''
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i]!.toString(16).padStart(2, '0')
  }
  return hex
}

async function deriveAesGcmKey(masterKey: string, usage: 'encrypt' | 'decrypt'): Promise<CryptoKey> {
  const trimmed = masterKey.trim()
  if (!trimmed) {
    throw new Error('FULFILLMENT_MASTER_KEY is required')
  }
  const encoded = new TextEncoder().encode(trimmed)
  const keyMaterial = await crypto.subtle.digest('SHA-256', encoded)
  return crypto.subtle.importKey('raw', keyMaterial, { name: 'AES-GCM' }, false, [usage])
}

export async function encryptProjectSecret(plaintext: string, masterKey: string): Promise<string> {
  const key = await deriveAesGcmKey(masterKey, 'encrypt')
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plaintext),
  )
  return `v1.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(ciphertext))}`
}

export async function decryptProjectSecret(encrypted: string, masterKey: string): Promise<string> {
  const parts = encrypted.split('.')
  if (parts.length !== 3 || parts[0] !== 'v1' || !parts[1] || !parts[2]) {
    throw new Error('Invalid encrypted project secret format')
  }
  const key = await deriveAesGcmKey(masterKey, 'decrypt')
  const iv = base64UrlToBytes(parts[1])
  if (iv.length !== 12) {
    throw new Error('Invalid encrypted project secret IV length')
  }
  const ciphertext = base64UrlToBytes(parts[2])
  const plaintextBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as Uint8Array<ArrayBuffer> },
    key,
    ciphertext as Uint8Array<ArrayBuffer>,
  )
  return new TextDecoder().decode(plaintextBuf)
}

export async function signFulfillmentWebhook(
  secret: string,
  rawBody: string,
  timestampSec = Math.floor(Date.now() / 1000),
): Promise<string> {
  if (!secret) {
    throw new Error('Fulfillment webhook secret is required')
  }
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const payload = `${timestampSec}.${rawBody}`
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload))
  const v1 = bytesToHex(new Uint8Array(sigBuf))
  return `t=${timestampSec},v1=${v1}`
}

export async function verifyFulfillmentWebhookSignature(
  secret: string,
  rawBody: string,
  signatureHeader: string | null | undefined,
  options?: { nowSec?: number; toleranceSec?: number },
): Promise<boolean> {
  if (!secret || !signatureHeader) return false

  let timestampStr: string | null = null
  const v1Signatures: string[] = []
  for (const part of signatureHeader.split(',')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    const k = part.slice(0, idx).trim()
    const v = part.slice(idx + 1).trim()
    if (k === 't') timestampStr = v
    if (k === 'v1' && v) v1Signatures.push(v.toLowerCase())
  }

  if (!timestampStr || !/^\d+$/.test(timestampStr) || v1Signatures.length === 0) {
    return false
  }

  const timestampSec = Number(timestampStr)
  const toleranceSec = options?.toleranceSec ?? 300
  const nowSec = options?.nowSec ?? Math.floor(Date.now() / 1000)
  if (Math.abs(nowSec - timestampSec) > toleranceSec) {
    return false
  }

  const expectedHeader = await signFulfillmentWebhook(secret, rawBody, timestampSec)
  const expectedV1 = expectedHeader.split(',v1=')[1] ?? ''
  if (!expectedV1) return false

  let matched = false
  for (const candidate of v1Signatures) {
    if (timingSafeEqual(candidate, expectedV1)) {
      matched = true
    }
  }
  return matched
}

export function verifyBearerSecret(
  authorizationHeader: string | null | undefined,
  expectedSecret: string | null | undefined,
): boolean {
  if (!authorizationHeader || !expectedSecret) return false
  const match = authorizationHeader.trim().match(/^Bearer\s+(.+)$/i)
  if (!match) return false
  const provided = match[1]!.trim()
  if (!provided) return false
  return timingSafeEqual(provided, expectedSecret)
}

const STATUS_TOKEN_TTL_SECONDS = 15 * 60

async function deriveStatusTokenKey(
  env: Pick<Bindings, 'FULFILLMENT_MASTER_KEY' | 'ADMIN_SECRET'>,
): Promise<CryptoKey> {
  const baseSecret = env.FULFILLMENT_MASTER_KEY?.trim() || env.ADMIN_SECRET?.trim()
  if (!baseSecret) {
    throw new Error('Status token signing secret is not configured')
  }
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`status-token-v1:${baseSecret}`),
  )
  return crypto.subtle.importKey('raw', digest, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ])
}

export async function signStatusToken(
  env: Pick<Bindings, 'FULFILLMENT_MASTER_KEY' | 'ADMIN_SECRET'>,
  sessionId: string,
  productId: string,
  nowSec = Math.floor(Date.now() / 1000),
  ttlSec = STATUS_TOKEN_TTL_SECONDS,
): Promise<string> {
  const exp = Math.floor(nowSec) + Math.max(1, Math.floor(ttlSec))
  const key = await deriveStatusTokenKey(env)
  const payload = `${exp}:${encodeURIComponent(productId)}:${encodeURIComponent(sessionId)}`
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload))
  return `${exp}.${bytesToHex(new Uint8Array(sigBuf))}`
}

export function parseStatusTokenMeta(
  token: string | null | undefined,
  nowSec = Math.floor(Date.now() / 1000),
): { exp: number; sig: string } | null {
  if (!token) return null
  const match = token.trim().match(/^(\d+)\.([0-9a-f]{64})$/i)
  if (!match) return null
  const exp = Number(match[1])
  if (!Number.isSafeInteger(exp) || exp < Math.floor(nowSec)) return null
  return { exp, sig: match[2]!.toLowerCase() }
}

export async function verifyStatusToken(
  env: Pick<Bindings, 'FULFILLMENT_MASTER_KEY' | 'ADMIN_SECRET'>,
  token: string | null | undefined,
  sessionId: string,
  productId: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!sessionId || !productId) return false
  const meta = parseStatusTokenMeta(token, nowSec)
  if (!meta) return false
  const key = await deriveStatusTokenKey(env)
  const payload = `${meta.exp}:${encodeURIComponent(productId)}:${encodeURIComponent(sessionId)}`
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload))
  const expectedSig = bytesToHex(new Uint8Array(sigBuf))
  return timingSafeEqual(meta.sig, expectedSig)
}
