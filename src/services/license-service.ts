import {
  countActivationsByLicense,
  deleteActivation,
  getActivation,
  getActiveProduct,
  getLicenseByKey,
  insertActivationWithinLimit,
  touchActivation,
  touchActivationIfPresent,
  upsertActivation,
} from '../db.ts'
import type { License, LicenseVerifyCode } from '../types.ts'
import { parseEntitlements } from './security.ts'

export type VerifyLicenseResult =
  | {
      valid: true
      code: 'OK'
      productId: string
      planCode: string
      entitlements: string[]
      status: License['status']
      mode: License['mode']
      email: string
      expiresAt: string | null
      cancelAtPeriodEnd: boolean
      activations: { used: number; max: number | null }
    }
  | {
      valid: false
      code: Exclude<LicenseVerifyCode, 'OK'>
      message: string
      httpStatus: 200 | 400 | 404 | 409
      activations?: { used: number; max: number | null }
    }

export function evaluateLicenseState(
  license: License,
  now: Date = new Date(),
): { ok: true } | { ok: false; code: Exclude<LicenseVerifyCode, 'OK'>; message: string } {
  if (license.status === 'revoked') {
    return { ok: false, code: 'LICENSE_REVOKED', message: 'License has been revoked.' }
  }
  if (license.status === 'refunded') {
    return { ok: false, code: 'LICENSE_REFUNDED', message: 'License has been refunded.' }
  }
  if (license.status === 'past_due') {
    return { ok: false, code: 'SUBSCRIPTION_PAST_DUE', message: 'Subscription payment is past due.' }
  }
  if (license.status === 'expired') {
    return { ok: false, code: 'SUBSCRIPTION_EXPIRED', message: 'Subscription has expired.' }
  }
  if (license.expires_at && new Date(license.expires_at) <= now) {
    return { ok: false, code: 'SUBSCRIPTION_EXPIRED', message: 'Subscription has expired.' }
  }
  return { ok: true }
}

export async function verifyLicense(
  db: D1Database,
  params: {
    productId?: string
    licenseKey?: string
    instanceId?: string
    requiredEntitlement?: string
  },
  now: Date = new Date(),
): Promise<VerifyLicenseResult> {
  const productId = params.productId?.trim()
  const key = params.licenseKey?.trim().toUpperCase()
  const instanceId = params.instanceId?.trim()
  const requiredEntitlement = params.requiredEntitlement?.trim()

  if (!productId || !key) {
    return {
      valid: false,
      code: 'MISSING_PARAMETERS',
      message: 'productId and licenseKey are required.',
      httpStatus: 400,
    }
  }

  const product = await getActiveProduct(db, productId)
  if (!product) {
    return {
      valid: false,
      code: 'PRODUCT_NOT_FOUND',
      message: 'Product not found.',
      httpStatus: 404,
    }
  }
  if (product.kind !== 'license') {
    return {
      valid: false,
      code: 'NOT_A_LICENSE_PRODUCT',
      message: 'This product does not issue license keys.',
      httpStatus: 400,
    }
  }

  const license = await getLicenseByKey(db, productId, key)
  if (!license) {
    return {
      valid: false,
      code: 'LICENSE_NOT_FOUND',
      message: 'License key not found.',
      httpStatus: 200,
    }
  }

  const state = evaluateLicenseState(license, now)
  if (!state.ok) {
    return { valid: false, code: state.code, message: state.message, httpStatus: 200 }
  }

  const entitlements = parseEntitlements(license.entitlements)
  if (requiredEntitlement && !entitlements.includes(requiredEntitlement)) {
    return {
      valid: false,
      code: 'ENTITLEMENT_MISSING',
      message: `License does not include required entitlement "${requiredEntitlement}".`,
      httpStatus: 200,
    }
  }

  const used = await countActivationsByLicense(db, license.key)
  if (license.max_activations !== null) {
    if (!instanceId) {
      return {
        valid: false,
        code: 'INSTANCE_REQUIRED',
        message: 'instanceId is required to verify a device-limited license.',
        httpStatus: 400,
        activations: { used, max: license.max_activations },
      }
    }
    const existing = await getActivation(db, license.key, instanceId)
    if (!existing) {
      return {
        valid: false,
        code: 'INSTANCE_NOT_ACTIVATED',
        message: 'This device is not activated for this license.',
        httpStatus: 200,
        activations: { used, max: license.max_activations },
      }
    }
    await touchActivation(db, license.key, instanceId)
  } else if (instanceId) {
    const existing = await getActivation(db, license.key, instanceId)
    if (existing) {
      await touchActivation(db, license.key, instanceId)
    }
  }

  return {
    valid: true,
    code: 'OK',
    productId: license.product_id,
    planCode: license.plan_code,
    entitlements,
    status: license.status,
    mode: license.mode,
    email: license.email,
    expiresAt: license.expires_at,
    cancelAtPeriodEnd: Boolean(license.cancel_at_period_end),
    activations: { used, max: license.max_activations },
  }
}

export async function activateLicense(
  db: D1Database,
  params: {
    productId?: string
    licenseKey?: string
    instanceId?: string
    instanceName?: string
  },
  now: Date = new Date(),
): Promise<VerifyLicenseResult> {
  const productId = params.productId?.trim()
  const key = params.licenseKey?.trim().toUpperCase()
  const instanceId = params.instanceId?.trim()
  const instanceName = (params.instanceName ?? '').trim().slice(0, 80)

  if (!productId || !key || !instanceId) {
    return {
      valid: false,
      code: 'MISSING_PARAMETERS',
      message: 'productId, licenseKey and instanceId are required.',
      httpStatus: 400,
    }
  }

  const product = await getActiveProduct(db, productId)
  if (!product) {
    return { valid: false, code: 'PRODUCT_NOT_FOUND', message: 'Product not found.', httpStatus: 404 }
  }
  if (product.kind !== 'license') {
    return {
      valid: false,
      code: 'NOT_A_LICENSE_PRODUCT',
      message: 'This product does not issue license keys.',
      httpStatus: 400,
    }
  }

  const license = await getLicenseByKey(db, productId, key)
  if (!license) {
    return { valid: false, code: 'LICENSE_NOT_FOUND', message: 'License key not found.', httpStatus: 200 }
  }

  const state = evaluateLicenseState(license, now)
  if (!state.ok) {
    return { valid: false, code: state.code, message: state.message, httpStatus: 200 }
  }

  const touched = await touchActivationIfPresent(db, license.key, instanceId, instanceName)
  if (touched) {
    const used = await countActivationsByLicense(db, license.key)
    return {
      valid: true,
      code: 'OK',
      productId: license.product_id,
      planCode: license.plan_code,
      entitlements: parseEntitlements(license.entitlements),
      status: license.status,
      mode: license.mode,
      email: license.email,
      expiresAt: license.expires_at,
      cancelAtPeriodEnd: Boolean(license.cancel_at_period_end),
      activations: { used, max: license.max_activations },
    }
  }

  if (license.max_activations === null) {
    await upsertActivation(db, {
      id: crypto.randomUUID(),
      licenseKey: license.key,
      instanceId,
      instanceName,
    })
    const used = await countActivationsByLicense(db, license.key)
    return {
      valid: true,
      code: 'OK',
      productId: license.product_id,
      planCode: license.plan_code,
      entitlements: parseEntitlements(license.entitlements),
      status: license.status,
      mode: license.mode,
      email: license.email,
      expiresAt: license.expires_at,
      cancelAtPeriodEnd: Boolean(license.cancel_at_period_end),
      activations: { used, max: null },
    }
  }

  const inserted = await insertActivationWithinLimit(db, {
    id: crypto.randomUUID(),
    licenseKey: license.key,
    instanceId,
    instanceName,
    maxActivations: license.max_activations,
  })
  if (!inserted) {
    // Handle concurrent activation race for the same instanceId
    const racedSameInstance = await touchActivationIfPresent(db, license.key, instanceId, instanceName)
    const used = await countActivationsByLicense(db, license.key)
    if (racedSameInstance) {
      return {
        valid: true,
        code: 'OK',
        productId: license.product_id,
        planCode: license.plan_code,
        entitlements: parseEntitlements(license.entitlements),
        status: license.status,
        mode: license.mode,
        email: license.email,
        expiresAt: license.expires_at,
        cancelAtPeriodEnd: Boolean(license.cancel_at_period_end),
        activations: { used, max: license.max_activations },
      }
    }
    return {
      valid: false,
      code: 'ACTIVATION_LIMIT_REACHED',
      message: `Activation limit reached (${used}/${license.max_activations}). Deactivate another device first.`,
      httpStatus: 409,
      activations: { used, max: license.max_activations },
    }
  }

  const used = await countActivationsByLicense(db, license.key)
  return {
    valid: true,
    code: 'OK',
    productId: license.product_id,
    planCode: license.plan_code,
    entitlements: parseEntitlements(license.entitlements),
    status: license.status,
    mode: license.mode,
    email: license.email,
    expiresAt: license.expires_at,
    cancelAtPeriodEnd: Boolean(license.cancel_at_period_end),
    activations: { used, max: license.max_activations },
  }
}

export async function deactivateLicense(
  db: D1Database,
  params: { productId?: string; licenseKey?: string; instanceId?: string },
): Promise<
  | { ok: true; deactivated: boolean; activations: { used: number; max: number | null } }
  | { ok: false; code: Exclude<LicenseVerifyCode, 'OK'>; message: string; httpStatus: 400 | 404 }
> {
  const productId = params.productId?.trim()
  const key = params.licenseKey?.trim().toUpperCase()
  const instanceId = params.instanceId?.trim()

  if (!productId || !key || !instanceId) {
    return {
      ok: false,
      code: 'MISSING_PARAMETERS',
      message: 'productId, licenseKey and instanceId are required.',
      httpStatus: 400,
    }
  }

  const license = await getLicenseByKey(db, productId, key)
  if (!license) {
    return {
      ok: false,
      code: 'LICENSE_NOT_FOUND',
      message: 'License key not found.',
      httpStatus: 404,
    }
  }

  const changes = await deleteActivation(db, license.key, instanceId)
  const used = await countActivationsByLicense(db, license.key)
  return {
    ok: true,
    deactivated: changes > 0,
    activations: { used, max: license.max_activations },
  }
}
