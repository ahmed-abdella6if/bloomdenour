// Cuts transparent logo files out of a flat logo picture on the blush background.
// Usage: node scripts/make-logo-assets.mjs "<path to logo image>"
import sharp from 'sharp'
const src = process.argv[2]
if (!src) throw new Error('Pass the path of the logo image')
const BG = [253, 239, 240]

async function cut(region, out, { tint, width, pad = 0, bg, format = 'webp' } = {}) {
  const { data, info } = await sharp(src).extract(region).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const px = Buffer.alloc(info.width * info.height * 4)
  for (let i = 0, o = 0; i < data.length; i += 3, o += 4) {
    // colour-to-alpha: the least opacity that still reproduces the pixel over the background
    let a = 0
    for (let c = 0; c < 3; c++) a = Math.max(a, (BG[c] - data[i + c]) / BG[c])
    a = a < 0.035 ? 0 : a
    for (let c = 0; c < 3; c++) {
      px[o + c] = tint ? tint[c] : a ? Math.max(0, Math.min(255, Math.round((data[i + c] - BG[c] * (1 - a)) / a))) : 0
    }
    px[o + 3] = Math.round(Math.min(1, tint ? a * 1.12 : a) * 255)
  }
  let img = sharp(px, { raw: { width: info.width, height: info.height, channels: 4 } })
  if (width) img = img.resize({ width, kernel: 'lanczos3' })
  if (pad || bg) {
    const buf = await img.png().toBuffer()
    img = sharp(buf).extend({ top: pad, bottom: pad, left: pad, right: pad, background: bg ?? { r: 0, g: 0, b: 0, alpha: 0 } })
    if (bg) img = sharp(await img.png().toBuffer()).flatten({ background: bg })
  }
  await (format === 'png' ? img.png() : img.webp({ quality: 92, alphaQuality: 100 })).toFile(out)
}

const full = { left: 212, top: 118, width: 488, height: 348 }
const word = { left: 214, top: 350, width: 482, height: 72 }
const mark = { left: 312, top: 120, width: 292, height: 236 }
const light = [253, 226, 229]
await cut(full, 'public/logo.webp', { width: 976 })
await cut(full, 'public/logo-light.webp', { width: 976, tint: light })
await cut(word, 'public/wordmark.webp', { width: 964 })
await cut(mark, 'public/mark.webp', { width: 584 })
const square = await sharp('public/mark.webp').resize(400, 400, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()
const icon = sharp({ create: { width: 512, height: 512, channels: 4, background: '#fdeff0' } }).composite([{ input: square }])
const iconBuf = await icon.png().toBuffer()
await sharp(iconBuf).resize(192).png().toFile('public/icon-192.png')
await sharp(iconBuf).resize(64).png().toFile('public/favicon.png')
await sharp(src).extract({ left: 3, top: 60, width: 879, height: 462 }).resize(1200, 630).jpeg({ quality: 88 }).toFile('public/og.jpg')
