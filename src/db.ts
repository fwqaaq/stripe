import type {
  CreatePlanInput,
  CreateProductInput,
  Donation,
  DonationStatus,
  License,
  LicenseActivation,
  LicenseStatus,
  NewDonation,
  NewLicense,
  Plan,
  Product,
} from './types.ts'

// ── Products ─────────────────────────────────────────────────────────────────

export async function getActiveProduct(db: D1Database, id: string): Promise<Product | null> {
  return db.prepare('SELECT * FROM products WHERE id = ? AND active = 1')
    .bind(id)
    .first<Product>()
}

export async function getProduct(db: D1Database, id: string): Promise<Product | null> {
  return db.prepare('SELECT * FROM products WHERE id = ?')
    .bind(id)
    .first<Product>()
}

export async function listProducts(db: D1Database): Promise<Product[]> {
  const { results } = await db
    .prepare('SELECT * FROM products ORDER BY created_at DESC')
    .all<Product>()
  return results
}

export async function createProduct(db: D1Database, input: CreateProductInput): Promise<void> {
  await db
    .prepare(
      `INSERT INTO products (
        id, name, kind, key_prefix, allowed_origins, from_name,
        support_email, max_activations, activation_redirect_template, stripe_product_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      input.id,
      input.name,
      input.kind,
      input.key_prefix ?? 'LIC',
      input.allowed_origins ?? '',
      input.from_name ?? null,
      input.support_email ?? null,
      input.max_activations ?? null,
      input.activation_redirect_template ?? null,
      input.stripe_product_id ?? null,
    )
    .run()
}

export async function updateProduct(
  db: D1Database,
  id: string,
  fields: string[],
  values: unknown[],
): Promise<number> {
  const setClauses = fields.map((field) => `${field} = ?`)
  setClauses.push("updated_at = datetime('now')")
  const sql = `UPDATE products SET ${setClauses.join(', ')} WHERE id = ?`
  const result = await db.prepare(sql).bind(...values, id).run()
  return result.meta.changes
}

export async function deactivateProduct(db: D1Database, id: string): Promise<number> {
  const result = await db
    .prepare("UPDATE products SET active = 0, updated_at = datetime('now') WHERE id = ?")
    .bind(id)
    .run()
  return result.meta.changes
}

// ── Plans ────────────────────────────────────────────────────────────────────

export async function listPlansByProduct(
  db: D1Database,
  productId: string,
  activeOnly = false,
): Promise<Plan[]> {
  const sql = activeOnly
    ? 'SELECT * FROM plans WHERE product_id = ? AND active = 1 ORDER BY sort_order ASC, created_at ASC'
    : 'SELECT * FROM plans WHERE product_id = ? ORDER BY sort_order ASC, created_at ASC'
  const { results } = await db.prepare(sql).bind(productId).all<Plan>()
  return results
}

export async function getPlanById(db: D1Database, id: string): Promise<Plan | null> {
  return db.prepare('SELECT * FROM plans WHERE id = ?').bind(id).first<Plan>()
}

export async function getPlanByCode(
  db: D1Database,
  productId: string,
  code: string,
  activeOnly = false,
): Promise<Plan | null> {
  const sql = activeOnly
    ? 'SELECT * FROM plans WHERE product_id = ? AND code = ? AND active = 1'
    : 'SELECT * FROM plans WHERE product_id = ? AND code = ?'
  return db.prepare(sql).bind(productId, code).first<Plan>()
}

export async function getPlanByStripePriceId(
  db: D1Database,
  productId: string,
  stripePriceId: string,
): Promise<Plan | null> {
  return db
    .prepare('SELECT * FROM plans WHERE product_id = ? AND stripe_price_id = ?')
    .bind(productId, stripePriceId)
    .first<Plan>()
}

export async function createPlan(db: D1Database, input: CreatePlanInput): Promise<void> {
  await db
    .prepare(
      `INSERT INTO plans (
        id, product_id, code, name, mode, stripe_price_id,
        unit_amount, currency, billing_interval, billing_interval_count,
        entitlements, max_activations, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      input.id,
      input.product_id,
      input.code,
      input.name,
      input.mode,
      input.stripe_price_id,
      input.unit_amount ?? null,
      input.currency ?? null,
      input.billing_interval ?? null,
      input.billing_interval_count ?? 1,
      JSON.stringify(input.entitlements),
      input.max_activations ?? null,
      input.sort_order ?? 0,
    )
    .run()
}

export async function updatePlan(
  db: D1Database,
  id: string,
  fields: string[],
  values: unknown[],
): Promise<number> {
  const sql = `UPDATE plans SET ${fields.map((field) => `${field} = ?`).join(', ')} WHERE id = ?`
  const result = await db.prepare(sql).bind(...values, id).run()
  return result.meta.changes
}

export async function deactivatePlan(db: D1Database, id: string): Promise<number> {
  const result = await db
    .prepare('UPDATE plans SET active = 0 WHERE id = ?')
    .bind(id)
    .run()
  return result.meta.changes
}

// ── Licenses ─────────────────────────────────────────────────────────────────

export async function getLicenseByKey(
  db: D1Database,
  productId: string,
  key: string,
): Promise<License | null> {
  return db
    .prepare('SELECT * FROM licenses WHERE key = ? AND product_id = ?')
    .bind(key, productId)
    .first<License>()
}

export async function getLicenseByKeyGlobal(db: D1Database, key: string): Promise<License | null> {
  return db.prepare('SELECT * FROM licenses WHERE key = ?').bind(key).first<License>()
}

export async function getLicenseBySession(
  db: D1Database,
  stripeSessionId: string,
): Promise<License | null> {
  return db
    .prepare('SELECT * FROM licenses WHERE stripe_session_id = ?')
    .bind(stripeSessionId)
    .first<License>()
}

export async function getLicenseBySubId(
  db: D1Database,
  stripeSubId: string,
): Promise<License | null> {
  return db
    .prepare('SELECT * FROM licenses WHERE stripe_sub_id = ?')
    .bind(stripeSubId)
    .first<License>()
}

export async function getLatestActiveLicenseByEmail(
  db: D1Database,
  productId: string,
  email: string,
): Promise<License | null> {
  return db
    .prepare(
      `SELECT * FROM licenses
       WHERE product_id = ? AND email = ? AND status = 'active'
       ORDER BY created_at DESC LIMIT 1`,
    )
    .bind(productId, email)
    .first<License>()
}

export async function insertLicense(db: D1Database, license: NewLicense): Promise<boolean> {
  const result = await db
    .prepare(
      `INSERT OR IGNORE INTO licenses (
        key, product_id, plan_id, plan_code, entitlements, email,
        status, mode, max_activations, stripe_session_id,
        stripe_payment_intent_id, stripe_customer_id, stripe_sub_id,
        cancel_at_period_end, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      license.key,
      license.productId,
      license.planId,
      license.planCode,
      JSON.stringify(license.entitlements),
      license.email,
      license.status ?? 'active',
      license.mode,
      license.maxActivations,
      license.stripeSessionId,
      license.stripePaymentIntentId,
      license.stripeCustomerId,
      license.stripeSubId,
      license.cancelAtPeriodEnd ?? 0,
      license.expiresAt,
    )
    .run()
  return result.meta.changes > 0
}

export async function listLicenses(
  db: D1Database,
  filters: { productId?: string; email?: string; status?: string; limit: number },
): Promise<License[]> {
  let sql = 'SELECT * FROM licenses WHERE 1=1'
  const params: unknown[] = []

  if (filters.productId) {
    sql += ' AND product_id = ?'
    params.push(filters.productId)
  }
  if (filters.email) {
    sql += ' AND email = ?'
    params.push(filters.email.toLowerCase())
  }
  if (filters.status) {
    sql += ' AND status = ?'
    params.push(filters.status)
  }

  sql += ' ORDER BY created_at DESC LIMIT ?'
  params.push(filters.limit)

  const { results } = await db.prepare(sql).bind(...params).all<License>()
  return results
}

export async function updateLicenseStatusByKey(
  db: D1Database,
  key: string,
  status: LicenseStatus,
  productId?: string,
): Promise<number> {
  const sql = productId
    ? "UPDATE licenses SET status = ?, updated_at = datetime('now') WHERE key = ? AND product_id = ?"
    : "UPDATE licenses SET status = ?, updated_at = datetime('now') WHERE key = ?"
  const result = await (productId
    ? db.prepare(sql).bind(status, key, productId)
    : db.prepare(sql).bind(status, key)
  ).run()
  return result.meta.changes
}

export async function updateLicenseStatusByPaymentIntent(
  db: D1Database,
  paymentIntentId: string,
  status: LicenseStatus,
): Promise<number> {
  const result = await db
    .prepare("UPDATE licenses SET status = ?, updated_at = datetime('now') WHERE stripe_payment_intent_id = ?")
    .bind(status, paymentIntentId)
    .run()
  return result.meta.changes
}

export async function extendLicenseSubscription(
  db: D1Database,
  stripeSubId: string,
  expiresAt: string,
): Promise<number> {
  const result = await db
    .prepare(
      `UPDATE licenses
       SET expires_at = ?, status = CASE WHEN status IN ('revoked', 'refunded') THEN status ELSE 'active' END,
           updated_at = datetime('now')
       WHERE stripe_sub_id = ?`,
    )
    .bind(expiresAt, stripeSubId)
    .run()
  return result.meta.changes
}

export async function syncLicenseSubscription(
  db: D1Database,
  stripeSubId: string,
  patch: {
    status?: LicenseStatus
    expiresAt?: string | null
    cancelAtPeriodEnd?: 0 | 1
    planId?: string | null
    planCode?: string
    entitlements?: string[]
    maxActivations?: number | null
  },
): Promise<number> {
  const fields: string[] = []
  const values: unknown[] = []

  if (patch.status !== undefined) {
    fields.push('status = ?')
    values.push(patch.status)
  }
  if (patch.expiresAt !== undefined) {
    fields.push('expires_at = ?')
    values.push(patch.expiresAt)
  }
  if (patch.cancelAtPeriodEnd !== undefined) {
    fields.push('cancel_at_period_end = ?')
    values.push(patch.cancelAtPeriodEnd)
  }
  if (patch.planId !== undefined) {
    fields.push('plan_id = ?')
    values.push(patch.planId)
  }
  if (patch.planCode !== undefined) {
    fields.push('plan_code = ?')
    values.push(patch.planCode)
  }
  if (patch.entitlements !== undefined) {
    fields.push('entitlements = ?')
    values.push(JSON.stringify(patch.entitlements))
  }
  if (patch.maxActivations !== undefined) {
    fields.push('max_activations = ?')
    values.push(patch.maxActivations)
  }
  if (fields.length === 0) return 0

  fields.push("updated_at = datetime('now')")
  const sql = `UPDATE licenses SET ${fields.join(', ')} WHERE stripe_sub_id = ?`
  const result = await db.prepare(sql).bind(...values, stripeSubId).run()
  return result.meta.changes
}

// ── License Activations ──────────────────────────────────────────────────────

export async function listActivationsByLicense(
  db: D1Database,
  licenseKey: string,
): Promise<LicenseActivation[]> {
  const { results } = await db
    .prepare('SELECT * FROM license_activations WHERE license_key = ? ORDER BY created_at ASC')
    .bind(licenseKey)
    .all<LicenseActivation>()
  return results
}

export async function countActivationsByLicense(
  db: D1Database,
  licenseKey: string,
): Promise<number> {
  const row = await db
    .prepare('SELECT COUNT(*) as count FROM license_activations WHERE license_key = ?')
    .bind(licenseKey)
    .first<{ count: number }>()
  return Number(row?.count ?? 0)
}

export async function getActivation(
  db: D1Database,
  licenseKey: string,
  instanceId: string,
): Promise<LicenseActivation | null> {
  return db
    .prepare('SELECT * FROM license_activations WHERE license_key = ? AND instance_id = ?')
    .bind(licenseKey, instanceId)
    .first<LicenseActivation>()
}

export async function upsertActivation(
  db: D1Database,
  input: { id: string; licenseKey: string; instanceId: string; instanceName: string },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO license_activations (id, license_key, instance_id, instance_name)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(license_key, instance_id)
       DO UPDATE SET
         instance_name = CASE WHEN excluded.instance_name != '' THEN excluded.instance_name ELSE license_activations.instance_name END,
         last_seen_at = datetime('now')`,
    )
    .bind(input.id, input.licenseKey, input.instanceId, input.instanceName)
    .run()
}

export async function touchActivation(
  db: D1Database,
  licenseKey: string,
  instanceId: string,
): Promise<void> {
  await db
    .prepare(
      "UPDATE license_activations SET last_seen_at = datetime('now') WHERE license_key = ? AND instance_id = ?",
    )
    .bind(licenseKey, instanceId)
    .run()
}

export async function deleteActivation(
  db: D1Database,
  licenseKey: string,
  instanceId: string,
): Promise<number> {
  const result = await db
    .prepare('DELETE FROM license_activations WHERE license_key = ? AND instance_id = ?')
    .bind(licenseKey, instanceId)
    .run()
  return result.meta.changes
}

export async function deleteActivationById(db: D1Database, id: string): Promise<number> {
  const result = await db
    .prepare('DELETE FROM license_activations WHERE id = ?')
    .bind(id)
    .run()
  return result.meta.changes
}

// ── Donations ────────────────────────────────────────────────────────────────

export async function getDonationBySession(
  db: D1Database,
  stripeSessionId: string,
): Promise<Donation | null> {
  return db
    .prepare('SELECT * FROM donations WHERE stripe_session_id = ?')
    .bind(stripeSessionId)
    .first<Donation>()
}

export async function insertDonation(db: D1Database, donation: NewDonation): Promise<boolean> {
  const result = await db
    .prepare(
      `INSERT OR IGNORE INTO donations (
        stripe_session_id, product_id, plan_code, email,
        stripe_payment_intent_id, stripe_customer_id, stripe_sub_id,
        mode, amount_total, currency
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      donation.stripeSessionId,
      donation.productId,
      donation.planCode,
      donation.email,
      donation.stripePaymentIntentId,
      donation.stripeCustomerId,
      donation.stripeSubId,
      donation.mode,
      donation.amountTotal,
      donation.currency,
    )
    .run()
  return result.meta.changes > 0
}

export async function listDonations(
  db: D1Database,
  filters: { productId?: string; email?: string; limit: number },
): Promise<Donation[]> {
  let sql = 'SELECT * FROM donations WHERE 1=1'
  const params: unknown[] = []

  if (filters.productId) {
    sql += ' AND product_id = ?'
    params.push(filters.productId)
  }
  if (filters.email) {
    sql += ' AND email = ?'
    params.push(filters.email.toLowerCase())
  }

  sql += ' ORDER BY created_at DESC LIMIT ?'
  params.push(filters.limit)

  const { results } = await db.prepare(sql).bind(...params).all<Donation>()
  return results
}

export async function updateDonationStatusBySubId(
  db: D1Database,
  stripeSubId: string,
  status: DonationStatus,
): Promise<number> {
  const result = await db
    .prepare('UPDATE donations SET status = ? WHERE stripe_sub_id = ?')
    .bind(status, stripeSubId)
    .run()
  return result.meta.changes
}

export async function updateDonationStatusByPaymentIntent(
  db: D1Database,
  paymentIntentId: string,
  status: DonationStatus,
): Promise<number> {
  const result = await db
    .prepare('UPDATE donations SET status = ? WHERE stripe_payment_intent_id = ?')
    .bind(status, paymentIntentId)
    .run()
  return result.meta.changes
}

// ── Webhook Idempotency ──────────────────────────────────────────────────────

export async function isWebhookEventProcessed(db: D1Database, eventId: string): Promise<boolean> {
  const row = await db
    .prepare('SELECT event_id FROM webhook_events WHERE event_id = ?')
    .bind(eventId)
    .first<{ event_id: string }>()
  return Boolean(row)
}

export async function recordWebhookEvent(
  db: D1Database,
  eventId: string,
  eventType: string,
): Promise<void> {
  await db
    .prepare('INSERT OR IGNORE INTO webhook_events (event_id, event_type) VALUES (?, ?)')
    .bind(eventId, eventType)
    .run()
}
