import assert from "node:assert/strict"
import test from "node:test"
import {
  cloudflareApiAuthHeaders,
  resolveCloudflareApiCredentials,
} from "./cloudflare-api-auth.ts"

test("resolveCloudflareApiCredentials prefers API token over Global API Key", () => {
  const auth = resolveCloudflareApiCredentials({
    CLOUDFLARE_ACCOUNT_ID: "acct",
    CLOUDFLARE_API_TOKEN: "tok",
    CLOUDFLARE_EMAIL: "ops@example.com",
    CLOUDFLARE_API_KEY: "global-key",
  })
  assert.deepEqual(auth, {
    kind: "api-token",
    accountId: "acct",
    apiToken: "tok",
  })
})

test("resolveCloudflareApiCredentials accepts Global API Key + email", () => {
  const auth = resolveCloudflareApiCredentials({
    CLOUDFLARE_ACCOUNT_ID: "acct",
    CLOUDFLARE_EMAIL: "ops@example.com",
    CLOUDFLARE_API_KEY: "global-key",
  })
  assert.deepEqual(auth, {
    kind: "api-key",
    accountId: "acct",
    email: "ops@example.com",
    apiKey: "global-key",
  })
})

test("resolveCloudflareApiCredentials returns null when a method is incomplete", () => {
  assert.equal(
    resolveCloudflareApiCredentials({
      CLOUDFLARE_ACCOUNT_ID: "acct",
      CLOUDFLARE_EMAIL: "ops@example.com",
    }),
    null,
  )
  assert.equal(
    resolveCloudflareApiCredentials({
      CLOUDFLARE_API_TOKEN: "tok",
    }),
    null,
  )
  assert.equal(resolveCloudflareApiCredentials({}), null)
})

test("cloudflareApiAuthHeaders maps token and Global API Key", () => {
  assert.deepEqual(
    cloudflareApiAuthHeaders({
      kind: "api-token",
      accountId: "acct",
      apiToken: "tok",
    }),
    { Authorization: "Bearer tok" },
  )
  assert.deepEqual(
    cloudflareApiAuthHeaders({
      kind: "api-key",
      accountId: "acct",
      email: "ops@example.com",
      apiKey: "global-key",
    }),
    {
      "X-Auth-Email": "ops@example.com",
      "X-Auth-Key": "global-key",
    },
  )
})
