-- Stripe Universal Billing & Licensing Platform v2 Schema
-- Clean greenfield migration (breaking refactor from v1)

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'license' CHECK (kind IN ('license', 'donation')),
  key_prefix TEXT NOT NULL DEFAULT 'LIC',
  allowed_origins TEXT NOT NULL DEFAULT '',
  from_name TEXT,
  support_email TEXT,
  max_activations INTEGER,
  activation_redirect_template TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS plans (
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
  UNIQUE (product_id, code)
);

CREATE INDEX IF NOT EXISTS idx_plans_product ON plans(product_id, active, sort_order);
CREATE INDEX IF NOT EXISTS idx_plans_stripe_price ON plans(stripe_price_id);

CREATE TABLE IF NOT EXISTS licenses (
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

CREATE INDEX IF NOT EXISTS idx_licenses_product_email ON licenses(product_id, email);
CREATE INDEX IF NOT EXISTS idx_licenses_payment_intent ON licenses(stripe_payment_intent_id);
CREATE INDEX IF NOT EXISTS idx_licenses_customer ON licenses(stripe_customer_id);

CREATE TABLE IF NOT EXISTS license_activations (
  id TEXT PRIMARY KEY,
  license_key TEXT NOT NULL REFERENCES licenses(key) ON DELETE CASCADE,
  instance_id TEXT NOT NULL,
  instance_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (license_key, instance_id)
);

CREATE INDEX IF NOT EXISTS idx_activations_license ON license_activations(license_key);

CREATE TABLE IF NOT EXISTS donations (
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

CREATE INDEX IF NOT EXISTS idx_donations_product ON donations(product_id);
CREATE INDEX IF NOT EXISTS idx_donations_email ON donations(email);
CREATE INDEX IF NOT EXISTS idx_donations_payment_intent ON donations(stripe_payment_intent_id);
CREATE INDEX IF NOT EXISTS idx_donations_sub ON donations(stripe_sub_id);

CREATE TABLE IF NOT EXISTS webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  processed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 1,
  reset_at INTEGER NOT NULL
);
