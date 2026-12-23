import type { ChangelogEntry } from '../../config/changelog'

// Dark with the turns themselves: shown only with ?ff=freeturns
export const flag = 'freeturns'

const entry: ChangelogEntry = {
  id: 'ride-2026-10-12-world-follows-turns',
  date: '2026-10-12',
  type: 'improved',
  title: 'The world follows your turns',
  description: 'When you turn at a junction, the 3D world takes the new road with you, without a pause, and your ride file records the road you actually rode. Riding freely, the screen shows Free ride instead of the distance to go, and ghosts from your planned route leave you once you leave it.',
  fr: {
    title: 'Le monde suit vos virages',
    description: 'Quand vous tournez à un carrefour, le monde 3D prend la nouvelle route avec vous, sans pause, et le fichier de votre sortie enregistre la route vraiment parcourue. En sortie libre, l’écran affiche Sortie libre au lieu de la distance restante, et les fantômes de votre parcours prévu vous quittent dès que vous le quittez.',
  },
  es: {
    title: 'El mundo sigue tus giros',
    description: 'Cuando giras en un cruce, el mundo 3D toma la nueva carretera contigo, sin pausa, y el archivo de tu salida registra la carretera que de verdad recorriste. En ruta libre, la pantalla muestra Ruta libre en lugar de la distancia restante, y los fantasmas de tu ruta planificada te dejan en cuanto la dejas.',
  },
}

export default entry
