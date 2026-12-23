import type { ChangelogEntry } from '../../config/changelog'

// Dark until the 3D world follows a turn and the founder says go: shown only with ?ff=freeturns
export const flag = 'freeturns'

const entry: ChangelogEntry = {
  id: 'ride-2026-10-12-free-ride-turns',
  date: '2026-10-12',
  type: 'new',
  title: 'Free ride: turn left or right',
  description: 'About 300 m before a junction with a side road, big Left and Right buttons appear at the edges of the screen. Tap one, or use the arrow keys or a controller button, to turn there. Nothing waits for you: if you do nothing, you keep going straight on your road.',
  fr: {
    title: 'Sortie libre : tournez à gauche ou à droite',
    description: 'Environ 300 m avant un carrefour avec une route transversale, de grands boutons Gauche et Droite apparaissent sur les bords de l’écran. Touchez-en un, ou utilisez les flèches du clavier ou un bouton de manette, pour y tourner. Rien ne vous attend : si vous ne faites rien, vous continuez tout droit sur votre route.',
  },
  es: {
    title: 'Salida libre: gira a la izquierda o a la derecha',
    description: 'Unos 300 m antes de un cruce con una carretera lateral, aparecen grandes botones Izquierda y Derecha en los bordes de la pantalla. Toca uno, o usa las flechas del teclado o un botón del mando, para girar allí. Nada te espera: si no haces nada, sigues recto por tu carretera.',
  },
}

export default entry
