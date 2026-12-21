-- Persistent Karrie-style product icons, plus additive description columns on candidates.
-- Image bytes are compact WebP (~15–30 KB). No shopping lists, photos of people, or IP addresses.

CREATE TABLE IF NOT EXISTS product_illustrations (
  product_key text PRIMARY KEY,
  content_type text NOT NULL,
  image_data bytea NOT NULL,
  style_version text NOT NULL,
  english_name text,
  visual_description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE candidates ADD COLUMN IF NOT EXISTS english_name text;
ALTER TABLE candidates ADD COLUMN IF NOT EXISTS visual_description text;
