import type { ChangelogEntry } from '../../config/changelog'

const entry: ChangelogEntry = {
  id: 'ride-companion-keep-awake',
  date: '2026-12-17',
  type: 'improved',
  title: 'Keep Companion awake',
  description: 'Companion asks your phone to keep the screen on while you pair, wait for a ride or pedal. It asks again when you return to the app. Battery saver may still dim the screen.',
  fr: {
    title: 'Gardez Companion à l’écran',
    description: 'Companion demande à votre téléphone de garder l’écran allumé pendant la connexion, l’attente et la sortie. La demande est renouvelée à votre retour dans l’appli. Le mode économie d’énergie peut encore réduire la luminosité.',
  },
  es: {
    title: 'Mantén la pantalla encendida con Companion',
    description: 'Companion pide al móvil que mantenga la pantalla encendida mientras conectas, esperas o pedaleas. Vuelve a pedirlo al regresar a la aplicación. El ahorro de batería puede reducir el brillo.',
  },
}

export default entry
