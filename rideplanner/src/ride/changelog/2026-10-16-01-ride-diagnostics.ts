import type { ChangelogEntry } from '../../config/changelog'

const entry: ChangelogEntry = {
  id: 'ride-2026-10-16-ride-diagnostics',
  date: '2026-10-16',
  type: 'new',
  title: 'Mark a problem while you ride',
  description: 'A small flag button next to pause sends us a picture and the last 30 seconds of figures when something looks wrong. Ride diagnostics are on by default in World v2 and can be turned off in Garage > Settings.',
  fr: {
    title: 'Signalez un problème pendant la sortie',
    description: 'Un petit drapeau à côté de pause nous envoie une image et les 30 dernières secondes de mesures quand quelque chose cloche. Les diagnostics sont activés par défaut dans le monde v2 et se coupent dans Garage > Réglages.',
  },
  es: {
    title: 'Marca un problema mientras pedaleas',
    description: 'Un pequeño botón de bandera junto a pausa nos envía una imagen y los últimos 30 segundos de datos cuando algo se ve mal. Los diagnósticos están activados por defecto en el mundo v2 y se desactivan en Garage > Ajustes.',
  },
}

export default entry
