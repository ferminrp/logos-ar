/**
 * WebMCP: tools a page exposes to the browser's own agent. Runs on every page, so it
 * must not import the catalog: data comes from the site's MCP endpoint (`/mcp`).
 */

export const WEBMCP_SEARCH_DEFAULT_LIMIT = 10
export const WEBMCP_SEARCH_MAX_LIMIT = 25

export type JsonSchema = Record<string, unknown>

export type WebMcpTool = {
  name: string
  title: string
  description: string
  inputSchema: JsonSchema
  outputSchema: JsonSchema
  /** False when the tool changes the page or saves a file. */
  readOnly: boolean
  execute: (input: Record<string, unknown>, signal?: AbortSignal) => Promise<unknown>
}

/** What the tools need from the page; tests swap it. */
export type WebMcpHost = {
  callCatalog: (
    tool: 'search_logos' | 'get_logo' | 'list_categories',
    args: Record<string, unknown>,
    signal?: AbortSignal,
  ) => Promise<unknown>
  showSearch: (query: string) => Promise<void>
  download: (file: LogoFile) => void
}

export type LogoFile = {
  href: string
  format: 'png' | 'svg' | 'isotipo'
  slug: string
  name: string
}

type CatalogLogo = {
  found?: boolean
  name: string
  slug: string | null
  domain?: string
  categoryId: string
  pageUrl: string | null
  pngUrl: string | null
  svgUrl: string
  svgIsVector?: boolean
  isotipoSvgUrl?: string
}

const string = (description?: string): JsonSchema => ({
  type: 'string',
  ...(description ? { description } : {}),
})
const NULLABLE_STRING: JsonSchema = { type: ['string', 'null'] }

const LOGO_PARAM = string('Slug, nombre o dominio de la marca. Ej: "banco-galicia", "Ualá", "ypf.com".')

function requiredText(input: Record<string, unknown>, key: string): string {
  const value = input[key]
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`Falta "${key}": tiene que ser un texto no vacío.`)
  }
  return value.trim()
}

export function createWebMcpTools(host: WebMcpHost): WebMcpTool[] {
  async function findLogo(input: Record<string, unknown>, signal?: AbortSignal) {
    const logo = requiredText(input, 'logo')
    const found = (await host.callCatalog('get_logo', { slug: logo }, signal)) as CatalogLogo
    if (found.found === false) {
      throw new Error(`No hay un logo para "${logo}". Buscá el slug con search_logos.`)
    }
    return found
  }

  return [
    {
      name: 'search_logos',
      title: 'Buscar logos',
      description:
        'Busca logos de marcas argentinas y banderas por nombre o dominio, o lista una categoría. Sirve para encontrar el slug que usan get_logo y download_logo.',
      inputSchema: {
        type: 'object',
        properties: {
          query: string('Nombre, slug o dominio de la marca. No distingue mayúsculas.'),
          category: string('ID de categoría de list_categories. Ej: bancos, fintechs, banderas.'),
          limit: {
            type: 'integer',
            minimum: 1,
            maximum: WEBMCP_SEARCH_MAX_LIMIT,
            description: `Máximo de resultados. Por defecto ${WEBMCP_SEARCH_DEFAULT_LIMIT}.`,
          },
          offset: {
            type: 'integer',
            minimum: 0,
            description: 'Desde qué resultado seguir cuando hasMore es true.',
          },
        },
      },
      outputSchema: {
        type: 'object',
        required: ['total', 'hasMore', 'logos'],
        properties: {
          total: { type: 'integer' },
          hasMore: { type: 'boolean' },
          logos: {
            type: 'array',
            items: {
              type: 'object',
              required: ['name', 'slug', 'category'],
              properties: {
                name: string(),
                slug: NULLABLE_STRING,
                domain: string(),
                category: string(),
              },
            },
          },
        },
      },
      readOnly: true,
      async execute(input, signal) {
        const limit = input.limit ?? WEBMCP_SEARCH_DEFAULT_LIMIT
        const result = (await host.callCatalog(
          'search_logos',
          {
            query: input.query,
            category: input.category,
            offset: input.offset,
            limit: typeof limit === 'number' ? Math.min(limit, WEBMCP_SEARCH_MAX_LIMIT) : limit,
          },
          signal,
        )) as { total: number; hasMore: boolean; items: CatalogLogo[] }
        return {
          total: result.total,
          hasMore: result.hasMore,
          logos: result.items.map(({ name, slug, domain, categoryId }) => ({
            name,
            slug,
            ...(domain ? { domain } : {}),
            category: categoryId,
          })),
        }
      },
    },
    {
      name: 'get_logo',
      title: 'Ver un logo',
      description:
        'Devuelve las URLs de un logo: ficha, PNG, SVG e isotipo. Sirve para usar el logo en un sitio, un documento o código.',
      inputSchema: { type: 'object', required: ['logo'], properties: { logo: LOGO_PARAM } },
      outputSchema: {
        type: 'object',
        required: ['name', 'slug', 'category', 'pageUrl', 'pngUrl', 'svgUrl'],
        properties: {
          name: string(),
          slug: string(),
          domain: string(),
          category: string(),
          pageUrl: string(),
          pngUrl: NULLABLE_STRING,
          svgUrl: {
            type: ['string', 'null'],
            description: 'Logo vectorial. null si el catálogo solo tiene el PNG.',
          },
          isotipoSvgUrl: string('Símbolo de la marca en SVG, si existe.'),
        },
      },
      readOnly: true,
      async execute(input, signal) {
        const logo = await findLogo(input, signal)
        return {
          name: logo.name,
          slug: logo.slug,
          ...(logo.domain ? { domain: logo.domain } : {}),
          category: logo.categoryId,
          pageUrl: logo.pageUrl,
          pngUrl: logo.pngUrl,
          // The endpoint wraps the PNG in an SVG when there is no vector; say so instead.
          svgUrl: logo.svgIsVector === false ? null : logo.svgUrl,
          ...(logo.isotipoSvgUrl ? { isotipoSvgUrl: logo.isotipoSvgUrl } : {}),
        }
      },
    },
    {
      name: 'list_categories',
      title: 'Listar categorías',
      description:
        'Lista las categorías del catálogo con su ID y cantidad de logos. El ID sirve para filtrar search_logos.',
      inputSchema: { type: 'object', properties: {} },
      outputSchema: {
        type: 'object',
        required: ['categories'],
        properties: {
          categories: {
            type: 'array',
            items: {
              type: 'object',
              required: ['id', 'name', 'count'],
              properties: { id: string(), name: string(), count: { type: 'integer' } },
            },
          },
        },
      },
      readOnly: true,
      async execute(_input, signal) {
        const result = (await host.callCatalog('list_categories', {}, signal)) as {
          categories: { id: string; name: string; entityCount: number }[]
        }
        return {
          categories: result.categories.map(({ id, name, entityCount }) => ({
            id,
            name,
            count: entityCount,
          })),
        }
      },
    },
    {
      name: 'show_search_results',
      title: 'Mostrar resultados en la página',
      description:
        'Muestra en pantalla los logos que coinciden con una búsqueda, para que la persona los vea y elija. Abre la home si está en otra página.',
      inputSchema: {
        type: 'object',
        required: ['query'],
        properties: { query: string('Nombre o dominio a buscar.') },
      },
      outputSchema: {
        type: 'object',
        required: ['showing'],
        properties: { showing: string() },
      },
      readOnly: false,
      async execute(input, signal) {
        const query = requiredText(input, 'query')
        signal?.throwIfAborted()
        await host.showSearch(query)
        return { showing: query }
      },
    },
    {
      name: 'download_logo',
      title: 'Descargar un logo',
      description:
        'Descarga el archivo de un logo a la computadora de la persona, en PNG o SVG. Para obtener solo la URL sirve get_logo.',
      inputSchema: {
        type: 'object',
        required: ['logo'],
        properties: {
          logo: LOGO_PARAM,
          format: { type: 'string', enum: ['png', 'svg'], description: 'Por defecto png.' },
        },
      },
      outputSchema: {
        type: 'object',
        required: ['started', 'name', 'format'],
        properties: {
          started: { type: 'boolean' },
          name: string(),
          format: { type: 'string', enum: ['png', 'svg', 'isotipo'] },
        },
      },
      readOnly: false,
      async execute(input, signal) {
        const wanted = input.format ?? 'png'
        if (wanted !== 'png' && wanted !== 'svg') {
          throw new Error('"format" tiene que ser png o svg.')
        }
        const logo = await findLogo(input, signal)
        if (!logo.domain || !logo.slug) {
          throw new Error(`Las banderas no se descargan desde acá. Archivo: ${logo.svgUrl}`)
        }
        // Same choice the site offers: the full logo if it is a vector, else the symbol.
        const format =
          wanted === 'png' ? 'png' : logo.svgIsVector ? 'svg' : logo.isotipoSvgUrl ? 'isotipo' : null
        if (!format) throw new Error(`${logo.name} solo está disponible en PNG.`)

        signal?.throwIfAborted()
        const params = new URLSearchParams({ domain: logo.domain, format, size: '256' })
        host.download({
          href: `/api/logo-download?${params}`,
          format,
          slug: logo.slug,
          name: logo.name,
        })
        return { started: true, name: logo.name, format }
      },
    },
  ]
}
