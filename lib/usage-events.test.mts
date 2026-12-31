import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  USAGE_COLUMNS,
  buildUsageDataPoint,
  classifyClient,
  recordMcpToolCall,
  recordResponseUsage,
  usageSource,
  type UsageDataPoint,
} from './usage-events.ts'

const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36'

function recorder() {
  const points: UsageDataPoint[] = []
  return { points, env: { USAGE: { writeDataPoint: (p: UsageDataPoint) => void points.push(p) } } }
}

function row(point: UsageDataPoint | undefined) {
  assert.ok(point)
  return Object.fromEntries(USAGE_COLUMNS.map((column, i) => [column, point.blobs[i]]))
}

describe('usage-events', () => {
  it('tells browsers, bots and scripts apart', () => {
    const cases: [string | null, string, string][] = [
      [CHROME, 'browser', ''],
      [`${CHROME} (compatible; meta-webindexer/1.1 (+https://example.com))`, 'bot', 'meta-webindexer'],
      ['Mozilla/5.0 (compatible; Bytespider; x@example.com) AppleWebKit/537.36', 'bot', 'Bytespider'],
      ['MirendilBot/1.0 (+https://example.com/bot)', 'bot', 'MirendilBot/1.0'],
      ['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/159.0 Safari/537.36', 'bot', 'Headless'],
      ['FinanzasAR/1.0 (tablero diario)', 'script', 'FinanzasAR/1.0'],
      ['node', 'script', 'node'],
      ['Mozilla/5.0', 'script', 'Mozilla/5.0'],
      ['Mozilla/5.0 (Windows NT; es-AR) WindowsPowerShell/5.1', 'script', 'PowerShell'],
      [null, 'script', ''],
    ]
    for (const [ua, type, name] of cases) {
      assert.deepEqual(classifyClient(ua), { type, name }, String(ua))
    }
  })

  it('keeps only the host of the referring page', () => {
    assert.equal(
      usageSource(new Headers({ referer: 'https://tienda.example/checkout?mail=a@b.c' })),
      'tienda.example',
    )
    assert.equal(usageSource(new Headers({ origin: 'null' })), '')
    assert.equal(usageSource(new Headers()), '')
  })

  it('records a hotlinked logo with its cache status', () => {
    const { points, env } = recorder()
    recordResponseUsage(
      new Request('https://loguitos.app/logos/uala/isotipo.svg', {
        headers: { referer: 'https://tienda.example/', 'user-agent': CHROME },
      }),
      env,
      new Response('', { headers: { 'cf-cache-status': 'HIT' } }),
    )
    assert.deepEqual(row(points[0]), {
      kind: 'logo',
      item: 'uala',
      format: 'isotipo',
      source: 'tienda.example',
      client_type: 'browser',
      client: '',
      via: '',
      status: '200',
      cache: 'HIT',
    })
    assert.deepEqual(points[0]?.indexes, ['logo'])
  })

  it('records the API and downloads, and ignores pages', () => {
    const { points, env } = recorder()
    for (const path of [
      '/api/logos?category=bancos',
      '/api/logo-download?domain=uala.com.ar&format=svg',
      '/logo/uala',
      '/',
    ]) {
      recordResponseUsage(new Request(`https://loguitos.app${path}`), env, new Response(''))
    }
    assert.deepEqual(
      points.map((p) => p.blobs.slice(0, 3)),
      [
        ['api', 'bancos', ''],
        ['download', 'uala.com.ar', 'svg'],
      ],
    )
  })

  it('separates WebMCP from external MCP clients', () => {
    const { points, env } = recorder()
    const url = 'https://loguitos.app/mcp'
    const webmcp = new Request(url, { method: 'POST' })
    // `Request` drops forbidden `sec-*` headers in some runtimes.
    Object.defineProperty(webmcp, 'headers', {
      value: new Headers({ 'sec-fetch-site': 'same-origin' }),
    })
    recordMcpToolCall(webmcp, env, 'search_logos')
    recordMcpToolCall(new Request(url, { method: 'POST' }), env, 'get_logo')
    assert.deepEqual(points.map((p) => [row(p).item, row(p).via]), [
      ['search_logos', 'webmcp'],
      ['get_logo', 'mcp'],
    ])
  })

  it('never fails the response when the dataset is missing or throws', () => {
    const request = new Request('https://loguitos.app/logos/uala.png')
    recordResponseUsage(request, {}, new Response(''))
    recordResponseUsage(
      request,
      {
        USAGE: {
          writeDataPoint: () => {
            throw new Error('down')
          },
        },
      },
      new Response(''),
    )
  })

  it('truncates client-controlled values', () => {
    const point = buildUsageDataPoint(new Headers(), { kind: 'api', item: 'x'.repeat(5000) })
    assert.equal(point.blobs[1]?.length, 100)
  })
})
