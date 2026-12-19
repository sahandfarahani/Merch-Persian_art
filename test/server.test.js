const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

process.env.DATABASE_URL = "postgres://test:test@127.0.0.1/test";
process.env.IMPORT_API_KEY = "test-import-key";

const { app, pool } = require("../server");

function startServer(t) {
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return new Promise((resolve) => {
    server.once("listening", () => resolve(`http://127.0.0.1:${server.address().port}`));
  });
}

function mockDatabase(t, query, connect) {
  const originalQuery = pool.query;
  const originalConnect = pool.connect;
  pool.query = query;
  if (connect) pool.connect = connect;
  t.after(() => {
    pool.query = originalQuery;
    pool.connect = originalConnect;
  });
}

async function post(baseUrl, route, body, key = "test-import-key") {
  return fetch(`${baseUrl}/api/import/${route}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(key ? { "x-import-key": key } : {})
    },
    body: JSON.stringify(body)
  });
}

test("migration creates the required Neon-compatible tables and indexes", () => {
  const sql = fs.readFileSync(path.join(__dirname, "..", "db", "migration.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS designs/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS products/i);
  assert.match(sql, /REFERENCES designs\(id\)/i);
  assert.match(sql, /idx_products_public_live/i);
  assert.match(sql, /WHERE status = 'Live' AND eligible_for_public_display = TRUE/i);
});

test("health reports mocked database connectivity and counts", async (t) => {
  mockDatabase(t, async (sql) => ({ rows: [{ count: sql.includes("public_display") ? 0 : 1 }] }));
  const baseUrl = await startServer(t);
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "ok",
    database: "connected",
    counts: { designs: 1, products: 1, public_products: 0 }
  });
});

test("lookup rejects unauthenticated requests", async (t) => {
  const baseUrl = await startServer(t);
  const response = await post(baseUrl, "lookup", { products: [] }, null);
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Unauthorized" });
});

test("lookup accepts an empty products array and always returns an empty products list", async (t) => {
  let queries = 0;
  mockDatabase(t, async () => {
    queries++;
    return { rows: [] };
  });
  const baseUrl = await startServer(t);
  const response = await post(baseUrl, "lookup", { products: [] });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { products: [], returned: 0 });
  const missingArrayResponse = await post(baseUrl, "lookup", {});
  assert.equal(missingArrayResponse.status, 200);
  assert.deepEqual(await missingArrayResponse.json(), { products: [], returned: 0 });
  assert.equal(queries, 0);
});

test("lookup returns ASIN and unique normalized-title matches without writes", async (t) => {
  const queries = [];
  mockDatabase(t, async (sql, values) => {
    queries.push({ sql, values });
    if (sql.includes("UPPER(asin)")) {
      return values[1] === "exampleasin"
        ? { rows: [{ id: "stored-1", design_id: 7, asin: "EXAMPLEASIN", marketplace: "com", title: "ASIN product", status: "Live" }] }
        : { rows: [] };
    }
    if (sql.includes("regexp_replace")) {
      return { rows: [{ id: "stored-2", design_id: 8, asin: null, marketplace: "co.uk", title: "A normalized title", status: "Draft" }] };
    }
    throw new Error("Unexpected lookup query");
  });
  const baseUrl = await startServer(t);
  const response = await post(baseUrl, "lookup", {
    products: [
      { marketplace: "com", asin: "exampleasin", title: "ASIN product" },
      { marketplace: "co.uk", asin: "missing", title: "A normalized title" }
    ]
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.products.map((product) => product.id), ["stored-1", "stored-2"]);
  assert.equal(body.returned, 2);
  assert.match(queries[0].sql, /marketplace = \$1 AND UPPER\(asin\) = UPPER\(\$2\)/);
  assert.deepEqual(queries[2].values, ["co.uk", "a normalized title"]);
  assert.ok(queries.every(({ sql }) => /^\s*SELECT/i.test(sql)));
});

test("lookup returns an empty products list for no matches", async (t) => {
  mockDatabase(t, async () => ({ rows: [] }));
  const baseUrl = await startServer(t);
  const response = await post(baseUrl, "lookup", {
    products: [{ marketplace: "com", asin: "NO-MATCH", title: "No match" }]
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { products: [], returned: 0 });
});

test("preview classifies selected products under an unselected parent without writes", async (t) => {
  const queries = [];
  mockDatabase(t, async (sql) => {
    queries.push(sql);
    return { rows: [] };
  });
  const baseUrl = await startServer(t);
  const response = await post(baseUrl, "preview", {
    designs: [{
      id: 21,
      title: "Design title",
      brand: "Brand",
      selected: false,
      products: [{
        id: "product-21",
        design_id: 21,
        marketplace: "com",
        title: "Product title",
        brand: "Brand",
        status: "Live",
        selected: true
      }]
    }]
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.summary.products.add, 1);
  assert.equal(body.products[0].id, "product-21");
  assert.match(body.note, /Preview only/);
  assert.ok(queries.every((sql) => /^\s*SELECT/i.test(sql)));
});

test("commit rejects requests without explicit confirmation before opening a transaction", async (t) => {
  let connections = 0;
  mockDatabase(t, async () => ({ rows: [] }), async () => {
    connections++;
    throw new Error("Connection should not be requested");
  });
  const baseUrl = await startServer(t);
  const response = await post(baseUrl, "commit", { designs: [] });
  assert.equal(response.status, 400);
  assert.equal(connections, 0);
});

test("commit reports connection failures without exposing database details", async (t) => {
  mockDatabase(t, async () => ({ rows: [] }), async () => {
    const error = new Error("sensitive connection string must not be returned");
    error.code = "TEST";
    throw error;
  });
  const baseUrl = await startServer(t);
  const originalConsoleError = console.error;
  console.error = () => {};
  t.after(() => { console.error = originalConsoleError; });
  const response = await post(baseUrl, "commit", { confirm: true, designs: [] });
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "Import failed" });
});

test("confirmed commit imports selected products only and never deletes unrelated rows", async (t) => {
  const statements = [];
  const productParameters = [];
  const client = {
    async query(sql, values) {
      statements.push(sql);
      if (/INSERT INTO products/i.test(sql)) productParameters.push(values);
      if (/^\s*SELECT/i.test(sql)) return { rows: [] };
      return { rows: [] };
    },
    release() {}
  };
  mockDatabase(t, async () => ({ rows: [] }), async () => client);
  const baseUrl = await startServer(t);
  const originalConsoleInfo = console.info;
  console.info = () => {};
  t.after(() => { console.info = originalConsoleInfo; });
  const response = await post(baseUrl, "commit", {
    confirm: true,
    designs: [{
      id: 22,
      title: "Selected product parent",
      brand: "Brand",
      selected: false,
      products: [
        {
          id: "selected-product",
          design_id: 22,
          marketplace: "com",
          title: "Selected product",
          status: "Live",
          product_image_url: "https://assets.example/product.png",
          selected: true
        },
        {
          id: "unselected-product",
          design_id: 22,
          marketplace: "com",
          title: "Unselected product",
          status: "Live",
          selected: false
        }
      ]
    }]
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.imported_designs, 1);
  assert.equal(result.imported_products, 1);
  assert.deepEqual(result.imported, { designs: 1, products: 1 });
  assert.ok(statements.includes("BEGIN"));
  assert.ok(statements.includes("COMMIT"));
  assert.equal(statements.filter((sql) => /INSERT INTO products/i.test(sql)).length, 1);
  assert.ok(productParameters[0].includes("https://assets.example/product.png"));
  assert.ok(statements.every((sql) => !/^\s*DELETE/i.test(sql)));
});

test("commit response exposes v26 top-level counts for one design and fifty products", async (t) => {
  const statements = [];
  const client = {
    async query(sql) {
      statements.push(sql);
      if (/^\s*SELECT/i.test(sql)) return { rows: [] };
      return { rows: [] };
    },
    release() {}
  };
  mockDatabase(t, async () => ({ rows: [] }), async () => client);
  const baseUrl = await startServer(t);
  const commitLogs = [];
  const originalConsoleInfo = console.info;
  console.info = (...args) => commitLogs.push(args);
  t.after(() => { console.info = originalConsoleInfo; });

  const response = await post(baseUrl, "commit", {
    confirm: true,
    designs: [{
      id: 24,
      title: "Fifty product design",
      brand: "Brand",
      selected: true,
      products: Array.from({ length: 50 }, (_, index) => ({
        id: `manager-product-${index + 1}`,
        design_id: 24,
        marketplace: "com",
        title: `Manager product ${index + 1}`,
        brand: "Brand",
        status: "Live",
        selected: true
      }))
    }]
  });

  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.imported_designs, 1);
  assert.equal(result.imported_products, 50);
  assert.deepEqual(result.imported, { designs: 1, products: 50 });
  assert.match(result.message, /committed successfully/i);
  assert.equal(statements.filter((sql) => /INSERT INTO designs/i.test(sql)).length, 1);
  assert.equal(statements.filter((sql) => /INSERT INTO products/i.test(sql)).length, 50);
  assert.deepEqual(commitLogs[0], [
    "[import:commit] Transaction committed",
    { imported_designs: 1, imported_products: 50 }
  ]);
});

test("commit rolls back when a selected record cannot be saved", async (t) => {
  const statements = [];
  const client = {
    async query(sql) {
      statements.push(sql);
      if (/INSERT INTO products/i.test(sql)) {
        const error = new Error("mock failure");
        error.code = "TEST";
        throw error;
      }
      if (/^\s*SELECT/i.test(sql)) return { rows: [] };
      return { rows: [] };
    },
    release() {}
  };
  mockDatabase(t, async () => ({ rows: [] }), async () => client);
  const baseUrl = await startServer(t);
  const originalConsoleError = console.error;
  console.error = () => {};
  t.after(() => { console.error = originalConsoleError; });
  const response = await post(baseUrl, "commit", {
    confirm: true,
    designs: [{
      id: 23,
      title: "Design",
      brand: "Brand",
      selected: false,
      products: [{
        id: "failed-product",
        marketplace: "com",
        title: "Product",
        selected: true
      }]
    }]
  });
  assert.equal(response.status, 500);
  assert.ok(statements.includes("ROLLBACK"));
  assert.ok(!statements.includes("COMMIT"));
});
