import { getAllEntities, type EntityRecord } from "./entity-index.ts"
import entitySeoOverridesJson from "../data/entity-seo-overrides.json" with { type: "json" }
import { hasCatalogIsotipo } from "./isotipos-catalog.ts"
import { hasHostedLogoSvg } from "./logo-assets.ts"

export const SITE_SUFFIX = " | Loguitos"
export const MAX_ENTITY_TITLE_LENGTH = 60
export const ENTITY_META_DESCRIPTION_MIN_LENGTH = 140
export const ENTITY_META_DESCRIPTION_MAX_LENGTH = 155

export interface EntitySeoOverride {
  title: string
  metaDescription: string
  motivatingQueries?: string[]
}

export const ENTITY_SEO_OVERRIDES: Partial<Record<string, EntitySeoOverride>> =
  entitySeoOverridesJson

export type EntitySeoFormats = {
  hasLogoSvg: boolean
  hasIsotipo: boolean
}

export function getEntitySeoFormats(slug: string): EntitySeoFormats {
  return {
    hasLogoSvg: hasHostedLogoSvg(slug),
    hasIsotipo: hasCatalogIsotipo(slug),
  }
}

/** Public format clause for titles and metas. SVG only when a real vector or isotipo exists. */
export function formatsPhraseForSlug(slug: string): "PNG y SVG" | "PNG" {
  const { hasLogoSvg, hasIsotipo } = getEntitySeoFormats(slug)
  return hasLogoSvg || hasIsotipo ? "PNG y SVG" : "PNG"
}

function getEntitySeoOverride(slug: string): EntitySeoOverride | undefined {
  return ENTITY_SEO_OVERRIDES[slug]
}

/** Shorter display names for `<title>` when the catalog name is too long, or for CTR keywords. */
export const ENTITY_TITLE_DISPLAY_NAMES: Partial<Record<string, string>> = {
  "banco-de-la-nacion-argentina": "BNA Banco Nación",
  "supermercados-dia": "DIA",
  "clinica-y-maternidad-suizo-argentina": "Suizo Argentina",
}

function stripTrailingParens(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*$/, "").trim()
}

function composeEntityTitle(displayName: string, middle: string): string {
  return `Logo ${displayName}${middle}${SITE_SUFFIX}`
}

function titleMiddlesForFormats(formats: "PNG y SVG" | "PNG"): readonly string[] {
  return [
    ` sin fondo: ${formats} gratis`,
    ` sin fondo: ${formats}`,
    " sin fondo gratis",
    " sin fondo",
  ]
}

/** Richest middle that keeps the display name intact. Null if even " sin fondo" overflows. */
function buildTitleForDisplayName(
  displayName: string,
  formats: "PNG y SVG" | "PNG",
): string | null {
  for (const middle of titleMiddlesForFormats(formats)) {
    const full = composeEntityTitle(displayName, middle)
    if (full.length <= MAX_ENTITY_TITLE_LENGTH) {
      return full
    }
  }
  return null
}

function officialDisplayName(entity: EntityRecord): string {
  return stripTrailingParens(entity.name)
}

/**
 * Use a declared short alias when one exists and fits (CTR names like BNA,
 * or a recognizable short form when the official name overflows). Never chop
 * words off the end of the brand to make the title fit.
 */
function titleDisplayNameForEntity(entity: EntityRecord): string {
  const alias = ENTITY_TITLE_DISPLAY_NAMES[entity.slug]
  const official = officialDisplayName(entity)
  const formats = formatsPhraseForSlug(entity.slug)
  if (alias && buildTitleForDisplayName(alias, formats)) {
    return alias
  }
  return official
}

export function buildEntityPageTitle(entity: EntityRecord): string {
  const override = getEntitySeoOverride(entity.slug)
  if (override) return override.title

  const displayName = titleDisplayNameForEntity(entity)
  return (
    buildTitleForDisplayName(displayName, formatsPhraseForSlug(entity.slug)) ??
    composeEntityTitle(displayName, " sin fondo")
  )
}

function disambiguationLabel(entity: EntityRecord): string {
  const shortCategory = entity.categoryName.replace(/\s+argentin[^\s]*$/i, "").trim()
  return shortCategory || entity.categoryName
}

function buildTitleWithQualifier(entity: EntityRecord, qualifier: string): string {
  const base = titleDisplayNameForEntity(entity)
  const displayName = `${base} (${qualifier})`
  return (
    buildTitleForDisplayName(displayName, formatsPhraseForSlug(entity.slug)) ??
    composeEntityTitle(displayName, " sin fondo")
  )
}

export function buildUniqueEntityPageTitles(
  entities: EntityRecord[],
): Map<string, string> {
  const titles = new Map<string, string>()

  for (const entity of entities) {
    titles.set(entity.slug, buildEntityPageTitle(entity))
  }

  const byTitle = new Map<string, EntityRecord[]>()
  for (const entity of entities) {
    const title = titles.get(entity.slug)!
    const group = byTitle.get(title) ?? []
    group.push(entity)
    byTitle.set(title, group)
  }

  for (const group of byTitle.values()) {
    if (group.length < 2) continue

    for (const entity of group) {
      if (getEntitySeoOverride(entity.slug)) continue
      const qualified = buildTitleWithQualifier(entity, disambiguationLabel(entity))
      titles.set(entity.slug, qualified)
    }
  }

  const stillByTitle = new Map<string, string[]>()
  for (const [slug, title] of titles) {
    const slugs = stillByTitle.get(title) ?? []
    slugs.push(slug)
    stillByTitle.set(title, slugs)
  }

  for (const [, slugs] of stillByTitle) {
    if (slugs.length < 2) continue
    for (const slug of slugs) {
      const entity = entities.find((e) => e.slug === slug)!
      if (getEntitySeoOverride(entity.slug)) continue
      const qualified = buildTitleWithQualifier(entity, entity.slug)
      titles.set(entity.slug, qualified)
    }
  }

  return titles
}

let cachedTitlesBySlug: Map<string, string> | null = null

export function getEntityPageTitle(entity: EntityRecord): string {
  const override = getEntitySeoOverride(entity.slug)
  if (override) return override.title

  if (!cachedTitlesBySlug) {
    cachedTitlesBySlug = buildUniqueEntityPageTitles(getAllEntities())
  }
  return cachedTitlesBySlug.get(entity.slug) ?? buildEntityPageTitle(entity)
}

function formatAliasClause(aliases: string[] | undefined): string {
  if (!aliases?.length) return ""
  const unique = [...new Set(aliases.map((a) => a.trim()).filter(Boolean))]
  if (unique.length === 0) return ""
  if (unique.length === 1) return unique[0]
  if (unique.length === 2) return `${unique[0]} y ${unique[1]}`
  return `${unique.slice(0, 2).join(", ")} y más`
}

function scoreMetaCandidate(
  text: string,
  opts: { hasIsotipo: boolean; aliasClause: string },
): number {
  return (
    (/gratis/i.test(text) ? 16 : 0) +
    (opts.hasIsotipo && text.includes("isotipo") ? 8 : 0) +
    (opts.aliasClause && text.includes("También buscado") ? 4 : 0) +
    (text.startsWith("Descargá") ? 2 : 0) +
    (text.includes("un clic") ? 2 : 0) +
    (text.includes("sin registro") ? 2 : 0) +
    (text.includes("fondo transparente") || text.includes("sin fondo") ? 1 : 0) +
    (text.includes("Alta calidad") ? 1 : 0)
  )
}

function buildMetaCandidates(entity: EntityRecord): string[] {
  const { hasIsotipo } = getEntitySeoFormats(entity.slug)
  const formats = formatsPhraseForSlug(entity.slug)
  const aliasClause = formatAliasClause(entity.seoAliases)

  const opens = [
    `Descargá el logo de ${entity.name} en ${formats}`,
    `Logo de ${entity.name} en ${formats}`,
  ]
  const mids = hasIsotipo
    ? [
        " con fondo transparente e isotipo",
        " sin fondo e isotipo",
        " con fondo transparente",
        " sin fondo",
      ]
    : [" con fondo transparente", " sin fondo"]
  const quals = [
    ". Alta calidad, un clic, sin registro.",
    ". Alta calidad, descarga directa, sin registro.",
    ". Descarga directa, un clic, sin registro.",
    ". Un clic, sin registro.",
    ". Alta calidad. Un clic, sin registro.",
  ]
  const aliases = aliasClause
    ? [` También buscado como ${aliasClause}.`, ""]
    : [""]
  const closes = [
    " Descarga gratis en Loguitos.",
    " Descarga gratis aquí.",
    " Gratis en Loguitos.",
    ` Dominio: ${entity.domain}.`,
    ` Descarga gratis. Dominio: ${entity.domain}.`,
    " Listo para diseño web y presentaciones.",
    " Para diseño, web y presentaciones.",
    " Listo para web y diseño.",
    ` Gratis. Dominio: ${entity.domain}.`,
  ]

  const out: string[] = []
  for (const open of opens) {
    for (const mid of mids) {
      for (const qual of quals) {
        for (const alias of aliases) {
          for (const close of closes) {
            out.push(open + mid + qual + alias + close)
          }
        }
      }
    }
  }
  return out
}

export function buildEntityMetaDescription(entity: EntityRecord): string {
  const override = getEntitySeoOverride(entity.slug)
  if (override) return override.metaDescription

  const { hasIsotipo } = getEntitySeoFormats(entity.slug)
  const aliasClause = formatAliasClause(entity.seoAliases)
  const candidates = buildMetaCandidates(entity).filter((c) => /gratis/i.test(c))
  const inRange = candidates.filter(
    (c) =>
      c.length >= ENTITY_META_DESCRIPTION_MIN_LENGTH &&
      c.length <= ENTITY_META_DESCRIPTION_MAX_LENGTH,
  )

  if (inRange.length > 0) {
    inRange.sort(
      (a, b) =>
        scoreMetaCandidate(b, { hasIsotipo, aliasClause }) -
          scoreMetaCandidate(a, { hasIsotipo, aliasClause }) ||
        a.length - b.length,
    )
    return inRange[0]!
  }

  const target =
    (ENTITY_META_DESCRIPTION_MIN_LENGTH + ENTITY_META_DESCRIPTION_MAX_LENGTH) / 2
  const pool = candidates.length > 0 ? candidates : buildMetaCandidates(entity)
  pool.sort(
    (a, b) => Math.abs(a.length - target) - Math.abs(b.length - target),
  )
  let best = pool[0]!
  if (!/gratis/i.test(best)) {
    best = `${best} Descarga gratis.`
  }
  while (best.length < ENTITY_META_DESCRIPTION_MIN_LENGTH) {
    const next = `${best} Para diseño.`
    if (next.length > ENTITY_META_DESCRIPTION_MAX_LENGTH) break
    best = next
  }
  if (best.length > ENTITY_META_DESCRIPTION_MAX_LENGTH) {
    best = best.slice(0, ENTITY_META_DESCRIPTION_MAX_LENGTH - 1).trimEnd() + "."
  }
  return best
}

export function buildEntityImageAlt(entity: EntityRecord): string {
  const shortName = entity.name.replace(/\s*\([^)]*\)\s*$/, "").trim()
  return `logo ${shortName} png`
}
