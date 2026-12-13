export type CloudflareApiTokenAuth = {
  kind: "api-token"
  accountId: string
  apiToken: string
}

export type CloudflareApiKeyAuth = {
  kind: "api-key"
  accountId: string
  email: string
  apiKey: string
}

export type CloudflareApiAuth = CloudflareApiTokenAuth | CloudflareApiKeyAuth

export type CloudflareApiEnv = {
  CLOUDFLARE_ACCOUNT_ID?: string
  CLOUDFLARE_API_TOKEN?: string
  CLOUDFLARE_API_KEY?: string
  CLOUDFLARE_EMAIL?: string
}

/**
 * Wrangler order: API token, then Global API Key + email.
 * Returns null when account id or a complete auth method is missing.
 */
export function resolveCloudflareApiCredentials(
  env: CloudflareApiEnv = process.env,
): CloudflareApiAuth | null {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim()
  if (!accountId) return null

  const apiToken = env.CLOUDFLARE_API_TOKEN?.trim()
  if (apiToken) {
    return { kind: "api-token", accountId, apiToken }
  }

  const email = env.CLOUDFLARE_EMAIL?.trim()
  const apiKey = env.CLOUDFLARE_API_KEY?.trim()
  if (email && apiKey) {
    return { kind: "api-key", accountId, email, apiKey }
  }

  return null
}

export function cloudflareApiAuthHeaders(
  auth: CloudflareApiAuth,
): Record<string, string> {
  if (auth.kind === "api-token") {
    return { Authorization: `Bearer ${auth.apiToken}` }
  }
  return {
    "X-Auth-Email": auth.email,
    "X-Auth-Key": auth.apiKey,
  }
}
