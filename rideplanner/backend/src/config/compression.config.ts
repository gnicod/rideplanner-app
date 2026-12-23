import compression from 'compression'
import type { Request, Response } from 'express'

/**
 * Response compression (gzip / deflate) for JSON and binary answers over 1 KB: the 3D world's
 * data layers (landcover, crops, extras, buildings, the binary tint) shrink 2-5x for phones.
 * Level 4 keeps it light on the shared, CPU-tight box. Images (the PNG terrain tiles, already
 * deflated) and event streams are left alone
 */
export const COMPRESSION_LEVEL = 4
export const COMPRESSION_THRESHOLD = 1024

export function shouldCompress(req: Request, res: Response): boolean {
  const type = String(res.getHeader('Content-Type') ?? '')
  if (type.startsWith('image/') || type.startsWith('text/event-stream')) return false
  if (type.startsWith('application/octet-stream')) return true
  return compression.filter(req, res)
}

export function responseCompression() {
  return compression({ level: COMPRESSION_LEVEL, threshold: COMPRESSION_THRESHOLD, filter: shouldCompress })
}
