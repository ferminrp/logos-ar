/**
 * One Analytics Engine data point per use of a logo, the API, a download or an MCP tool.
 * No IPs, full referrers or search text: only what is needed to tell who uses what.
 */

export type UsageDataPoint = { indexes: string[]; blobs: string[]; doubles: number[] }

export type UsageDataset = { writeDataPoint: (point: UsageDataPoint) => void }

export type UsageEnv = { USAGE?: UsageDataset }

export type UsageKind = 'logo' | 'download' | 'api' | 'mcp'

export type UsageClientType = 'browser' | 'bot' | 'script'

type UsageEvent = {
  kind: UsageKind
  /** Logo slug, brand domain, API filter or MCP tool name. */
  item: string
  /** File format, for logos and downloads. */
  format?: string
  /** `webmcp` when the browser tools made the call, `mcp` for external clients. */
  via?: string
  status?: number
  /** `Cf-Cache-Status`, for logos. */
  cache?: string
}

/** Blob order is the dataset's schema: append new columns, never reorder. */
export const USAGE_COLUMNS = [
  'kind',
  'item',
  'format',
  'source',
  'client_type',
  'client',
  'via',
  'status',
  'cache',
] as const

const MAX_VALUE_LENGTH = 100
const BOT_PATTERN =
  /bot\b|crawl|spider|slurp|scanner|probe|headless|facebookexternalhit|meta-(webindexer|externalagent)/i

export function classifyClient(userAgent: string | null): { type: UsageClientType; name: string } {
  const ua = userAgent?.trim() ?? ''
  if (!ua) return { type: 'script', name: '' }

  const product = ua.split(/[\s(]/)[0] ?? ''
  const declared = /compatible; ?([^;\s)/]+)/i.exec(ua)?.[1]
  const isOldIe = declared === 'MSIE'
  if ((declared && !isOldIe) || BOT_PATTERN.test(ua)) {
    const name = declared ?? (product === 'Mozilla/5.0' ? BOT_PATTERN.exec(ua)?.[0] : product)
    return { type: 'bot', name: name ?? '' }
  }
  if (/^(Mozilla|Opera)\/\d/.test(ua) && ua.includes('(')) {
    // PowerShell sends a Mozilla user agent too.
    if (/PowerShell/i.test(ua)) return { type: 'script', name: 'PowerShell' }
    return { type: 'browser', name: '' }
  }
  return { type: 'script', name: product }
}

/** Host of the page that made the request, when the client says it. */
export function usageSource(headers: Headers): string {
  for (const value of [headers.get('referer'), headers.get('origin')]) {
    if (!value) continue
    try {
      return new URL(value).hostname
    } catch {
      // Malformed or opaque (`null`) header: try the next one.
    }
  }
  return ''
}

/** Only the WebMCP tools call `/mcp` from our own pages. */
export function mcpVia(headers: Headers): 'webmcp' | 'mcp' {
  return headers.get('sec-fetch-site') === 'same-origin' ? 'webmcp' : 'mcp'
}

export function buildUsageDataPoint(headers: Headers, event: UsageEvent): UsageDataPoint {
  const client = classifyClient(headers.get('user-agent'))
  const row: Record<(typeof USAGE_COLUMNS)[number], string> = {
    kind: event.kind,
    item: event.item,
    format: event.format ?? '',
    source: usageSource(headers),
    client_type: client.type,
    client: client.name,
    via: event.via ?? '',
    status: event.status ? String(event.status) : '',
    cache: event.cache ?? '',
  }
  return {
    // Sampling key: a rare kind (MCP) is never crowded out by a busy one (logos).
    indexes: [event.kind],
    blobs: USAGE_COLUMNS.map((column) => row[column].slice(0, MAX_VALUE_LENGTH)),
    doubles: [1],
  }
}

export function recordUsage(request: Request, env: UsageEnv, event: UsageEvent): void {
  try {
    env.USAGE?.writeDataPoint(buildUsageDataPoint(request.headers, event))
  } catch {
    // Best-effort analytics; never fail the response.
  }
}

export function recordMcpToolCall(request: Request, env: UsageEnv, toolName: string): void {
  recordUsage(request, env, { kind: 'mcp', item: toolName, via: mcpVia(request.headers) })
}

/** Usage of a request the Worker already answered. MCP is recorded where the tool runs. */
export function usageEventForResponse(request: Request, response: Response): UsageEvent | null {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null

  const { pathname, searchParams } = new URL(request.url)
  const { status } = response

  const logo = /^\/logos\/([^/]+?)(?:\.(png|svg)|\/(isotipo)\.svg)$/.exec(pathname)
  if (logo) {
    return {
      kind: 'logo',
      item: logo[1] ?? '',
      format: logo[2] ?? logo[3],
      status,
      cache: response.headers.get('cf-cache-status') ?? '',
    }
  }
  if (pathname === '/api/logos') {
    return {
      kind: 'api',
      item: searchParams.get('domain') ?? searchParams.get('category') ?? '',
      status,
    }
  }
  if (pathname === '/api/logo-download') {
    return {
      kind: 'download',
      item: searchParams.get('domain') ?? '',
      format: searchParams.get('format')?.toLowerCase(),
      status,
    }
  }
  return null
}

export function recordResponseUsage(request: Request, env: UsageEnv, response: Response): void {
  const event = usageEventForResponse(request, response)
  if (event) recordUsage(request, env, event)
}
