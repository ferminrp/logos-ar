import type { WebMcpTool } from './webmcp-tools.ts'

type Execute = (
  input?: Record<string, unknown>,
  options?: { signal?: AbortSignal },
) => Promise<unknown>

/** Current draft: https://webmachinelearning.github.io/webmcp/ */
type ToolManager = {
  registerTool(tool: {
    name: string
    naturalLanguageProperties: {
      title: string
      description: string
      inputSchema: object
      outputSchema: object
      annotations: { effectHint: string; outputTrustHint: string; audienceHint: string }
    }
    execute: Execute
    signal: AbortSignal
  }): Promise<void>
}

/** What the Chrome and Edge origin trials ship: https://developer.chrome.com/docs/ai/webmcp */
type ModelContext = {
  registerTool(
    tool: {
      name: string
      title: string
      description: string
      inputSchema: object
      annotations: { readOnlyHint: boolean }
      execute: Execute
    },
    options: { signal: AbortSignal },
  ): Promise<void> | void
}

export type WebMcpScope = {
  toolManager?: ToolManager
  document?: { modelContext?: ModelContext }
}

/**
 * The origin trial hides thrown messages: the agent only gets "Tool execution failed", so
 * it can't correct a wrong slug or category. Hand it the reason as the result instead.
 */
function errorAsResult(error: unknown): { error: string } {
  if (!(error instanceof Error) || error.name === 'AbortError') throw error
  return { error: error.message }
}

/**
 * Registers every tool, or none: half a tool set would mislead the agent. Prefers the
 * draft's `window.toolManager` and falls back to the origin trial's `document.modelContext`.
 * Resolves to whether the tools are available.
 */
export async function registerWebMcpTools(
  scope: WebMcpScope,
  tools: WebMcpTool[],
): Promise<boolean> {
  const { toolManager } = scope
  const modelContext = scope.document?.modelContext
  if (!toolManager && !modelContext) return false

  const controller = new AbortController()
  const { signal } = controller
  try {
    await Promise.all(
      tools.map(async ({ name, title, description, inputSchema, outputSchema, readOnly, ...tool }) => {
        const execute: Execute = (input, options) => tool.execute(input ?? {}, options?.signal)
        if (toolManager) {
          await toolManager.registerTool({
            name,
            naturalLanguageProperties: {
              title,
              description,
              inputSchema,
              outputSchema,
              annotations: {
                effectHint: readOnly ? 'none' : 'modifies',
                outputTrustHint: 'trusted',
                audienceHint: 'user',
              },
            },
            execute,
            signal,
          })
        } else {
          await modelContext!.registerTool(
            {
              name,
              title,
              description,
              inputSchema,
              // No outputSchema: failures below come back as `{ error }`, which it would reject.
              annotations: { readOnlyHint: readOnly },
              execute: (input, options) => execute(input, options).catch(errorAsResult),
            },
            { signal },
          )
        }
      }),
    )
    return true
  } catch (error) {
    controller.abort()
    console.warn('[webmcp] No se pudieron registrar las herramientas', error)
    return false
  }
}
