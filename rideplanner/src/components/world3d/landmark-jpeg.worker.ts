import { CAPTURE_MAX_BYTES, CAPTURE_QUALITIES } from '@terrae/engine/capture-canvas'

const scope = self as unknown as {
  onmessage: (event: MessageEvent<ImageBitmap>) => void
  postMessage(photo: Blob | null): void
}

scope.onmessage = async ({ data: image }) => {
  try {
    const canvas = new OffscreenCanvas(image.width, image.height)
    const context = canvas.getContext('2d')
    if (context) {
      context.drawImage(image, 0, 0)
      for (const quality of CAPTURE_QUALITIES) {
        const photo = await canvas.convertToBlob({ type: 'image/jpeg', quality })
        if (photo.size && photo.size <= CAPTURE_MAX_BYTES && photo.type === 'image/jpeg') {
          scope.postMessage(photo)
          return
        }
      }
    }
  } catch {
    // A worker without an encoder can use the main-thread fallback.
  } finally {
    image.close()
  }
  scope.postMessage(null)
}
