import assert from "node:assert/strict"
import test from "node:test"
import { getSitemapEntries } from "./sitemap-entries.ts"
import { GONE_LOGO_SLUGS } from "./gone-logo-slugs.ts"
import { getAllEntities } from "./entity-index.ts"
import { hasCatalogIsotipo } from "./isotipos-catalog.ts"
import { hasHostedLogoSvg } from "./logo-assets.ts"
import {
  ENTITY_META_DESCRIPTION_MAX_LENGTH,
  ENTITY_META_DESCRIPTION_MIN_LENGTH,
  ENTITY_SEO_OVERRIDES,
  ENTITY_TITLE_DISPLAY_NAMES,
  MAX_ENTITY_TITLE_LENGTH,
  SITE_SUFFIX,
  buildEntityMetaDescription,
  buildEntityPageTitle,
  buildUniqueEntityPageTitles,
  formatsPhraseForSlug,
  getEntityPageTitle,
} from "./entity-seo.ts"

const CTR_LOW_IMPRESSION_LOGO_SLUGS = [
  "arca-ex-afip",
  "jumbo",
  "mercado-pago",
  "mercado-libre",
  "tn",
  "infobae",
  "la-serenisima-mastellone",
  "swiss-medical",
  "bbva-argentina",
  "naranja-x",
  "pedidosya",
  "nike",
  "rappi",
  "puma",
  "adidas",
  "brubank",
  "banco-provincia",
] as const

const GSC_PRIORITY_LOGO_SLUGS = [
  "arca-ex-afip",
  "mercado-libre",
  "tn",
  "modo",
  "naranja-x",
  "swiss-medical",
  "la-serenisima-mastellone",
  "personal-pay",
  "audi",
  "banco-provincia",
  "coto",
  "pami",
  "mercado-pago",
  "bbva-argentina",
  "fravega",
  "infobae",
  "banco-de-la-nacion-argentina",
] as const

const CTR_FOCUS_TITLES = {
  "mercado-pago": "Logo Mercado Pago sin fondo: PNG y SVG gratis | Loguitos",
  "mercado-libre": "Logo Mercado Libre sin fondo: PNG y SVG gratis | Loguitos",
  jumbo: "Logo Jumbo sin fondo: PNG y SVG gratis | Loguitos",
  "supermercados-dia": "Logo DIA sin fondo: PNG y SVG gratis | Loguitos",
  "swiss-medical": "Logo Swiss Medical sin fondo: PNG y SVG gratis | Loguitos",
  "banco-de-la-nacion-argentina":
    "Logo BNA Banco Nación sin fondo: PNG y SVG gratis | Loguitos",
} as const

const CTR_LOTE_2_TITLES = {
  pedidosya: "Logo PedidosYa sin fondo: PNG y SVG gratis | Loguitos",
  nike: "Logo Nike sin fondo: PNG y SVG gratis | Loguitos",
  rappi: "Logo Rappi sin fondo: PNG gratis | Loguitos",
  puma: "Logo Puma sin fondo: PNG y SVG gratis | Loguitos",
  adidas: "Logo Adidas sin fondo: PNG y SVG gratis | Loguitos",
} as const

test("entity page titles fit length budget without ellipsis", () => {
  const entities = getAllEntities()
  const titles = buildUniqueEntityPageTitles(entities)

  assert.equal(titles.size, entities.length)

  for (const entity of entities) {
    const title = titles.get(entity.slug)!
    assert.ok(!title.includes("…"), `title for ${entity.slug} contains ellipsis: ${title}`)
    assert.ok(
      title.length <= MAX_ENTITY_TITLE_LENGTH,
      `title for ${entity.slug} exceeds ${MAX_ENTITY_TITLE_LENGTH}: ${title.length} (${title})`,
    )
    assert.ok(title.endsWith("| Loguitos"), title)
  }
})

test("entity page titles are unique across slugs", () => {
  const entities = getAllEntities()
  const titles = buildUniqueEntityPageTitles(entities)
  const seen = new Map<string, string>()

  for (const entity of entities) {
    const title = titles.get(entity.slug)!
    const prior = seen.get(title)
    assert.ok(
      prior === undefined,
      `duplicate title "${title}" for ${prior} and ${entity.slug}`,
    )
    seen.set(title, entity.slug)
  }
})

test("getEntityPageTitle matches resolved map", () => {
  const entities = getAllEntities()
  const resolved = buildUniqueEntityPageTitles(entities)

  for (const entity of entities) {
    if (ENTITY_SEO_OVERRIDES[entity.slug]) continue
    assert.equal(getEntityPageTitle(entity), resolved.get(entity.slug))
  }
})

test("short names use the sin-fondo CTR format when they fit", () => {
  const galicia = getAllEntities().find((e) => e.slug === "banco-galicia")
  assert.ok(galicia)
  assert.equal(
    buildEntityPageTitle(galicia),
    "Logo Banco Galicia sin fondo: PNG y SVG gratis | Loguitos",
  )
})

test("nuez.app keeps a compact sin-fondo title from the official name", () => {
  const nuez = getAllEntities().find((e) => e.slug === "nuez")
  assert.ok(nuez)
  assert.equal(nuez.name, "nuez.app")
  assert.deepEqual(nuez.seoAliases, ["Nuez", "Nuez App"])
  assert.equal(
    buildEntityPageTitle(nuez),
    "Logo nuez.app sin fondo: PNG y SVG gratis | Loguitos",
  )
})

test("long names degrade without cutting words", () => {
  const nacion = getAllEntities().find((e) => e.slug === "banco-de-la-nacion-argentina")
  assert.ok(nacion)
  const title = getEntityPageTitle(nacion)
  assert.ok(!title.includes("…"))
  assert.ok(title.length <= MAX_ENTITY_TITLE_LENGTH)
  assert.match(title, /BNA/)
  assert.match(title, /Banco Nación/)
  assert.match(title, /PNG y SVG/)
  assert.match(title, /gratis/)
  assert.match(title, /sin fondo/)
})

test("every ficha title promises sin fondo and keeps the brand whole when it fits", () => {
  const nameBudget =
    MAX_ENTITY_TITLE_LENGTH - "Logo ".length - " sin fondo".length - SITE_SUFFIX.length
  const entities = getAllEntities()
  const titles = buildUniqueEntityPageTitles(entities)

  for (const entity of entities) {
    const title = titles.get(entity.slug)!
    assert.match(title, /^Logo .+ sin fondo/, `${entity.slug}: ${title}`)
    assert.doesNotMatch(
      title,
      /\([a-z0-9]+(-[a-z0-9]+)+\)/,
      `${entity.slug} title leaks its slug: ${title}`,
    )

    const name = entity.name.replace(/\s*\([^)]*\)\s*$/, "").trim()
    const brand = title.slice("Logo ".length, title.indexOf(" sin fondo"))
    const cutShort = brand !== name && name.startsWith(brand)
    assert.ok(
      !cutShort || name.length > nameBudget,
      `${entity.slug} cut "${name}" down to "${brand}" although it fits`,
    )
  }
})

test("Suizo Argentina keeps the recognizable alias instead of a chopped official name", () => {
  const suizo = getAllEntities().find(
    (e) => e.slug === "clinica-y-maternidad-suizo-argentina",
  )
  assert.ok(suizo)
  assert.equal(ENTITY_TITLE_DISPLAY_NAMES[suizo!.slug], "Suizo Argentina")
  const title = getEntityPageTitle(suizo!)
  assert.equal(title, "Logo Suizo Argentina sin fondo: PNG gratis | Loguitos")
  assert.ok(title.length <= MAX_ENTITY_TITLE_LENGTH, String(title.length))
  assert.doesNotMatch(title, /SVG/i)
})

test("ficha titles use the full name or a declared alias, never a word prefix", () => {
  const entities = getAllEntities()
  const titles = buildUniqueEntityPageTitles(entities)

  for (const entity of entities) {
    const title = titles.get(entity.slug)!
    const name = entity.name.replace(/\s*\([^)]*\)\s*$/, "").trim()
    const sinIdx = title.indexOf(" sin fondo")
    assert.ok(sinIdx > "Logo ".length, `${entity.slug}: ${title}`)
    const brand = title
      .slice("Logo ".length, sinIdx)
      .replace(/\s*\([^)]*\)\s*$/, "")
      .trim()
    const alias = ENTITY_TITLE_DISPLAY_NAMES[entity.slug]
    const accepted = alias ? [name, alias] : [name]
    assert.ok(
      accepted.includes(brand),
      `${entity.slug} title uses "${brand}" which is not the official name or a declared alias: ${title}`,
    )
    const isWordPrefix =
      name.startsWith(brand) && brand !== name && brand !== alias
    assert.ok(
      !isWordPrefix,
      `${entity.slug} title cuts the official name down to a word prefix "${brand}": ${title}`,
    )
  }
})

test("all entity metas stay within the snippet budget", () => {
  for (const entity of getAllEntities()) {
    const description = buildEntityMetaDescription(entity)
    assert.ok(
      description.length >= ENTITY_META_DESCRIPTION_MIN_LENGTH &&
        description.length <= ENTITY_META_DESCRIPTION_MAX_LENGTH,
      `${entity.slug} description length ${description.length}: ${description}`,
    )
  }
})

test("metadata never promises SVG or isotipo the ficha lacks", () => {
  for (const entity of getAllEntities()) {
    const title = getEntityPageTitle(entity)
    const description = buildEntityMetaDescription(entity)
    const formats = formatsPhraseForSlug(entity.slug)
    const hasSvg = hasHostedLogoSvg(entity.slug) || hasCatalogIsotipo(entity.slug)
    const hasIsotipo = hasCatalogIsotipo(entity.slug)

    assert.equal(formats, hasSvg ? "PNG y SVG" : "PNG")
    if (!hasSvg) {
      assert.doesNotMatch(title, /SVG/i, `${entity.slug} title`)
      assert.doesNotMatch(description, /SVG/i, `${entity.slug} description`)
    } else {
      assert.match(description, /PNG y SVG/i, `${entity.slug} description`)
    }
    if (!hasIsotipo) {
      assert.doesNotMatch(description, /isotipo/i, `${entity.slug} description`)
    }
  }
})

test("CTR focus fichas keep the sin-fondo download promise", () => {
  for (const [slug, expectedTitle] of Object.entries(CTR_FOCUS_TITLES)) {
    const entity = getAllEntities().find((e) => e.slug === slug)
    assert.ok(entity, `missing entity ${slug}`)
    const title = getEntityPageTitle(entity!)
    const description = buildEntityMetaDescription(entity!)
    assert.equal(title, expectedTitle)
    assert.ok(title.length <= MAX_ENTITY_TITLE_LENGTH, `${slug} title: ${title.length}`)
    assert.ok(
      description.length >= ENTITY_META_DESCRIPTION_MIN_LENGTH &&
        description.length <= ENTITY_META_DESCRIPTION_MAX_LENGTH,
      `${slug} description length ${description.length}`,
    )
    assert.match(description, /fondo transparente|sin fondo/i, `${slug} description`)
    assert.match(description, /sin registro/i, `${slug} description`)
    assert.match(description, /un clic|Descarga gratis|Descarga gratuita/i, `${slug} description`)
    assert.match(description, /isotipo/i, `${slug} description`)
    assert.match(description, /PNG y SVG/i, `${slug} description`)
  }
})

test("CTR lote 2 fichas lock sin-fondo titles with honest formats", () => {
  for (const [slug, expectedTitle] of Object.entries(CTR_LOTE_2_TITLES)) {
    const entity = getAllEntities().find((e) => e.slug === slug)
    assert.ok(entity, `missing entity ${slug}`)
    const override = ENTITY_SEO_OVERRIDES[slug]
    assert.ok(override, `missing override for ${slug}`)

    const title = getEntityPageTitle(entity!)
    const description = buildEntityMetaDescription(entity!)
    assert.equal(title, expectedTitle)
    assert.equal(title, override!.title)
    assert.equal(description, override!.metaDescription)
    assert.ok(title.length <= MAX_ENTITY_TITLE_LENGTH, `${slug} title: ${title.length}`)
    assert.ok(
      description.length >= ENTITY_META_DESCRIPTION_MIN_LENGTH &&
        description.length <= ENTITY_META_DESCRIPTION_MAX_LENGTH,
      `${slug} description length ${description.length}`,
    )
    assert.match(title, /sin fondo/i, `${slug} title`)
    assert.match(title, /gratis/i, `${slug} title`)
    assert.match(description, /fondo transparente|sin fondo/i, `${slug} description`)
    assert.match(description, /sin registro/i, `${slug} description`)
    assert.match(description, /un clic|Descarga gratis|Descarga gratuita/i, `${slug} description`)

    const formats = formatsPhraseForSlug(slug)
    if (formats === "PNG y SVG") {
      assert.match(title, /PNG y SVG/i, `${slug} title`)
      assert.match(description, /PNG y SVG/i, `${slug} description`)
      assert.match(description, /isotipo/i, `${slug} description`)
    } else {
      assert.doesNotMatch(title, /SVG/i, `${slug} title`)
      assert.doesNotMatch(description, /SVG/i, `${slug} description`)
      assert.doesNotMatch(description, /isotipo/i, `${slug} description`)
      assert.match(title, /\bPNG\b/, `${slug} title`)
      assert.match(description, /PNG sin fondo/i, `${slug} description`)
    }
  }
})

test("CTR low-impression logo overrides respect title and description budgets", () => {
  const entities = getAllEntities()

  for (const slug of CTR_LOW_IMPRESSION_LOGO_SLUGS) {
    const override = ENTITY_SEO_OVERRIDES[slug]
    assert.ok(override, `missing override for ${slug}`)
    assert.ok(
      override!.motivatingQueries && override!.motivatingQueries.length > 0,
      `${slug} should list motivating GSC queries`,
    )

    const entity = entities.find((e) => e.slug === slug)
    assert.ok(entity, `missing entity ${slug}`)

    const title = getEntityPageTitle(entity!)
    const description = buildEntityMetaDescription(entity!)
    assert.equal(title, override!.title)
    assert.equal(description, override!.metaDescription)
    assert.ok(title.length <= MAX_ENTITY_TITLE_LENGTH, `${slug} title: ${title.length}`)
    assert.ok(
      description.length >= ENTITY_META_DESCRIPTION_MIN_LENGTH &&
        description.length <= ENTITY_META_DESCRIPTION_MAX_LENGTH,
      `${slug} description length ${description.length}: ${description}`,
    )
    assert.match(title, /gratis/i, `${slug} title`)
    const formats = formatsPhraseForSlug(slug)
    if (formats === "PNG y SVG") {
      assert.match(title, /PNG y SVG/i, `${slug} title`)
    } else {
      assert.doesNotMatch(title, /SVG/i, `${slug} title`)
    }
  }
})

test("GSC priority logo pages include honest formats and descarga gratis", () => {
  for (const slug of GSC_PRIORITY_LOGO_SLUGS) {
    const entity = getAllEntities().find((e) => e.slug === slug)
    assert.ok(entity, `missing entity ${slug}`)
    const title = getEntityPageTitle(entity!)
    const description = buildEntityMetaDescription(entity!)
    assert.ok(title.length <= MAX_ENTITY_TITLE_LENGTH, `${slug} title: ${title}`)
    assert.match(title, /gratis/i, `${slug} title`)
    assert.match(description, /gratis/i, `${slug} description`)
    const formats = formatsPhraseForSlug(slug)
    if (formats === "PNG y SVG") {
      assert.match(title, /PNG y SVG/i, `${slug} title`)
      assert.match(description, /PNG y SVG/i, `${slug} description`)
    } else {
      assert.doesNotMatch(title, /SVG/i, `${slug} title`)
      assert.doesNotMatch(description, /SVG/i, `${slug} description`)
      assert.match(title, /\bPNG\b/, `${slug} title`)
      assert.match(description, /\bPNG\b/, `${slug} description`)
    }
  }
})

test("gone logo slugs are not listed in the sitemap", () => {
  const urls = getSitemapEntries().map((entry) => entry.url)
  for (const slug of GONE_LOGO_SLUGS) {
    assert.ok(
      !urls.some((url) => url.endsWith(`/logo/${slug}`)),
      `sitemap still includes /logo/${slug}`,
    )
  }
})
