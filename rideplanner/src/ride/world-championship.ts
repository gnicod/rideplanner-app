import { isNation } from '../lib/race/nationality'
import { NATIONALITIES, type NationalityCode } from '../lib/race/season-roster'
import type { Championship } from '../lib/race/championships'
import type { CalendarTemplate } from '../lib/race/world-calendar'

const words = {
  en: {
    national: 'National Championships',
    champion: 'National champion',
    profile: 'Rider profile',
    nationality: 'Nationality',
    nationHint: 'Your country for Nationals and Worlds. An edition already underway keeps its original country.',
    paint: 'National colours',
    champions: 'Champions by country',
    domestic: 'Riders from your country · Club teams',
    nationalHint: 'Set 0 to enter immediately. Each completed stage counts. The default is 10 races.',
    simulated: 'Other countries are simulated using rider ratings and form.',

    frequency: 'Schedule',
    byRaces: 'After a number of races',
    byDays: 'Every X days',
    monthly: 'Once a month',
    races: 'Races',
    days: 'Days',
    raceHint: 'Set 0 to enter immediately. Each completed stage counts as one race. The default is 8 races.',
    daysHint: 'The first edition opens immediately. The next opens at local midnight the selected number of days after the road race.',
    monthHint: 'The first edition opens immediately. The next opens on the first day of the month after the road race.',
    failed: 'Could not save this schedule.',
    view: 'View races',
    opens: 'Opens',
    rainbow: 'Rainbow paint',
    title: 'World Championships', road: 'Road race', itt: 'Individual time trial', enter: 'Enter', resume: 'Resume', country: 'National team', win: 'World champion', left: 'Races until qualifying', open: 'No champion yet', field: '40 riders · National teams · Double UCR points' },
  fr: {
    national: 'Championnats nationaux',
    champion: 'Champion national',
    profile: 'Profil du cycliste',
    nationality: 'Nationalité',
    nationHint: 'Ton pays pour les championnats nationaux et les Mondiaux. Une édition déjà commencée conserve son pays de départ.',
    paint: 'Couleurs nationales',
    champions: 'Champions par pays',
    domestic: 'Coureurs de ton pays · Équipes de club',
    nationalHint: 'Choisis 0 pour participer immédiatement. Chaque étape terminée compte. Par défaut, 10 courses.',
    simulated: 'Les résultats des autres pays sont simulés selon le niveau et la forme des coureurs.',

    frequency: 'Fréquence',
    byRaces: 'Après plusieurs courses',
    byDays: 'Tous les X jours',
    monthly: 'Une fois par mois',
    races: 'Courses',
    days: 'Jours',
    raceHint: 'Choisissez 0 pour participer immédiatement. Chaque étape terminée compte pour une course. La valeur par défaut est 8.',
    daysHint: 'La première édition est accessible immédiatement. La suivante ouvre à minuit, après le nombre de jours choisi depuis la course en ligne.',
    monthHint: 'La première édition est accessible immédiatement. La suivante ouvre le premier jour du mois suivant la course en ligne.',
    failed: 'Impossible d’enregistrer la fréquence.',
    view: 'Voir les courses',
    opens: 'Ouverture',
    rainbow: 'Peinture arc-en-ciel',
    title: 'Championnats du monde', road: 'Course en ligne', itt: 'Contre-la-montre', enter: 'Participer', resume: 'Reprendre', country: 'Équipe nationale', win: 'Champion du monde', left: 'Courses avant qualification', open: 'Titre vacant', field: '40 coureurs · Équipes nationales · Points UCR doublés' },
  es: {
    national: 'Campeonatos nacionales',
    champion: 'Campeón nacional',
    profile: 'Perfil del ciclista',
    nationality: 'Nacionalidad',
    nationHint: 'Tu país para los nacionales y los mundiales. Una edición ya iniciada conserva su país original.',
    paint: 'Colores nacionales',
    champions: 'Campeones por país',
    domestic: 'Ciclistas de tu país · Equipos de club',
    nationalHint: 'Elige 0 para entrar ya. Cada etapa terminada cuenta. Por defecto, 10 carreras.',
    simulated: 'Los resultados de otros países se simulan según el nivel y la forma de los ciclistas.',

    frequency: 'Frecuencia',
    byRaces: 'Tras varias carreras',
    byDays: 'Cada X días',
    monthly: 'Una vez al mes',
    races: 'Carreras',
    days: 'Días',
    raceHint: 'Elige 0 para entrar ya. Cada etapa terminada cuenta como una carrera. El valor inicial es 8.',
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

export function nationName(nation: NationalityCode, lang: string) {
  return NATIONALITIES[nation].flag + ' ' + new Intl.DisplayNames([lang || 'en'], { type: 'region' }).of(nation)
}

export function worldEvent({ edition, discipline, nation }: Pick<Championship,'edition'|'discipline'|'nation'>, lang: string): CalendarTemplate {
  const w = worldWords(lang)
  const title = nation ? w.national + ' · ' + NATIONALITIES[nation].uci : w.title
  return { slug: `${nation ? 'nationals-' + nation : 'worlds'}-${edition}-${discipline}`, name: `${title} ${edition} · ${w[discipline]}`,
    terrain: discipline === 'itt' ? 'tt' : 'hilly', kind: 'one-day' }
}

export function parseWorldEvent(slug: string | undefined) {
  const m = slug?.match(/^(?:worlds|nationals-([A-Z]{2}))-([1-9]\d{0,6})-(itt|road)$/)
  if (!m || (m[1] && !isNation(m[1]))) return
  const discipline = m[3] as Championship['discipline']
  const edition = Number(m[2])
  return { edition, discipline, nation: isNation(m[1]) ? m[1] : undefined }
}
