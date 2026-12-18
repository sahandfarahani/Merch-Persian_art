CREATE TABLE IF NOT EXISTS designs (
  id INTEGER PRIMARY KEY CHECK (id > 0),
  title TEXT NOT NULL,
  brand TEXT NOT NULL,
  design_image_url TEXT,
  product_count INTEGER NOT NULL DEFAULT 0,
  live_product_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  design_id INTEGER NOT NULL REFERENCES designs(id),
  marketplace VARCHAR(20) NOT NULL,
  title TEXT NOT NULL,
  brand TEXT NOT NULL,
  product_type TEXT,
  price NUMERIC(12,2),
  currency VARCHAR(3),
  status VARCHAR(100) NOT NULL,
  asin VARCHAR(100),
  amazon_url TEXT,
  product_image_url TEXT,
  eligible_for_public_display BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_designs_title ON designs(title);
CREATE INDEX IF NOT EXISTS idx_products_design_id ON products(design_id);
CREATE INDEX IF NOT EXISTS idx_products_marketplace_asin ON products(marketplace, asin);
CREATE INDEX IF NOT EXISTS idx_products_public_live
  ON products(status, eligible_for_public_display)
  WHERE status = 'Live' AND eligible_for_public_display = TRUE;
