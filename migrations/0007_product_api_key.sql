-- Phase 2: split independent per-product API key from fulfillment webhook secret
ALTER TABLE products ADD COLUMN api_key_enc TEXT;
ALTER TABLE products ADD COLUMN api_key_prefix TEXT;
