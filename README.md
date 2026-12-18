# Persian Fine Arts Store

This is a static React storefront served by an Express/PostgreSQL API. It is compatible with the
selected-merch-v1 Merch Catalog Manager contract and uses the existing `designs` and `products`
tables in Neon.

## Local setup

1. Install dependencies:
   `npm install`
2. Copy `.env.example` to `.env` and configure `DATABASE_URL` and `IMPORT_API_KEY`.
3. Start the server:
   `npm start`
4. Open `http://localhost:3000`.

`VITE_API_URL` is documented for compatibility with frontend deployment conventions. The deployed
browser uses `window.MERCH_API_URL`, defaulting to `/api`. Set it in the hosting page or replace
the default in `index.html` when the API is hosted on another origin.

## Environment variables

- `DATABASE_URL`: Neon PostgreSQL connection string. Server-side only.
- `IMPORT_API_KEY`: Shared key for importer routes.
- `PORT`: Server port; defaults to `3000`.
- `API_PREFIX`: Optional API prefix; defaults to `/api`.
- `ALLOWED_ORIGINS`: Comma-separated deployed frontend origins.
- `VITE_API_URL`: Optional frontend API URL convention for deployment configuration.

## API

- `GET /api/health`
- `GET /api/designs`
- `GET /api/designs/:id`
- `GET /api/products`
- `POST /api/import/lookup`
- `POST /api/import/preview`
- `POST /api/import/commit`

Importer routes require `x-import-key: <IMPORT_API_KEY>`.

## Database migration

Run `npm run migrate` or start the server. The migration is idempotent and only creates missing
tables/indexes; it does not delete or replace existing records.
