const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { app } = require("../server");

test("migration creates the required Neon-compatible tables and indexes", () => {
  const sql = fs.readFileSync(path.join(__dirname, "..", "db", "migration.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS designs/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS products/i);
  assert.match(sql, /REFERENCES designs\(id\)/i);
  assert.match(sql, /idx_products_public_live/i);
  assert.match(sql, /WHERE status = 'Live' AND eligible_for_public_display = TRUE/i);
});

test("health reports database not configured before Neon credentials exist", async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  const response = await fetch(`http://127.0.0.1:${address.port}/api/health`);
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error, "Database is not configured");
});

test("import routes require a configured import key", async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  const response = await fetch(`http://127.0.0.1:${address.port}/api/import/preview`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-import-key": "anything" },
    body: JSON.stringify({ designs: [] })
  });
  assert.equal(response.status, 503);
});
