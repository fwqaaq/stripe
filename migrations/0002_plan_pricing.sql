-- Add Stripe Product linkage and plan pricing metadata for direct price creation & display
ALTER TABLE products ADD COLUMN stripe_product_id TEXT;
ALTER TABLE plans ADD COLUMN unit_amount INTEGER;
ALTER TABLE plans ADD COLUMN currency TEXT;
ALTER TABLE plans ADD COLUMN billing_interval TEXT CHECK (billing_interval IS NULL OR billing_interval IN ('day', 'week', 'month', 'year'));
ALTER TABLE plans ADD COLUMN billing_interval_count INTEGER NOT NULL DEFAULT 1;
