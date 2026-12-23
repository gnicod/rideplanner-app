import type { ChangelogEntry } from '../../config/changelog'

const entry: ChangelogEntry = {
  id: 'ride-save-early',
  date: '2026-12-17',
  type: 'improved',
  title: 'Save a ride when you finish early',
  description: 'Choose End workout to save the time you rode, continue your workout or switch to free riding. Reopening the same route also lets you save an unfinished recording without reconnecting your trainer.',
  fr: {
    title: 'Enregistrez une sortie écourtée',
    description: 'Choisissez Terminer la séance pour enregistrer le temps parcouru, poursuivre la séance ou passer en sortie libre. Rouvrez le même parcours pour enregistrer une sortie inachevée sans reconnecter le home trainer.',
  },
  es: {
    title: 'Guarda tu salida aunque termines antes',
    description: 'Pulsa Terminar el entrenamiento para guardar el tiempo pedaleado, continuar la sesión o pasar a modo libre. Vuelve a abrir la misma ruta para guardar una salida pendiente sin reconectar el rodillo.',
  },
}

export default entry
