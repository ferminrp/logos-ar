import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import path from "node:path"
import type { Entity } from "../logos-data.ts"
import { getEntityLogoUrl } from "../entity-logo.ts"
import {
  GENERIC_FAVICON_SHA256,
  GOOGLE_FAVICON_CHECK_SIZE,
  MIN_LOGO_BYTES,
  MIN_LOGO_PX,
  REDIRECT_BOT_WALL_HOST_FRAGMENTS,
  REDIRECT_BRAND_MISMATCH,
  REDIRECT_SAME_BRAND_HOST,
  slugsAreKnownSimilar,
  slugsShareOfficialLogo,
} from "./constants.ts"
import { getLogoAssetInfo } from "../logo-assets.ts"
import {
  domainsEquivalent,
  hostnameFromDomain,
  resolveSiteHostname,
} from "./domain.ts"
import { measureImage } from "./image-metrics.ts"
import sharp from "sharp"
import {
  DEFAULT_VISUAL_THRESHOLDS,
  analyzeLogoVisual,
  evaluateVisualAnalysis,
  evaluateInvisibleOnLightBackground,
  hammingDistance,
} from "./visual-analysis.ts"
import {
  type FetchRetryOptions,
  isTransientHttpStatus,
  wrapFetchWithRetry,
} from "./fetch-retry.ts"

export type LogoCheckCode =
  | "fetch-failed"
  | "too-small-bytes"
  | "too-small-dimensions"
  | "duplicate-hash"
  | "generic-icon"
  | "redirect-mismatch"
  | "site-unreachable"
  | "blank-or-faint"
  | "photo-or-screenshot"
  | "near-duplicate-visual"

export type LogoCheckIssue = {
  code: LogoCheckCode
  message: string
  /**
   * True when the failure comes from an external service being unavailable
   * (network error, timeout, 429/5xx, or Google's favicon proxy answering 404
   * because it could not reach the brand's site at that moment). These say
   * nothing about the logo itself and rotate between entities day to day.
   */
  transient?: boolean
}

export type LogoMetrics = {
  bytes: number
  width: number
  height: number
  sha256: string
  contentType: string | null
}

export type EntityLogoInput = Pick<Entity, "id" | "name" | "domain" | "logoUrl" | "logoSource"> & {
  slug: string
}

export type LogoCheckResult = {
  slug: string
  name: string
  domain: string
  logoUrl: string
  ok: boolean
  issues: LogoCheckIssue[]
  metrics?: LogoMetrics
}

export type ReadFileBytes = (filePath: string) => Promise<Uint8Array>

export type CheckCatalogOptions = {
  fetchImpl?: typeof fetch
  readFileImpl?: ReadFileBytes
  publicDir?: string
  skipRedirectCheck?: boolean
  skipVisualCheck?: boolean
  concurrency?: number
  skipFetchRetry?: boolean
  fetchRetry?: FetchRetryOptions
  /**
   * After the first pass, re-check entities whose only issues are transient,
   * waiting this many ms first. Omit (or set to undefined) to skip the second pass.
   */
  transientRecheckDelayMs?: number
  sleep?: (ms: number) => Promise<void>
}

const GOOGLE_FAVICON_HOST = "s2.googleusercontent.com"

export function isGoogleFaviconUrl(url: string): boolean {
  try {
    return new URL(url).hostname === GOOGLE_FAVICON_HOST
  } catch {
    return false
  }
}

/**
 * Google's favicon proxy returns 404 (with a placeholder globe) whenever it
 * cannot fetch the origin's favicon, which is usually a temporary outage on the
 * brand's site. A 404 on a direct (hotlinked) logo URL is real link rot.
 */
export function isTransientLogoHttpStatus(status: number, logoUrl: string): boolean {
  if (isTransientHttpStatus(status)) return true
  return status === 404 && isGoogleFaviconUrl(logoUrl)
}

export function isTransientOnlyFailure(result: LogoCheckResult): boolean {
  return (
    !result.ok &&
    result.issues.length > 0 &&
    result.issues.every((issue) => issue.transient === true)
  )
}

type DHashOwner = {
  slug: string
  domain: string
  dHash: bigint
  opaqueRatio: number
  id: number
}

const VISUAL_NEAR_DUP_MIN_ID = 452

async function loadLogoBytes(
  logoUrl: string,
  options: CheckCatalogOptions,
): Promise<{ bytes: Uint8Array; contentType: string | null; status: number }> {
  const fetchImpl = options.fetchImpl ?? fetch
  const readFileImpl: ReadFileBytes = options.readFileImpl ?? ((filePath) => readFile(filePath))

  if (logoUrl.startsWith("/")) {
    const publicDir = options.publicDir ?? path.join(process.cwd(), "public")
    const filePath = path.join(publicDir, logoUrl.replace(/^\//, ""))
    const buffer = await readFileImpl(filePath)
    return { bytes: new Uint8Array(buffer), contentType: null, status: 200 }
  }

  const response = await fetchImpl(logoUrl, {
    headers: { "User-Agent": "LogosArgentina-LogoCheck/1.0" },
    signal: AbortSignal.timeout(20_000),
  })
  const arrayBuffer = await response.arrayBuffer()
  return {
    bytes: new Uint8Array(arrayBuffer),
    contentType: response.headers.get("content-type"),
    status: response.status,
  }
}

export type HashOwner = { slug: string; domain: string }

export function evaluateLogoBytes(
  bytes: Uint8Array,
  sha256ToOwners: Map<string, HashOwner[]>,
  slug: string,
  domain: string,
): { issues: LogoCheckIssue[]; metrics: LogoMetrics } {
  const sha256 = createHash("sha256").update(bytes).digest("hex")
  const { width, height, format } = measureImage(bytes)
  const metrics: LogoMetrics = {
    bytes: bytes.length,
    width,
    height,
    sha256,
    contentType: null,
  }

  const issues: LogoCheckIssue[] = []

  if (bytes.length < MIN_LOGO_BYTES) {
    issues.push({
      code: "too-small-bytes",
      message: `Logo pesa ${bytes.length} B (mínimo ${MIN_LOGO_BYTES} B)`,
    })
  }

  const maxDim = Math.max(width, height)
  if (format === "unknown" && bytes.length >= MIN_LOGO_BYTES) {
    const preview = new TextDecoder("utf-8", { fatal: false })
      .decode(bytes.slice(0, 256))
      .trimStart()
    if (preview.startsWith("<")) {
      issues.push({
        code: "too-small-dimensions",
        message: "La URL del logo no devuelve una imagen válida",
      })
    }
  } else if (maxDim > 0 && maxDim < MIN_LOGO_PX) {
    issues.push({
      code: "too-small-dimensions",
      message: `Logo ${width}×${height}px (mínimo ${MIN_LOGO_PX}px)`,
    })
  }

  if (GENERIC_FAVICON_SHA256.has(sha256)) {
    issues.push({
      code: "generic-icon",
      message: "Favicon genérico (placeholder de Google)",
    })
  }

  const owners = sha256ToOwners.get(sha256) ?? []
  const otherBrand = owners.find(
    (owner) =>
      owner.slug !== slug &&
      !domainsEquivalent(owner.domain, domain) &&
      !slugsShareOfficialLogo(owner.slug, slug),
  )
  if (otherBrand) {
    issues.push({
      code: "duplicate-hash",
      message: `Mismo logo que ${otherBrand.slug}`,
    })
  }

  return { issues, metrics }
}

export async function checkEntityLogo(
  entity: EntityLogoInput,
  sha256ToOwners: Map<string, HashOwner[]>,
  dHashOwners: DHashOwner[],
  options: CheckCatalogOptions = {},
): Promise<LogoCheckResult> {
  const resolvedOptions: CheckCatalogOptions = {
    ...options,
    fetchImpl: resolveFetchImpl(options),
  }
  const logoUrl = getEntityLogoUrl(entity, GOOGLE_FAVICON_CHECK_SIZE)
  const issues: LogoCheckIssue[] = []

  if (!options.skipRedirectCheck) {
    const expectedHost = hostnameFromDomain(entity.domain)
    const mismatchTarget = REDIRECT_BRAND_MISMATCH[entity.domain.toLowerCase()]
    if (mismatchTarget) {
      issues.push({
        code: "redirect-mismatch",
        message: `Dominio redirige a otra marca (${mismatchTarget})`,
      })
    } else {
      const site = await resolveSiteHostname(entity.domain, resolvedOptions.fetchImpl)
      if (!("error" in site) && !domainsEquivalent(site.finalHost, expectedHost)) {
        const sharedPortal =
          site.finalHost.endsWith("argentina.gob.ar") &&
          (entity.domain.includes("gob.ar") || entity.domain.includes("argentina.gob.ar"))
        const botWall = REDIRECT_BOT_WALL_HOST_FRAGMENTS.some((fragment) =>
          site.finalHost.includes(fragment),
        )
        const sameBrandHost = REDIRECT_SAME_BRAND_HOST[entity.domain.toLowerCase()]
        const sameBrand =
          sameBrandHost !== undefined && domainsEquivalent(site.finalHost, sameBrandHost)
        if (!sharedPortal && !botWall && !sameBrand) {
          issues.push({
            code: "redirect-mismatch",
            message: `Dominio redirige a ${site.finalHost} (esperado ${expectedHost})`,
          })
        }
      }
    }
  }

  let loaded: Awaited<ReturnType<typeof loadLogoBytes>>
  try {
    loaded = await loadLogoBytes(logoUrl, resolvedOptions)
  } catch (error) {
    // Local files (/logos/...) failing to read is a repo problem, never transient.
    const isRemote = !logoUrl.startsWith("/")
    issues.push({
      code: "fetch-failed",
      message: error instanceof Error ? error.message : String(error),
      ...(isRemote ? { transient: true } : {}),
    })
    return {
      slug: entity.slug,
      name: entity.name,
      domain: entity.domain,
      logoUrl,
      ok: false,
      issues,
    }
  }

  try {
    const { bytes, status, contentType } = loaded
    if (status !== 200) {
      issues.push({
        code: "fetch-failed",
        message: `Logo HTTP ${status} en ${logoUrl}`,
        ...(isTransientLogoHttpStatus(status, logoUrl) ? { transient: true } : {}),
      })
      return {
        slug: entity.slug,
        name: entity.name,
        domain: entity.domain,
        logoUrl,
        ok: false,
        issues,
      }
    }

    if (contentType?.toLowerCase().includes("text/html")) {
      issues.push({
        code: "fetch-failed",
        message: `Logo HTTP responde HTML en ${logoUrl}`,
      })
      return {
        slug: entity.slug,
        name: entity.name,
        domain: entity.domain,
        logoUrl,
        ok: false,
        issues,
      }
    }

    const evaluated = evaluateLogoBytes(
      bytes,
      sha256ToOwners,
      entity.slug,
      entity.domain,
    )
    if (evaluated.metrics && contentType) {
      evaluated.metrics.contentType = contentType
    }
    const visualIssues: LogoCheckIssue[] = []
    if (!options.skipVisualCheck) {
      const analysis = await analyzeLogoVisual(bytes)
      if (analysis) {
        for (const issue of evaluateVisualAnalysis(analysis)) {
          visualIssues.push({ code: issue.code, message: issue.message })
        }
        // Light-ink marks are shown on a contrasting dark tile (logo-ink-light).
        // Flattening them onto white would flag official white wordmarks as invisible.
        if (getLogoAssetInfo(entity.slug).tone !== "light") {
          const onWhite = await sharp(Buffer.from(bytes), { failOn: "none" })
            .flatten({ background: "#ffffff" })
            .png()
            .toBuffer()
          const lightAnalysis = await analyzeLogoVisual(new Uint8Array(onWhite))
          if (lightAnalysis) {
            for (const issue of evaluateInvisibleOnLightBackground(
              lightAnalysis,
              DEFAULT_VISUAL_THRESHOLDS,
              analysis,
            )) {
              visualIssues.push({
                code: "blank-or-faint",
                message: `Logo casi invisible sobre fondo claro (${issue.message})`,
              })
            }
          }
        }
        if (entity.id >= VISUAL_NEAR_DUP_MIN_ID) {
          const near = dHashOwners.find(
            (owner) =>
              owner.id >= VISUAL_NEAR_DUP_MIN_ID &&
              owner.slug !== entity.slug &&
              !domainsEquivalent(owner.domain, entity.domain) &&
              !slugsShareOfficialLogo(owner.slug, entity.slug) &&
              !slugsAreKnownSimilar(owner.slug, entity.slug) &&
              analysis.opaqueRatio >= DEFAULT_VISUAL_THRESHOLDS.minOpaqueRatio &&
              owner.opaqueRatio >= DEFAULT_VISUAL_THRESHOLDS.minOpaqueRatio &&
              hammingDistance(owner.dHash, analysis.dHash) <=
                DEFAULT_VISUAL_THRESHOLDS.maxHammingNearDuplicate,
          )
          if (near) {
            visualIssues.push({
              code: "near-duplicate-visual",
              message: `Logo muy similar al de ${near.slug} (dHash)`,
            })
          }
        }
        dHashOwners.push({
          slug: entity.slug,
          domain: entity.domain,
          dHash: analysis.dHash,
          opaqueRatio: analysis.opaqueRatio,
          id: entity.id,
        })
      }
    }
    const allIssues = [...issues, ...evaluated.issues, ...visualIssues]

    if (evaluated.metrics.sha256) {
      const list = sha256ToOwners.get(evaluated.metrics.sha256) ?? []
      list.push({ slug: entity.slug, domain: entity.domain })
      sha256ToOwners.set(evaluated.metrics.sha256, list)
    }

    return {
      slug: entity.slug,
      name: entity.name,
      domain: entity.domain,
      logoUrl,
      ok: allIssues.length === 0,
      issues: allIssues,
      metrics: evaluated.metrics,
    }
  } catch (error) {
    issues.push({
      code: "fetch-failed",
      message: `No se pudo procesar el logo: ${error instanceof Error ? error.message : String(error)}`,
    })
    return {
      slug: entity.slug,
      name: entity.name,
      domain: entity.domain,
      logoUrl,
      ok: false,
      issues,
    }
  }
}

function resolveFetchImpl(options: CheckCatalogOptions): typeof fetch {
  const baseFetch = options.fetchImpl ?? fetch
  if (options.skipFetchRetry) {
    return baseFetch
  }
  return wrapFetchWithRetry(baseFetch, options.fetchRetry)
}

export async function checkEntityLogos(
  entities: EntityLogoInput[],
  options: CheckCatalogOptions = {},
): Promise<LogoCheckResult[]> {
  const sha256ToOwners = new Map<string, HashOwner[]>()
  const dHashOwners: DHashOwner[] = []
  const results: LogoCheckResult[] = []

  for (const entity of entities) {
    const result = await checkEntityLogo(entity, sha256ToOwners, dHashOwners, options)
    results.push(result)
  }

  if (options.transientRecheckDelayMs === undefined) {
    return results
  }

  const transientIndexes = results
    .map((result, index) => (isTransientOnlyFailure(result) ? index : -1))
    .filter((index) => index >= 0)
  if (transientIndexes.length === 0) {
    return results
  }

  const sleep = options.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)))
  await sleep(options.transientRecheckDelayMs)

  const byIndex = new Map(entities.map((entity, index) => [index, entity]))
  for (const index of transientIndexes) {
    const entity = byIndex.get(index)!
    // Redirect check already passed (or was not the problem) in the first pass.
    results[index] = await checkEntityLogo(entity, sha256ToOwners, dHashOwners, {
      ...options,
      skipRedirectCheck: true,
    })
  }

  return results
}
