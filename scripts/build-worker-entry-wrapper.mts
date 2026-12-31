import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as esbuild from 'esbuild'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const serverDir = path.join(repoRoot, 'dist/server')

export const WORKER_WRAPPER_MAIN = 'wrapper.mjs'
export const HOME_DISCOVERY_BUNDLE = 'home-discovery-bundle.mjs'
export const CANONICAL_REDIRECT_BUNDLE = 'canonical-redirect-bundle.mjs'
export const HOSTED_LOGOS_BUNDLE = 'hosted-logos-bundle.mjs'
export const MARKDOWN_NEGOTIATION_BUNDLE = 'markdown-negotiation-bundle.mjs'
export const USAGE_EVENTS_BUNDLE = 'usage-events-bundle.mjs'
export const PERMANENT_REDIRECT_BUNDLE = 'permanent-redirect-bundle.mjs'

export function buildWrapperSource(): string {
  return `import { WorkerEntrypoint } from 'cloudflare:workers';
import astro from './entry.mjs';
import { applyHomeDiscoveryHeaders, resolveWorkerSiteUrl } from './${HOME_DISCOVERY_BUNDLE}';
import { maybeCanonicalRedirect } from './${CANONICAL_REDIRECT_BUNDLE}';
import { maybePermanentSlugRedirect } from './${PERMANENT_REDIRECT_BUNDLE}';
import { maybeServeCachedHostedLogo, serveHostedLogoForCache } from './${HOSTED_LOGOS_BUNDLE}';
import { maybeServeMarkdown } from './${MARKDOWN_NEGOTIATION_BUNDLE}';
import { recordResponseUsage } from './${USAGE_EVENTS_BUNDLE}';

// Workers Cache sits in front of this entrypoint only (see "exports" in wrangler.jsonc).
export class HostedLogos extends WorkerEntrypoint {
  fetch(request) {
    return serveHostedLogoForCache(request, this.env);
  }
}

async function respond(request, env, ctx) {
  const redirect = maybeCanonicalRedirect(request, env);
  if (redirect) return redirect;
  const slugRedirect = maybePermanentSlugRedirect(request);
  if (slugRedirect) return slugRedirect;
  const hostedLogo = await maybeServeCachedHostedLogo(request, env, ctx);
  if (hostedLogo) return hostedLogo;
  const markdown = await maybeServeMarkdown(request, env);
  if (markdown) return markdown;
  const response = await astro.fetch(request, env, ctx);
  const url = new URL(request.url);
  return applyHomeDiscoveryHeaders(response, {
    pathname: url.pathname,
    siteUrl: resolveWorkerSiteUrl(request, env),
  });
}

export default {
  async fetch(request, env, ctx) {
    const response = await respond(request, env, ctx);
    recordResponseUsage(request, env, response);
    return response;
  },
};
`
}

async function bundleWorkerModule(entryRelative: string, outfile: string): Promise<void> {
  const entry = path.join(repoRoot, entryRelative)
  await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    outfile,
    logLevel: 'silent',
  })
}

export async function buildWorkerEntryWrapper(serverRoot = serverDir): Promise<void> {
  await bundleWorkerModule('lib/worker-home-discovery-entry.ts', path.join(serverRoot, HOME_DISCOVERY_BUNDLE))
  await bundleWorkerModule(
    'lib/worker-canonical-redirect.ts',
    path.join(serverRoot, CANONICAL_REDIRECT_BUNDLE),
  )
  await bundleWorkerModule(
    'lib/worker-permanent-redirect.ts',
    path.join(serverRoot, PERMANENT_REDIRECT_BUNDLE),
  )
  await bundleWorkerModule(
    'lib/worker-logos-r2.ts',
    path.join(serverRoot, HOSTED_LOGOS_BUNDLE),
  )
  await bundleWorkerModule(
    'lib/markdown-negotiation.ts',
    path.join(serverRoot, MARKDOWN_NEGOTIATION_BUNDLE),
  )
  await bundleWorkerModule('lib/usage-events.ts', path.join(serverRoot, USAGE_EVENTS_BUNDLE))

  await writeFile(path.join(serverRoot, WORKER_WRAPPER_MAIN), buildWrapperSource(), 'utf8')

  const wranglerPath = path.join(serverRoot, 'wrangler.json')
  const wrangler = JSON.parse(await readFile(wranglerPath, 'utf8')) as {
    main?: string
  }
  wrangler.main = WORKER_WRAPPER_MAIN
  await writeFile(wranglerPath, `${JSON.stringify(wrangler, null, 2)}\n`, 'utf8')
}

async function main() {
  await buildWorkerEntryWrapper()
  console.log(`Wrote ${path.join(serverDir, WORKER_WRAPPER_MAIN)}`)
}

const isCli =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))

if (isCli) {
  main().catch((error) => {
    console.error('Failed to build worker entry wrapper:', error)
    process.exitCode = 1
  })
}
