# RiggStudio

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
| `packages/client` | Typed API client and the three-way design merge, shared by the web and mobile apps. |
| `apps/web` | RiggStudio, the signal mapping + BOM web app (Vite + React): project gallery, flowmap editor with layers, object cards, ports, cables and racks, BOM table with CSV export, and the mapping → BOM review → approved flow. |
| `packages/report` | Survey report (HTML for print/PDF) with plan drawings, shared by the mobile app and the web app. |
| `apps/mobile` | Rigg Survey, the site survey app (Expo) for iPhone and Android, offline first: sketch areas, place objects with photos, audio and video, submit the survey, share the PDF, view option flowmaps, BOMs and comments. |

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

### Mobile app

```bash
pnpm dev:api                       # in one terminal
cd apps/mobile && npx expo start   # then press w for the browser, or scan the QR code with Expo Go
```

The app talks to `EXPO_PUBLIC_API_URL` (default `http://localhost:8787`); on a phone,
set the server address in the app's Settings to your computer's LAN address.
Everything is stored on the device first and synced when the server is reachable.
Photos, audio and video stay on the device for now (upload comes with deployment).

### Web app (mapping + BOM)

```bash
pnpm dev:api                    # in one terminal
cd apps/web && npx vite         # http://localhost:5173, /api is proxied to :8787
```

Open a project, pick a room's flowmap option (or start one from the survey) and map it:
**+ Add object** on an area (or + next to it in Layers) to add a technical object, outlet or device,
click a port dot to connect it, **+ Add product** on a card to pick a catalog product,
the free slots in a rack to mount equipment. Changes autosave with optimistic locking
and merge with edits made elsewhere (e.g. comments from the mobile app).
Drag cards, areas and rack headers to move them. Click an area to select it (name, kind, notes, delete) and drag its bottom-right corner to resize it. Dropping a card on another area moves the object there (its mount follows the area); dropping it on empty canvas takes it out of every area (`placement.kind = "room"`, listed as "Room (no area)" in layers, BOM and report). Positions and area sizes are saved in the design's `layout`.
The toolbar follows the design: select, hand, comment, wall/ceiling/floor objects, outlets, add area, connect, add rack.
Shortcuts: V select, H hand, ⌘Z / ⇧⌘Z undo and redo, Delete removes the selection, F fits the map, +/- zoom.
Submitting the BOM moves the option to review; an approved option is view only until reopened.

### Demo deployment (Vercel)

`vercel.json` builds the web app (at `/`), the mobile app for web (at `/survey`) and the API as one Vercel function
(`scripts/vercel-build.mjs`, Build Output API). The site calls the API at `/api`.
Set `DATABASE_URL` in the Vercel project to a Postgres/Neon database; without it the
API runs on in-memory PGlite and edits are lost when the function goes cold.
The API has no login yet, so share demo links only with people you trust.

Set `DATABASE_URL=postgres://…` to use Postgres (e.g. Neon) instead of PGlite.
After changing `packages/db/src/schema.ts`, run `pnpm db:generate` to create a migration.

The sample catalog uses real brands and models from the mockups with
**illustrative prices**, not quotes.
