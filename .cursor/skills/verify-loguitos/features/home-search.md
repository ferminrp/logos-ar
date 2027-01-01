# Home search

Users filter the catalog from the home page by name, domain, or flag code. Matches fly to the search box as they type (`components/logo-magnet.tsx`); the `q` query parameter follows with `replaceState`.

## Sub-features

- `search-live` — type in the home search box; results show without submitting
- `search-category` — press a category chip to gather its logos
- `search-dock` — click a result to copy its URL, download it or open its page
- `search-navbar` — submit search from the navbar form on any other page (large screens)
- `search-url` — load `/?q=<term>` directly
- `search-empty` — query with no matches shows an empty state
- `search-hydration-cls` — `/` is prerendered without `q`; `index.astro` sets `data-search-pending` on `<html>` when `?q=` is present, and `globals.css` keeps `[data-search-hide]` at `visibility:hidden` until `LogoMagnet` clears the flag after hydration (`components/logo-magnet.tsx`).
- `catalog-self-hosted-tiles` — home grid thumbnails load from `/thumbs/<slug>.webp` when generated, else `/logos/` or allowed favicon proxies (`lib/logo-assets.ts`, `lib/catalog-logo-hosting.ts`)
- `site-brand-images` — site chrome from `BaseLayout.astro`: versioned `/favicon.ico`, `/icon.svg`, `/apple-icon.png`, and default social `/og-image.jpg?v=` (`BRAND_IMAGES_VERSION` / `OG_IMAGE_ALT` in `lib/site-brand.ts`, magnet imán assets from `pnpm generate:brand-images`, #116)

## How to get to it (user POV)

- Open `/`
- Type in the search box under **Escribí la marca. El logo viene solo.**
- Or follow a link to `/?q=galicia`

## Driving it with verify-loguitos

Preconditions:

- `pnpm verify:loguitos doctor` exits 0
- Base URL is set (launched instance or `VERIFY_LOGUITOS_BASE_URL`)

- **URL entry.** Open `/?q=galicia`. Expect copy `Resultados para "galicia": 1 logo` and at least one tile mentioning Galicia.
- **Mobile results.** Viewport 390×844, open `/?q=galicia` (or type in the `main` search form). Expect `Resultados para "galicia"`.
- **Automated.** `pnpm verify:loguitos drive` loads `/?q=galicia` after `data-search-pending` clears, measures CLS on mobile and desktop (cap 0.1, artifact `home-search-metrics.json`), captures `home-search-mobile.png`, and on `/` desktop waits for `img[src^="/thumbs/"]` or `img[src^="/logos/"]` so client-rendered tiles prove self-hosted catalog assets.
- **Offline dataset.** `pnpm check:catalog-hosting` or doctor row `catalog-hosting-dataset` before HTTP checks.
- **Brand images (#116).** Doctor `GET /` asserts versioned favicon/icon/apple-touch and default `og-image.jpg` with 1200×630 + magnet `OG_IMAGE_ALT`; rows `brand-favicon-ico`, `brand-icon-svg`, `brand-apple-icon`, `brand-og-image` hit the public assets directly.
- **Proof.** `home-search-mobile.png` shows the query and results; `home-search-metrics.json` records cumulative layout shift for `/?q=galicia`; `doctor.json` includes API corroboration for `galicia` and catalog hosting; `home-desktop.png` shows at least one self-hosted thumb or logo tile.

## Gotchas

- The home has no navbar search: its own box is the only one, at every width. The navbar form shows on the other pages (`lg:` breakpoint)
- Tile positions come from `lib/magnet-layout.ts`, measured after hydration; `lib/magnet-layout.test.mts` covers overlaps
- Search is case-insensitive on name and domain
- Clearing the box returns the URL to `/` without `q`
- Direct `/?q=` links show a full catalog in HTML until hydration; do not screenshot before `data-search-pending` is gone or you will capture hidden results
