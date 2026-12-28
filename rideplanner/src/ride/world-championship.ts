import type { Championship } from '../lib/race/championships'
import type { CalendarTemplate } from '../lib/race/world-calendar'

const words = {
  en: {
    frequency: 'Schedule',
    byRaces: 'After a number of races',
    byDays: 'Every X days',
    monthly: 'Once a month',
    races: 'Races',
    days: 'Days',
    raceHint: 'Set 0 to enter immediately. A stage race counts once. The default is 8 races.',
    daysHint: 'The first edition opens immediately. The next opens at local midnight the selected number of days after the road race.',
    monthHint: 'The first edition opens immediately. The next opens on the first day of the month after the road race.',
    failed: 'Could not save this schedule.',
    view: 'View races',
    opens: 'Opens',
    rainbow: 'Rainbow paint',
    title: 'World Championships', road: 'Road race', itt: 'Individual time trial', enter: 'Enter', resume: 'Resume', country: 'National team', win: 'World champion', left: 'Races until qualifying', open: 'No champion yet', field: '40 riders · National teams · Double UCR points' },
  fr: {
    frequency: 'Fréquence',
    byRaces: 'Après plusieurs courses',
    byDays: 'Tous les X jours',
    monthly: 'Une fois par mois',
    races: 'Courses',
    days: 'Jours',
    raceHint: 'Choisissez 0 pour participer immédiatement. Une course par étapes compte une fois. La valeur par défaut est 8.',
    daysHint: 'La première édition est accessible immédiatement. La suivante ouvre à minuit, après le nombre de jours choisi depuis la course en ligne.',
    monthHint: 'La première édition est accessible immédiatement. La suivante ouvre le premier jour du mois suivant la course en ligne.',
    failed: 'Impossible d’enregistrer la fréquence.',
    view: 'Voir les courses',
    opens: 'Ouverture',
    rainbow: 'Peinture arc-en-ciel',
    title: 'Championnats du monde', road: 'Course en ligne', itt: 'Contre-la-montre', enter: 'Participer', resume: 'Reprendre', country: 'Équipe nationale', win: 'Champion du monde', left: 'Courses avant qualification', open: 'Titre vacant', field: '40 coureurs · Équipes nationales · Points UCR doublés' },
  es: {
    frequency: 'Frecuencia',
    byRaces: 'Tras varias carreras',
    byDays: 'Cada X días',
    monthly: 'Una vez al mes',
    races: 'Carreras',
    days: 'Días',
    raceHint: 'Elige 0 para entrar ya. Una vuelta cuenta como una carrera. El valor inicial es 8.',
    daysHint: 'La primera edición se abre ya. La siguiente se abre a medianoche, según los días elegidos desde la prueba en ruta.',
    monthHint: 'La primera edición se abre ya. La siguiente se abre el primer día del mes posterior a la prueba en ruta.',
    failed: 'No se pudo guardar la frecuencia.',
    view: 'Ver carreras',
    opens: 'Apertura',
    rainbow: 'Pintura arcoíris',
    title: 'Campeonatos del mundo', road: 'Ruta', itt: 'Contrarreloj individual', enter: 'Participar', resume: 'Continuar', country: 'Selección nacional', win: 'Campeón del mundo', left: 'Carreras para clasificarse', open: 'Título vacante', field: '40 ciclistas · Selecciones nacionales · Puntos UCR dobles' },
}

export function worldWords(lang: string) {
  return lang.startsWith('fr') ? words.fr : lang.startsWith('es') ? words.es : words.en
}

const courses = {
  road: ['tour-tossa', 'tour-maresme', 'tour-faucille', 'tour-herisson'],
  itt: ['tour-chalain', 'tour-garraf', 'tour-clairvaux'],
}

export function worldEvent({ edition, discipline }: Pick<Championship,'edition'|'discipline'>, lang: string): CalendarTemplate {
  const w = worldWords(lang)
  return { slug: `worlds-${edition}-${discipline}`, name: `${w.title} ${edition} · ${w[discipline]}`,
    terrain: discipline === 'itt' ? 'tt' : 'hilly', kind: 'one-day' }
}

export function parseWorldEvent(slug: string | undefined) {
  const m = slug?.match(/^worlds-([1-9]\d{0,6})-(itt|road)$/)
  if (!m) return
  const discipline = m[2] as Championship['discipline']
  const edition = Number(m[1])
  const routes = courses[discipline]
  return { edition, discipline, route: routes[(edition - 1) % routes.length] }
}
