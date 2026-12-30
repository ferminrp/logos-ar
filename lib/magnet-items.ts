import { getAllEntities } from "./entity-index.ts"
import { getAbsoluteEntityLogoUrl, getEntityLogoUrl } from "./entity-logo.ts"
import {
  getEntitySearchHaystack,
  searchRelevance,
  textMatchesSearchQuery,
} from "./entity-search.ts"
import { FLAGS_CATEGORY, flags } from "./flags-data.ts"
import { getLogoAssetInfo } from "./logo-assets.ts"

export interface MagnetItem {
  key: string
  name: string
  detail: string
  categoryId: string
  searchText: string
  image: string
  /** Evens out the empty margin each source file brings. */
  zoom: number
  /** White-ink logos need a dark tile. */
  darkTile: boolean
  /** Absolute URL that "Copiar URL" hands out. */
  url: string
  pageHref: string
  downloads: { label: string; format: string; href: string; external?: boolean }[]
  slug?: string
}

function downloadHref(domain: string, format: string): string {
  return `/api/logo-download?${new URLSearchParams({ domain, format, size: "256" })}`
}

const logoItems: MagnetItem[] = getAllEntities().map((entity) => {
  const asset = getLogoAssetInfo(entity.slug)
  const vector = asset.svg ? "svg" : asset.isotipo ? "isotipo" : null
  return {
    key: entity.slug,
    slug: entity.slug,
    name: entity.name,
    detail: entity.domain.replace(/^www\./, ""),
    categoryId: entity.categoryId,
    searchText: getEntitySearchHaystack(entity),
    image: getEntityLogoUrl(entity),
    zoom: asset.zoom ?? 1,
    darkTile: asset.tone === "light",
    url: getAbsoluteEntityLogoUrl(entity),
    pageHref: `/logo/${entity.slug}`,
    downloads: [
      { label: "PNG", format: "png", href: downloadHref(entity.domain, "png") },
      ...(vector
        ? [{ label: "SVG", format: vector, href: downloadHref(entity.domain, vector) }]
        : []),
    ],
  }
})

const flagItems: MagnetItem[] = flags.map((flag) => ({
  key: `bandera-${flag.code}`,
  name: flag.name,
  detail: `Bandera · ${flag.code}`,
  categoryId: FLAGS_CATEGORY.id,
  searchText: `${flag.name} ${flag.code}`,
  image: flag.svgUrl,
  zoom: 1,
  darkTile: false,
  url: flag.svgUrl,
  pageHref: `/categoria/banderas#${flag.code}`,
  downloads: [{ label: "SVG", format: "svg", href: flag.svgUrl, external: true }],
}))

const allItems = [...logoItems, ...flagItems]

export function findMagnetItems(query: string, categoryId: string | null): MagnetItem[] {
  if (categoryId) return allItems.filter((item) => item.categoryId === categoryId)
  if (!query.trim()) return []
  return allItems
    .filter((item) => textMatchesSearchQuery(item.searchText, query))
    .map((item, index) => ({ item, index, score: searchRelevance(item.name, query) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((row) => row.item)
}

/**
 * Brands that float around the search box. Picked by hand for recognition and colour
 * variety; slugs that leave the catalog are skipped.
 */
const FIELD_SLUGS = [
  "mercado-pago", "ypf", "banco-galicia", "tn", "arcor", "uala", "aerolineas-argentinas",
  "ripio", "la-serenisima-mastellone", "carrefour", "brubank", "volkswagen", "clarin",
  "mercado-libre", "movistar-argentina", "metamask", "havanna", "naranja-x", "telefe",
  "bbva-argentina", "farmacity", "personal-pay", "cerveceria-quilmes", "toyota", "lemon-cash",
  "coto", "osde", "banco-macro", "ethereum", "fravega", "claro-argentina", "belo", "grido",
  "balanz", "disco", "renault", "kraken", "jumbo", "banco-provincia", "modo",
]

const itemsByKey = new Map(logoItems.map((item) => [item.key, item]))

export const fieldItems: MagnetItem[] = FIELD_SLUGS.flatMap((slug) => {
  const item = itemsByKey.get(slug)
  return item ? [item] : []
})
