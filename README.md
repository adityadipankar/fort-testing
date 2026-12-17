# Signal Mapping Software

Tools for AV engineering teams: survey a site on a phone, turn the survey into a
signal flow map on the web, and generate the bill of materials from the map.

```
Site survey (mobile, offline)  →  Survey PDF review  →  Signal flow map (web)  →  BOM  →  Approval
```

## Repository layout

| Path | What it is |
| --- | --- |
| `packages/core` | Shared domain model (zod schemas), validation, rack fill, BOM generation, sample catalog and demo design. Used by the API, the web app and the mobile app. |
| `packages/db` | Postgres schema (Drizzle), migrations, repository functions and seed data. Runs on Neon/Postgres in production and on embedded PGlite locally and in tests. |
| `apps/api` | HTTP API (Hono) used by both apps. |
| `apps/web` | *(step 3)* Signal mapping + BOM web app. |
| `apps/mobile` | *(step 2)* Site survey app for iPhone and Android, offline first. |

## Data model

```
Project ("Frankfurt HQ Refit")
└─ Room ("Conference Room 4.02")
   ├─ survey  ← one RoomDesign, drawn on mobile, versioned
   │    sketch: shapes (rectangle / polygon / line / circle + measurements), doors, windows, notes
   │    areas: North Wall, Floor, Ceiling, Conference Table …
   │    objects: FP-01 Flat Panel Display … with photos / audio / video
   └─ options ("Option A · Standard", "Option B · Premium")  ← each a RoomDesign, versioned
        starts as a copy of the survey, then engineering adds:
        products (from the catalog) → ports (HDMI 1 in, LAN 1 bidirectional …)
        racks: RK-01 Main Rack (18U), devices placed at U positions
        connections: OUT port → IN port, with cable product + length
        comments
```

The survey engineer draws the room's survey. Engineering derives one or more
options from it, each its own signal flow map. The BOM is never stored: it is
always derived from an option's design (`generateBom`), so the map and the BOM
cannot drift apart. Anything that can't be priced yet (no product, no cable,
no length) is listed as a gap instead of being guessed.

Workflow: survey `surveying → submitted` (review PDF); option `mapping → bom_review → approved`.

### Offline sync

IDs are generated on the client, and each survey and option design is saved
as a whole document with an optimistic-lock version. A client sends `baseVersion` with
each save; if someone else saved first the API answers `409` with the
current version so the app can pull and merge.

## API

| Method | Path | |
| --- | --- | --- |
| GET | `/catalog/products?category=` | Catalog |
| GET | `/catalog/object-types` | Survey object types for the "Add" menu |
| GET / POST | `/projects` | List / create projects |
| GET | `/projects/:id` | Project with rooms and option summaries |
| POST | `/projects/:id/rooms` | Add a room |
| GET | `/rooms/:id` | Room with its survey |
| PUT | `/rooms/:id/survey` | Save `{ baseVersion, survey }` |
| POST | `/rooms/:id/survey/status` | Submit the survey for review |
| POST | `/rooms/:id/options` | Add an option, copied from the survey |
| GET | `/options/:id` | Option with its design document |
| PUT | `/options/:id/design` | Save `{ baseVersion, design }` |
| POST | `/options/:id/status` | Move through the workflow |
| GET | `/options/:id/bom` | Derived BOM (`?format=csv` to export) |
| GET | `/options/:id/issues` | Validation errors and warnings |

Authentication is not wired up yet and will be added before anything is deployed.

## Development

```bash
pnpm install
pnpm test          # all packages
pnpm typecheck
pnpm dev:api       # http://localhost:8787, PGlite in ./.pglite, seeded with the demo project
```

Set `DATABASE_URL=postgres://…` to use Postgres (e.g. Neon) instead of PGlite.
After changing `packages/db/src/schema.ts`, run `pnpm db:generate` to create a migration.

The sample catalog uses real brands and models from the mockups with
**illustrative prices**, not quotes.
