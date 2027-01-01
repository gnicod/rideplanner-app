import { boardGrain } from './timber'
import * as THREE from 'three'
import { expandRideModel } from '@terrae/engine/scene-kit'
import type { LandscapeStyle } from './landscape-style'
import type { OpenWorldShape as Shape } from './open-world-landscape'
import models from './landscape-models.json'

type Study = keyof typeof models

// Deliberately opt in only the built structures. Natural props continue to
// use their original geometry, seasonal colours, placement and transitions.
function study(k: Shape, s: LandscapeStyle): Study | undefined {
  switch (k) {
    case 'culvert':
      return s.span
    case 'stonewall':
    case 'fell-wall':
    case 'stone-bank':
    case 'parapet':
    case 'coast-parapet':
      return s.wall
    case 'rail':
      return s.rail
    case 'field-gate':
      return 'pastureGate'
  }
}

function colours(s: LandscapeStyle, key: Study) {
  const [shade, green, shadow, stone] = s.colours
  const mix = (a: string, b: string, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()
  const timber = ['lattice', 'lashed', 'cedarRail', 'chestnut', 'pastureGate', 'bambooRail'].includes(key)
  const base = timber ? '#' + s.bark : shadow
  const sun = timber ? '#e5ad68' : stone
  return new Map([
    ['77523b', s.bark],
    ['ffbd66', s.trim],
    ['83a13d', mix(green, '#74ac3b', 0.48)],
    ['254d39', mix(shade, '#12372f', 0.65)],
    ['665667', mix(base, '#393146', 0.4)],
    ['9c8976', mix(base, sun, 0.29)],
    ['ead5aa', mix(sun, '#fff0cc', 0.26)],
  ])
}

function range(parent: THREE.BufferGeometry, faces: number) {
  const view = new THREE.BufferGeometry()
  for (const [k, attr] of Object.entries(parent.attributes)) view.setAttribute(k, attr)
  view.setDrawRange(0, faces * 3)
  view.boundingSphere = parent.boundingSphere
  view.boundingBox = parent.boundingBox
  return view
}

export function regionalGeometry(key: Study, s: LandscapeStyle) {
  const data = models[key]
  const inks = colours(s, key)
  return expandRideModel(key, { p: data.p, f: data.f, c: data.c.map((ink) => inks.get(ink) ?? ink) })
}

export function regionalModel(k: Shape, s: LandscapeStyle, source?: THREE.BufferGeometry) {
  const key = study(k, s)
  if (!key) return
  const full = regionalGeometry(key, s)
  if (k === 'rail' || k === 'field-gate') boardGrain(full, models[key])
  // Preserve the original footprint and endpoint heights across grades.
  // New headwalls are already in metres.
  if (source) {
    source.computeBoundingBox()
    full.computeBoundingBox()
    const a = source.boundingBox!,
      b = full.boundingBox!
    const scale = a.getSize(new THREE.Vector3()).divide(b.getSize(new THREE.Vector3()))
    full.scale(scale.x, scale.y, scale.z)
    // BufferGeometry.scale updates its bounding box in place.
    full.translate(a.min.x - b.min.x, a.min.y - b.min.y, a.min.z - b.min.z)
  }
  full.computeBoundingSphere()
  const [coarse, middle] = models[key].levels
  const mid = range(full, middle)
  const far = range(full, coarse)
  const close = k === 'stone-bank' ? 32 : 46
  return {
    full,
    mid,
    far,
    close,
    at: (distance: number) => (distance < close ? full : distance < 112 ? mid : far),
    dispose() {
      mid.dispose()
      far.dispose()
    },
  }
}
