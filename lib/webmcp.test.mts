import assert from 'node:assert/strict'
import test from 'node:test'
import { callTool } from './mcp/tools.ts'
import { registerWebMcpTools, type WebMcpScope } from './webmcp-register.ts'
import { createWebMcpTools, type LogoFile } from './webmcp-tools.ts'

const SITE = 'https://loguitos.app'

/** Host backed by the real MCP executors, so a change in their payload fails here. */
function setup() {
  const downloads: LogoFile[] = []
  const searches: string[] = []
  const tools = createWebMcpTools({
    async callCatalog(name, args) {
      const result = callTool(name, JSON.parse(JSON.stringify(args)), { siteUrl: SITE })
      if (!result.ok) throw new Error(result.message)
      return result.payload
    },
    async showSearch(query) {
      searches.push(query)
    },
    download: (file) => downloads.push(file),
  })
  const run = (name: string, input: Record<string, unknown> = {}) =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    tools.find((tool) => tool.name === name)!.execute(input) as Promise<any>
  return { tools, run, downloads, searches }
}

test('names, descriptions and outputs stay inside the recommended budgets', async () => {
  const { tools, run } = setup()
  for (const tool of tools) {
    assert.match(tool.name, /^[a-z_]{1,30}$/)
    assert.ok(tool.description.length <= 500, tool.name)
  }
  for (const output of [
    await run('search_logos', { category: 'bancos' }),
    await run('list_categories'),
    await run('get_logo', { logo: 'banco-galicia' }),
  ]) {
    assert.ok(JSON.stringify(output).length <= 1500, JSON.stringify(output))
  }
})

test('search_logos returns compact rows and caps the limit', async () => {
  const { run } = setup()
  const found = await run('search_logos', { query: 'galicia' })
  assert.deepEqual(found.logos[0], {
    name: 'Banco Galicia',
    slug: 'banco-galicia',
    domain: 'www.galicia.ar',
    category: 'bancos',
  })
  const many = await run('search_logos', { limit: 5000 })
  assert.equal(many.logos.length, 25)
  assert.equal(many.hasMore, true)
  await assert.rejects(run('search_logos', { category: 'nope' }), /Unknown category/)
})

test('get_logo only offers svgUrl when it is a real vector', async () => {
  const { run } = setup()
  const galicia = await run('get_logo', { logo: 'Banco Galicia' })
  assert.equal(galicia.slug, 'banco-galicia')
  assert.equal(galicia.svgUrl, null)
  assert.ok(galicia.isotipoSvgUrl)
  assert.match((await run('get_logo', { logo: 'AR' })).svgUrl, /AR\.svg$/)
  await assert.rejects(run('get_logo', { logo: 'zzzqq' }), /search_logos/)
  await assert.rejects(run('get_logo', {}), /Falta "logo"/)
})

test('download_logo picks the file the site would offer', async () => {
  const { run, downloads } = setup()
  assert.equal((await run('download_logo', { logo: 'banco-galicia' })).format, 'png')
  assert.equal((await run('download_logo', { logo: 'banco-galicia', format: 'svg' })).format, 'isotipo')
  assert.equal(
    downloads[0]!.href,
    '/api/logo-download?domain=www.galicia.ar&format=png&size=256',
  )
  await assert.rejects(run('download_logo', { logo: 'AR' }), /banderas/)
  await assert.rejects(run('download_logo', { logo: 'ypf', format: 'gif' }), /png o svg/)
  assert.equal(downloads.length, 2)
})

test('show_search_results asks the page to search', async () => {
  const { run, searches } = setup()
  assert.deepEqual(await run('show_search_results', { query: ' ypf ' }), { showing: 'ypf' })
  assert.deepEqual(searches, ['ypf'])
})

test('registers through window.toolManager when the browser has the current draft', async () => {
  const { tools } = setup()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const registered: any[] = []
  const scope = {
    toolManager: { registerTool: async (tool: unknown) => void registered.push(tool) },
    document: { modelContext: { registerTool: () => assert.fail('old API used') } },
  } as unknown as WebMcpScope
  assert.equal(await registerWebMcpTools(scope, tools), true)
  assert.equal(registered.length, tools.length)
  const effects = Object.fromEntries(
    registered.map((tool) => [tool.name, tool.naturalLanguageProperties.annotations.effectHint]),
  )
  assert.equal(effects.search_logos, 'none')
  assert.equal(effects.download_logo, 'modifies')
})

test('the origin trial API gets the reason of a failure as the result', async () => {
  const { tools } = setup()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const registered: any[] = []
  const scope = {
    document: { modelContext: { registerTool: (tool: unknown) => void registered.push(tool) } },
  } as unknown as WebMcpScope
  assert.equal(await registerWebMcpTools(scope, tools), true)
  const getLogo = registered.find((tool) => tool.name === 'get_logo')
  assert.match((await getLogo.execute({ logo: 'zzzqq' })).error, /No hay un logo/)
})

test('leaves no tool behind when one fails, and does nothing without WebMCP', async () => {
  const { tools } = setup()
  assert.equal(await registerWebMcpTools({ document: {} }, tools), false)

  const signals: AbortSignal[] = []
  const scope = {
    document: {
      modelContext: {
        async registerTool(tool: { name: string }, options: { signal: AbortSignal }) {
          signals.push(options.signal)
          if (tool.name === 'get_logo') throw new Error('rejected')
        },
      },
    },
  } as unknown as WebMcpScope
  const warn = console.warn
  console.warn = () => {}
  try {
    assert.equal(await registerWebMcpTools(scope, tools), false)
  } finally {
    console.warn = warn
  }
  assert.ok(signals.every((signal) => signal.aborted))
})
