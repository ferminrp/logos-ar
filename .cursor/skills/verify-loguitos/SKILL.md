---
name: verify-loguitos
description: End-to-end verification for Logos Argentina (Loguitos) — Astro on Cloudflare Workers (`wrangler dev`, default verify port 3100). Use after UI, API, dataset, or routing changes to build, launch a disposable instance, smoke HTTP and browser flows, and capture proof artifacts.
---

# Verify Loguitos (Logos Argentina)

Loguitos is an **Astro 7** + Cloudflare Workers app: home search, category hubs, per-entity logo pages, `/docs`, JSON at `/api/logos`, public MCP JSON-RPC at `/mcp` (same catalog as the REST API), discovery at `/llms.txt` and `/.well-known/mcp.json`, self-hosted catalog assets at `/logos/<slug>.{png,svg}` and `/logos/<slug>/isotipo.svg` (R2 + static fallback), and raster/SVG logo download at `/api/logo-download`. No database or required env vars for local runs.

## Launch

From the repo root, with dependencies installed (`pnpm install`):

```bash
pnpm verify:loguitos launch
```

This runs `pnpm build` (prebuild datasets, Astro build, postbuild sitemap) with **`PUBLIC_SLOT_SPONSOR=on`** unless you already set it, so Fase 2 sponsor asides match production verification. Then it starts `wrangler dev` on a disposable port (default **3100**, override with `VERIFY_LOGUITOS_PORT`). State and PID live under `.verify-loguitos/runs/<run-id>/`.

Ready when `curl -sf "http://127.0.0.1:$VERIFY_LOGUITOS_PORT/"` returns HTML containing `Loguitos`.

To reuse an already-running server (for example `pnpm dev` on **4321** or `pnpm start` after `pnpm build`), skip launch and set:

```bash
export VERIFY_LOGUITOS_BASE_URL=http://127.0.0.1:4321
```

Two instances can run side by side if each uses its own `VERIFY_LOGUITOS_PORT` and run directory. Do not attach verification to a server you did not start unless `VERIFY_LOGUITOS_BASE_URL` is set intentionally.

### Offline preflight (CI parity)

On dataset, routing, or tooling changes, run these before `launch` / `all` (same as `.github/workflows/ci.yml` on every PR and push to main):

```bash
pnpm typecheck
pnpm test
pnpm check:catalog-hosting
```

`pnpm build` inside `launch` also fails on TypeScript errors (`astro check` / build). `pnpm test` covers Worker SEO headers (`test:seo-headers`), catalog self-hosting (`lib/catalog-logo-hosting.test.mts`), and logo-detail a11y contrast (`test:wcag-contrast`). `pnpm check:catalog-hosting` fails if any entity still hotlinks a disallowed third-party catalog logo (`lib/catalog-logo-hosting.ts`).

Teardown:

```bash
pnpm verify:loguitos cleanup
```

Cleanup reads the PID file for the active run and stops only that process. It does not delete proof artifacts under `.verify-loguitos/artifacts/`.

## Doctor

```bash
pnpm verify:loguitos doctor
```

Read-only checks before driving:

- Dataset catalog hosting — no entity uses a disallowed third-party `logoUrl` (`catalog-hosting-dataset`; same rule as `pnpm check:catalog-hosting`)
- TCP reachability of the base URL
- `GET /` → 200 and HTML includes Imán home copy **Escribí la marca** (`#109`); versioned brand links `favicon.ico` / `icon.svg` / `apple-icon.png` and default `og-image.jpg` with `?v=` from `BRAND_IMAGES_VERSION`, plus `og:image:width`/`height` 1200×630 and `OG_IMAGE_ALT` magnet copy (`#116`, `lib/site-brand.ts`); Chrome WebMCP `origin-trial` meta matches non-empty `WEBMCP_ORIGIN_TRIAL_TOKENS` (`#114`); response `Link` header advertises `rel="api-catalog"` → `/.well-known/api-catalog` and `rel="item"` → `/api/logos` (`lib/home-discovery-link.ts`, Worker entry in production)
- Brand image assets — `GET /favicon.ico`, `/icon.svg`, `/apple-icon.png`, `/og-image.jpg` → 200 with image content types (`#116`)
- `GET /sitemap.xml` → 200; `Cache-Control` includes `max-age=86400` and `s-maxage=86400` (`dist/client/_headers` via `scripts/generate-asset-headers.mts`)
- `GET /docs` → 200; HTML includes **MCP público**, tool name `search_logos`, **WebMCP en el navegador**, and WebMCP tool `download_logo` (`#111`)
- `GET /llms.txt` → 200; body links `/mcp`, lists MCP tools (e.g. `search_logos`), and summarizes WebMCP tools including `download_logo` (`#111`)
- `GET /.well-known/mcp.json` and `GET /.well-known/mcp` → 200 (MCP discovery)
- MCP JSON-RPC on `POST /mcp` — `initialize` returns `protocolVersion`; `tools/list` exposes `search_logos`, `get_logo`, `list_categories`, `list_by_category`; `tools/call` smoke: `search_logos` with `query: galicia`, `get_logo` with `slug: banco-galicia` (download URLs under `/api/logo-download`), `get_logo` with `slug: mercado-pago`, `personal-pay`, fintech `nuez`, or `wallbit` (#103) includes `isotipoSvgUrl` and `svgIsVector`, alias `bbva` resolves to `bbva-argentina`, `list_categories` mentions `bancos`, `list_by_category` with `category: bancos` returns `categoryId` (`lib/mcp/`, shared filter `lib/logos-catalog.ts`)
- Hosted catalog assets — `GET /logos/mercado-pago.png|svg` and `/logos/mercado-pago/isotipo.svg` return 200 with `X-Content-Type-Options: nosniff` (SVG + isotipo also ship sandbox CSP); batch-3 isotipos #81 also probe `personal-pay` hosted PNG + isotipo and `ledger` isotipo; #97 fintech `nuez` adds hosted PNG/SVG + mint isotipo; #101 Belo probes `GET /logos/belo.png`; #103 **Cresium** (`cresium.png` only, no SVG/isotipo) and **Wallbit** (PNG/SVG + isotipo); #108 **Flow** isotipo and **Boca Juniors** hosted PNG; #112 swaps 48 official isologos in `public/logos/`; dedupe redirects `/logo/bbva` → `/logo/bbva-argentina`, `nuez-app` slug/asset aliases → `nuez`, `/logos/galicia/isotipo.svg` → canonical isotipo path, **Exactly→Exa** (`/logo/exactly` and `/logos/exactly.*` → `exa`), and #108/#110 football/fintech aliases such as `/logo/boca` → `/logo/boca-juniors`, `/logo/river` → `/logo/river-plate`, `/logo/amex` → `/logo/american-express`, `/logo/icbc-argentina` → `/logo/icbc`, `/logos/boca.png` → `/logos/boca-juniors.png` (`lib/worker-logos-r2.ts`, feature: `hosted-logos-r2.md`)
- `GET /api/logos?q=mercado+pago`, `q=personal+pay`, and `q=nuez` include `isotipoSvgUrl` on matching items; `q=wallbit` same (#103); `GET /logo/mercado-pago`, `/logo/personal-pay`, `/logo/nuez`, and `/logo/wallbit` show isotipo download UI when the slug is in `data/isotipos/metadata.json`; `/logo/cresium` serves hosted PNG only (no isotipo row)
- Logo preview tone (#82) — dark wordmarks get `logo-ink-dark` on the detail preview tile (`data/logo-assets.json` / `scripts/generate-logo-assets.mts` `TONE_OVERRIDES`); doctor asserts `logo-ink-dark` on `/logo/starlink` (wordmark) and `logo-ink-light` on negative marks `cencosud` / `mercedes-benz`; `/logo/ledger` and `/logo/belo` must not use `logo-ink-dark` (opaque tiles). Exactly→Exa: `/logo/exactly` 301 → `/logo/exa`
- Logo page SEO — `GET /logo/mercado-pago` JSON-LD includes `primaryImageOfPage`; `GET /logo/banco-galicia` with `Accept: text/markdown` returns the prerendered Markdown twin (`lib/markdown-negotiation.ts`)
- `GET /api/logos?q=galicia&limit=5` → 200, JSON `items` array with at least one match whose `name` or `domain` mentions galicia (case-insensitive); `q=belo` returns slug `belo` (#101); `q=cresium` / `q=wallbit` return fintech slugs (#103); `q=suizoargentina.com.ar` resolves **Suizo Argentina** via `seoAliases` after canonical host `suizoargentina.com` (#98)
- `GET /robots.txt` → 200
- `GET /categoria/bancos` → 200, HTML contains SEO H1 `Logos de bancos argentinos`, prominent link to `/logo/banco-de-la-nacion-argentina`, and heading `Logo Banco Nación (BNA)`
- `GET /logo/banco-provincia` → 200, HTML contains entity meta description and a compact `<title>` from `lib/entity-seo.ts` with the default **sin fondo** pattern (suffix `| Loguitos`, length ≤ 60, no mid-word ellipsis)
- `GET /logo/banco-de-la-nacion-argentina` → 200, `<title>` fits the same compact budget and includes `BNA`, `Banco Nación`, `PNG y SVG`, and `gratis`; HTML includes brand verify `<aside aria-label="Para equipos de marca">` before the disclaimer
- `GET /logo/uala` → 200, verify slot CTA uses `mailto:marcas@loguitos.app?subject=Logo%20verificado%20-%20Ual%C3%A1`
- `GET /logo/melia` → 200, HTML mentions Meliá / Melia (restored catalog brand; hosted PNG + SVG)
- Sponsor slot (Fase 2) — `GET /logo/nubi` shows Lemon structure and placement before the preview card; no Lemon copy on `/logo/uala` or `/logo/mercado-pago`; house ad on BNA; offline `sponsor-slot-module` (`lib/sponsor-slot.ts`)
- CTR entity SEO overrides — for each slug in `data/entity-seo-overrides.json`, `GET /logo/<slug>` renders the exact override `<title>` and meta description (`ctr-entity-seo-overrides`)
- GSC priority logo titles — for each slug in `arca-ex-afip`, `mercado-libre`, `tn`, `modo`, `naranja-x`, `infobae`: 200, compact `<title>` (≤ 60, `| Loguitos`, no `…`) with `gratis` and honest formats (`PNG y SVG` only when the ficha has SVG or isotipo; otherwise `PNG`)
- Worker canonical redirect — offline `worker-canonical-module` mirrors `lib/worker-canonical-redirect.test.mts` (www/http→https apex; skip preview hosts). Live www probes need `loguitos.app`, not localhost
- `GET /logo/changan` → 200, HTML mentions Changan (GSC batch brand)
- `GET /api/logos?q=meli&limit=5` → 200, at least one item matches Mercado Libre / `mercadolibre` (GSC alias in search text)
- GSC search aliases (#80) — doctor also asserts `pedido ya` → `pedidosya`, `supermercado dia` → `supermercados-dia`, `bna` → `banco-de-la-nacion-argentina`, `molinos canuelas` → `molino-canuelas` via slug in `items`; slug alias `nuez app` → `nuez` (#97); football short names `boca` → `boca-juniors` and `river` → `river-plate` (#108)
- `GET /logo/nuez` → 200, compact `<title>` is `Logo nuez.app sin fondo: PNG y SVG gratis | Loguitos` (`.app` fintech #97, `lib/entity-seo.ts`)
- `GET /api/logo-download?domain=www.galicia.ar&format=png&size=128` (and `ripio.com` 512, `mercadolibre.com.ar` 256, hosted `naranjax.com`, fallback `bbva.com.ar`) → 200 with `image/png`, or wasm-budget passthrough `image/jpeg` / `image/webp`
- `GET /categoria/delivery`, `/logo/banco-provincia-bs-as`, `/logo/tn-todo-noticias`, `/logo/arca`, `/logo/dia`, `/logo/banco-nacion`, `/logo/chango-mas`, `/logo/peya`, `/logo/jet-smart`, `/logo/edenor-211`, `/logo/mcdonalds`, `/logo/nuez-app`, `/logo/exactly` (#112 → `exa`), `/logo/boca`, `/logo/river`, `/logo/amex`, `/logo/icbc-argentina` with `redirect: manual` → 301 or 308 to canonical paths in `data/permanent-redirects.json`; hosted asset aliases `/logos/jet-smart.png` → `/logos/jetsmart.png`, `/logos/edenor-211.png` → `/logos/edenor.png` (#83), `/logos/nuez-app.{png,svg,isotipo.svg}` → `nuez` paths (#97), `/logos/exactly.{png,svg,isotipo.svg}` → `exa` (#112), and `/logos/boca.png` → `/logos/boca-juniors.png` (#108); `/logo/peya?utm=1` keeps the query string on `Location`

Exit code non-zero on any failure. HTTP checks run concurrently (`Promise.all`). Run doctor whenever a drive step fails before retrying browser actions.

## Drive

One-shot proof (launch if needed, doctor, drive home search, capture evidence, cleanup server):

```bash
pnpm exec playwright install chromium
pnpm verify:loguitos all
```

Subcommands:

| Command | Purpose |
|---------|---------|
| `launch` | Build (if needed) and start production server on disposable port |
| `doctor` | HTTP smoke checks |
| `drive` | Browser checks + screenshots (requires Chromium via Playwright) |
| `cleanup` | Stop server started by this harness |
| `all` | `launch` → `doctor` → `drive` → `cleanup` |

Browser harness: Playwright Chromium against `VERIFY_LOGUITOS_BASE_URL` (or the launched instance). Stable handles:

- Mobile search results: navigate to `/?q=galicia` at 390×844 (or type in `main form`)
- Results copy: text `Resultados para "galicia"` on `/?q=galicia` (after `data-search-pending` clears on `<html>`)
- Entity page: `GET /logo/banco-galicia` shows heading `Logo Banco Galicia`
- Docs: `GET /docs` shows `API de logos`

Feature recipes with more entry points live under [`features/`](./features/README.md). For a full pass, drive each feature file; for a quick PR check, `all` covers **home-search** (see `features/home-search.md`) plus brand/sponsor slots and seo-ctr captures bundled in `drive`.

## Evidence

Default artifact directory: `.verify-loguitos/artifacts/<run-id>/` (also symlinked as `latest` after a successful `all` or `drive`).

| File | Proves |
|------|--------|
| `doctor.json` | HTTP smoke results |
| `home-desktop.png` | Home catalog renders (1280×800) |
| `home-search-mobile.png` | Mobile search results for `galicia` (390×844) |
| `home-search-metrics.json` | Cumulative layout shift on `/?q=galicia` (mobile + desktop); max must stay below 0.1 |
| `logo-detail-desktop.png` | Entity detail for Banco Galicia |
| `logo-download-analytics.json` | `window.gtag` callable and `logo_download` event params after clicking Descargar PNG on `/logo/mercado-pago` |
| `logo-detail-a11y.json` | Touch heights (≥44px) and PNG/SVG contrast (≥4.5:1, light+dark, default+hover) on 4 slugs × 390/1440 |
| `logo-detail-a11y-mobile390-light.png` | Logo detail controls at 390px, light theme |
| `logo-detail-a11y-mobile390-dark.png` | Logo detail controls at 390px, dark theme |
| `logo-detail-a11y-desktop1440-light.png` | Logo detail controls at 1440px, light theme |
| `logo-detail-a11y-desktop1440-dark.png` | Logo detail controls at 1440px, dark theme |
| `category-bancos-seo-desktop.png` | Category SEO landing for bancos (feature: seo-ctr) |
| `brand-verify-{slug}-{390\|1440}-{light\|dark}.png` | Brand verify aside on `uala` and `banco-de-la-nacion-argentina` (feature: brand-verify-slot) |
| `brand-verify-{slug}-{390\|1440}-{light\|dark}-focus.png` | Same aside with CTA `:focus-visible` ring |
| `brand-verify-metrics.json` | Measured `--slot-border` vs `--background` contrast (light/dark) |
| `sponsor-slot-{slug}-{390\|1440}-{light\|dark}.png` | Fase 2 sponsor `<aside aria-label="Contenido patrocinado">` on `uala`, `mercado-pago`, `banco-de-la-nacion-argentina` |
| `sponsor-slot-metrics.json` | Cumulative layout shift (CLS) per route/theme/viewport; max must stay below 0.1 |
| `drive-summary.txt` | Human-readable pass/fail log |

Proof standards: use real routes and the public API, not test-only hooks. Capture the action (navigation or search) and the resulting UI or JSON, not only a generic 200. Cleanup must not remove these files.

## Cleanup

```bash
pnpm verify:loguitos cleanup
```

Stops the server recorded in `.verify-loguitos/runs/latest/server.json`. If no run file exists, cleanup is a no-op. Artifacts remain for the PR or agent transcript.

## Helpers

| Script | Invocation |
|--------|------------|
| Main harness | `pnpm verify:loguitos <launch\|doctor\|drive\|cleanup\|all>` |
| MCP smoke (optional) | `bash scripts/smoke-mcp.sh [baseUrl]` — same JSON-RPC sequence as doctor MCP checks (default `http://127.0.0.1:4321`) |
| Catalog hosting (offline) | `pnpm check:catalog-hosting` — fails when `listThirdPartyCatalogLogos` is non-empty; writes `data/catalog-third-party-logos.json` on failure |
| GA4 download debug | `node --experimental-strip-types scripts/diagnose-ga-logo-download.mts [slug] [baseUrl]` — Playwright probe against a deployed host when `logo_download` collect beacons are missing (default slug `mercado-pago`) |
| Hosted logo QA | `pnpm check:logos` — full catalog fetch (~**453** entities after #108/#110) with one 30s recheck for entities that failed only on transient external errors (network, timeout, 429/5xx, Google favicon-proxy 404). Writes `data/logo-check-report.json`. **Near-duplicate visuals** skip listed pairs in `KNOWN_SIMILAR_LOGO_PAIRS` (e.g. Starlink/Topper/ITBA/UCA solid 1-ink marks, dHash 0 — #98/#108). **Full-catalog runs** (local default, push to main, nightly): real quality problems block; transient-only failures are warnings unless more than `max(10, 5%)` of entities are transient (then treated as a broken checker/runner). **PR runs** (`LOGO_CHECK_SCOPE=pr`, set in CI): entities touched in the diff block on any failure; others are out of scope. Logo-quality workflow uploads the JSON report and prints a step summary. R2 upload scripts share `lib/cloudflare-api-auth.ts` (`CLOUDFLARE_API_TOKEN`, or `CLOUDFLARE_EMAIL` + `CLOUDFLARE_API_KEY`) and skip unchanged objects by ETag/MD5 (#98). |
| Override logo-download sweep | `pnpm verify:loguitos sweep-logo-download` — hits `/api/logo-download` for every key in `data/logo-overrides.json` (default `LOGO_DOWNLOAD_SWEEP_FORMATS=png`, set `png,svg` for both). Set `LOGO_DOWNLOAD_SWEEP_SIZE` (128/512). Set `LOGO_DOWNLOAD_MAIN_BASE` to a second running instance when comparing regressions across deploys; writes `main-vs-pr.json` under `.verify-loguitos/artifacts/logo-download-sweep/`. Optional domain list: `LOGO_DOWNLOAD_DOMAIN_LIST=/path/to/domains.txt`. With `LOGO_DOWNLOAD_SWEEP_WASM_AUDIT=1`, also writes `wasm-raster-risks.json`. PNG sweeps accept `image/png` or wasm-budget passthrough (`image/jpeg` / `image/webp`). |
| Sitemap (postbuild) | `node --experimental-strip-types scripts/verify-sitemap.mts` (runs automatically on `pnpm build` via `postbuild`) |

Playwright is a devDependency; first browser run needs `pnpm exec playwright install chromium`.

## Maintenance

When routes, copy, or API shape change, run `/maintain-verification-skill` against this skill and update the matching file under `features/`.
