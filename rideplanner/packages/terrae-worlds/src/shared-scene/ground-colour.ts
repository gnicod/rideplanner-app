import { Color } from 'three'

// Only the finite biome palettes belong here. Parsing CSS and converting
// from sRGB for every vertex costs several milliseconds on a fine tile.
// Treat these as source colours. Blend into a separate scratch colour.
const palette = new Map<string, Color>()
export function groundColour(hex: string): Color {
  let value = palette.get(hex)
  if (!value) {
    value = new Color(hex)
    palette.set(hex, value)
  }
  return value
}
