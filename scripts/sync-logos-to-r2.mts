/**
 * Upload hosted catalog logos from public/logos/ to R2 (loguitos-assets).
 *
 * Keys: loguitos.app/logos/<slug>/logo.png|.svg
 * Skips objects whose MD5 already matches the remote etag (idempotent).
 *
 * Prefers Cloudflare API list (fast): CLOUDFLARE_ACCOUNT_ID plus either
 * CLOUDFLARE_API_TOKEN or CLOUDFLARE_EMAIL + CLOUDFLARE_API_KEY (Global API Key).
 * Otherwise falls back to `wrangler r2 object get --file` per key
 * (works with `wrangler login`, slower).
 */
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile as execFileCb } from 'node:child_process'
import { promisify } from 'node:util'
import { runIdempotentR2Sync } from '../lib/r2-idempotent-sync.ts'
import {
  listR2ObjectEtags,
  remoteMd5ViaWranglerGet,
  resolveCloudflareApiCredentials,
} from '../lib/sync-logos-r2-remote.ts'
import {
  HOSTED_LOGO_CACHE_CONTROL,
  R2_LOGOS_PREFIX,
  r2ObjectKeyForHostedLogo,
  type HostedLogoExtension,
} from '../lib/hosted-logos-path.ts'

const execFile = promisify(execFileCb)

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..')
const LOGOS_DIR = path.join(REPO_ROOT, 'public/logos')
const BUCKET = 'loguitos-assets'

export { md5Hex } from '../lib/sync-r2-digest.ts'

export function parseSyncLogosCliArgs(argv: string[]): { dryRun: boolean } {
  return { dryRun: argv.includes('--dry-run') }
}

export function slugFromPublicLogoFile(fileName: string): string | null {
  const match = /^([a-z0-9-]+)\.(png|svg)$/i.exec(fileName)
  if (!match?.[1] || !match[2]) return null
  return match[1].toLowerCase()
}

export function localExtension(fileName: string): HostedLogoExtension | null {
  if (fileName.endsWith('.png')) return 'png'
  if (fileName.endsWith('.svg')) return 'svg'
  return null
}

export type SyncLogosDeps = {
  loadRemoteEtags: () => Promise<Map<string, string>>
  remoteMd5ForKey: (objectKey: string) => Promise<string | null>
  putObject: (
    objectKey: string,
    filePath: string,
    contentType: string,
  ) => Promise<void>
}

async function loadRemoteEtagsDefault(): Promise<Map<string, string>> {
  const creds = resolveCloudflareApiCredentials()
  if (!creds) {
    console.warn(
      'sync-logos-to-r2: CLOUDFLARE_ACCOUNT_ID plus CLOUDFLARE_API_TOKEN or CLOUDFLARE_EMAIL+CLOUDFLARE_API_KEY not set; using per-object wrangler get (slower).',
    )
    return new Map()
  }

  try {
    const map = await listR2ObjectEtags({
      auth: creds,
      bucket: BUCKET,
      prefix: R2_LOGOS_PREFIX,
    })
    console.log(`sync-logos-to-r2: listed ${map.size} remote object etag(s) via API`)
    return map
  } catch (error) {
    console.warn(
      'sync-logos-to-r2: R2 list API failed; falling back to per-object wrangler get.',
      error,
    )
    return new Map()
  }
}

async function remoteMd5ForKeyDefault(objectKey: string): Promise<string | null> {
  return remoteMd5ViaWranglerGet(objectKey, {
    repoRoot: REPO_ROOT,
    bucket: BUCKET,
  })
}

async function wranglerPutObject(
  objectKey: string,
  filePath: string,
  contentType: string,
): Promise<void> {
  await execFile(
    'pnpm',
    [
      'exec',
      'wrangler',
      'r2',
      'object',
      'put',
      `${BUCKET}/${objectKey}`,
      '--remote',
      '--file',
      filePath,
      '--content-type',
      contentType,
      '--cache-control',
      HOSTED_LOGO_CACHE_CONTROL,
    ],
    { cwd: REPO_ROOT },
  )
}

export const defaultSyncLogosDeps: SyncLogosDeps = {
  loadRemoteEtags: loadRemoteEtagsDefault,
  remoteMd5ForKey: remoteMd5ForKeyDefault,
  putObject: wranglerPutObject,
}

export type SyncLogosResult = {
  uploaded: number
  skipped: number
  errors: number
}

export async function syncLogosToR2WithDeps(
  deps: SyncLogosDeps,
  logosDir = LOGOS_DIR,
  options?: { dryRun?: boolean },
): Promise<SyncLogosResult> {
  const names = await readdir(logosDir)
  const entries = []
  let readErrors = 0

  for (const name of names.sort()) {
    const ext = localExtension(name)
    const slug = slugFromPublicLogoFile(name)
    if (!slug || !ext) continue

    const filePath = path.join(logosDir, name)
    let bytes: Uint8Array
    try {
      bytes = new Uint8Array(await readFile(filePath))
    } catch {
      readErrors += 1
      continue
    }

    entries.push({
      objectKey: r2ObjectKeyForHostedLogo(slug, ext),
      filePath,
      contentType: ext === 'png' ? 'image/png' : 'image/svg+xml',
      bytes,
    })
  }

  const result = await runIdempotentR2Sync(
    {
      loadRemoteEtags: deps.loadRemoteEtags,
      remoteMd5ForKey: deps.remoteMd5ForKey,
      putObject: async (ctx) => {
        await deps.putObject(ctx.objectKey, ctx.filePath, ctx.contentType)
      },
    },
    entries,
    { dryRun: options?.dryRun },
  )

  return {
    uploaded: result.uploaded,
    skipped: result.skipped,
    errors: result.errors + readErrors,
  }
}

export async function syncLogosToR2(
  logosDir = LOGOS_DIR,
  options?: { dryRun?: boolean },
): Promise<SyncLogosResult> {
  return syncLogosToR2WithDeps(defaultSyncLogosDeps, logosDir, options)
}

async function main() {
  const { dryRun } = parseSyncLogosCliArgs(process.argv.slice(2))
  const result = await syncLogosToR2(LOGOS_DIR, { dryRun })
  console.log(
    `sync-logos-to-r2: uploaded=${result.uploaded} skipped=${result.skipped} errors=${result.errors}${dryRun ? ' (dry-run)' : ''}`,
  )
  if (result.errors > 0) {
    process.exitCode = 1
  }
}

const isCli =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))

if (isCli) {
  main().catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
}
