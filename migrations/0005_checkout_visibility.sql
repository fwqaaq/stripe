-- Phase: API-only checkout visibility controls for products and plans
ALTER TABLE products ADD COLUMN public_checkout INTEGER NOT NULL DEFAULT 1 CHECK (public_checkout IN (0, 1));
ALTER TABLE plans ADD COLUMN is_public INTEGER NOT NULL DEFAULT 1 CHECK (is_public IN (0, 1));
