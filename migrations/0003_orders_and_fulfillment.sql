-- Phase H1: Rebuild products for 'digital' kind + fulfillment config, and add orders & fulfillment_deliveries.

PRAGMA defer_foreign_keys = ON;

CREATE TABLE products_new (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'license' CHECK (kind IN ('license', 'digital', 'donation')),
  key_prefix TEXT NOT NULL DEFAULT 'LIC',
  allowed_origins TEXT NOT NULL DEFAULT '',
  from_name TEXT,
  support_email TEXT,
  max_activations INTEGER,
  activation_redirect_template TEXT,
  stripe_product_id TEXT,
  send_buyer_email INTEGER NOT NULL DEFAULT 1 CHECK (send_buyer_email IN (0, 1)),
  fulfillment_webhook_url TEXT,
  fulfillment_secret_enc TEXT,
  fulfillment_redirect_url TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO products_new (
  id, name, kind, key_prefix, allowed_origins, from_name, support_email,
  max_activations, activation_redirect_template, stripe_product_id,
  send_buyer_email, fulfillment_webhook_url, fulfillment_secret_enc, fulfillment_redirect_url,
  active, created_at, updated_at
)
SELECT
  id, name, kind, key_prefix, allowed_origins, from_name, support_email,
  max_activations, activation_redirect_template, stripe_product_id,
  1, NULL, NULL, NULL,
  active, created_at, updated_at
FROM products;

-- Back up dependent tables in child-first order so dropping products never leaves dangling FK references.
CREATE TABLE plans_backup AS
SELECT
  id, product_id, code, name, mode, stripe_price_id, entitlements, max_activations,
  sort_order, active, created_at, unit_amount, currency, billing_interval, billing_interval_count
FROM plans;

CREATE TABLE licenses_backup AS
SELECT
  key, product_id, plan_id, plan_code, entitlements, email, status, mode, max_activations,
  stripe_session_id, stripe_payment_intent_id, stripe_customer_id, stripe_sub_id,
  cancel_at_period_end, expires_at, created_at, updated_at
FROM licenses;

CREATE TABLE license_activations_backup AS
SELECT
  id, license_key, instance_id, instance_name, created_at, last_seen_at
FROM license_activations;

CREATE TABLE donations_backup AS
SELECT
  stripe_session_id, product_id, plan_code, email, stripe_payment_intent_id,
  stripe_customer_id, stripe_sub_id, mode, amount_total, currency, status, created_at
FROM donations;

DROP TABLE license_activations;
DROP TABLE licenses;
DROP TABLE donations;
DROP TABLE plans;
DROP TABLE products;

ALTER TABLE products_new RENAME TO products;

CREATE TABLE plans (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('payment', 'subscription')),
  stripe_price_id TEXT NOT NULL,
  entitlements TEXT NOT NULL DEFAULT '[]',
  max_activations INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  unit_amount INTEGER,
  currency TEXT,
  billing_interval TEXT CHECK (billing_interval IS NULL OR billing_interval IN ('day', 'week', 'month', 'year')),
  billing_interval_count INTEGER NOT NULL DEFAULT 1,
  UNIQUE (product_id, code)
);

INSERT INTO plans (
  id, product_id, code, name, mode, stripe_price_id, entitlements, max_activations,
  sort_order, active, created_at, unit_amount, currency, billing_interval, billing_interval_count
)
SELECT
  id, product_id, code, name, mode, stripe_price_id, entitlements, max_activations,
  sort_order, active, created_at, unit_amount, currency, billing_interval, billing_interval_count
FROM plans_backup;

DROP TABLE plans_backup;

CREATE INDEX IF NOT EXISTS idx_plans_product ON plans(product_id, active, sort_order);
CREATE INDEX IF NOT EXISTS idx_plans_stripe_price ON plans(stripe_price_id);

CREATE TABLE licenses (
  key TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id),
  plan_id TEXT REFERENCES plans(id),
  plan_code TEXT NOT NULL,
  entitlements TEXT NOT NULL DEFAULT '[]',
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'past_due', 'revoked', 'refunded', 'expired')),
  mode TEXT NOT NULL CHECK (mode IN ('payment', 'subscription')),
  max_activations INTEGER,
  stripe_session_id TEXT UNIQUE,
  stripe_payment_intent_id TEXT,
  stripe_customer_id TEXT,
  stripe_sub_id TEXT UNIQUE,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO licenses (
  key, product_id, plan_id, plan_code, entitlements, email, status, mode, max_activations,
  stripe_session_id, stripe_payment_intent_id, stripe_customer_id, stripe_sub_id,
  cancel_at_period_end, expires_at, created_at, updated_at
)
SELECT
  key, product_id, plan_id, plan_code, entitlements, email, status, mode, max_activations,
  stripe_session_id, stripe_payment_intent_id, stripe_customer_id, stripe_sub_id,
  cancel_at_period_end, expires_at, created_at, updated_at
FROM licenses_backup;

DROP TABLE licenses_backup;

CREATE INDEX IF NOT EXISTS idx_licenses_product_email ON licenses(product_id, email);
CREATE INDEX IF NOT EXISTS idx_licenses_payment_intent ON licenses(stripe_payment_intent_id);
CREATE INDEX IF NOT EXISTS idx_licenses_customer ON licenses(stripe_customer_id);

CREATE TABLE license_activations (
  id TEXT PRIMARY KEY,
  license_key TEXT NOT NULL REFERENCES licenses(key) ON DELETE CASCADE,
  instance_id TEXT NOT NULL,
  instance_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (license_key, instance_id)
);

INSERT INTO license_activations (
  id, license_key, instance_id, instance_name, created_at, last_seen_at
)
SELECT
  id, license_key, instance_id, instance_name, created_at, last_seen_at
FROM license_activations_backup;

DROP TABLE license_activations_backup;

CREATE INDEX IF NOT EXISTS idx_activations_license ON license_activations(license_key);

CREATE TABLE donations (
  stripe_session_id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id),
  plan_code TEXT NOT NULL,
  email TEXT NOT NULL,
  stripe_payment_intent_id TEXT,
  stripe_customer_id TEXT,
  stripe_sub_id TEXT,
  mode TEXT NOT NULL CHECK (mode IN ('payment', 'subscription')),
  amount_total INTEGER,
  currency TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'refunded', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO donations (
  stripe_session_id, product_id, plan_code, email, stripe_payment_intent_id,
  stripe_customer_id, stripe_sub_id, mode, amount_total, currency, status, created_at
)
SELECT
  stripe_session_id, product_id, plan_code, email, stripe_payment_intent_id,
  stripe_customer_id, stripe_sub_id, mode, amount_total, currency, status, created_at
FROM donations_backup;

DROP TABLE donations_backup;

CREATE INDEX IF NOT EXISTS idx_donations_product ON donations(product_id);
CREATE INDEX IF NOT EXISTS idx_donations_email ON donations(email);
CREATE INDEX IF NOT EXISTS idx_donations_payment_intent ON donations(stripe_payment_intent_id);
CREATE INDEX IF NOT EXISTS idx_donations_sub ON donations(stripe_sub_id);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id),
  plan_id TEXT REFERENCES plans(id),
  plan_code TEXT NOT NULL,
  kind TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('payment', 'subscription')),
  status TEXT NOT NULL DEFAULT 'paid'
    CHECK (status IN ('paid', 'past_due', 'partially_refunded', 'refunded', 'disputed', 'expired')),
  fulfillment_status TEXT NOT NULL DEFAULT 'not_applicable'
    CHECK (fulfillment_status IN ('not_applicable', 'pending', 'delivered', 'failed')),
  email TEXT NOT NULL,
  client_reference_id TEXT,
  external_item_id TEXT,
  external_item_name TEXT,
  quantity INTEGER NOT NULL DEFAULT 1,
  amount_subtotal INTEGER,
  amount_total INTEGER,
  amount_refunded INTEGER NOT NULL DEFAULT 0,
  currency TEXT,
  entitlements TEXT NOT NULL DEFAULT '[]',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  stripe_session_id TEXT UNIQUE,
  stripe_payment_intent_id TEXT,
  stripe_customer_id TEXT,
  stripe_sub_id TEXT,
  license_key TEXT,
  current_period_end TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  fulfilled_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_orders_product_created ON orders(product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_email ON orders(product_id, email);
CREATE INDEX IF NOT EXISTS idx_orders_payment_intent ON orders(stripe_payment_intent_id);
CREATE INDEX IF NOT EXISTS idx_orders_sub_id ON orders(stripe_sub_id);
CREATE INDEX IF NOT EXISTS idx_orders_external_item ON orders(product_id, external_item_id);

CREATE TABLE IF NOT EXISTS fulfillment_deliveries (
  event_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id),
  event_type TEXT NOT NULL,
  target_url TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'failed')),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  last_http_status INTEGER,
  last_error TEXT,
  locked_until INTEGER,
  delivered_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_fulfillment_order ON fulfillment_deliveries(order_id);
CREATE INDEX IF NOT EXISTS idx_fulfillment_status ON fulfillment_deliveries(status, updated_at DESC);
