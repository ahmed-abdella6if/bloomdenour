/** Shrinks pictures in the browser, so only a small file ever leaves the device. */
const MAX_SIDE = 1800 // sharp on large and high-density screens
const TARGET = 400 * 1024 // aim for this many bytes
const MAX_INPUT = 60 * 1024 * 1024

export type Compressed = { blob: Blob; ext: 'webp' | 'jpg' | 'png'; width: number; height: number }
export const fileSize = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

const encode = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob | null>((r) => c.toBlob(r, type, q))

function draw(src: CanvasImageSource, w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const x = c.getContext('2d')
  if (!x) throw new Error('This device ran out of memory. Try a smaller picture.')
  x.imageSmoothingQuality = 'high'
  x.drawImage(src, 0, 0, w, h)
  return c
}

function hasTransparency(c: HTMLCanvasElement) {
  const small = draw(c, Math.min(200, c.width), Math.min(200, c.height))
  const px = small.getContext('2d')!.getImageData(0, 0, small.width, small.height).data
  for (let i = 3; i < px.length; i += 4) if (px[i] < 250) return true
  return false
}

export async function compressImage(file: File): Promise<Compressed> {
  if (/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name)) throw new Error(`${file.name} is an iPhone HEIC photo. Upload it from the iPhone itself, or save it as JPG first.`)
  if (!/^image\/(png|jpeg|webp|avif)$/.test(file.type)) throw new Error(`${file.name} is not a JPG, PNG or WebP picture.`)
  if (file.size > MAX_INPUT) throw new Error(`${file.name} is larger than 60 MB.`)
  // "from-image" keeps phone photos the right way up
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error(`${file.name} could not be read. It may be damaged.`) })
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
  let canvas = draw(bmp, Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k)))
  bmp.close()

  // Safari cannot write WebP: use JPEG there, or PNG when the picture is see-through, like a logo
  const probe = await encode(draw(canvas, 1, 1), 'image/webp')
  const type = probe?.type === 'image/webp' ? 'image/webp' : hasTransparency(canvas) ? 'image/png' : 'image/jpeg'

  // Lower the quality gently first, and only then the dimensions
  let blob: Blob | null = null
  for (;;) {
    for (const q of type === 'image/png' ? [undefined] : [0.86, 0.8, 0.74, 0.68]) {
      blob = await encode(canvas, type, q)
      if (!blob) throw new Error(`${file.name} could not be converted.`)
      if (blob.size <= TARGET) break
    }
    if (blob!.size <= TARGET || Math.max(canvas.width, canvas.height) <= 1000) break
    canvas = draw(canvas, Math.round(canvas.width * 0.85), Math.round(canvas.height * 0.85))
  }
  return { blob: blob!, ext: type === 'image/webp' ? 'webp' : type === 'image/png' ? 'png' : 'jpg', width: canvas.width, height: canvas.height }
}
