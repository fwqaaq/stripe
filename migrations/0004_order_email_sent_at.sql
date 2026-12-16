-- Phase H4: Track buyer email delivery on orders for digital email backfill
ALTER TABLE orders ADD COLUMN email_sent_at TEXT;
