import type { ChangelogEntry } from '../../config/changelog'

// Dark until the 3D world follows a turn and the founder says go: shown only with ?ff=freeturns
export const flag = 'freeturns'

const entry: ChangelogEntry = {
  id: 'ride-2026-10-12-planned-ride-turns',
  date: '2026-10-12',
  type: 'new',
  title: 'Leave your route to explore',
  description: 'On a planned ride, Left and Right appear before a junction with another road. Tap one to leave your route there and ride on freely, straight on unless you turn again. Do nothing and you stay on your route. Not in races, time trials or rides against your previous ride.',
  fr: {
    title: 'Quittez votre parcours pour explorer',
    description: 'Sur un parcours prévu, Gauche et Droite apparaissent avant un carrefour avec une autre route. Touchez-en un pour quitter votre parcours à cet endroit et continuer librement, tout droit sauf si vous tournez encore. Sans rien faire, vous restez sur votre parcours. Pas en course, en contre-la-montre ni face à votre sortie précédente.',
  },
  es: {
    title: 'Deja tu ruta para explorar',
    description: 'En una ruta planificada, Izquierda y Derecha aparecen antes de un cruce con otra carretera. Toca uno para dejar tu ruta allí y seguir libremente, recto salvo que vuelvas a girar. Si no haces nada, sigues en tu ruta. No en carreras, contrarrelojes ni contra tu salida anterior.',
  },
}

export default entry
