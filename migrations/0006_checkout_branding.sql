-- Phase: per-product Checkout display name + statement descriptor
ALTER TABLE products ADD COLUMN checkout_display_name TEXT;
ALTER TABLE products ADD COLUMN statement_descriptor TEXT;
