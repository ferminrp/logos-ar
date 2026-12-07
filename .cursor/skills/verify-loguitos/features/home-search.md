# Home search

Users filter the catalog from the home page by name, domain, or flag code. Results update via the `q` query parameter.

## Sub-features

- `search-mobile` — submit search from the mobile form below the header
- `search-desktop` — submit search from the navbar form on large screens
- `search-url` — load `/?q=<term>` directly
- `search-empty` — query with no matches shows an empty state
- `search-hydration-cls` — `/` is prerendered without `q`; `index.astro` sets `data-search-pending` on `<html>` when `?q=` is present, and `globals.css` keeps `[data-search-hide]` at `visibility:hidden` until `HomePage` clears the flag after hydration (`components/home-page.tsx`). `Resultados para` sits above the filtered grid so the heading does not shove category chips.
- `catalog-self-hosted-tiles` — home grid thumbnails load from `/thumbs/<slug>.webp` when generated, else `/logos/` or allowed favicon proxies (`lib/logo-assets.ts`, `lib/catalog-logo-hosting.ts`)

## How to get to it (user POV)

- Open `/`
- Type in **Buscar por nombre, dominio o código...** and submit
- Or follow a link to `/?q=galicia`

## Driving it with verify-loguitos

Preconditions:

- `pnpm verify:loguitos doctor` exits 0
- Base URL is set (launched instance or `VERIFY_LOGUITOS_BASE_URL`)

- **URL entry.** Open `/?q=galicia`. Expect copy `Resultados para "galicia"` and at least one card mentioning Galicia.
- **Mobile results.** Viewport 390×844, open `/?q=galicia` (or submit from the `main` search form; the navbar duplicates the placeholder on small viewports). Expect `Resultados para "galicia"`.
- **Automated.** `pnpm verify:loguitos drive` loads `/?q=galicia` after `data-search-pending` clears, measures CLS on mobile and desktop (cap 0.1, artifact `home-search-metrics.json`), captures `home-search-mobile.png`, and on `/` desktop waits for `img[src^="/thumbs/"]` or `img[src^="/logos/"]` so client-rendered tiles prove self-hosted catalog assets.
- **Offline dataset.** `pnpm check:catalog-hosting` or doctor row `catalog-hosting-dataset` before HTTP checks.
- **Proof.** `home-search-mobile.png` shows the query and results; `home-search-metrics.json` records cumulative layout shift for `/?q=galicia`; `doctor.json` includes API corroboration for `galicia` and catalog hosting; `home-desktop.png` shows at least one self-hosted thumb or logo tile.

## Gotchas

- Desktop search lives in the navbar (`lg:` breakpoint); below 1024px use the home form or direct URL
- Search is case-insensitive on name and domain
- Empty queries redirect to `/` without `q`
- Direct `/?q=` links show a full catalog in HTML until hydration; do not screenshot before `data-search-pending` is gone or you will capture hidden results
