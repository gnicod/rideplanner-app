import type { PageSlug, RaceLang, NoSidesCountry } from './schema'

/**
 * Race page strings, en / fr / es. FINAL (race-pages-decision.md, "Final strings"): change
 * them only through the next spec. `{}` tokens are filled at build by `fill` (an unfilled
 * token throws). The app-side race strings (R2's Check card header) live here too.
 * The header and footer strings shared with /about come from about/copy.ts.
 */

export interface RaceCopy {
  lang: RaceLang
  /** Path prefix of the race pages on the public host */
  base: string
  race: {
    title: string
    description: string
    h1: string
    datePast: string
    notPublished: string
    figures: string
    profileAlt: string
    climbsHeading: string
    climbRow: string
    sideListed: string
    sideListedNoMax: string
    sideNotListed: string
    noSides: Record<NoSidesCountry, string>
    noSidesNote: string
    ctaFly: string
    ctaFit: string
    sourceLine: string
    disclaimer: string
    cardHeader: string
    /**
     * Lines from the organiser's own route (founder directives 2026-10-02/03), DRAFTS for
     * Camille: the source credit (linked to the organiser's route page), and the figures,
     * description and disclaimer that no longer say "our own line through the published towns"
     */
    sourceStrava: string
    sourceOfficial: string
    figuresOrganiser: string
    descriptionOrganiser: string
    disclaimerOrganiser: string
    /** Camille's fixes for organiser-route pages (2026-10-03): title + og:title, the no-sides note */
    titleOrganiser: string
    noSidesNoteOrganiser: string
    /**
     * The redesign (council 23, RD1): Camille's spec §4 with the CEO's final strings. Retired:
     * receipt, ctaCheck, ctaPlanner, finalHeading, finalFigures (and ctaHint never shipped)
     */
    eyebrowOrganiser: string
    eyebrowOurLine: string
    figDistance: string
    figClimbing: string
    figClimbs: string
    figLastSummit: string
    ctaOpen: string
    mapAlt: string
    elevation: string
    finalZone: string
    legendDescent: string
    toGo: string
    summitElev: string
    secondPass: string
    finaleHeading: string
    finaleLead: string
    finaleClimbs: string
    stripAlt: string
    axisToGo: string
    axisFinish: string
    endLine: string
    endHint: string
    measuredLine: string
    /**
     * An organiser's file we snapped to roads (line.source 'ours' with a source credit, Léa
     * review 4): Camille's final strings (2026-10-03). The disclaimer is followed by the
     * organiser disclaimer's non-affiliation sentences
     */
    titleSnapped: string
    descriptionSnapped: string
    disclaimerSnapped: string
  }
  cols: {
    title: string
    description: string
    h1: string
    lead: string
    colRow: string
    colRowNoAlt: string
    stage: string
    raceSide: string
    notCurated: string
    ctaCol: string
    receipt: string
    /** Camille's RD1 check (2026-10-03): the band's figures, the sides table header, the last line */
    figNamed: string
    figWithSides: string
    figStages: string
    sidesHeader: string
    alsoNamed: string
  }
  hub: {
    title: string
    h1: string
    lead: string
    upcoming: string
    past: string
    card: string
    cardCols: string
  }
  /** Breadcrumb aria-label */
  breadcrumb: string
  /** The road features sub-page's last path segment (/races/<slug>/road) */
  roadSegment: string
}

export const RACE_COPY: Record<RaceLang, RaceCopy> = {
  en: {
    lang: 'en',
    base: '/races',
    race: {
      title: '{race} {year} route: our line, climbs and profile · RidePlanner',
      description: '{race} {year}, {start} → {finish}: our own line through the published towns, measured by RidePlanner. Distance, climbing, the climbs in order and the final 20 km. Check it, fly the finale, get the FIT.',
      h1: '{race} {year} · {start} → {finish}',
      datePast: 'Raced on {date}',
      notPublished: 'The {next} route is not published yet. This is our line through the {year} towns.',
      figures: 'Our line: {km} km · D+ {gain} m',
      profileAlt: 'Elevation profile of our line, {km} km',
      climbsHeading: 'Climbs in order',
      climbRow: 'km {km} · {climb}',
      sideListed: 'Listed side: from {place} · {len} km · {avg}% avg · max {max}% (500 m)',
      sideListedNoMax: 'Listed side: from {place} · {len} km · {avg}% avg',
      sideNotListed: 'Not a listed side',
      noSides: { IT: 'No listed sides in Italy yet', BE: 'No listed sides in Belgium yet', CH: 'No listed sides in Switzerland yet' },
      noSidesNote: 'We show where the climbs are on our line, not their gradient.',
      ctaFly: 'Fly the finale',
      ctaFit: 'Get the FIT',
      sourceLine: 'Towns and climbs from the organiser\'s route announcement of {date}.',
      disclaimer: 'Our own line through the towns and climbs the organiser has published, routed and measured by RidePlanner. The race may use other roads. RidePlanner is not affiliated with or endorsed by {organiser} or the race. Race names are used only to identify the event.',
      cardHeader: 'Our line through the published towns · {race} {year}',
      sourceStrava: 'Route as published by the organiser on Strava',
      sourceOfficial: 'Route: official GPX published by {organiser}',
      figuresOrganiser: 'Measured by RidePlanner: {km} km · D+ {gain} m',
      descriptionOrganiser: '{race} {year}, {start} → {finish}: the route as published by the organiser, measured by RidePlanner. Distance, climbing, the climbs in order and the final 20 km. Check it, fly the finale, get the FIT.',
      disclaimerOrganiser: 'The route as published by the organiser; distance, climbing and climb positions measured by RidePlanner. RidePlanner is not affiliated with or endorsed by {organiser} or the race. Race names are used only to identify the event.',
      titleOrganiser: '{race} {year} route: the organiser\'s route, climbs and profile · RidePlanner',
      noSidesNoteOrganiser: 'We show where the climbs are on this route, not their gradient.',
      eyebrowOrganiser: "Measured by RidePlanner on the organiser's route",
      eyebrowOurLine: 'Measured by RidePlanner on our line',
      figDistance: 'Distance',
      figClimbing: 'Climbing',
      figClimbs: 'Climbs',
      figLastSummit: 'Last summit',
      ctaOpen: 'Open in RidePlanner',
      mapAlt: 'Map of the route from {start} to {finish}, {km} km, with the {n} climbs numbered',
      elevation: 'Elevation',
      finalZone: 'Final 20 km',
      legendDescent: 'descent',
      toGo: '{km} km to go',
      summitElev: 'summit {elev} m',
      secondPass: '2nd time',
      finaleHeading: 'The finale',
      finaleLead: 'The last 20 km, measured on this route.',
      finaleClimbs: 'climbs',
      stripAlt: 'Average gradient of each of the last 20 km, measured on this route',
      axisToGo: '20 km to go',
      axisFinish: 'Finish',
      endLine: 'Check it. Fly it. Put it on your bars.',
      endHint: 'No account needed to check the route or get the FIT.',
      measuredLine: 'Distance, climbing, climb positions and the finale measured by RidePlanner from our elevation data. Not checked: water, surface, wind.',
      titleSnapped: '{race} {year} route, climbs and profile · RidePlanner',
      descriptionSnapped: "{race} {year} route: the organiser's file snapped to roads by RidePlanner, with distance, climbs and profile measured on our line.",
      disclaimerSnapped: "Line based on the organiser's published file, snapped to roads by RidePlanner. It may differ from the official route. Distance, climbs and profile measured by RidePlanner on this line.",
    },
    cols: {
      title: 'Tour de France {year} cols, with their listed sides · RidePlanner',
      description: 'Every col named in the {year} Tour de France route announcement, with the sides RidePlanner has measured itself: length, average and max over 500 m. Open any col in the planner.',
      h1: 'The cols of the {year} Tour de France',
      lead: 'Every col named in the route announcement of {date}, with the sides we have measured ourselves.',
      colRow: '{col} · {alt} m · {stages}',
      colRowNoAlt: '{col} · {stages}',
      stage: 'Stage {n}',
      raceSide: 'Side used by the race: not checked by us yet',
      notCurated: 'Not in our listed cols yet',
      ctaCol: 'Open this col in the planner',
      receipt: 'Checked: the cols and their listed sides · Not checked: stage routes, the race\'s sides, water, surface, wind',
      figNamed: 'Cols named',
      figWithSides: 'With listed sides',
      figStages: 'Stages with a col',
      sidesHeader: 'From · Length · Avg · Max 500 m',
      alsoNamed: 'Also named: {list}',
    },
    hub: {
      title: 'Races: our lines through the published routes · RidePlanner',
      h1: 'Races',
      lead: 'Our own line through each race\'s published towns and climbs, measured by RidePlanner. Next race first.',
      upcoming: 'Upcoming',
      past: 'Past editions',
      card: '{race} · {date} · {km} km · D+ {gain} m',
      cardCols: '{race} · {date} · {n} cols · {m} with listed sides',
    },
    breadcrumb: 'Breadcrumb',
    roadSegment: 'road',
  },
  fr: {
    lang: 'fr',
    base: '/fr/courses',
    race: {
      title: 'Parcours {race} {year} : notre tracé, les montées et le profil · RidePlanner',
      description: '{race} {year}, {start} → {finish} : notre propre tracé par les villes publiées, mesuré par RidePlanner. Distance, dénivelé, les montées dans l\'ordre et les 20 derniers km. Vérifiez-le, survolez le final, récupérez le FIT.',
      h1: '{race} {year} · {start} → {finish}',
      datePast: 'Courue le {date}',
      notPublished: 'Le parcours {next} n\'est pas encore publié. Voici notre tracé par les villes de {year}.',
      figures: 'Notre tracé : {km} km · D+ {gain} m',
      profileAlt: 'Profil d\'altitude de notre tracé, {km} km',
      climbsHeading: 'Les montées dans l\'ordre',
      climbRow: 'km {km} · {climb}',
      sideListed: 'Versant répertorié : depuis {place} · {len} km · {avg} % de moyenne · max {max} % (500 m)',
      sideListedNoMax: 'Versant répertorié : depuis {place} · {len} km · {avg} % de moyenne',
      sideNotListed: 'Versant non répertorié',
      noSides: { IT: 'Pas encore de versant répertorié en Italie', BE: 'Pas encore de versant répertorié en Belgique', CH: 'Pas encore de versant répertorié en Suisse' },
      noSidesNote: 'Nous indiquons où se trouvent les montées sur notre tracé, pas leur pente.',
      ctaFly: 'Survoler le final',
      ctaFit: 'Télécharger le FIT',
      sourceLine: 'Villes et montées d\'après l\'annonce du parcours par l\'organisateur, le {date}.',
      disclaimer: 'Notre propre tracé par les villes et les montées publiées par l\'organisateur, calculé et mesuré par RidePlanner. La course peut emprunter d\'autres routes. RidePlanner n\'est ni affilié à {organiser} ou à la course, ni approuvé par eux. Les noms de course servent uniquement à identifier l\'épreuve.',
      cardHeader: 'Notre tracé par les villes publiées · {race} {year}',
      sourceStrava: "Parcours tel que publié par l'organisateur sur Strava",
      sourceOfficial: 'Parcours : GPX officiel publié par {organiser}',
      figuresOrganiser: 'Mesuré par RidePlanner : {km} km · D+ {gain} m',
      descriptionOrganiser: "{race} {year}, {start} → {finish} : le parcours tel que publié par l'organisateur, mesuré par RidePlanner. Distance, dénivelé, les montées dans l'ordre et les 20 derniers km. Vérifiez-le, survolez le final, récupérez le FIT.",
      disclaimerOrganiser: "Le parcours tel que publié par l'organisateur ; distance, dénivelé et position des montées mesurés par RidePlanner. RidePlanner n'est ni affilié à {organiser} ou à la course, ni approuvé par eux. Les noms de course servent uniquement à identifier l'épreuve.",
      titleOrganiser: 'Parcours {race} {year} : le parcours de l\'organisateur, les montées et le profil · RidePlanner',
      noSidesNoteOrganiser: 'Nous indiquons où se trouvent les montées sur ce parcours, pas leur pente.',
      eyebrowOrganiser: "Mesuré par RidePlanner sur le parcours de l'organisateur",
      eyebrowOurLine: 'Mesuré par RidePlanner sur notre tracé',
      figDistance: 'Distance',
      figClimbing: 'Dénivelé',
      figClimbs: 'Montées',
      figLastSummit: 'Dernier sommet',
      ctaOpen: 'Ouvrir dans RidePlanner',
      mapAlt: 'Carte du parcours de {start} à {finish}, {km} km, avec les {n} montées numérotées',
      elevation: 'Altitude',
      finalZone: '20 derniers km',
      legendDescent: 'descente',
      toGo: "à {km} km de l'arrivée",
      summitElev: 'sommet {elev} m',
      secondPass: '2e passage',
      finaleHeading: 'Le final',
      finaleLead: 'Les 20 derniers km, mesurés sur ce parcours.',
      finaleClimbs: 'montées',
      stripAlt: 'Pente moyenne de chacun des 20 derniers km, mesurée sur ce parcours',
      axisToGo: "à 20 km de l'arrivée",
      axisFinish: 'Arrivée',
      endLine: 'Vérifiez-le. Survolez-le. Mettez-le sur votre cintre.',
      endHint: 'Pas besoin de compte pour vérifier le parcours ni récupérer le FIT.',
      measuredLine: "Distance, dénivelé, position des montées et final mesurés par RidePlanner à partir de nos données d'altitude. Non vérifié : eau, revêtement, vent.",
      titleSnapped: 'Parcours {race} {year}, cols et profil · RidePlanner',
      descriptionSnapped: "Parcours {race} {year} : le fichier de l'organisateur recalé sur les routes par RidePlanner, distance, cols et profil mesurés sur notre tracé.",
      disclaimerSnapped: "Tracé basé sur le fichier publié par l'organisateur, recalé sur les routes par RidePlanner. Il peut différer du parcours officiel. Distance, cols et profil mesurés par RidePlanner sur ce tracé.",
    },
    cols: {
      title: 'Les cols du Tour de France {year} et leurs versants répertoriés · RidePlanner',
      description: 'Chaque col cité dans l\'annonce du parcours du Tour de France {year}, avec les versants mesurés par RidePlanner : longueur, moyenne et max sur 500 m. Ouvrez chaque col dans le planificateur.',
      h1: 'Les cols du Tour de France {year}',
      lead: 'Chaque col cité dans l\'annonce du parcours du {date}, avec les versants que nous avons mesurés nous-mêmes.',
      colRow: '{col} · {alt} m · {stages}',
      colRowNoAlt: '{col} · {stages}',
      stage: 'Étape {n}',
      raceSide: 'Versant emprunté par la course : pas encore vérifié par nous',
      notCurated: 'Pas encore dans nos cols répertoriés',
      ctaCol: 'Ouvrir ce col dans le planificateur',
      receipt: 'Vérifié : les cols et leurs versants répertoriés · Non vérifié : tracés des étapes, versants empruntés par la course, eau, revêtement, vent',
      figNamed: 'Cols annoncés',
      figWithSides: 'Avec versants listés',
      figStages: 'Étapes avec un col',
      sidesHeader: 'Depuis · Longueur · Moyenne · Max 500 m',
      alsoNamed: 'Également cités : {list}',
    },
    hub: {
      title: 'Courses : nos tracés par les parcours publiés · RidePlanner',
      h1: 'Courses',
      lead: 'Notre propre tracé par les villes et les montées publiées de chaque course, mesuré par RidePlanner. La prochaine course en premier.',
      upcoming: 'À venir',
      past: 'Éditions passées',
      card: '{race} · {date} · {km} km · D+ {gain} m',
      cardCols: '{race} · {date} · {n} cols · {m} avec versants répertoriés',
    },
    breadcrumb: 'Fil d\'Ariane',
    roadSegment: 'route',
  },
  es: {
    lang: 'es',
    base: '/es/carreras',
    race: {
      title: 'Recorrido de {race} {year}: nuestro trazado, subidas y perfil · RidePlanner',
      description: '{race} {year}, {start} → {finish}: nuestro propio trazado por las localidades publicadas, medido por RidePlanner. Distancia, desnivel, las subidas en orden y los últimos 20 km. Compruébalo, sobrevuela el final y descarga el FIT.',
      h1: '{race} {year} · {start} → {finish}',
      datePast: 'Disputada el {date}',
      notPublished: 'El recorrido de {next} aún no se ha publicado. Este es nuestro trazado por las localidades de {year}.',
      figures: 'Nuestro trazado: {km} km · D+ {gain} m',
      profileAlt: 'Perfil de altitud de nuestro trazado, {km} km',
      climbsHeading: 'Las subidas en orden',
      climbRow: 'km {km} · {climb}',
      sideListed: 'Vertiente catalogada: desde {place} · {len} km · {avg} % de media · máx. {max} % (500 m)',
      sideListedNoMax: 'Vertiente catalogada: desde {place} · {len} km · {avg} % de media',
      sideNotListed: 'Vertiente no catalogada',
      noSides: { IT: 'Aún no hay vertientes catalogadas en Italia', BE: 'Aún no hay vertientes catalogadas en Bélgica', CH: 'Aún no hay vertientes catalogadas en Suiza' },
      noSidesNote: 'Indicamos dónde están las subidas en nuestro trazado, no su pendiente.',
      ctaFly: 'Sobrevolar el final',
      ctaFit: 'Descargar el FIT',
      sourceLine: 'Localidades y subidas según el anuncio del recorrido del organizador del {date}.',
      disclaimer: 'Nuestro propio trazado por las localidades y subidas publicadas por el organizador, calculado y medido por RidePlanner. La carrera puede usar otras carreteras. RidePlanner no está afiliado a {organiser} ni a la carrera, ni cuenta con su respaldo. Los nombres de las carreras se usan solo para identificar la prueba.',
      cardHeader: 'Nuestro trazado por las localidades publicadas · {race} {year}',
      sourceStrava: 'Recorrido tal como lo publicó el organizador en Strava',
      sourceOfficial: 'Recorrido: GPX oficial publicado por {organiser}',
      figuresOrganiser: 'Medido por RidePlanner: {km} km · D+ {gain} m',
      descriptionOrganiser: '{race} {year}, {start} → {finish}: el recorrido tal como lo publicó el organizador, medido por RidePlanner. Distancia, desnivel, las subidas en orden y los últimos 20 km. Compruébalo, sobrevuela el final y descarga el FIT.',
      disclaimerOrganiser: 'El recorrido tal como lo publicó el organizador; distancia, desnivel y posición de las subidas medidos por RidePlanner. RidePlanner no está afiliado a {organiser} ni a la carrera, ni cuenta con su respaldo. Los nombres de las carreras se usan solo para identificar la prueba.',
      titleOrganiser: 'Recorrido de {race} {year}: el recorrido del organizador, subidas y perfil · RidePlanner',
      noSidesNoteOrganiser: 'Indicamos dónde están las subidas en este recorrido, no su pendiente.',
      eyebrowOrganiser: 'Medido por RidePlanner sobre el recorrido del organizador',
      eyebrowOurLine: 'Medido por RidePlanner sobre nuestro trazado',
      figDistance: 'Distancia',
      figClimbing: 'Desnivel',
      figClimbs: 'Subidas',
      figLastSummit: 'Última cima',
      ctaOpen: 'Abrir en RidePlanner',
      mapAlt: 'Mapa del recorrido de {start} a {finish}, {km} km, con las {n} subidas numeradas',
      elevation: 'Altitud',
      finalZone: 'Últimos 20 km',
      legendDescent: 'bajada',
      toGo: 'a {km} km de meta',
      summitElev: 'cima {elev} m',
      secondPass: '2.º paso',
      finaleHeading: 'El final',
      finaleLead: 'Los últimos 20 km, medidos sobre este recorrido.',
      finaleClimbs: 'subidas',
      stripAlt: 'Pendiente media de cada uno de los últimos 20 km, medida sobre este recorrido',
      axisToGo: 'a 20 km de meta',
      axisFinish: 'Meta',
      endLine: 'Compruébalo. Sobrevuélalo. Llévalo en el manillar.',
      endHint: 'No necesitas cuenta para comprobar el recorrido ni descargar el FIT.',
      measuredLine: 'Distancia, desnivel, posición de las subidas y final medidos por RidePlanner con nuestros datos de altitud. Sin comprobar: agua, firme, viento.',
      titleSnapped: 'Recorrido {race} {year}, puertos y perfil · RidePlanner',
      descriptionSnapped: 'Recorrido {race} {year}: archivo del organizador ajustado a carreteras por RidePlanner, con distancia, puertos y perfil medidos en nuestro trazado.',
      disclaimerSnapped: 'Trazado basado en el archivo publicado por el organizador, ajustado a carreteras por RidePlanner. Puede diferir del recorrido oficial. Distancia, puertos y perfil medidos por RidePlanner en este trazado.',
    },
    cols: {
      title: 'Los puertos del Tour de Francia {year} y sus vertientes catalogadas · RidePlanner',
      description: 'Cada puerto citado en el anuncio del recorrido del Tour de Francia {year}, con las vertientes medidas por RidePlanner: longitud, media y máximo en 500 m. Abre cualquier puerto en el planificador.',
      h1: 'Los puertos del Tour de Francia {year}',
      lead: 'Cada puerto citado en el anuncio del recorrido del {date}, con las vertientes que hemos medido nosotros.',
      colRow: '{col} · {alt} m · {stages}',
      colRowNoAlt: '{col} · {stages}',
      stage: 'Etapa {n}',
      raceSide: 'Vertiente que usará la carrera: aún no comprobada por nosotros',
      notCurated: 'Aún no está entre nuestros puertos catalogados',
      ctaCol: 'Abrir este puerto en el planificador',
      receipt: 'Comprobado: los puertos y sus vertientes catalogadas · Sin comprobar: recorridos de las etapas, vertientes que usa la carrera, agua, firme, viento',
      figNamed: 'Puertos anunciados',
      figWithSides: 'Con vertientes listadas',
      figStages: 'Etapas con puerto',
      sidesHeader: 'Desde · Longitud · Media · Máx. 500 m',
      alsoNamed: 'También citados: {list}',
    },
    hub: {
      title: 'Carreras: nuestros trazados por los recorridos publicados · RidePlanner',
      h1: 'Carreras',
      lead: 'Nuestro propio trazado por las localidades y subidas publicadas de cada carrera, medido por RidePlanner. La próxima carrera, primero.',
      upcoming: 'Próximas',
      past: 'Ediciones anteriores',
      card: '{race} · {date} · {km} km · D+ {gain} m',
      cardCols: '{race} · {date} · {n} puertos · {m} con vertientes catalogadas',
    },
    breadcrumb: 'Ruta de navegación',
    roadSegment: 'carretera',
  },
}

/** Race names in text, per language (the slug stays the same) */
export const RACE_NAMES: Record<PageSlug, Record<RaceLang, string>> = {
  'tour-de-france': { en: 'Tour de France', fr: 'Tour de France', es: 'Tour de Francia' },
  'il-lombardia': { en: 'Il Lombardia', fr: 'Il Lombardia', es: 'Il Lombardia' },
  'milano-sanremo': { en: 'Milano-Sanremo', fr: 'Milano-Sanremo', es: 'Milano-Sanremo' },
  'ronde-van-vlaanderen': { en: 'Tour of Flanders', fr: 'Tour des Flandres', es: 'Tour de Flandes' },
  'paris-roubaix': { en: 'Paris-Roubaix', fr: 'Paris-Roubaix', es: 'Paris-Roubaix' },
  'omloop-het-nieuwsblad': { en: 'Omloop Het Nieuwsblad', fr: 'Omloop Het Nieuwsblad', es: 'Omloop Het Nieuwsblad' },
  // The synthetic fixture (never published, never in a deploy build)
  'sample-classic': { en: 'Sample Classic', fr: 'Sample Classic', es: 'Sample Classic' },
}

/** Fill `{key}` tokens. Throws on a token left unfilled, so a page never ships one */
export function fill(template: string, vars: Record<string, string | number>): string {
  const out = template.replace(/\{(\w+)\}/g, (token, key: string) => (key in vars ? String(vars[key]) : token))
  const left = out.match(/\{\w+\}/)
  if (left) throw new Error(`races: unfilled token ${left[0]} in "${template}"`)
  return out
}

/** Race page labels. Keep the wording neutral across locales (road-features.test.ts). */
export interface RoadFeaturesCopy {
  title: string
  countMapped: string
  kmToGo: string
  mToGo: string
  coverage: string
  notMapped: string
  noneMapped: string
  notInData: string
  sparse: string
  type: Record<'island' | 'refuge' | 'roundabout' | 'miniRoundabout' | 'roadChange' | 'bend' | 'bendAfterDescent' | 'bump' | 'chicane' | 'levelCrossing' | 'tunnel' | 'bridge' | 'surfaceChange', string>
  class: Record<'trunk' | 'primary' | 'secondary' | 'tertiary' | 'unclassified' | 'residential' | 'service' | 'track' | 'cycleway' | 'unknown', string>
  lanes: string
  lanesOne: string
  lanesUnknown: string
  width: string
  widthUnknown: string
  change: string
  roundaboutFact: string
  bendLeft: string
  bendRight: string
  afterDescent: string
  bumpsFact: string
  barrierYes: string
  barrierNo: string
  barrierUnknown: string
  tracks: string
  length: string
  lit: string
  unlit: string
  litUnknown: string
  surface: Record<'asphalt' | 'concrete' | 'cobbles' | 'compacted' | 'gravel' | 'unpaved' | 'unknown', string>
  srcOsm: string
  srcLine: string
  srcLineDem: string
  photoBefore: string
  photoTaken: string
  photoSource: string
  photoAlt: string
  noPhoto: string
  streetView: string
  dir: Record<'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW', string>
  finishTitle: string
  finishFacts: string
  widthAtLine: string
  widthAtLineUnknown: string
  flammeRouge: string
  finishLine: string
  summitTitle: string
  summitFacts: string
  summit: string
  /** The row's planner link (Camille signed 2026-10-03) */
  openInPlanner: string
  /** Which bends the list shows (the list thresholds, filled in); Camille final 2026-10-03 */
  bendsNote: string
  /** A level crossing over a tram or light rail line (Léa 2026-10-03; Camille signed) */
  tram: string
  /** Under the header when a road-change row has no mapped width (Camille final 2026-10-03) */
  widthNote: string
  /** The race page's palette and the sub-page (council 23, RD1; CEO final strings) */
  paletteTitle: string
  paletteNote: string
  stretchUp: string
  stretchDown: string
  stretchDownTo: string
  stretchThrough: string
  stretchLast3: string
  stretchMeta: string
  stretchMetaUp: string
  stretchMetaDown: string
  bendsSum: string
  bendSum1: string
  afterDescentSum: string
  roundaboutsSum: string
  roundaboutSum1: string
  moreInStretch: string
  lastBend: string
  seeAll: string
  subTitle: string
}

const ROAD_FEATURES_EN: RoadFeaturesCopy = {
  title: 'Road features',
  countMapped: '{n} mapped',
  kmToGo: 'km {km} · {toGo} km to go',
  mToGo: 'km {km} · {m} m to go',
  coverage: 'Road data for {known} of {total} km',
  notMapped: 'Not mapped here: km {from}–{to}',
  noneMapped: 'No features mapped from km {from} to {to}',
  notInData: 'Not in the map data: bollards, kerbs, tarmac condition, camber, sight lines, which side to pass an island.',
  sparse: 'Line too sparse to measure bends here',
  type: { island: 'Traffic island', refuge: 'Pedestrian refuge', roundabout: 'Roundabout', miniRoundabout: 'Mini roundabout', roadChange: 'Road change', bend: 'Bend', bendAfterDescent: 'Bend after a descent', bump: 'Speed bump', chicane: 'Chicane', levelCrossing: 'Level crossing', tunnel: 'Tunnel', bridge: 'Bridge', surfaceChange: 'Surface change' },
  class: { trunk: 'trunk road', primary: 'primary', secondary: 'secondary', tertiary: 'tertiary', unclassified: 'unclassified', residential: 'residential street', service: 'service road', track: 'track', cycleway: 'cycleway', unknown: 'road class unknown' },
  lanes: '{n} lanes',
  lanesOne: '1 lane',
  lanesUnknown: 'lanes unknown',
  width: 'width {w} m',
  widthUnknown: 'width unknown',
  change: '{from} → {to}',
  roundaboutFact: 'exit {n} · {d} m across',
  bendLeft: '{angle}° left · radius ≈{r} m',
  bendRight: '{angle}° right · radius ≈{r} m',
  afterDescent: 'after {len} km at {grade}%',
  bumpsFact: '{n} over {m} m',
  barrierYes: 'barriers: yes',
  barrierNo: 'barriers: no',
  barrierUnknown: 'barriers unknown',
  tracks: '{n} tracks',
  length: '{m} m long',
  lit: 'lit',
  unlit: 'unlit',
  litUnknown: 'lighting unknown',
  surface: { asphalt: 'asphalt', concrete: 'concrete', cobbles: 'cobbles', compacted: 'compacted', gravel: 'gravel', unpaved: 'unpaved', unknown: 'surface unknown' },
  srcOsm: 'OpenStreetMap · {tag} · edited {date}',
  srcLine: 'Computed from the route line (a point every {m} m)',
  srcLineDem: 'Computed from the route line and elevation ({dem})',
  photoBefore: '{m} m before · heading {dir}',
  photoTaken: 'Taken {date}',
  photoSource: 'Photo: {provider} · {author}',
  photoAlt: 'Approach photo {m} m before, heading {dir}, taken {date}',
  noPhoto: 'No photo from this direction yet',
  streetView: 'Open Street View here',
  dir: { N: 'N', NE: 'NE', E: 'E', SE: 'SE', S: 'S', SW: 'SW', W: 'W', NW: 'NW' },
  finishTitle: 'Finish · last 3 km',
  finishFacts: 'Avg {g}% · last km {g1}% · {n} turns over 45°',
  widthAtLine: 'Width at the line: {w} m',
  widthAtLineUnknown: 'Width at the line unknown',
  flammeRouge: 'Flamme rouge · 1 km to go',
  finishLine: 'Finish line',
  summitTitle: 'Last km · {col} ({elev} m)',
  summitFacts: 'Avg {g}% · steepest 500 m {max}%',
  summit: 'Summit',
  openInPlanner: 'Open in planner at km {km}',
  bendsNote: 'This page lists bends of {bend}° or more, {descent}° or more after a descent, and {min}° or more in the last km of each climb and the finish.',
  tram: 'tram line',
  widthNote: 'Road width is rarely in the map data, so rows show it only where it\'s mapped.',
  paletteTitle: 'On the road in the final 20 km',
  paletteNote: 'Every point mapped in the final 20 km, grouped by stretch, in km order. {coverage}',
  stretchUp: 'Up to {climb}',
  stretchDown: 'Down from {climb}',
  stretchDownTo: 'Down to {town}',
  stretchThrough: 'Through {town}',
  stretchLast3: 'Last 3 km',
  stretchMeta: 'km {from}–{to} · {len} km',
  stretchMetaUp: 'km {from}–{to} · {len} km · D+ {gain} m',
  stretchMetaDown: 'km {from}–{to} · {len} km · D− {loss} m',
  bendsSum: '{n} bends · sharpest {angle}° · tightest radius ≈{r} m',
  bendSum1: '1 bend · {angle}° · radius ≈{r} m',
  afterDescentSum: '{n} after a descent, the longest {len} km at {grade}%',
  roundaboutsSum: '{n} roundabouts',
  roundaboutSum1: '1 roundabout',
  moreInStretch: '{n} more mapped points in this stretch, km by km',
  lastBend: 'Last bend before the line',
  seeAll: 'All {n} mapped points, km by km',
  subTitle: '{race} {year}: every mapped point, km by km',
}

const ROAD_FEATURES_FR: RoadFeaturesCopy = {
  title: 'Éléments de la route',
  countMapped: '{n} cartographiés',
  kmToGo: 'km {km} · encore {toGo} km',
  mToGo: 'km {km} · encore {m} m',
  coverage: 'Données de route sur {known} km sur {total}',
  notMapped: 'Non cartographié ici : km {from}–{to}',
  noneMapped: 'Aucun élément cartographié du km {from} au km {to}',
  notInData: 'Absent des données de la carte : potelets, bordures, état du revêtement, dévers, visibilité, côté de passage d\'un îlot.',
  sparse: 'Tracé trop espacé pour mesurer les virages ici',
  type: { island: 'Îlot', refuge: 'Refuge piéton', roundabout: 'Rond-point', miniRoundabout: 'Mini rond-point', roadChange: 'Changement de route', bend: 'Virage', bendAfterDescent: 'Virage après une descente', bump: 'Ralentisseur', chicane: 'Chicane', levelCrossing: 'Passage à niveau', tunnel: 'Tunnel', bridge: 'Pont', surfaceChange: 'Changement de revêtement' },
  class: { trunk: 'route express', primary: 'route principale', secondary: 'route secondaire', tertiary: 'route tertiaire', unclassified: 'route non classée', residential: 'rue résidentielle', service: 'voie de service', track: 'chemin', cycleway: 'piste cyclable', unknown: 'type de route inconnu' },
  lanes: '{n} voies',
  lanesOne: '1 voie',
  lanesUnknown: 'voies inconnues',
  width: 'largeur {w} m',
  widthUnknown: 'largeur inconnue',
  change: '{from} → {to}',
  roundaboutFact: 'sortie {n} · {d} m de diamètre',
  bendLeft: '{angle}° à gauche · rayon ≈{r} m',
  bendRight: '{angle}° à droite · rayon ≈{r} m',
  afterDescent: 'après {len} km à {grade} %',
  bumpsFact: '{n} sur {m} m',
  barrierYes: 'barrières : oui',
  barrierNo: 'barrières : non',
  barrierUnknown: 'barrières inconnues',
  tracks: '{n} voies ferrées',
  length: '{m} m de long',
  lit: 'éclairé',
  unlit: 'non éclairé',
  litUnknown: 'éclairage inconnu',
  surface: { asphalt: 'enrobé', concrete: 'béton', cobbles: 'pavés', compacted: 'stabilisé', gravel: 'gravier', unpaved: 'non revêtu', unknown: 'revêtement inconnu' },
  srcOsm: 'OpenStreetMap · {tag} · modifié en {date}',
  srcLine: 'Calculé sur le tracé (un point tous les {m} m)',
  srcLineDem: 'Calculé sur le tracé et l\'altitude ({dem})',
  photoBefore: '{m} m avant · cap {dir}',
  photoTaken: 'Prise en {date}',
  photoSource: 'Photo : {provider} · {author}',
  photoAlt: 'Photo d\'approche {m} m avant, cap {dir}, prise en {date}',
  noPhoto: 'Pas encore de photo dans ce sens',
  streetView: 'Ouvrir Street View ici',
  dir: { N: 'N', NE: 'NE', E: 'E', SE: 'SE', S: 'S', SW: 'SO', W: 'O', NW: 'NO' },
  finishTitle: 'Arrivée · 3 derniers km',
  finishFacts: 'Moy. {g} % · dernier km {g1} % · {n} virages de plus de 45°',
  widthAtLine: 'Largeur sur la ligne : {w} m',
  widthAtLineUnknown: 'Largeur sur la ligne inconnue',
  flammeRouge: 'Flamme rouge · dernier km',
  finishLine: 'Ligne d\'arrivée',
  summitTitle: 'Dernier km · {col} ({elev} m)',
  summitFacts: 'Moy. {g} % · 500 m les plus raides {max} %',
  summit: 'Sommet',
  openInPlanner: 'Ouvrir dans le planificateur au km {km}',
  bendsNote: 'Cette page liste les virages de {bend}° et plus, de {descent}° et plus après une descente, et de {min}° et plus dans le dernier km de chaque montée et de l\'arrivée.',
  tram: 'ligne de tramway',
  widthNote: 'La largeur des routes figure rarement dans les données cartographiques : elle n\'apparaît que là où elle est renseignée.',
  paletteTitle: 'Sur la route dans les 20 derniers km',
  paletteNote: 'Tous les points cartographiés des 20 derniers km, groupés par tronçon, dans l’ordre des km. {coverage}',
  stretchUp: 'Montée vers {climb}',
  stretchDown: 'Descente de {climb}',
  stretchDownTo: 'Descente vers {town}',
  stretchThrough: 'Traversée de {town}',
  stretchLast3: '3 derniers km',
  stretchMeta: 'km {from}–{to} · {len} km',
  stretchMetaUp: 'km {from}–{to} · {len} km · D+ {gain} m',
  stretchMetaDown: 'km {from}–{to} · {len} km · D− {loss} m',
  bendsSum: '{n} virages · le plus serré {angle}° · plus petit rayon ≈{r} m',
  bendSum1: '1 virage · {angle}° · rayon ≈{r} m',
  afterDescentSum: '{n} après une descente, la plus longue {len} km à {grade} %',
  roundaboutsSum: '{n} ronds-points',
  roundaboutSum1: '1 rond-point',
  moreInStretch: '{n} autres points cartographiés sur ce tronçon, km par km',
  lastBend: 'Dernier virage avant la ligne',
  seeAll: 'Les {n} points cartographiés, km par km',
  subTitle: '{race} {year} : tous les points cartographiés, km par km',
}

const ROAD_FEATURES_ES: RoadFeaturesCopy = {
  title: 'Elementos de la carretera',
  countMapped: '{n} cartografiados',
  kmToGo: 'km {km} · faltan {toGo} km',
  mToGo: 'km {km} · faltan {m} m',
  coverage: 'Datos de la vía en {known} de {total} km',
  notMapped: 'Sin cartografiar aquí: km {from}–{to}',
  noneMapped: 'Ningún elemento cartografiado del km {from} al {to}',
  notInData: 'Fuera de los datos del mapa: bolardos, bordillos, estado del asfalto, peralte, visibilidad, por qué lado pasar una isleta.',
  sparse: 'Trazado demasiado espaciado para medir las curvas aquí',
  type: { island: 'Isleta', refuge: 'Isleta peatonal', roundabout: 'Rotonda', miniRoundabout: 'Minirrotonda', roadChange: 'Cambio de vía', bend: 'Curva', bendAfterDescent: 'Curva tras un descenso', bump: 'Resalto', chicane: 'Chicane', levelCrossing: 'Paso a nivel', tunnel: 'Túnel', bridge: 'Puente', surfaceChange: 'Cambio de superficie' },
  class: { trunk: 'vía rápida', primary: 'carretera principal', secondary: 'carretera secundaria', tertiary: 'carretera terciaria', unclassified: 'vía sin clasificar', residential: 'calle residencial', service: 'vía de servicio', track: 'pista', cycleway: 'carril bici', unknown: 'tipo de vía desconocido' },
  lanes: '{n} carriles',
  lanesOne: '1 carril',
  lanesUnknown: 'carriles desconocidos',
  width: 'ancho {w} m',
  widthUnknown: 'ancho desconocido',
  change: '{from} → {to}',
  roundaboutFact: 'salida {n} · {d} m de diámetro',
  bendLeft: '{angle}° a la izquierda · radio ≈{r} m',
  bendRight: '{angle}° a la derecha · radio ≈{r} m',
  afterDescent: 'tras {len} km al {grade} %',
  bumpsFact: '{n} en {m} m',
  barrierYes: 'barreras: sí',
  barrierNo: 'barreras: no',
  barrierUnknown: 'barreras desconocidas',
  tracks: '{n} vías',
  length: '{m} m de largo',
  lit: 'iluminado',
  unlit: 'sin iluminar',
  litUnknown: 'iluminación desconocida',
  surface: { asphalt: 'asfalto', concrete: 'hormigón', cobbles: 'adoquines', compacted: 'compactado', gravel: 'grava', unpaved: 'sin asfaltar', unknown: 'superficie desconocida' },
  srcOsm: 'OpenStreetMap · {tag} · editado en {date}',
  srcLine: 'Calculado sobre el trazado (un punto cada {m} m)',
  srcLineDem: 'Calculado sobre el trazado y la altitud ({dem})',
  photoBefore: '{m} m antes · rumbo {dir}',
  photoTaken: 'Tomada en {date}',
  photoSource: 'Foto: {provider} · {author}',
  photoAlt: 'Foto de aproximación {m} m antes, rumbo {dir}, tomada en {date}',
  noPhoto: 'Aún no hay foto en este sentido',
  streetView: 'Abrir Street View aquí',
  dir: { N: 'N', NE: 'NE', E: 'E', SE: 'SE', S: 'S', SW: 'SO', W: 'O', NW: 'NO' },
  finishTitle: 'Llegada · últimos 3 km',
  finishFacts: 'Media {g} % · último km {g1} % · {n} curvas de más de 45°',
  widthAtLine: 'Ancho en la línea: {w} m',
  widthAtLineUnknown: 'Ancho en la línea desconocido',
  flammeRouge: 'Flamme rouge · último km',
  finishLine: 'Línea de meta',
  summitTitle: 'Último km · {col} ({elev} m)',
  summitFacts: 'Media {g} % · 500 m más empinados {max} %',
  summit: 'Cima',
  openInPlanner: 'Abrir en el planificador en el km {km}',
  bendsNote: 'Esta página muestra las curvas de {bend}° o más, de {descent}° o más tras un descenso, y de {min}° o más en el último km de cada subida y de la llegada.',
  tram: 'línea de tranvía',
  widthNote: 'El ancho de la vía rara vez figura en los datos del mapa: solo se muestra donde está registrado.',
  paletteTitle: 'En la carretera en los últimos 20 km',
  paletteNote: 'Todos los puntos cartografiados de los últimos 20 km, agrupados por tramo, en orden de km. {coverage}',
  stretchUp: 'Subida a {climb}',
  stretchDown: 'Bajada de {climb}',
  stretchDownTo: 'Bajada a {town}',
  stretchThrough: 'Paso por {town}',
  stretchLast3: 'Últimos 3 km',
  stretchMeta: 'km {from}–{to} · {len} km',
  stretchMetaUp: 'km {from}–{to} · {len} km · D+ {gain} m',
  stretchMetaDown: 'km {from}–{to} · {len} km · D− {loss} m',
  bendsSum: '{n} curvas · la más cerrada {angle}° · radio mínimo ≈{r} m',
  bendSum1: '1 curva · {angle}° · radio ≈{r} m',
  afterDescentSum: '{n} tras una bajada, la más larga {len} km al {grade} %',
  roundaboutsSum: '{n} rotondas',
  roundaboutSum1: '1 rotonda',
  moreInStretch: '{n} puntos cartografiados más en este tramo, km a km',
  lastBend: 'Última curva antes de la meta',
  seeAll: 'Los {n} puntos cartografiados, km a km',
  subTitle: '{race} {year}: todos los puntos cartografiados, km a km',
}

export const ROAD_FEATURES_COPY: Record<RaceLang, RoadFeaturesCopy> = { en: ROAD_FEATURES_EN, fr: ROAD_FEATURES_FR, es: ROAD_FEATURES_ES }
