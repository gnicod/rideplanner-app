const en = {
  season: 'Season', event: 'Race', stage: 'Stage', flat: 'Flat', tt: 'Time trial', hilly: 'Hilly', mountain: 'Mountain',
  race: 'Ride', send: 'Send the team', resume: 'Resume', release: 'Leave start', next: 'Advance', yourTeam: 'Your team',
  table: 'Team standings', pts: 'pts', ahead: 'Next up', calendar: 'Full calendar', less: 'Show less', all: 'All teams',
  gap: 'behind', noPoints: 'First points up for grabs', rule: 'Only the best finisher per team scores on each stage and in the final overall standings.',
  today: 'Next race day', complete: 'Season complete', restart: 'New season', result: 'Race result', simulated: 'Team result',
  wins: 'Team wins', rides: 'Ridden', best: 'Best finish', team: 'Team', place: 'Your finish', winner: 'Winner',
  day: 'race day', days: 'race days', captain: 'Captain', overall: 'Overall', time: 'Ride time', back: 'Back to season',
  sendOne: 'Your team will race this stage without you.', sendMany: 'The team will cover',
  confirm: 'Simulate', cancel: 'Cancel', until: 'Advance to', history: 'Results', jump: 'Advance to date',
  local: 'Saved on this device', blocked: 'Could not load or save your season. Check storage and reload this page.',
  clash: 'You already rode today. Your second squad can take this start.', podium: 'Final standings',
  advice: 'Ride or send your team. Courses are unofficial, shortened adaptations.', seasonEnd: 'View final standings',
}
const fr: typeof en = {
  season: 'Saison', event: 'Course', stage: 'Étape', flat: 'Plat', tt: 'Contre-la-montre', hilly: 'Vallonné', mountain: 'Montagne',
  race: 'Courir', send: 'Envoyer l’équipe', resume: 'Reprendre', release: 'Quitter le départ', next: 'Avancer', yourTeam: 'Votre équipe',
  table: 'Classement par équipes', pts: 'pts', ahead: 'À venir', calendar: 'Calendrier complet', less: 'Réduire', all: 'Toutes les équipes',
  gap: 'de retard sur', noPoints: 'Premiers points en jeu', rule: 'Seul le meilleur coureur de chaque équipe marque des points à chaque étape et au général final.',
  today: 'Prochaine course', complete: 'Saison terminée', restart: 'Nouvelle saison', result: 'Résultat', simulated: 'Résultat de l’équipe',
  wins: 'Victoires d’équipe', rides: 'Départs', best: 'Meilleur résultat', team: 'Équipe', place: 'Votre place', winner: 'Vainqueur',
  day: 'jour de course', days: 'jours de course', captain: 'Leader', overall: 'Général', time: 'Durée', back: 'Retour à la saison',
  sendOne: 'Votre équipe prendra le départ sans vous.', sendMany: 'Votre équipe disputera',
  confirm: 'Simuler', cancel: 'Annuler', until: 'Avancer au', history: 'Résultats', jump: 'Avancer à cette date',
  local: 'Sur cet appareil', blocked: 'Saison indisponible. Vérifiez le stockage et rechargez la page.',
  clash: 'Vous avez déjà couru ce jour-là. Votre deuxième équipe peut prendre le départ.', podium: 'Classement final',
  advice: 'Courez ou envoyez votre équipe. Les parcours sont raccourcis et non officiels.', seasonEnd: 'Voir le classement final',
}
const es: typeof en = {
  season: 'Temporada', event: 'Carrera', stage: 'Etapa', flat: 'Llano', tt: 'Contrarreloj', hilly: 'Media montaña', mountain: 'Montaña',
  race: 'Correr', send: 'Enviar al equipo', resume: 'Continuar', release: 'Dejar la salida', next: 'Avanzar', yourTeam: 'Tu equipo',
  table: 'Clasificación por equipos', pts: 'pts', ahead: 'Próximas carreras', calendar: 'Calendario completo', less: 'Ver menos', all: 'Todos los equipos',
  gap: 'por detrás de', noPoints: 'Primeros puntos en juego', rule: 'Solo puntúa el mejor ciclista de cada equipo en cada etapa y en la general final.',
  today: 'Próxima carrera', complete: 'Temporada terminada', restart: 'Nueva temporada', result: 'Resultado', simulated: 'Resultado del equipo',
  wins: 'Victorias de equipo', rides: 'Salidas', best: 'Mejor resultado', team: 'Equipo', place: 'Tu puesto', winner: 'Ganador',
  day: 'día de carrera', days: 'días de carrera', captain: 'Líder', overall: 'General', time: 'Duración', back: 'Volver a la temporada',
  sendOne: 'Tu equipo correrá esta etapa sin ti.', sendMany: 'Tu equipo disputará',
  confirm: 'Simular', cancel: 'Cancelar', until: 'Avanzar al', history: 'Resultados', jump: 'Avanzar a esta fecha',
  local: 'En este dispositivo', blocked: 'No se pudo acceder a la temporada. Comprueba el almacenamiento y recarga la página.',
  clash: 'Ya has corrido hoy. Tu segundo equipo puede tomar la salida.', podium: 'Clasificación final',
  advice: 'Corre o envía a tu equipo. Los recorridos son versiones abreviadas no oficiales.', seasonEnd: 'Ver clasificación final',
}
export function seasonWords(language: string) {
  return language.startsWith('fr') ? fr : language.startsWith('es') ? es : en
}
