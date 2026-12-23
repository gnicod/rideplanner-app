import { encodeJpeg } from '@terrae/engine/capture-canvas'

// A main-thread toBlob on a GPU-backed canvas blocks while queued draws
// finish. Transfer the small copy before converting it. There are only
// four stamps per world so keep no resident worker between discoveries.
export async function landmarkJpeg(copy: HTMLCanvasElement): Promise<Blob | null> {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined')
    return encodeJpeg(copy)
  let worker: Worker | undefined
  let image: ImageBitmap | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    worker = new Worker(new URL('./landmark-jpeg.worker.ts', import.meta.url), { type: 'module' })
    const encoder = worker
    const reply = new Promise<Blob | null>(resolve => {
      timer = setTimeout(() => resolve(null), 4000)
      encoder.onerror = event => {
        event.preventDefault()
        resolve(null)
      }
      encoder.onmessageerror = () => resolve(null)
      encoder.onmessage = ({ data }: MessageEvent<Blob | null>) => resolve(data)
    })
    image = await createImageBitmap(copy)
    worker.postMessage(image, [image])
    const photo = await reply
    if (photo) return photo
  } catch {
    // Older WebViews can expose the interface without bitmap transfer.
  } finally {
    clearTimeout(timer)
    image?.close()
    worker?.terminate()
  }
  return encodeJpeg(copy)
}
