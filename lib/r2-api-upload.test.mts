import assert from 'node:assert/strict'
import test from 'node:test'
import { putR2ObjectViaCloudflareApi } from './r2-api-upload.ts'

test('putR2ObjectViaCloudflareApi sends Global API Key headers', async () => {
  const fetchImpl = async (
    _input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const headers = new Headers(init?.headers)
    assert.equal(headers.get('X-Auth-Email'), 'ops@example.com')
    assert.equal(headers.get('X-Auth-Key'), 'global-key')
    assert.equal(headers.get('Authorization'), null)
    return Response.json({ success: true })
  }

  await putR2ObjectViaCloudflareApi({
    auth: {
      kind: 'api-key',
      accountId: 'acct',
      email: 'ops@example.com',
      apiKey: 'global-key',
    },
    bucket: 'loguitos-assets',
    objectKey: 'loguitos.app/logos/ripio/isotipo.svg',
    body: new Uint8Array([1, 2, 3]),
    contentType: 'image/svg+xml',
    fetchImpl,
  })
})
