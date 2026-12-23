-- Run once on existing rahea-db BEFORE deploying the V3 code.
-- Additive only: no product IDs, stock, orders, or media are changed.
ALTER TABLE products ADD COLUMN cover_image TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN variant_colour TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN variant_size TEXT NOT NULL DEFAULT '';
