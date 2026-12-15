export const MIN_LOGO_BYTES = 1536
export const MIN_LOGO_PX = 64
export const GOOGLE_FAVICON_CHECK_SIZE = 128

/** SHA-256 of favicon bytes known to be Google's generic placeholder globe. */
export const GENERIC_FAVICON_SHA256 = new Set<string>([
  "59bfe9bc385ad69f50793ce4a53397316d7a875a7148a63c16df9b674c6cda64",
])

export const REDIRECT_BRAND_MISMATCH: Record<string, string> = {}

/** Hostnames seen when a site bot-wall blocks GitHub Actions (not a real brand redirect). */
export const REDIRECT_BOT_WALL_HOST_FRAGMENTS = ["perfdrive.com", "incapsula.com"]

/**
 * Distinct catalog entities that officially share the same mark.
 * duplicate-hash is skipped when both slugs belong to the same group.
 */
export const SHARED_LOGO_SLUG_GROUPS: readonly (readonly string[])[] = [
  ["carrefour", "carrefour-banco"],
]

export function slugsShareOfficialLogo(a: string, b: string): boolean {
  return SHARED_LOGO_SLUG_GROUPS.some((group) => group.includes(a) && group.includes(b))
}

/**
 * Distinct official marks that dHash still treats as near-duplicates
 * (solid single-ink silhouettes hash to 0). Pair-only; the threshold stays.
 */
export const KNOWN_SIMILAR_LOGO_PAIRS: readonly {
  slugs: readonly [string, string]
  reason: string
}[] = [
  {
    slugs: ["starlink", "topper"],
    reason:
      "Official Starlink orbital lockup vs official Topper T. Both are 1-ink black marks, so dHash is 0.",
  },
]

export function slugsAreKnownSimilar(a: string, b: string): boolean {
  return KNOWN_SIMILAR_LOGO_PAIRS.some(
    (pair) =>
      (pair.slugs[0] === a && pair.slugs[1] === b) ||
      (pair.slugs[0] === b && pair.slugs[1] === a),
  )
}
