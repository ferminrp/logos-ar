import type { WebMcpHost } from './webmcp-tools.ts'

const SEARCH_INPUT = '.magnet-field input[name="q"]'
const UI_TIMEOUT_MS = 2000

/** Connects the tools to the page they run on. */
export const pageHost: WebMcpHost = {
  async callCatalog(tool, args, signal) {
    const response = await fetch('/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: tool, arguments: args },
      }),
      signal,
    })
    if (!response.ok) throw new Error(`El catálogo no respondió (HTTP ${response.status}).`)
    const body = (await response.json()) as {
      result?: { structuredContent?: unknown }
      error?: { message: string; data?: { known?: string[] } }
    }
    if (body.error) {
      const known = body.error.data?.known
      throw new Error(
        known ? `${body.error.message}. Válidas: ${known.join(', ')}` : body.error.message,
      )
    }
    return body.result?.structuredContent
  },

  async showSearch(query) {
    const url = `/?${new URLSearchParams({ q: query })}`
    const input = document.querySelector<HTMLInputElement>(SEARCH_INPUT)
    if (window.location.pathname !== '/' || !input) {
      // Leave after the tool has answered: the navigation would cut the reply.
      setTimeout(() => window.location.assign(url), 50)
      return
    }
    window.history.pushState(window.history.state, '', url)
    window.dispatchEvent(new Event('loguitos:navigation'))
    window.scrollTo({ top: 0 })
    const deadline = Date.now() + UI_TIMEOUT_MS
    // The box keeps the spaces the person typed; the search ignores them.
    while (input.value.trim() !== query) {
      if (Date.now() > deadline) throw new Error('La página no llegó a mostrar la búsqueda.')
      await new Promise((resolve) => setTimeout(resolve, 30))
    }
  },

  download({ href, format, slug, name }) {
    const link = document.createElement('a')
    link.href = href
    link.download = ''
    // Read by the click listener in BaseLayout, which reports downloads to analytics.
    link.dataset.logoDownload = format
    link.dataset.logoSlug = slug
    link.dataset.logoName = name
    link.hidden = true
    document.body.append(link)
    link.click()
    link.remove()
  },
}
