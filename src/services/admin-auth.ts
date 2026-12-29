import type { Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { isAdminTokenRevoked, revokeAdminToken } from '../db.ts'
import type { AppEnv } from '../types.ts'
import { timingSafeEqual } from './security.ts'

const COOKIE_NAME = 'stripe_admin_session'
const SESSION_SECONDS = 8 * 60 * 60

type AdminJwtPayload = {
  sub: 'admin'
  jti: string
  iat: number
  exp: number
}

export function isAdminSecretHeaderValid(c: Context<AppEnv>): boolean {
  const adminSecret = c.env.ADMIN_SECRET
  if (!adminSecret) return false
  const secret = c.req.header('x-admin-secret')
  return Boolean(secret && timingSafeEqual(secret, adminSecret))
}

export function isSameOriginAdminRequest(c: Context<AppEnv>): boolean {
  const method = c.req.method.toUpperCase()
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true
  if (isAdminSecretHeaderValid(c)) return true

  const originHeader = c.req.header('origin')?.trim()
  if (!originHeader) return true

  let requestOrigin: string
  let baseOrigin: string
  try {
    requestOrigin = new URL(originHeader).origin
    baseOrigin = new URL(c.env.BASE_URL).origin
  } catch {
    return false
  }
  return requestOrigin === baseOrigin
}

export async function isAdminRequest(c: Context<AppEnv>): Promise<boolean> {
  const adminSecret = c.env.ADMIN_SECRET
  if (!adminSecret) return false

  if (isAdminSecretHeaderValid(c)) return true

  const token = getCookie(c, COOKIE_NAME)
  if (!token) return false
  const payload = await verifyAdminJwt(token, adminSecret)
  if (!payload) return false
  if (payload.jti) {
    const revoked = await isAdminTokenRevoked(c.env.DB, payload.jti)
    if (revoked) return false
  }
  return true
}

export async function setAdminSession(c: Context<AppEnv>): Promise<void> {
  const token = await signAdminJwt(c.env.ADMIN_SECRET)
  setCookie(c, COOKIE_NAME, token, {
    httpOnly: true,
    maxAge: SESSION_SECONDS,
    path: '/admin',
    sameSite: 'Strict',
    secure: isSecureRequest(c),
  })
}

export async function revokeAdminSession(c: Context<AppEnv>): Promise<void> {
  const adminSecret = c.env.ADMIN_SECRET
  const token = getCookie(c, COOKIE_NAME)
  if (!adminSecret || !token) return

  const payload = await verifyAdminJwt(token, adminSecret)
  if (payload?.jti && payload.exp) {
    await revokeAdminToken(c.env.DB, payload.jti, payload.exp)
  }
}

export function clearAdminSession(c: Context<AppEnv>): void {
  deleteCookie(c, COOKIE_NAME, {
    path: '/admin',
    secure: isSecureRequest(c),
  })
}

async function signAdminJwt(secret: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const header = { alg: 'HS256', typ: 'JWT' }
  const payload: AdminJwtPayload = {
    sub: 'admin',
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + SESSION_SECONDS,
  }
  const data = `${base64UrlJson(header)}.${base64UrlJson(payload)}`
  const signature = await hmacSha256(secret, data)
  return `${data}.${base64UrlEncode(signature)}`
}

async function verifyAdminJwt(token: string, secret: string): Promise<AdminJwtPayload | null> {
  const parts = token.split('.')
  if (parts.length !== 3) return null

  const [headerPart, payloadPart, signaturePart] = parts
  const header = parseJsonPart<{ alg?: string; typ?: string }>(headerPart)
  if (!header || header.alg !== 'HS256') return null

  const payload = parseJwtPayload(payloadPart)
  if (!payload || payload.sub !== 'admin') return null
  if (payload.exp <= Math.floor(Date.now() / 1000)) return null

  const key = await importHmacKey(secret)
  let signature: Uint8Array
  try {
    signature = base64UrlDecode(signaturePart)
  } catch {
    return null
  }
  const ok = await crypto.subtle.verify(
    'HMAC',
    key,
    signature,
    new TextEncoder().encode(`${headerPart}.${payloadPart}`),
  )
  return ok ? payload : null
}

function parseJsonPart<T>(part: string): T | null {
  try {
    const raw = new TextDecoder().decode(base64UrlDecode(part))
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function parseJwtPayload(payloadPart: string): AdminJwtPayload | null {
  const parsed = parseJsonPart<Partial<AdminJwtPayload>>(payloadPart)
  if (!parsed || parsed.sub !== 'admin' || typeof parsed.exp !== 'number') return null
  return parsed as AdminJwtPayload
}

function base64UrlJson(value: unknown): string {
  return base64UrlEncode(new TextEncoder().encode(JSON.stringify(value)))
}

async function hmacSha256(secret: string, data: string): Promise<ArrayBuffer> {
  const key = await importHmacKey(secret)
  return crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data))
}

function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
}

function base64UrlEncode(value: ArrayBuffer | Uint8Array): string {
  const bytes = value instanceof Uint8Array ? value : new Uint8Array(value)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function base64UrlDecode(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(
    Math.ceil(value.length / 4) * 4,
    '=',
  )
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

function isSecureRequest(c: Context<AppEnv>): boolean {
  const proto = c.req.header('x-forwarded-proto')
  if (proto) return proto === 'https'
  return new URL(c.req.url).protocol === 'https:'
}
