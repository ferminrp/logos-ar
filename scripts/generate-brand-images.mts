/**
 * Renders the site's own images from public/icon.svg and the hosted logos:
 * public/apple-icon.png, public/favicon.ico and public/og-image.jpg.
 * Needs network (Onest from Google Fonts) and Playwright's Chromium; set CHROMIUM_PATH
 * to use another build of the browser.
 *
 *   node --experimental-strip-types scripts/generate-brand-images.mts
 *
 * Bump BRAND_IMAGES_VERSION in lib/site-brand.ts after changing them, so browsers
 * and social networks drop the copy they cached.
 */
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { getLogoAssetInfo } from '../lib/logo-assets.ts'

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public')
const ICO_SIZES = [16, 32, 48]
const OG_WIDTH = 1200
const OG_HEIGHT = 630

/** Logos drifting towards the magnet: centre, side and tilt on the 1200×630 canvas. */
const OG_TILES = [
  { slug: 'mercado-pago', x: 896, y: 334, size: 172, tilt: 0 },
  { slug: 'arcor', x: 1078, y: 226, size: 138, tilt: 9 },
  { slug: 'ypf', x: 850, y: 142, size: 124, tilt: -7 },
  { slug: 'banco-galicia', x: 1100, y: 398, size: 112, tilt: 12 },
  { slug: 'carrefour', x: 976, y: 82, size: 108, tilt: -10 },
  { slug: 'telefe', x: 1124, y: 78, size: 104, tilt: 12 },
  { slug: 'tn', x: 722, y: 62, size: 96, tilt: -12 },
  { slug: 'havanna', x: 1096, y: 544, size: 104, tilt: 8 },
]

function renderIcon(svg: string, size: number): Promise<Buffer> {
  return sharp(Buffer.from(svg), { density: Math.max(72, (72 * size * 4) / 512) })
    .resize(size, size)
    .png()
    .toBuffer()
}

/** ICO container holding one PNG per size. */
function buildIco(images: { size: number; png: Buffer }[]): Buffer {
  const header = Buffer.alloc(6 + 16 * images.length)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  let offset = header.length
  images.forEach(({ size, png }, index) => {
    const entry = 6 + 16 * index
    header.writeUInt8(size, entry)
    header.writeUInt8(size, entry + 1)
    header.writeUInt16LE(1, entry + 4)
    header.writeUInt16LE(32, entry + 6)
    header.writeUInt32LE(png.length, entry + 8)
    header.writeUInt32LE(offset, entry + 12)
    offset += png.length
  })
  return Buffer.concat([header, ...images.map(({ png }) => png)])
}

async function buildOgHtml(icon: string): Promise<string> {
  const tiles = await Promise.all(
    OG_TILES.map(async ({ slug, x, y, size, tilt }) => {
      const png = await readFile(path.join(publicDir, `logos/${slug}.png`))
      const zoom = getLogoAssetInfo(slug).zoom ?? 1
      return `<div class="tile" style="left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px;border-radius:${size * 0.3}px;padding:${size * 0.15}px;rotate:${tilt}deg"><img src="data:image/png;base64,${png.toString('base64')}" style="scale:${zoom}"></div>`
    }),
  )
  // The magnet is the icon without its background or its blank tile.
  const magnet = icon.replace(/<rect[^>]*>/g, '').replace('viewBox="0 0 512 512"', 'viewBox="96 96 320 320"')
  return `<!doctype html><html lang="es"><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Onest:wght@400..700&display=block">
<style>
  * { margin: 0; box-sizing: border-box }
  body { position: relative; width: ${OG_WIDTH}px; height: ${OG_HEIGHT}px; overflow: hidden; background: #22d160; color: #0b2a1c; font-family: Onest }
  .copy { position: absolute; left: 64px; top: 56px; bottom: 56px; display: flex; flex-direction: column }
  .name { font-size: 40px; font-weight: 600; letter-spacing: -.035em }
  h1 { margin-top: auto; font-size: 80px; line-height: 1.03; font-weight: 700; letter-spacing: -.045em }
  p { margin-top: 24px; font-size: 29px; line-height: 1.3; font-weight: 500; letter-spacing: -.015em }
  .magnet { position: absolute; left: 638px; top: 248px; width: 344px; height: 344px }
  .magnet svg { display: block; width: 100%; height: 100% }
  .tile { position: absolute; background: #fff; overflow: hidden; box-shadow: 0 14px 30px -10px rgb(11 42 28 / .35) }
  .tile img { display: block; width: 100%; height: 100%; object-fit: contain }
</style>
<div class="magnet">${magnet}</div>${tiles.join('')}
<div class="copy">
  <div class="name">Loguitos</div>
  <h1>Escribí<br>la marca.<br>El logo<br>viene solo.</h1>
  <p>Más de 400 marcas argentinas<br>en PNG y SVG, gratis</p>
</div></html>`
}

async function renderOgImage(icon: string): Promise<Buffer> {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: OG_WIDTH, height: OG_HEIGHT } })
    await page.setContent(await buildOgHtml(icon), { waitUntil: 'networkidle' })
    const hasFont = await page.evaluate(async () => (await document.fonts.load('700 72px Onest')).length > 0)
    if (!hasFont) throw new Error('No cargó la tipografía Onest: revisá el acceso a fonts.googleapis.com')
    return await page.screenshot()
  } finally {
    await browser.close()
  }
}

const icon = await readFile(path.join(publicDir, 'icon.svg'), 'utf8')

// iOS rounds the corners itself and paints transparency black, so this one is a full square.
const squareIcon = icon.replace(' rx="116"', '')
await writeFile(
  path.join(publicDir, 'apple-icon.png'),
  await sharp(await renderIcon(squareIcon, 180)).flatten().png().toBuffer(),
)

const icoImages = await Promise.all(
  ICO_SIZES.map(async (size) => ({ size, png: await renderIcon(icon, size) })),
)
await writeFile(path.join(publicDir, 'favicon.ico'), buildIco(icoImages))

await sharp(await renderOgImage(icon))
  .jpeg({ quality: 88, chromaSubsampling: '4:4:4', mozjpeg: true })
  .toFile(path.join(publicDir, 'og-image.jpg'))
