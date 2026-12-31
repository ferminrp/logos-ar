# Hosted logos (R2 + static fallback)

Catalog artwork at `/logos/<slug>.png|svg` and brand isotipos at `/logos/<slug>/isotipo.svg`. Production serves from the `LOGOS` R2 binding (`loguitos-assets`) with `ASSETS` fallback (`public/logos/`, `public/isotipos/` staged in `prebuild`). Download API responses reuse the same security headers (`lib/logo-image-security-headers.ts`).

## Sub-features

- `hosted-paths` — PNG/SVG tiles under `/logos/<slug>.{png,svg}`; isotipos at `/logos/<slug>/isotipo.svg` (`lib/hosted-logos-path.ts`, `lib/isotipos-catalog.ts`)
- `r2-assets-fallback` — Worker tries R2, then static assets (`lib/worker-logos-r2.ts`); local `verify:loguitos launch` exercises the ASSETS path after `pnpm build`
- `logo-image-security` — `X-Content-Type-Options: nosniff` on PNG; SVG and isotipo responses also ship sandbox CSP (`default-src 'none'; style-src 'unsafe-inline'; sandbox`)
- `dedupe-redirects` — Retired slug and hosted paths 301 to canonical rows (`data/permanent-redirects.json`, including `/logos/<alias>/…` and `/logos/<alias>/isotipo.svg`)

## How to get to it (user POV)

- Home and category grids load self-hosted `/logos/*.png` thumbnails
- On a brand with an isotipo (for example Mercado Pago, Personal Pay after isotipo batch 3, or fintech nuez.app #97), open `/logo/<slug>` and use **Descargar isotipo SVG** or copy the hosted URL
- Old bookmarks such as `/logo/bbva` or `/logos/galicia.png` redirect to the canonical slug paths

## Driving it with verify-loguitos

Preconditions:

- `pnpm verify:loguitos launch` or `all` so `prebuild` staged `public/isotipos/` and Worker routing is active
- Doctor pass

- **Hosted PNG.** `GET /logos/mercado-pago.png` → 200, `image/png`, `X-Content-Type-Options: nosniff`.
- **Hosted SVG.** `GET /logos/mercado-pago.svg` → 200, `image/svg+xml`, nosniff + sandbox CSP.
- **Isotipo.** `GET /logos/mercado-pago/isotipo.svg` → 200 with the same SVG security headers; batch 3 (#81) also checks `personal-pay` and `ledger`; fintech `nuez` (#97) checks hosted PNG/SVG/isotipo and `nuez-app` dedupe redirects.
- **Override PNG.** `GET /logos/personal-pay.png` → 200 (`logo-overrides.json` hosted tile, not favicon proxy).
- **Dedupe redirect.** `GET /logo/bbva` and `GET /logos/galicia/isotipo.svg` with `redirect: manual` → 301/308 to canonical `bbva-argentina` / `banco-galicia` paths. After #83, doctor also checks `/logos/jet-smart.png` → `/logos/jetsmart.png` and `/logos/edenor-211.png` → `/logos/edenor.png`.
- **Batch PNG (#83).** Doctor samples hosted tiles added with the official-PNG sweep: `GET /logos/jetsmart.png` (JetSMART) and `GET /logos/melia.svg` (Meliá restore #88, with SVG security headers).
- **Belo favicon (#101).** Doctor `GET /logos/belo.png` → 200 (`image/png`, nosniff); tile is the official `belo.app` smile favicon, not the retired wordmark lockup (`lib/catalog-data-hygiene.test.mts` pins bytes offline).
- **Fintech batch #103.** **Cresium** — `GET /logos/cresium.png` only (official app icon PNG; no hosted SVG or isotipo). **Wallbit** — `GET /logos/wallbit.png|svg` and `/logos/wallbit/isotipo.svg` with the usual headers; `data/logo-assets.json` marks `svg: true` and dark `thumbTone` for grid thumbs.
- **Catalog #108.** **Flow** — `GET /logos/flow/isotipo.svg` with SVG security headers. **Boca Juniors** — `GET /logos/boca-juniors.png`; dedupe `/logo/boca` and `/logos/boca.png` redirect to canonical slug paths.
- **Isologo batch #112.** Forty-eight hosted PNG/SVG marks replaced under `public/logos/` (official curation). **Exa** (`exa`, domain `exact.ly`) replaces Exactly: `/logo/exactly` and `/logos/exactly.{png,svg,isotipo.svg}` redirect to `exa` paths; doctor loads `/logo/exa` for hosted preview URLs.
- **Entity UI.** `GET /logo/mercado-pago`, `/logo/personal-pay`, `/logo/nuez`, and `/logo/wallbit` include isotipo download copy when the slug is in `data/isotipos/metadata.json`. `/logo/cresium` shows the hosted PNG preview without isotipo URLs.
- **REST field.** `GET /api/logos?q=mercado+pago`, `q=personal+pay`, `q=nuez`, and `q=wallbit` include `isotipoSvgUrl` when applicable (not on Cresium).
- **MCP parity.** `get_logo` with `slug: mercado-pago`, `personal-pay`, `nuez`, or `wallbit` includes `isotipoSvgUrl` and `svgIsVector` when an isotipo exists; `get_logo` with alias `bbva` resolves to `bbva-argentina`.
- **Download API.** `GET /api/logo-download?domain=mercadopago.com.ar&format=svg&size=256` returns SVG with nosniff + CSP (same module as hosted static SVG).
- **Automated.** Doctor checks listed above; `drive` logs `home catalog tiles use self-hosted /logos/ assets` when grid images load.

## Gotchas

- R2 objects are optional locally; doctor uses slugs with files under `public/logos/` and staged isotipos
- `svgIsVector` distinguishes real hosted SVG vectors from PNG-derived SVG wrappers (`lib/logo-assets.ts`)
- Logo-quality (`pnpm check:logos`) is separate; this feature covers Worker routing and headers only