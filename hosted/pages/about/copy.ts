// Static About copy. The renderer checks placeholders against FIGURES.

export type AboutLang = 'en' | 'fr' | 'es'

export interface AboutItem {
  title: string
  body: string
}

export interface AboutFigureCard extends AboutItem {
  /** The app's own wording, in the display face */
  sample: string
  /** Drawn with the warning border (the app's amber "Checking…") */
  warn?: boolean
}

export interface AboutCopy {
  lang: AboutLang
  /** Path on the public host */
  path: string
  ogLocale: string
  title: string
  description: string
  eyebrow: string
  h1: [string, string]
  sub: string
  ctaPlan: string
  ctaTeam: string
  ctaTeamOpen: string
  micro: string
  chips: [string, string, string, string]
  s1: { title: string; lede: string; cards: AboutFigureCard[] }
  s2: { title: string; lede: string; items: AboutItem[] }
  s3: { title: string; lede: string; items: AboutItem[] }
  s4: { title: string; lede: string; items: AboutItem[] }
  closing: string
  /**
   * Route Check hero (the drop zone). Draft copy, NOT live: it ships only with
   * VITE_ABOUT_CHECK_HERO=1 at build time, after the founder OKs it and Camille signs it
   */
  checkHero: { h1: [string, string]; sub: string; drop: string; dropTap: string; pick: string; sample: string; notRoute: string; tooBig: string }
  footLine: string
  footAbout: string
  /** The race hub link, shown only once the hub is live (races/publish.ts) */
  footRaces: string
  footLicences: string
  langNav: string
  credits: string
  alt: {
    hero: string
    heroPhone: string
    detour: string
    sides: string
    surface: string
    water: string
    export: string
    team: string
  }
}

/**
 * Figures read off the real captures, prod data of 2026-10-01 (en number format; fr/es
 * format them below). Re-capture -> re-read them here.
 */
export const FIGURES = {
  /** The Galibier route's D+ on the ride card and in the team pack (S1, S1m, S6) */
  dplus: '2104',
  /** The Valloire side's steepest 500 m in Compare (S3) and the col sheet (S2) */
  max500: '10.7',
  /** The col sheet detour line, Galibier from the Lautaret road (S2): added km and D+ */
  detourKm: '17.3',
  detourGain: '586',
  /** The next water line on the phone sheet, scrubbed to km 24 (S1m): km of the stop and km ahead */
  waterAt: '28',
  waterKm: '3.6',
}

const decimalComma = (s: string) => s.replace('.', ',')

export const ABOUT_COPY: Record<AboutLang, AboutCopy> = {
  en: {
    lang: 'en',
    path: '/about',
    ogLocale: 'en_GB',
    title: 'RidePlanner: cycling route planner with honest numbers',
    description: 'Plan road, gravel and multi-day rides. One D+ everywhere, detours routed on real roads, col sides measured, 24-hour roadbooks and FIT courses.',
    eyebrow: 'Cycling route planner',
    h1: ['Plan the ride.', 'Trust every number.'],
    sub: 'RidePlanner only shows what it has measured. One climbing figure on screen, on paper and in your FIT file. Detours routed on real roads. Col sides measured from elevation data, or plainly marked "not mapped yet".',
    ctaPlan: 'Plan a route',
    ctaTeam: 'Team mode',
    ctaTeamOpen: 'Open team mode',
    micro: 'No account needed to plan a route or find water. Log in to save and share.',
    chips: ['One D+ everywhere', 'Detours routed, not estimated', 'Steepest over 500 m', '24-hour roadbook print'],
    s1: {
      title: 'Numbers you can check',
      lede: 'When we can’t measure something, we say so. We don’t guess.',
      cards: [
        { sample: `D+ ${FIGURES.dplus} m`, title: 'One climbing figure', body: 'The same D+ on the ride card, the roadbook and the total ascent in your FIT file, to the metre. Ups and downs under 5 m don’t count, so elevation noise doesn’t add metres.' },
        { sample: `+${FIGURES.detourKm} km · +${FIGURES.detourGain} m D+`, title: 'Detours routed, never estimated', body: 'Open a col and tap Add as detour: we route the way over its summit on real roads and show exactly what it adds, new roads dashed on the map. Apply it or cancel.' },
        { sample: 'Sides not mapped yet.', title: 'Col sides measured, or not shown', body: 'Each side is measured from our elevation data along the real road: length, climbing, average, steepest 500 m. A side only shows when its numbers are right.' },
        { sample: `max ${FIGURES.max500}% (500 m)`, title: 'Steepest over 500 m', body: 'Elevation data is too rough to trust over 100 m, so the steepest figure is always over 500 m, with a note on how precise it is.' },
        { sample: 'Fetched more than 6 h ago', title: 'Forecasts with a source and a time', body: 'The roadbook shows the temperature and rain chance beside each time, says when the forecast was fetched, and turns amber after 6 hours.' },
        { sample: 'Checking…', warn: true, title: 'Never an old figure', body: 'After you edit the route, figures say Checking… until the new ones are in. If an update fails you get Retry, not a stale number.' },
      ],
    },
    s2: {
      title: 'From the desk to the café stop',
      lede: 'Plan in the evening on a big screen. Check it on your phone with one thumb.',
      items: [
        { title: 'Where is the next water?', body: `"Next water km ${FIGURES.waterAt} (+${FIGURES.waterKm})", with the place’s name and whether it’s open when you get there. Fountains say "always"; places without hours say "hours ?", never "open".` },
        { title: 'The road surface, stretch by stretch', body: 'A band under the profile shows paved, gravel, dirt and cobbles, from OpenStreetMap tags. Untagged stretches are hatched grey, not guessed.' },
        { title: 'Split a long trip into days', body: 'Each day gets its km, climbing, arrival time, its own roadbook and its own FIT course starting at 0 km.' },
        { title: 'Your pace, your wind', body: 'Pick your effort and position, and see what time you pass each km with the wind you’ll face: head, tail or cross.' },
      ],
    },
    s3: {
      title: 'On paper and on your bike computer',
      lede: 'One Export for the FIT course, the roadbook and your share links.',
      items: [
        { title: 'A FIT course with course points', body: 'Named cols, water and food stops, your notes, and finish markers at 20, 10, 5, 3 and 2 km to go, with the elevation. Toilets go as plain points, never as water.' },
        { title: 'A one-page roadbook', body: 'Map, profile, climbs, notes, water with opening hours and passing times on one A4 sheet. Printed times are always 24-hour.' },
        { title: 'A final-10 km card', body: 'The last climb, the last descent and the gradient of each km to go, printed big enough to tape to the stem.' },
        { title: 'Links that end after race day', body: 'Share a route by private link. Each link says when it expires and whether anyone opened it.' },
      ],
    },
    s4: {
      title: 'Race week, for directors',
      lede: 'Team mode at /team puts every stage in one pack.',
      items: [
        { title: 'Every stage in one pack', body: 'Drop all your stage GPX or FIT files at once, rename and reorder them. The recon pack saves each stage’s FIT and prints its roadbook in one tap, named like Tour_D2_62km. A stage that fails retries on its own.' },
        { title: 'A link for each rider', body: 'Each rider gets a link named after them, valid until the end of race day. The pack shows how many have opened theirs.' },
        { title: 'Real start times, no guessed times', body: 'Set each stage’s real start: its finish time, forecast and roadbook follow. A stage without a start prints "NO START SET", not a made-up time.' },
        { title: 'Feed zones your soigneur can reach', body: 'Feed and meeting points carry coordinates, Open in Maps and a QR code on paper, and a window marked EST. that you can shift when the race runs late.' },
      ],
    },
    closing: 'Plan your next ride.',
    checkHero: {
      h1: ['Check any GPX.', 'See what’s really in it.'],
      sub: 'The real climbing, the cols and their listed sides, the longest gap without water. Measured by us, never guessed. No account.',
      drop: 'Drop a GPX or FIT file here',
      dropTap: 'Choose a GPX or FIT file',
      pick: 'or choose a file',
      sample: 'No file? Try a sample',
      notRoute: 'That isn’t a GPX or FIT file.',
      tooBig: 'This file is too big to open from this page. Open the planner and check it there.',
    },
    footLine: 'A cycling route planner that shows only what it has measured.',
    footAbout: 'About',
    footRaces: 'Races',
    footLicences: 'Third-party licences',
    langNav: 'Language',
    credits: 'Map data © OpenStreetMap contributors · Routing by BRouter · Weather by Open-Meteo · Place search by Photon',
    alt: {
      hero: 'The planner with a route over the Col du Galibier from Valloire, its elevation profile and its water stops on the map',
      heroPhone: 'The route on a phone: distance, climbing and the next water stop under the map',
      detour: 'A col sheet after Add as detour: the exact distance and climbing the detour adds, new roads dashed on the map',
      sides: 'The Col du Galibier sides compared: length, climbing, average and steepest 500 m for each',
      surface: 'The elevation profile with the road surface band under it',
      water: 'The next water stop on a phone, with its name and opening hours',
      export: 'The Export dialog with the FIT course points: water and food stops and the finish markers',
      team: 'Team mode at /team: every stage of a race week in one pack, with a link per rider',
    },
  },
  fr: {
    lang: 'fr',
    path: '/fr/about',
    ogLocale: 'fr_FR',
    title: 'RidePlanner : planificateur vélo aux chiffres vérifiables',
    description: 'Parcours route, gravel et sur plusieurs jours. Un seul D+ partout, détours calculés, versants mesurés, roadbooks 24 h et parcours FIT.',
    eyebrow: 'Planificateur d’itinéraires vélo',
    h1: ['Préparez la sortie.', 'Fiez-vous à chaque chiffre.'],
    sub: 'RidePlanner n’affiche que ce qu’il a mesuré. Un seul dénivelé à l’écran, sur papier et dans votre fichier FIT. Des détours calculés sur de vraies routes. Des versants de cols mesurés sur les données d’altitude, ou clairement marqués « pas encore cartographiés ».',
    ctaPlan: 'Tracer un parcours',
    ctaTeam: 'Mode équipe',
    ctaTeamOpen: 'Ouvrir le mode équipe',
    micro: 'Pas besoin de compte pour tracer un parcours ou trouver de l’eau. Connectez-vous pour l’enregistrer et le partager.',
    chips: ['Un seul D+ partout', 'Détours calculés, pas estimés', 'Pente max sur 500 m', 'Roadbook imprimé en 24 h'],
    s1: {
      title: 'Des chiffres vérifiables',
      lede: 'Quand nous ne pouvons pas mesurer quelque chose, nous le disons. Nous ne devinons pas.',
      cards: [
        { sample: `D+ ${FIGURES.dplus} m`, title: 'Un seul dénivelé', body: 'Le même D+ sur la fiche du parcours, le roadbook et le dénivelé total de votre fichier FIT, au mètre près. Les montées et descentes de moins de 5 m ne comptent pas : le bruit des données d’altitude n’ajoute pas de mètres.' },
        { sample: `+${decimalComma(FIGURES.detourKm)} km · +${FIGURES.detourGain} m D+`, title: 'Des détours calculés, jamais estimés', body: 'Ouvrez un col et touchez Ajouter en détour : nous calculons le passage par son sommet sur de vraies routes et montrons exactement ce qu’il ajoute, les nouvelles routes en pointillés sur la carte. Appliquez-le ou annulez.' },
        { sample: 'Versants pas encore cartographiés.', title: 'Des versants mesurés, ou pas affichés', body: 'Chaque versant est mesuré sur nos données d’altitude le long de la vraie route : longueur, dénivelé, moyenne, 500 m les plus raides. Un versant ne s’affiche que si ses chiffres sont justes.' },
        { sample: `max ${decimalComma(FIGURES.max500)} % (500 m)`, title: 'La pente max sur 500 m', body: 'Les données d’altitude sont trop grossières pour être fiables sur 100 m : la pente la plus raide est donc toujours donnée sur 500 m, avec une note sur sa précision.' },
        { sample: 'Récupérée il y a plus de 6 h', title: 'Des prévisions avec une source et une heure', body: 'Le roadbook affiche la température et le risque de pluie à côté de chaque heure, indique quand la prévision a été récupérée, et passe à l’orange au bout de 6 heures.' },
        { sample: 'Vérification…', warn: true, title: 'Jamais un chiffre périmé', body: 'Après une modification du parcours, les chiffres indiquent Vérification… jusqu’à l’arrivée des nouveaux. Si une mise à jour échoue, vous avez Réessayer, pas un chiffre périmé.' },
      ],
    },
    s2: {
      title: 'Du bureau à la pause café',
      lede: 'Préparez le soir sur grand écran. Vérifiez sur votre téléphone, d’un seul pouce.',
      items: [
        { title: 'Où est la prochaine eau ?', body: `« Prochaine eau km ${decimalComma(FIGURES.waterAt)} (+${decimalComma(FIGURES.waterKm)}) », avec le nom du lieu et s’il sera ouvert à votre passage. Les fontaines indiquent « toujours » ; les lieux sans horaires indiquent « horaires ? », jamais « ouvert ».` },
        { title: 'Le revêtement, tronçon par tronçon', body: 'Une bande sous le profil montre l’asphalte, le gravier, la terre et les pavés, d’après les tags OpenStreetMap. Les tronçons sans tag sont hachurés en gris, pas devinés.' },
        { title: 'Un long voyage en plusieurs jours', body: 'Chaque jour a ses km, son dénivelé, son heure d’arrivée, son propre roadbook et son propre parcours FIT qui part de 0 km.' },
        { title: 'Votre allure, votre vent', body: 'Choisissez votre effort et votre position, et voyez à quelle heure vous passez chaque km avec le vent que vous aurez : de face, de dos ou de côté.' },
      ],
    },
    s3: {
      title: 'Sur papier et sur votre compteur',
      lede: 'Un seul Export pour le parcours FIT, le roadbook et vos liens de partage.',
      items: [
        { title: 'Un parcours FIT avec des points de parcours', body: 'Les cols nommés, les points d’eau et de ravitaillement, vos notes, et des repères d’arrivée à 20, 10, 5, 3 et 2 km, avec l’altitude. Les toilettes partent en simples points, jamais en points d’eau.' },
        { title: 'Un roadbook d’une page', body: 'Carte, profil, montées, notes, eau avec horaires d’ouverture et heures de passage sur une feuille A4. Les heures imprimées sont toujours au format 24 h.' },
        { title: 'Une carte des 10 derniers km', body: 'La dernière montée, la dernière descente et la pente de chaque km restant, imprimées assez grand pour être scotchées sur la potence.' },
        { title: 'Des liens qui expirent après la course', body: 'Partagez un parcours par lien privé. Chaque lien indique quand il expire et si quelqu’un l’a ouvert.' },
      ],
    },
    s4: {
      title: 'La semaine de course, pour les directeurs sportifs',
      lede: 'Le mode équipe, sur /team, réunit toutes les étapes dans un seul pack.',
      items: [
        { title: 'Toutes les étapes dans un pack', body: 'Déposez tous vos fichiers GPX ou FIT d’étapes d’un coup, renommez-les et réordonnez-les. Le pack de reconnaissance enregistre le FIT de chaque étape et imprime son roadbook en un geste, nommés comme Tour_D2_62km. Une étape qui échoue réessaie toute seule.' },
        { title: 'Un lien par coureur', body: 'Chaque coureur reçoit un lien à son nom, valable jusqu’à la fin du jour de course. Le pack montre combien l’ont ouvert.' },
        { title: 'De vraies heures de départ, pas d’heures devinées', body: 'Indiquez le vrai départ de chaque étape : l’heure d’arrivée, la prévision et le roadbook suivent. Une étape sans départ imprime « DÉPART NON FIXÉ », pas une heure inventée.' },
        { title: 'Des ravitos que votre soigneur peut rejoindre', body: 'Les points de ravitaillement et de rendez-vous portent leurs coordonnées, Ouvrir dans Maps et un QR code sur papier, et une fenêtre marquée EST. que vous pouvez décaler quand la course prend du retard.' },
      ],
    },
    closing: 'Préparez votre prochaine sortie.',
    checkHero: {
      h1: ['Vérifiez n’importe quel GPX.', 'Voyez ce qu’il contient vraiment.'],
      sub: 'Le vrai dénivelé, les cols et leurs versants répertoriés, le plus long tronçon sans eau. Mesuré par nous, jamais deviné. Sans compte.',
      drop: 'Déposez un fichier GPX ou FIT ici',
      dropTap: 'Choisissez un fichier GPX ou FIT',
      pick: 'ou choisissez un fichier',
      sample: 'Pas de fichier ? Essayez un exemple',
      notRoute: 'Ce n’est pas un fichier GPX ou FIT.',
      tooBig: 'Ce fichier est trop lourd pour s’ouvrir depuis cette page. Ouvrez le planificateur et vérifiez-le là.',
    },
    footLine: 'Un planificateur vélo qui n’affiche que ce qu’il a mesuré.',
    footAbout: 'À propos',
    footRaces: 'Courses',
    footLicences: 'Licences tierces',
    langNav: 'Langue',
    credits: 'Données cartographiques © contributeurs OpenStreetMap · Itinéraires par BRouter · Météo par Open-Meteo · Recherche de lieux par Photon',
    alt: {
      hero: 'Le planificateur avec un parcours par le col du Galibier depuis Valloire, son profil et ses points d’eau sur la carte',
      heroPhone: 'Le parcours sur téléphone : distance, dénivelé et prochain point d’eau sous la carte',
      detour: 'La fiche d’un col après Ajouter en détour : la distance et le dénivelé exacts que le détour ajoute, nouvelles routes en pointillés',
      sides: 'Les versants du col du Galibier comparés : longueur, dénivelé, moyenne et 500 m les plus raides',
      surface: 'Le profil avec la bande de revêtement en dessous',
      water: 'Le prochain point d’eau sur téléphone, avec son nom et ses horaires',
      export: 'La fenêtre Export avec les points de parcours FIT : eau et ravitaillement, repères d’arrivée',
      team: 'Le mode équipe sur /team : toutes les étapes d’une semaine de course dans un pack, avec un lien par coureur',
    },
  },
  es: {
    lang: 'es',
    path: '/es/about',
    ogLocale: 'es_ES',
    title: 'RidePlanner: planificador de rutas en bici con cifras honestas',
    description: 'Rutas de carretera, gravel y de varios días. Un solo D+, desvíos calculados, vertientes medidas, roadbooks en 24 h y rutas FIT.',
    eyebrow: 'Planificador de rutas en bici',
    h1: ['Prepara la salida.', 'Fíate de cada cifra.'],
    sub: 'RidePlanner solo muestra lo que ha medido. Una sola cifra de desnivel en pantalla, en papel y en tu archivo FIT. Desvíos calculados por carreteras reales. Vertientes de puertos medidas con datos de altitud, o marcadas claramente como «aún sin cartografiar».',
    ctaPlan: 'Planificar una ruta',
    ctaTeam: 'Modo equipo',
    ctaTeamOpen: 'Abrir el modo equipo',
    micro: 'No necesitas cuenta para planificar una ruta o encontrar agua. Inicia sesión para guardarla y compartirla.',
    chips: ['Un solo D+ en todas partes', 'Desvíos calculados, no estimados', 'Pendiente máx. en 500 m', 'Roadbook impreso en 24 h'],
    s1: {
      title: 'Cifras que puedes comprobar',
      lede: 'Cuando no podemos medir algo, lo decimos. No adivinamos.',
      cards: [
        { sample: `D+ ${FIGURES.dplus} m`, title: 'Una sola cifra de desnivel', body: 'El mismo D+ en la ficha de la ruta, el roadbook y el desnivel total de tu archivo FIT, al metro. Las subidas y bajadas de menos de 5 m no cuentan, así que el ruido de los datos de altitud no suma metros.' },
        { sample: `+${decimalComma(FIGURES.detourKm)} km · +${FIGURES.detourGain} m D+`, title: 'Desvíos calculados, nunca estimados', body: 'Abre un puerto y toca Añadir como desvío: calculamos el paso por su cima por carreteras reales y mostramos exactamente lo que añade, con las carreteras nuevas discontinuas en el mapa. Aplícalo o cancela.' },
        { sample: 'Vertientes aún sin cartografiar.', title: 'Vertientes medidas, o no mostradas', body: 'Cada vertiente se mide con nuestros datos de altitud a lo largo de la carretera real: longitud, desnivel, media y los 500 m más duros. Una vertiente solo aparece cuando sus cifras son correctas.' },
        { sample: `máx. ${decimalComma(FIGURES.max500)} % (500 m)`, title: 'La pendiente máxima en 500 m', body: 'Los datos de altitud son demasiado toscos para fiarse en 100 m, así que la pendiente más dura siempre se da en 500 m, con una nota sobre su precisión.' },
        { sample: 'Obtenida hace más de 6 h', title: 'Previsiones con fuente y hora', body: 'El roadbook muestra la temperatura y la probabilidad de lluvia junto a cada hora, indica cuándo se obtuvo la previsión y se vuelve ámbar pasadas 6 horas.' },
        { sample: 'Comprobando…', warn: true, title: 'Nunca una cifra antigua', body: 'Al editar la ruta, las cifras dicen Comprobando… hasta que llegan las nuevas. Si una actualización falla, tienes Reintentar, no una cifra antigua.' },
      ],
    },
    s2: {
      title: 'Del escritorio a la parada del café',
      lede: 'Planifica por la tarde en una pantalla grande. Revísalo en el móvil con un solo pulgar.',
      items: [
        { title: '¿Dónde está la próxima agua?', body: `«Próxima agua km ${decimalComma(FIGURES.waterAt)} (+${decimalComma(FIGURES.waterKm)})», con el nombre del lugar y si estará abierto cuando llegues. Las fuentes dicen «siempre»; los lugares sin horario dicen «horario ?», nunca «abierto».` },
        { title: 'El firme, tramo a tramo', body: 'Una banda bajo el perfil muestra asfalto, grava, tierra y adoquines, según las etiquetas de OpenStreetMap. Los tramos sin etiqueta van rayados en gris, sin adivinar.' },
        { title: 'Divide un viaje largo en días', body: 'Cada día tiene sus km, su desnivel, su hora de llegada, su propio roadbook y su propia ruta FIT que empieza en 0 km.' },
        { title: 'Tu ritmo, tu viento', body: 'Elige tu esfuerzo y tu posición, y mira a qué hora pasas cada km con el viento que tendrás: de cara, a favor o de costado.' },
      ],
    },
    s3: {
      title: 'En papel y en tu ciclocomputador',
      lede: 'Un solo Export para la ruta FIT, el roadbook y tus enlaces para compartir.',
      items: [
        { title: 'Una ruta FIT con puntos de ruta', body: 'Puertos con nombre, puntos de agua y comida, tus notas y marcas de llegada a 20, 10, 5, 3 y 2 km del final, con la altitud. Los aseos van como puntos simples, nunca como agua.' },
        { title: 'Un roadbook de una página', body: 'Mapa, perfil, subidas, notas, agua con horarios y horas de paso en una hoja A4. Las horas impresas siempre van en formato 24 h.' },
        { title: 'Una tarjeta de los últimos 10 km', body: 'La última subida, la última bajada y la pendiente de cada km que falta, impresas lo bastante grandes para pegarlas en la potencia.' },
        { title: 'Enlaces que caducan tras la carrera', body: 'Comparte una ruta con un enlace privado. Cada enlace dice cuándo caduca y si alguien lo ha abierto.' },
      ],
    },
    s4: {
      title: 'La semana de carrera, para los directores deportivos',
      lede: 'El modo equipo, en /team, reúne todas las etapas en un solo pack.',
      items: [
        { title: 'Todas las etapas en un pack', body: 'Suelta todos tus archivos GPX o FIT de etapas a la vez, cámbiales el nombre y el orden. El pack de reconocimiento guarda el FIT de cada etapa e imprime su roadbook con un toque, con nombres como Tour_D2_62km. Una etapa que falla se reintenta sola.' },
        { title: 'Un enlace por corredor', body: 'Cada corredor recibe un enlace con su nombre, válido hasta el final del día de carrera. El pack muestra cuántos lo han abierto.' },
        { title: 'Horas de salida reales, no adivinadas', body: 'Indica la salida real de cada etapa: la hora de llegada, la previsión y el roadbook la siguen. Una etapa sin salida imprime «SALIDA SIN FIJAR», no una hora inventada.' },
        { title: 'Avituallamientos a los que tu auxiliar puede llegar', body: 'Los puntos de avituallamiento y de encuentro llevan coordenadas, Abrir en Maps y un código QR en papel, y una franja marcada EST. que puedes mover cuando la carrera se retrasa.' },
      ],
    },
    closing: 'Prepara tu próxima salida.',
    checkHero: {
      h1: ['Comprueba cualquier GPX.', 'Mira lo que lleva de verdad.'],
      sub: 'El desnivel real, los puertos y sus vertientes catalogadas, el tramo más largo sin agua. Medido por nosotros, nunca adivinado. Sin cuenta.',
      drop: 'Suelta aquí un archivo GPX o FIT',
      dropTap: 'Elige un archivo GPX o FIT',
      pick: 'o elige un archivo',
      sample: '¿Sin archivo? Prueba un ejemplo',
      notRoute: 'No es un archivo GPX o FIT.',
      tooBig: 'Este archivo es demasiado grande para abrirlo desde esta página. Abre el planificador y compruébalo allí.',
    },
    footLine: 'Un planificador de rutas en bici que solo muestra lo que ha medido.',
    footAbout: 'Acerca de',
    footRaces: 'Carreras',
    footLicences: 'Licencias de terceros',
    langNav: 'Idioma',
    credits: 'Datos del mapa © colaboradores de OpenStreetMap · Rutas con BRouter · Tiempo de Open-Meteo · Búsqueda de lugares con Photon',
    alt: {
      hero: 'El planificador con una ruta por el Col du Galibier desde Valloire, su perfil y sus puntos de agua en el mapa',
      heroPhone: 'La ruta en un móvil: distancia, desnivel y el próximo punto de agua bajo el mapa',
      detour: 'La ficha de un puerto tras Añadir como desvío: la distancia y el desnivel exactos que añade, con las carreteras nuevas discontinuas',
      sides: 'Las vertientes del Col du Galibier comparadas: longitud, desnivel, media y los 500 m más duros',
      surface: 'El perfil con la banda de firme debajo',
      water: 'El próximo punto de agua en un móvil, con su nombre y horario',
      export: 'El diálogo Export con los puntos de ruta FIT: agua y comida y marcas de llegada',
      team: 'El modo equipo en /team: todas las etapas de una semana de carrera en un pack, con un enlace por corredor',
    },
  },
}
