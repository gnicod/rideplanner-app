import type { Mesh } from '@terrae/engine/model-packs'
import { modelPlugin } from '@terrae/engine/vite'

export function terraeWorlds() {
  return modelPlugin('terrae-worlds', 'world-model-library', (read, emit) => {
    const cliffs = read('ride-cliffs')
    emit('lava', { 'lava-fan': cliffs['lava-fan'] }, { worlds: ['canaries', 'iceland'] })
    delete cliffs['lava-fan']
    for (const [world, names] of Object.entries({
      catalunya: ['cingles'], jura: ['jura-bluff'], outback: ['sandstone-rim', 'red-dome'],
      canaries: ['teide', 'izana', 'roque', 'lava-wall'], scenic: ['falaise'],
    })) {
      const group: Record<string, Mesh> = {}
      for (const name of names) {
        group[name] = cliffs[name]
        delete cliffs[name]
      }
      const scenic = ['catalunya', 'outback', 'scenic'].includes(world)
      emit(world, group, { worlds: scenic ? [world, 'grand-2027'] : [world], scenic })
    }
    if (Object.keys(cliffs).length) throw new Error('Unassigned cliff models: ' + Object.keys(cliffs))
    for (const { group, models, worlds } of landmarkPacks(read)) {
      emit(group, models, { worlds, landmarks: true })
    }
  })
}

// Crossings, festivals and other regions borrow these shapes at both levels of detail.
const regions = [
  { file: 'grand-models', group: 'grand-2027', worlds: ['grand-2027'], reused: [] },
  {
    file: 'classic-models', group: 'classics',
    worlds: ['ardennaise', 'flandrienne'],
    reused: [],
  },
  {
    file: 'ride-landmarks', group: 'frontiers',
    worlds: ['norway', 'iceland', 'tuscany', 'rockies', 'utah', 'asturias', 'china', 'mexico'],
    reused: ['hoodoo', 'lookout', 'pagoda', 'stave-church', 'temple', 'tile-house'],
  },
  {
    file: 'journey-models', group: 'journeys',
    worlds: ['peru', 'bali', 'patagonia', 'newzealand'],
    reused: ['adobe', 'alpine-hut', 'bush-bridge', 'gondola', 'ice-vault', 'meru'],
  },
  {
    file: 'latitude-models', group: 'latitudes',
    worlds: ['lapland', 'jordan', 'egypt', 'sweden', 'scotland'],
    reused: ['croft', 'falu-house', 'glass-igloo', 'lavvu', 'polar-cabin', 'reindeer', 'snow-ghost', 'treasury'],
  },
  {
    file: 'horizon-models', group: 'horizons',
    worlds: ['vietnam', 'nepal', 'greece', 'cape', 'rio'],
    reused: ['border-engine', 'chorten', 'col-sun', 'fiesta', 'karst-pillar', 'rock-gallery'],
  },
]

export function landmarkPacks(read: (file: string) => Record<string, Mesh>) {
  const shared: Record<string, Mesh> = {}
  const packs = regions.map(({ file, group, worlds, reused }) => {
    const models: Record<string, Mesh> = {}
    for (const [name, mesh] of Object.entries(read(file))) {
      const target = reused.includes(name.replace(/-far$/, '')) ? shared : models
      target[name] = mesh
    }
    return { group, models, worlds }
  })
  return [...packs, { group: 'landmarks', models: shared, worlds: ['*'] }]
}
