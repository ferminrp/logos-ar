import { createWebMcpTools, type WebMcpHost } from './webmcp-tools.ts'

export const WEBMCP_DOCS_INTRO =
  'Además del servidor MCP, cada página de Loguitos registra herramientas con WebMCP, la API del navegador para agentes. Un agente que ya está en la pestaña puede usarlas sin configurar nada. WebMCP es experimental: funciona en navegadores basados en Chromium que la tengan activada.'

/** The docs only read names and descriptions, so the host is never called. */
export const WEBMCP_TOOL_SUMMARIES = createWebMcpTools({} as WebMcpHost).map(
  ({ name, description }) => ({ name, description }),
)

export function formatWebMcpToolListMarkdown(): string {
  return WEBMCP_TOOL_SUMMARIES.map((tool) => `- **${tool.name}**: ${tool.description}`).join('\n')
}
