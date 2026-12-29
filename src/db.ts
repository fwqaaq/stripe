import type {
  CreatePlanInput,
  CreateProductInput,
  Donation,
  DonationStatus,
  FulfillmentDelivery,
  FulfillmentDeliveryStatus,
  FulfillmentStatus,
  License,
  LicenseActivation,
  LicenseStatus,
  NewDonation,
  NewFulfillmentDelivery,
  NewLicense,
  NewOrder,
  Order,
  OrderStatus,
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

export async function listProductsWithFulfillmentSecret(db: D1Database): Promise<Product[]> {
  const { results } = await db
    .prepare('SELECT * FROM products WHERE fulfillment_secret_enc IS NOT NULL ORDER BY created_at DESC')
    .all<Product>()
  return results
}

export async function listProductsWithApiAuthSecrets(db: D1Database): Promise<Product[]> {
  const { results } = await db
    .prepare(
      'SELECT * FROM products WHERE api_key_enc IS NOT NULL OR fulfillment_secret_enc IS NOT NULL ORDER BY created_at DESC',
    )
    .all<Product>()
  return results
}

export async function createProduct(db: D1Database, input: CreateProductInput): Promise<void> {
  await db
    .prepare(
      `INSERT INTO products (
        id, name, kind, key_prefix, allowed_origins, from_name,
        support_email, max_activations, activation_redirect_template, stripe_product_id,
        send_buyer_email, fulfillment_webhook_url, fulfillment_secret_enc, api_key_enc, api_key_prefix,
        fulfillment_redirect_url, public_checkout, checkout_display_name, statement_descriptor
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      input.send_buyer_email ?? 1,
      input.fulfillment_webhook_url ?? null,
      input.fulfillment_secret_enc ?? null,
      input.api_key_enc ?? null,
      input.api_key_prefix ?? null,
      input.fulfillment_redirect_url ?? null,
      input.public_checkout ?? 1,
      input.checkout_display_name ?? null,
      input.statement_descriptor ?? null,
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
        entitlements, max_activations, sort_order, is_public
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      input.is_public ?? 1,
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

export async function getLicenseByPaymentIntent(
  db: D1Database,
  paymentIntentId: string,
): Promise<License | null> {
  return db
    .prepare('SELECT * FROM licenses WHERE stripe_payment_intent_id = ? ORDER BY created_at DESC LIMIT 1')
    .bind(paymentIntentId)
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
  const sql =
    status === 'refunded'
      ? "UPDATE licenses SET status = CASE WHEN status = 'revoked' THEN 'revoked' ELSE ? END, updated_at = datetime('now') WHERE stripe_payment_intent_id = ?"
      : "UPDATE licenses SET status = ?, updated_at = datetime('now') WHERE stripe_payment_intent_id = ?"
  const result = await db.prepare(sql).bind(status, paymentIntentId).run()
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

export async function touchActivationIfPresent(
  db: D1Database,
  licenseKey: string,
  instanceId: string,
  instanceName: string,
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE license_activations
       SET instance_name = CASE WHEN ? != '' THEN ? ELSE instance_name END,
           last_seen_at = datetime('now')
       WHERE license_key = ? AND instance_id = ?`,
    )
    .bind(instanceName, instanceName, licenseKey, instanceId)
    .run()
  return result.meta.changes > 0
}

export async function insertActivationWithinLimit(
  db: D1Database,
  input: {
    id: string
    licenseKey: string
    instanceId: string
    instanceName: string
    maxActivations: number
  },
): Promise<boolean> {
  const result = await db
    .prepare(
      `INSERT OR IGNORE INTO license_activations (id, license_key, instance_id, instance_name)
       SELECT ?, ?, ?, ?
       WHERE (SELECT COUNT(*) FROM license_activations WHERE license_key = ?) < ?`,
    )
    .bind(
      input.id,
      input.licenseKey,
      input.instanceId,
      input.instanceName,
      input.licenseKey,
      input.maxActivations,
    )
    .run()
  return result.meta.changes > 0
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

export async function getDonationByPaymentIntent(
  db: D1Database,
  paymentIntentId: string,
): Promise<Donation | null> {
  return db
    .prepare('SELECT * FROM donations WHERE stripe_payment_intent_id = ? ORDER BY created_at DESC LIMIT 1')
    .bind(paymentIntentId)
    .first<Donation>()
}

export async function getDonationBySubId(
  db: D1Database,
  stripeSubId: string,
): Promise<Donation | null> {
  return db
    .prepare('SELECT * FROM donations WHERE stripe_sub_id = ? ORDER BY created_at DESC LIMIT 1')
    .bind(stripeSubId)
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

// ── Orders ───────────────────────────────────────────────────────────────────

function generateOrderId(): string {
  return `ord_${crypto.randomUUID().replace(/-/g, '')}`
}

export async function getOrderById(db: D1Database, id: string): Promise<Order | null> {
  return db.prepare('SELECT * FROM orders WHERE id = ?').bind(id).first<Order>()
}

export async function getOrderBySession(
  db: D1Database,
  stripeSessionId: string,
): Promise<Order | null> {
  return db
    .prepare('SELECT * FROM orders WHERE stripe_session_id = ?')
    .bind(stripeSessionId)
    .first<Order>()
}

export async function getOrderByPaymentIntent(
  db: D1Database,
  paymentIntentId: string,
): Promise<Order | null> {
  return db
    .prepare('SELECT * FROM orders WHERE stripe_payment_intent_id = ? ORDER BY created_at DESC LIMIT 1')
    .bind(paymentIntentId)
    .first<Order>()
}

export async function getOrderBySubId(db: D1Database, stripeSubId: string): Promise<Order | null> {
  return db
    .prepare('SELECT * FROM orders WHERE stripe_sub_id = ? ORDER BY created_at DESC LIMIT 1')
    .bind(stripeSubId)
    .first<Order>()
}

export async function getLatestSubscriptionOrderByEmail(
  db: D1Database,
  productId: string,
  email: string,
): Promise<Order | null> {
  return db
    .prepare(
      "SELECT * FROM orders WHERE product_id = ? AND email = ? AND mode = 'subscription' AND stripe_customer_id IS NOT NULL ORDER BY created_at DESC LIMIT 1",
    )
    .bind(productId, email.trim().toLowerCase())
    .first<Order>()
}

export async function insertOrderIdempotent(
  db: D1Database,
  order: NewOrder,
): Promise<{ order: Order; created: boolean }> {
  const id = order.id ?? generateOrderId()
  const email = order.email.trim().toLowerCase()
  const status = order.status ?? 'paid'
  const fulfillmentStatus = order.fulfillmentStatus ?? 'not_applicable'
  const quantity = order.quantity ?? 1
  const amountRefunded = order.amountRefunded ?? 0
  const entitlementsJson = JSON.stringify(order.entitlements)
  const metadataJson = JSON.stringify(order.metadata ?? {})
  const cancelAtPeriodEnd = order.cancelAtPeriodEnd ?? 0

  const result = await db
    .prepare(
      `INSERT OR IGNORE INTO orders (
        id, product_id, plan_id, plan_code, kind, mode, status, fulfillment_status,
        email, client_reference_id, external_item_id, external_item_name, quantity,
        amount_subtotal, amount_total, amount_refunded, currency,
        entitlements, metadata_json,
        stripe_session_id, stripe_payment_intent_id, stripe_customer_id, stripe_sub_id,
        license_key, current_period_end, cancel_at_period_end, fulfilled_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      order.productId,
      order.planId,
      order.planCode,
      order.kind,
      order.mode,
      status,
      fulfillmentStatus,
      email,
      order.clientReferenceId ?? null,
      order.externalItemId ?? null,
      order.externalItemName ?? null,
      quantity,
      order.amountSubtotal ?? null,
      order.amountTotal ?? null,
      amountRefunded,
      order.currency ?? null,
      entitlementsJson,
      metadataJson,
      order.stripeSessionId,
      order.stripePaymentIntentId ?? null,
      order.stripeCustomerId ?? null,
      order.stripeSubId ?? null,
      order.licenseKey ?? null,
      order.currentPeriodEnd ?? null,
      cancelAtPeriodEnd,
      order.fulfilledAt ?? null,
    )
    .run()

  if (result.meta.changes > 0) {
    const inserted = await getOrderById(db, id)
    if (!inserted) {
      throw new Error(`Inserted order ${id} could not be read back`)
    }
    return { order: inserted, created: true }
  }

  if (order.stripeSessionId) {
    const existing = await getOrderBySession(db, order.stripeSessionId)
    if (existing) {
      return { order: existing, created: false }
    }
  }

  const byId = await getOrderById(db, id)
  if (!byId) {
    throw new Error(`Order conflict for ${order.stripeSessionId ?? id} could not be resolved`)
  }
  return { order: byId, created: false }
}

export async function listOrders(
  db: D1Database,
  filters: {
    productId?: string
    email?: string
    status?: OrderStatus
    fulfillmentStatus?: FulfillmentStatus
    limit: number
  },
): Promise<Order[]> {
  let sql = 'SELECT * FROM orders WHERE 1=1'
  const params: unknown[] = []

  if (filters.productId) {
    sql += ' AND product_id = ?'
    params.push(filters.productId)
  }
  if (filters.email) {
    sql += ' AND email = ?'
    params.push(filters.email.trim().toLowerCase())
  }
  if (filters.status) {
    sql += ' AND status = ?'
    params.push(filters.status)
  }
  if (filters.fulfillmentStatus) {
    sql += ' AND fulfillment_status = ?'
    params.push(filters.fulfillmentStatus)
  }

  sql += ' ORDER BY created_at DESC LIMIT ?'
  params.push(filters.limit)

  const { results } = await db.prepare(sql).bind(...params).all<Order>()
  return results
}

export async function updateOrderStatus(
  db: D1Database,
  orderId: string,
  patch: {
    status?: OrderStatus
    allowDisputeUnlock?: boolean
    fulfillmentStatus?: FulfillmentStatus
    amountRefunded?: number
    currentPeriodEnd?: string | null
    cancelAtPeriodEnd?: 0 | 1
    fulfilledAt?: string | null
    licenseKey?: string | null
    planId?: string | null
    planCode?: string
    entitlements?: string[]
  },
): Promise<number> {
  const fields: string[] = []
  const values: unknown[] = []

  if (patch.status !== undefined) {
    if (!patch.allowDisputeUnlock && patch.status !== 'disputed') {
      fields.push("status = CASE WHEN status = 'disputed' THEN 'disputed' ELSE ? END")
    } else {
      fields.push('status = ?')
    }
    values.push(patch.status)
  }
  if (patch.fulfillmentStatus !== undefined) {
    fields.push('fulfillment_status = ?')
    values.push(patch.fulfillmentStatus)
  }
  if (patch.amountRefunded !== undefined) {
    fields.push('amount_refunded = ?')
    values.push(patch.amountRefunded)
  }
  if (patch.currentPeriodEnd !== undefined) {
    fields.push('current_period_end = ?')
    values.push(patch.currentPeriodEnd)
  }
  if (patch.cancelAtPeriodEnd !== undefined) {
    fields.push('cancel_at_period_end = ?')
    values.push(patch.cancelAtPeriodEnd)
  }
  if (patch.fulfilledAt !== undefined) {
    fields.push('fulfilled_at = ?')
    values.push(patch.fulfilledAt)
  }
  if (patch.licenseKey !== undefined) {
    fields.push('license_key = ?')
    values.push(patch.licenseKey)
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

  if (fields.length === 0) return 0
  fields.push("updated_at = datetime('now')")

  const sql = `UPDATE orders SET ${fields.join(', ')} WHERE id = ?`
  const result = await db.prepare(sql).bind(...values, orderId).run()
  return result.meta.changes
}

export async function updateOrderLicenseKey(
  db: D1Database,
  orderId: string,
  licenseKey: string,
): Promise<number> {
  return updateOrderStatus(db, orderId, { licenseKey })
}

export async function updateOrderFulfillmentStatus(
  db: D1Database,
  orderId: string,
  fulfillmentStatus: FulfillmentStatus,
  fulfilledAt?: string | null,
): Promise<number> {
  return updateOrderStatus(db, orderId, {
    fulfillmentStatus,
    ...(fulfilledAt !== undefined ? { fulfilledAt } : {}),
  })
}

export async function markOrderEmailSent(
  db: D1Database,
  orderId: string,
  sentAt = new Date().toISOString(),
): Promise<number> {
  const result = await db
    .prepare(`UPDATE orders SET email_sent_at = ?, updated_at = datetime('now') WHERE id = ?`)
    .bind(sentAt, orderId)
    .run()
  return result.meta.changes
}

export async function updateOrderStatusByPaymentIntent(
  db: D1Database,
  paymentIntentId: string,
  patch: { status: OrderStatus; amountRefunded?: number; allowDisputeUnlock?: boolean },
): Promise<number> {
  const fields: string[] = [
    !patch.allowDisputeUnlock && patch.status !== 'disputed'
      ? "status = CASE WHEN status = 'disputed' THEN 'disputed' ELSE ? END"
      : 'status = ?',
  ]
  const values: unknown[] = [patch.status]

  if (patch.amountRefunded !== undefined) {
    fields.push('amount_refunded = ?')
    values.push(patch.amountRefunded)
  }

  fields.push("updated_at = datetime('now')")
  const sql = `UPDATE orders SET ${fields.join(', ')} WHERE stripe_payment_intent_id = ?`
  const result = await db.prepare(sql).bind(...values, paymentIntentId).run()
  return result.meta.changes
}

export async function updateOrderStatusBySubId(
  db: D1Database,
  stripeSubId: string,
  patch: {
    status?: OrderStatus
    allowDisputeUnlock?: boolean
    currentPeriodEnd?: string | null
    cancelAtPeriodEnd?: 0 | 1
    planId?: string | null
    planCode?: string
    entitlements?: string[]
  },
): Promise<number> {
  const fields: string[] = []
  const values: unknown[] = []

  if (patch.status !== undefined) {
    if (!patch.allowDisputeUnlock && patch.status !== 'disputed') {
      fields.push("status = CASE WHEN status = 'disputed' THEN 'disputed' ELSE ? END")
    } else {
      fields.push('status = ?')
    }
    values.push(patch.status)
  }
  if (patch.currentPeriodEnd !== undefined) {
    fields.push('current_period_end = ?')
    values.push(patch.currentPeriodEnd)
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

  if (fields.length === 0) return 0
  fields.push("updated_at = datetime('now')")

  const sql = `UPDATE orders SET ${fields.join(', ')} WHERE stripe_sub_id = ?`
  const result = await db.prepare(sql).bind(...values, stripeSubId).run()
  return result.meta.changes
}

// ── Fulfillment Deliveries ───────────────────────────────────────────────────

export async function getFulfillmentDelivery(
  db: D1Database,
  eventId: string,
): Promise<FulfillmentDelivery | null> {
  return db
    .prepare('SELECT * FROM fulfillment_deliveries WHERE event_id = ?')
    .bind(eventId)
    .first<FulfillmentDelivery>()
}

export async function insertFulfillmentDelivery(
  db: D1Database,
  input: NewFulfillmentDelivery,
): Promise<{ delivery: FulfillmentDelivery; created: boolean }> {
  const result = await db
    .prepare(
      `INSERT OR IGNORE INTO fulfillment_deliveries (
        event_id, order_id, product_id, event_type, target_url, payload_json, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      input.eventId,
      input.orderId,
      input.productId,
      input.eventType,
      input.targetUrl,
      input.payloadJson,
      input.status ?? 'pending',
    )
    .run()

  const delivery = await getFulfillmentDelivery(db, input.eventId)
  if (!delivery) {
    throw new Error(`Fulfillment delivery ${input.eventId} could not be read back`)
  }
  return { delivery, created: result.meta.changes > 0 }
}

export async function claimFulfillmentDelivery(
  db: D1Database,
  eventId: string,
  nowSec = Math.floor(Date.now() / 1000),
  leaseSeconds = 15,
): Promise<FulfillmentDelivery | null> {
  const lockedUntil = nowSec + Math.max(1, Math.trunc(leaseSeconds))
  const result = await db
    .prepare(
      `UPDATE fulfillment_deliveries
       SET locked_until = ?,
           attempt_count = attempt_count + 1,
           updated_at = datetime('now')
       WHERE event_id = ?
         AND status != 'delivered'
         AND (locked_until IS NULL OR locked_until <= ?)`,
    )
    .bind(lockedUntil, eventId, nowSec)
    .run()

  if (result.meta.changes === 0) return null
  return getFulfillmentDelivery(db, eventId)
}

export async function markFulfillmentDeliveryResult(
  db: D1Database,
  eventId: string,
  outcome: {
    delivered: boolean
    httpStatus: number | null
    error: string | null
  },
): Promise<number> {
  if (outcome.delivered) {
    const result = await db
      .prepare(
        `UPDATE fulfillment_deliveries
         SET status = 'delivered',
             last_http_status = ?,
             last_error = NULL,
             locked_until = NULL,
             delivered_at = COALESCE(delivered_at, datetime('now')),
             updated_at = datetime('now')
         WHERE event_id = ?`,
      )
      .bind(outcome.httpStatus, eventId)
      .run()
    return result.meta.changes
  }

  const trimmedError = outcome.error ? outcome.error.slice(0, 1000) : null
  const result = await db
    .prepare(
      `UPDATE fulfillment_deliveries
       SET status = 'failed',
           last_http_status = ?,
           last_error = ?,
           locked_until = NULL,
           updated_at = datetime('now')
       WHERE event_id = ?`,
    )
    .bind(outcome.httpStatus, trimmedError, eventId)
    .run()
  return result.meta.changes
}

export async function listFulfillmentDeliveries(
  db: D1Database,
  filters: {
    orderId?: string
    productId?: string
    status?: FulfillmentDeliveryStatus
    limit: number
  },
): Promise<FulfillmentDelivery[]> {
  let sql = 'SELECT * FROM fulfillment_deliveries WHERE 1=1'
  const params: unknown[] = []

  if (filters.orderId) {
    sql += ' AND order_id = ?'
    params.push(filters.orderId)
  }
  if (filters.productId) {
    sql += ' AND product_id = ?'
    params.push(filters.productId)
  }
  if (filters.status) {
    sql += ' AND status = ?'
    params.push(filters.status)
  }

  sql += ' ORDER BY updated_at DESC, created_at DESC LIMIT ?'
  params.push(filters.limit)

  const { results } = await db.prepare(sql).bind(...params).all<FulfillmentDelivery>()
  return results
}

// ── Admin Security (JWT Revocation & Audit Logs) ─────────────────────────────

export async function isAdminTokenRevoked(db: D1Database, jti: string): Promise<boolean> {
  if (!jti) return false
  const row = await db
    .prepare('SELECT jti FROM admin_revoked_tokens WHERE jti = ?')
    .bind(jti)
    .first<{ jti: string }>()
  return Boolean(row)
}

export async function revokeAdminToken(
  db: D1Database,
  jti: string,
  expiresAt: number,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<void> {
  await db
    .prepare(
      `INSERT OR IGNORE INTO admin_revoked_tokens (jti, expires_at)
       VALUES (?, ?)`,
    )
    .bind(jti, expiresAt)
    .run()
  // Best-effort cleanup of already-expired revocations
  await db
    .prepare('DELETE FROM admin_revoked_tokens WHERE expires_at <= ?')
    .bind(nowSec)
    .run()
}

export interface AdminAuditLogRow {
  id: string
  action: string
  target_type: string
  target_id: string | null
  detail_json: string
  ip: string | null
  created_at: string
}

export async function writeAdminAuditLog(
  db: D1Database,
  entry: {
    action: string
    targetType: string
    targetId?: string | null
    detail?: Record<string, unknown>
    ip?: string | null
  },
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO admin_audit_logs (id, action, target_type, target_id, detail_json, ip)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      `aud_${crypto.randomUUID().replace(/-/g, '')}`,
      entry.action,
      entry.targetType,
      entry.targetId ?? null,
      JSON.stringify(entry.detail ?? {}),
      entry.ip ?? null,
    )
    .run()
}

export async function listAdminAuditLogs(
  db: D1Database,
  limit = 50,
): Promise<AdminAuditLogRow[]> {
  const safeLimit = Math.min(Math.max(1, Math.trunc(limit)), 200)
  const { results } = await db
    .prepare('SELECT * FROM admin_audit_logs ORDER BY created_at DESC, id DESC LIMIT ?')
    .bind(safeLimit)
    .all<AdminAuditLogRow>()
  return results
}

export async function productHasHistory(db: D1Database, productId: string): Promise<boolean> {
  const orderRow = await db
    .prepare('SELECT 1 AS hit FROM orders WHERE product_id = ? LIMIT 1')
    .bind(productId)
    .first<{ hit: number }>()
  if (orderRow) return true

  const licenseRow = await db
    .prepare('SELECT 1 AS hit FROM licenses WHERE product_id = ? LIMIT 1')
    .bind(productId)
    .first<{ hit: number }>()
  if (licenseRow) return true

  const donationRow = await db
    .prepare('SELECT 1 AS hit FROM donations WHERE product_id = ? LIMIT 1')
    .bind(productId)
    .first<{ hit: number }>()
  return Boolean(donationRow)
}
