# Persian Fine Arts Store

This is a React storefront built with Vite and served by an Express/PostgreSQL API. It is compatible with the
selected-merch-v1 Merch Catalog Manager contract and uses the existing `designs` and `products`
tables in Neon.

## Local setup

1. Install dependencies:
   `npm install`
2. Copy `.env.example` to `.env` and configure `DATABASE_URL` and `IMPORT_API_KEY`.
3. Start the API with `npm run dev:api`.
4. In a second terminal, run `npm run dev`.
5. Open the Vite URL printed by `npm run dev` (normally `http://localhost:5173`).

For production, run `npm run build` followed by `npm start`. The Express server serves the React
build and API from the same origin. `VITE_API_URL` can override `/api` at build time if the
frontend and API are deployed separately.

## Render and Neon deployment

1. Create a Neon project and set its connection string as `DATABASE_URL` in Render. Keep it server-side.
2. Deploy this repository to Render as a Web Service. The included `render.yaml` configures the
   build/start commands and prompts for `DATABASE_URL` and `IMPORT_API_KEY`.
3. Configure `IMPORT_API_KEY` in Render to match the Merch Catalog Manager.
4. The server applies the idempotent table/index migration at startup. Check `/api/health` after
   Neon is configured.
5. If the frontend is deployed on a separate domain, set `VITE_API_URL` at build time and set the
   API service's `ALLOWED_ORIGINS` to that exact origin.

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
