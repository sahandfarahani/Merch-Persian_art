require("dotenv").config();

const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const path = require("path");
const { Pool } = require("pg");

const app = express();
const port = Number(process.env.PORT) || 3000;
const apiPrefix = (process.env.API_PREFIX || "/api").replace(/\/$/, "");

const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error("Origin not allowed"));
    }
  },
  methods: ["GET", "POST", "OPTIONS"]
}));
app.use(express.json({ limit: "10mb" }));
const clientBuildPath = path.join(__dirname, "dist");
app.use(express.static(clientBuildPath));

const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL.includes("localhost") ? false : { rejectUnauthorized: false }
    })
  : null;

function requireDatabase(req, res, next) {
  if (!pool) return res.status(503).json({ error: "Database is not configured" });
  next();
}

function secureImportKey(req, res, next) {
  const configuredKey = process.env.IMPORT_API_KEY;
  if (!configuredKey) return res.status(503).json({ error: "Import API key is not configured" });
  const suppliedKey = String(req.get("x-import-key") || "");
  const supplied = Buffer.from(suppliedKey);
  const configured = Buffer.from(configuredKey);
  if (supplied.length !== configured.length ||
      !crypto.timingSafeEqual(supplied, configured)) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
}

function normalizeTitle(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function positiveInteger(value) {
  return Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
}

function hasValue(value) {
  return value !== null && value !== undefined && !(typeof value === "string" && value.trim() === "");
}

app.get(`${apiPrefix}/health`, requireDatabase, async (req, res) => {
  try {
    const [designs, products, publicProducts] = await Promise.all([
      pool.query("SELECT COUNT(*)::int AS count FROM designs"),
      pool.query("SELECT COUNT(*)::int AS count FROM products"),
      pool.query("SELECT COUNT(*)::int AS count FROM products WHERE status = 'Live' AND eligible_for_public_display = TRUE")
    ]);
    res.json({
      status: "ok",
      database: "connected",
      counts: {
        designs: designs.rows[0].count,
        products: products.rows[0].count,
        public_products: publicProducts.rows[0].count
      }
    });
  } catch (error) {
    res.status(503).json({ status: "error", database: "disconnected", counts: { designs: 0, products: 0, public_products: 0 } });
  }
});

app.get(`${apiPrefix}/designs`, requireDatabase, async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT d.id, d.title, d.brand, d.design_image_url,
             COUNT(p.id) FILTER (WHERE p.status = 'Live' AND p.eligible_for_public_display = TRUE)::int AS public_product_count
      FROM designs d
      LEFT JOIN products p ON p.design_id = d.id
      GROUP BY d.id, d.title, d.brand, d.design_image_url
      ORDER BY d.title ASC, d.id ASC
    `);
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: "Unable to load designs" });
  }
});

app.get(`${apiPrefix}/designs/:id`, requireDatabase, async (req, res) => {
  const id = positiveInteger(req.params.id);
  if (!id) return res.status(400).json({ error: "Invalid design ID" });
  try {
    const design = await pool.query(
      "SELECT id, title, brand, design_image_url FROM designs WHERE id = $1",
      [id]
    );
    if (!design.rows.length) return res.status(404).json({ error: "Design not found" });
    const products = await pool.query(`
      SELECT id, design_id, title, brand, product_type, price, currency, marketplace,
             asin, amazon_url, product_image_url
      FROM products
      WHERE design_id = $1 AND status = 'Live' AND eligible_for_public_display = TRUE
      ORDER BY title ASC, id ASC
    `, [id]);
    res.json({ ...design.rows[0], products: products.rows });
  } catch (error) {
    res.status(500).json({ error: "Unable to load design" });
  }
});

app.get(`${apiPrefix}/products`, requireDatabase, async (req, res) => {
  const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 24, 1), 100);
  const offset = Math.max(Number.parseInt(req.query.offset, 10) || 0, 0);
  const where = ["p.status = 'Live'", "p.eligible_for_public_display = TRUE"];
  const values = [];

  if (req.query.search) {
    values.push(`%${String(req.query.search).toLowerCase()}%`);
    where.push(`(LOWER(p.title) LIKE $${values.length} OR LOWER(p.brand) LIKE $${values.length} OR LOWER(COALESCE(p.product_type, '')) LIKE $${values.length})`);
  }
  if (req.query.marketplace) {
    values.push(String(req.query.marketplace));
    where.push(`p.marketplace = $${values.length}`);
  }
  if (req.query.product_type) {
    values.push(String(req.query.product_type));
    where.push(`p.product_type = $${values.length}`);
  }
  if (req.query.design_id) {
    const designId = positiveInteger(req.query.design_id);
    if (!designId) return res.status(400).json({ error: "Invalid design_id" });
    values.push(designId);
    where.push(`p.design_id = $${values.length}`);
  }

  values.push(limit);
  values.push(offset);
  const sql = `
    SELECT p.id, p.design_id, p.title, p.brand, p.product_type, p.price, p.currency,
           p.marketplace, p.asin, p.amazon_url, p.product_image_url
    FROM products p
    WHERE ${where.join(" AND ")}
    ORDER BY p.updated_at DESC, p.id ASC
    LIMIT $${values.length - 1} OFFSET $${values.length}
  `;

  try {
    const result = await pool.query(sql, values);
    res.json({ products: result.rows, limit, offset, returned: result.rows.length });
  } catch (error) {
    res.status(500).json({ error: "Unable to load products" });
  }
});

app.post(`${apiPrefix}/import/lookup`, secureImportKey, requireDatabase, async (req, res) => {
  const inputs = Array.isArray(req.body?.products) ? req.body.products : [];
  const matched = [];

  try {
    for (const item of inputs) {
      const marketplace = String(item.marketplace || "");
      const asin = String(item.asin || "").trim();
      let result;
      if (asin) {
        result = await pool.query(`
          SELECT id, design_id, asin, marketplace, title, status
          FROM products
          WHERE marketplace = $1 AND asin = $2
          LIMIT 1
        `, [marketplace, asin]);
      }
      if (!result?.rows.length && hasValue(item.title)) {
        result = await pool.query(`
          SELECT id, design_id, asin, marketplace, title, status
          FROM products
          WHERE marketplace = $1
          LIMIT 500
        `, [marketplace]);
        const normalized = normalizeTitle(item.title);
        const fallback = result.rows.find((row) => normalizeTitle(row.title) === normalized);
        result = fallback ? { rows: [fallback] } : { rows: [] };
      }
      if (result?.rows.length) matched.push(result.rows[0]);
    }
    res.json({ matched });
  } catch (error) {
    res.status(500).json({ error: "Lookup failed" });
  }
});

function classifyExisting(existing, incoming, fields) {
  if (!existing) return "add";
  const differs = fields.some((field) => {
    const left = existing[field];
    const right = incoming[field];
    if (field === "price") {
      if (!hasValue(left) && !hasValue(right)) return false;
      return String(left ?? "") !== String(right ?? "");
    }
    if (!hasValue(right)) return false;
    return left !== right;
  });
  return differs ? "update" : "unchanged";
}

app.post(`${apiPrefix}/import/preview`, secureImportKey, requireDatabase, async (req, res) => {
  const submittedDesigns = Array.isArray(req.body?.designs) ? req.body.designs : [];
  const designPreviews = [];
  const productPreviews = [];
  const summary = {
    designs: { add: 0, update: 0, unchanged: 0 },
    products: { add: 0, update: 0, unchanged: 0 }
  };

  try {
    for (const submitted of submittedDesigns) {
      const id = positiveInteger(submitted.id);
      if (!id) continue;
      const existing = await pool.query(
        "SELECT id, title, brand, design_image_url, product_count, live_product_count FROM designs WHERE id = $1",
        [id]
      );
      const incoming = {
        id,
        title: submitted.title,
        brand: submitted.brand,
        design_image_url: submitted.design_image_url,
        product_count: submitted.product_count,
        live_product_count: submitted.live_product_count
      };
      const classification = classifyExisting(existing.rows[0], incoming,
        ["title", "brand", "design_image_url", "product_count", "live_product_count"]);
      summary.designs[classification]++;
      designPreviews.push({ id, classification, record: incoming });

      if (submitted.selected !== true) continue;
      for (const submittedProduct of Array.isArray(submitted.products) ? submitted.products : []) {
        if (submittedProduct.selected !== true) continue;
        if (!hasValue(submittedProduct.id) || !submittedProduct.marketplace || !submittedProduct.title) continue;
        const productId = String(submittedProduct.id);
        const existingProduct = await pool.query("SELECT * FROM products WHERE id = $1", [productId]);
        const incomingProduct = { ...submittedProduct, id: productId, design_id: positiveInteger(submittedProduct.design_id) || id };
        const fields = ["design_id", "marketplace", "title", "brand", "product_type", "price", "currency",
          "status", "asin", "amazon_url", "product_image_url", "eligible_for_public_display"];
        const productClassification = classifyExisting(existingProduct.rows[0], incomingProduct, fields);
        summary.products[productClassification]++;
        productPreviews.push({ id: productId, classification: productClassification, record: incomingProduct });
      }
    }
    res.json({ summary, designs: designPreviews, products: productPreviews, note: "Preview only. No database records have been changed." });
  } catch (error) {
    res.status(500).json({ error: "Preview failed" });
  }
});

app.post(`${apiPrefix}/import/commit`, secureImportKey, requireDatabase, async (req, res) => {
  if (req.body?.confirm !== true) {
    return res.status(400).json({ error: "confirm must be true" });
  }

  const submittedDesigns = Array.isArray(req.body?.designs) ? req.body.designs : [];
  const client = await pool.connect();
  let importedDesigns = 0;
  let importedProducts = 0;

  try {
    await client.query("BEGIN");
    for (const submitted of submittedDesigns) {
      const id = positiveInteger(submitted.id);
      if (!id) continue;

      const submittedProducts = Array.isArray(submitted.products) ? submitted.products : [];
      const selectedProducts = submittedProducts.filter((product) => product.selected === true);
      if (submitted.selected !== true && selectedProducts.length === 0) continue;

      const existingDesign = await client.query("SELECT * FROM designs WHERE id = $1", [id]);
      const designValues = {
        title: hasValue(submitted.title) ? submitted.title : existingDesign.rows[0]?.title,
        brand: hasValue(submitted.brand) ? submitted.brand : existingDesign.rows[0]?.brand,
        design_image_url: hasValue(submitted.design_image_url)
          ? submitted.design_image_url
          : existingDesign.rows[0]?.design_image_url ?? null,
        product_count: hasValue(submitted.product_count)
          ? Number(submitted.product_count)
          : existingDesign.rows[0]?.product_count ?? 0,
        live_product_count: hasValue(submitted.live_product_count)
          ? Number(submitted.live_product_count)
          : existingDesign.rows[0]?.live_product_count ?? 0
      };

      if (!existingDesign.rows[0] && (!hasValue(designValues.title) || !hasValue(designValues.brand))) {
        throw new Error("New designs require title and brand");
      }

      await client.query(`
        INSERT INTO designs (id, title, brand, design_image_url, product_count, live_product_count)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          brand = EXCLUDED.brand,
          design_image_url = COALESCE(EXCLUDED.design_image_url, designs.design_image_url),
          product_count = EXCLUDED.product_count,
          live_product_count = EXCLUDED.live_product_count,
          updated_at = NOW()
      `, [id, designValues.title, designValues.brand, designValues.design_image_url,
          designValues.product_count, designValues.live_product_count]);
      importedDesigns++;

      for (const submittedProduct of selectedProducts) {
        const productId = hasValue(submittedProduct.id) ? String(submittedProduct.id) : null;
        if (!productId || !hasValue(submittedProduct.marketplace) || !hasValue(submittedProduct.title)) continue;
        const existingProduct = await client.query("SELECT * FROM products WHERE id = $1", [productId]);
        const incomingDesignId = positiveInteger(submittedProduct.design_id) || id;
        if (incomingDesignId !== id) {
          await client.query(
            "INSERT INTO designs (id, title, brand) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING",
            [incomingDesignId, hasValue(submittedProduct.brand) ? submittedProduct.brand : "Unknown", "Unknown"]
          );
        }

        const values = {
          design_id: incomingDesignId,
          marketplace: submittedProduct.marketplace,
          title: submittedProduct.title,
          brand: hasValue(submittedProduct.brand) ? submittedProduct.brand : existingProduct.rows[0]?.brand,
          product_type: hasValue(submittedProduct.product_type) ? submittedProduct.product_type : existingProduct.rows[0]?.product_type ?? null,
          price: hasValue(submittedProduct.price) ? submittedProduct.price : existingProduct.rows[0]?.price ?? null,
          currency: hasValue(submittedProduct.currency) ? submittedProduct.currency : existingProduct.rows[0]?.currency ?? null,
          status: hasValue(submittedProduct.status) ? submittedProduct.status : existingProduct.rows[0]?.status,
          asin: hasValue(submittedProduct.asin) ? submittedProduct.asin : existingProduct.rows[0]?.asin ?? null,
          amazon_url: hasValue(submittedProduct.amazon_url) ? submittedProduct.amazon_url : existingProduct.rows[0]?.amazon_url ?? null,
          product_image_url: hasValue(submittedProduct.product_image_url) ? submittedProduct.product_image_url : existingProduct.rows[0]?.product_image_url ?? null,
          eligible_for_public_display: hasValue(submittedProduct.eligible_for_public_display)
            ? Boolean(submittedProduct.eligible_for_public_display)
            : existingProduct.rows[0]?.eligible_for_public_display ?? false
        };
        if (!existingProduct.rows[0] && !hasValue(values.brand)) values.brand = "Unknown";
        if (!existingProduct.rows[0] && !hasValue(values.status)) values.status = "Live";

        await client.query(`
          INSERT INTO products (
            id, design_id, marketplace, title, brand, product_type, price, currency, status,
            asin, amazon_url, product_image_url, eligible_for_public_display
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
          ON CONFLICT (id) DO UPDATE SET
            design_id = EXCLUDED.design_id,
            marketplace = EXCLUDED.marketplace,
            title = EXCLUDED.title,
            brand = EXCLUDED.brand,
            product_type = EXCLUDED.product_type,
            price = EXCLUDED.price,
            currency = EXCLUDED.currency,
            status = EXCLUDED.status,
            asin = EXCLUDED.asin,
            amazon_url = EXCLUDED.amazon_url,
            product_image_url = EXCLUDED.product_image_url,
            eligible_for_public_display = EXCLUDED.eligible_for_public_display,
            updated_at = NOW()
        `, [
          productId, values.design_id, values.marketplace, values.title, values.brand,
          values.product_type, values.price, values.currency, values.status,
          values.asin, values.amazon_url, values.product_image_url, values.eligible_for_public_display
        ]);
        importedProducts++;
      }
    }
    await client.query("COMMIT");
    res.json({ imported: { designs: importedDesigns, products: importedProducts } });
  } catch (error) {
    await client.query("ROLLBACK");
    res.status(400).json({ error: "Import failed" });
  } finally {
    client.release();
  }
});

async function runMigration() {
  if (!pool) return;
  const fs = require("fs");
  const sql = fs.readFileSync(path.join(__dirname, "db", "migration.sql"), "utf8");
  await pool.query(sql);
}

if (require.main === module) {
  runMigration()
    .then(() => app.listen(port, () => {
      console.log(`Server listening on port ${port}`);
    }))
    .catch((error) => {
      console.error("Startup migration failed:", error.message);
      process.exit(1);
    });
}

app.get("*", (req, res, next) => {
  if (req.path.startsWith(apiPrefix)) return next();
  res.sendFile(path.join(clientBuildPath, "index.html"), (error) => {
    if (error) next();
  });
});

module.exports = { app, pool, runMigration };
