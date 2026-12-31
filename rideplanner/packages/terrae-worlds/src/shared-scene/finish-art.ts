import { banks, type Stage } from './tour-banks'
import { supporterFlag } from './tour-flags'

// Short names for the printed finish boards. Keep the place names local
// and legible at riding speed, including on the shorter stage variants.
export const finishNames: Record<Stage, string> = {
  'gt-miramare': 'Trieste',
  'gt-koper': 'Koper',
  'gt-canova': 'Possagno',
  'gt-misano': 'Misano',
  'gt-sibillini': 'Sassotetto',
  'gt-lanciano': 'Lanciano',
  'gt-campo': 'Campo di Giove',
  'gt-napoli': 'Napoli',
  'gt-livata': 'Monte Livata',
  'gt-norcia': 'Norcia',
  'gt-mugello': 'Mugello',
  'gt-due-santi': 'Due Santi',
  'gt-reggio': 'Reggio Emilia',
  'gt-bobbio': 'Piani di Bobbio',
  'gt-milano': 'Milano',
  'gt-aprica': 'Aprica',
  'gt-veneto': 'Vo’',
  'gt-campiglio': 'Campiglio',
  'gt-sacile': 'Sacile',
  'gt-zoncolan': 'Zoncolan',
  'gt-colosseo': 'Roma',
  'gt-carlisle': 'Carlisle',
  'gt-mersey': 'Liverpool',
  'gt-cardiff': 'Cardiff',
  'gt-cherbourg': 'Cherbourg',
  'gt-plumelec': 'Plumelec',
  'gt-angers': 'Angers',
  'gt-chambord': 'Chambord',
  'gt-forge': 'Le Creusot',
  'gt-colombier': 'Grand Colombier',
  'gt-sallanches': 'Sallanches',
  'gt-saisies': 'Les Saisies',
  'gt-valence': 'Valence',
  'gt-peyrou': 'Montpellier',
  'gt-mende': 'Mende',
  'gt-albi': 'Albi',
  'gt-capitole': 'Toulouse',
  'gt-pau': 'Pau',
  'gt-portet': 'Col du Portet',
  'gt-laruns': 'Laruns',
  'gt-libourne': 'Libourne',
  'gt-sacre-coeur': 'Paris',
}

// High finishes on the miniature route. The Giro values are the
// endpoint elevations of the reference tracks, rounded to five metres.
// The French passes use their published race elevations.
const finishAltitude: Partial<Record<Stage, number>> = {
  'gt-sibillini': 1445,
  'gt-campo': 1070,
  'gt-livata': 1350,
  'gt-due-santi': 1390,
  'gt-bobbio': 1675,
  'gt-aprica': 1175,
  'gt-campiglio': 1515,
  'gt-zoncolan': 1735,
  'gt-colombier': 1501,
  'gt-saisies': 1650,
  'gt-portet': 2215,
}

export function finishArt(stage: Stage, onAvenue = false, profile?: number[]) {
  return {
    profile,
    altitude: finishAltitude[stage],
    name: onAvenue ? 'CHAMPS-ÉLYSÉES' : finishNames[stage].toUpperCase(),
    giro: banks[stage][1] === 'pink',
    // Clip the flying design to the print area. Some flags have stripes
    // continuing past the canvas edge, which would bleed into other tiles.
    flag(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
      ctx.save()
      ctx.beginPath()
      ctx.rect(x, y, w, h)
      ctx.clip()
      ctx.translate(x, y)
      ctx.scale(1, h / w)
      supporterFlag(ctx, stage, w)
      ctx.restore()
    },
  }
}
