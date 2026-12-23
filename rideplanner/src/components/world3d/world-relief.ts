import { type CompiledWorld, districtWaterAt } from '../../../packages/terrae-worlds'

// Use the actual hillside and road cuts, including the raised lake at Batur.
// Each row is interruptible so opening the map needn't stop the ride.
export function* reliefPixels(world: CompiledWorld) {
  const { bounds: { x0, x1, z0, z1 }, palette, waterLevel = 0 } = world.def
  const width = 300
  const step = (x1-x0)/width
  const height = Math.round((z1-z0)/step)
  const stride = width + 2
  const elevations = new Float32Array(stride * (height+2))
  const pixels = new Uint8ClampedArray(width * height * 4)
  const colours = palette.map(c => [1,3,5].map(i => parseInt(c.slice(i,i+2),16)))
  const ceiling = world.def.id === 'bali' ? 1200 : world.def.id === 'lapland' ? 890
    : world.def.id === 'egypt' || world.def.id === 'sweden' ? 520 : 1550
  for (let j=-1; j<=height; j++) {
    for (let i=-1; i<=width; i++)
      elevations[(j+1)*stride+i+1] = world.heightAt(x0+(i+.5)*step,z0+(j+.5)*step)
    yield
  }
  // At this scale the small folds in the rock alias into stripes. Smooth
  // the cartographic surface only. Keep the shoreline on the original bed.
  const relief = elevations.slice()
  const scratch = new Float32Array(relief.length)
  for (const radius of [4, 3]) {
    const n = radius * 2 + 1
    for (let j=0; j<height+2; j++) {
      const row = j*stride
      for (let i=0; i<stride; i++) {
        let sum = 0
        for (let k=-radius; k<=radius; k++) sum += relief[row+Math.max(0,Math.min(stride-1,i+k))]
        scratch[row+i] = sum/n
      }
      yield
    }
    for (let j=0; j<height+2; j++) {
      for (let i=0; i<stride; i++) {
        let sum = 0
        for (let k=-radius; k<=radius; k++) sum += scratch[Math.max(0,Math.min(height+1,j+k))*stride+i]
        relief[j*stride+i] = sum/n
      }
      yield
    }
  }
  for (let j=0; j<height; j++) {
    for (let i=0; i<width; i++) {
      const k = (j+1)*stride+i+1
      const h = relief[k]
      const water = districtWaterAt(world.def,x0+(i+.5)*step,z0+(j+.5)*step)
      const pixel = 4*(j*width+i)
      pixels[pixel+3] = 255
      if (elevations[k] <= water) {
        const shallow = Math.max(0,1-(water-elevations[k])/45)
        pixels[pixel] = 27 + shallow*45
        pixels[pixel+1] = 115 + shallow*82
        pixels[pixel+2] = 139 + shallow*51
        continue
      }
      const dx = (relief[k+1]-relief[k-1]) / (2*step)
      const dz = (relief[k+stride]-relief[k-stride]) / (2*step)
      // Northwest light, with less contrast than the roads and labels.
      const light = (.52*dx + .57*dz + .64) / Math.hypot(dx,dz,1)
      const widthM = Math.max(2, Math.hypot(dx,dz)*step*.86)
      const contour = Math.max(0, 1-Math.abs(h-125*Math.round(h/125))/widthM)
      const shade = .7 + .49*light - .14*contour
      const tone = Math.min(1,Math.max(0,(h-waterLevel)/ceiling)) * (colours.length-1)
      const lo = Math.min(Math.floor(tone),colours.length-2)
      const f = tone-lo
      for (let a=0; a<3; a++) {
        const ink = colours[lo][a]*(1-f)+colours[lo+1][a]*f
        pixels[pixel+a] = ink*shade + 9
      }
    }
    yield
  }
  return { width, height, pixels }
}
