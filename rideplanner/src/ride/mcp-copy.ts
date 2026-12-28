const en = {
  open: 'Connect Ride MCP', hint: 'Use a local AI assistant to review training, plan workouts and prepare for races.',
  guide: 'Setup guide', intro: 'Ask your local MCP client to check your Ride connection. Enter its one-time code here on the same computer. Only use a client you trust.',
  share: 'While this tab is open, your client can read activity summaries, power and heart rate metrics, race results and training plans.',
  connected: 'Connected', connecting: 'Connecting', disconnected: 'Disconnected', retry: 'Disconnected. Request a fresh code from your MCP client.',
  device: 'This device', account: 'Signed-in account', login: 'Sign in to use account history',
  code: 'Pairing code', edits: 'Allow edits to my training plan', warning: 'The client can save changes without another prompt.',
  connect: 'Connect', disconnect: 'Disconnect', back: 'Return to Coach and disconnect',
}
const fr: typeof en = {
  open: 'Connecter Ride MCP', hint: 'Utilisez un assistant IA local pour analyser vos entraînements, planifier vos séances et préparer vos courses.',
  guide: 'Guide de configuration', intro: 'Demandez à votre client MCP local de vérifier votre connexion Ride. Saisissez ici son code à usage unique sur le même ordinateur. Utilisez uniquement un client de confiance.',
  share: 'Tant que cet onglet reste ouvert, votre client peut lire vos résumés d’activité, données de puissance et de fréquence cardiaque, résultats et plans d’entraînement.',
  connected: 'Connecté', connecting: 'Connexion en cours', disconnected: 'Déconnecté', retry: 'Déconnecté. Demandez un nouveau code à votre client MCP.',
  device: 'Cet appareil', account: 'Compte connecté', login: 'Se connecter pour utiliser l’historique du compte',
  code: 'Code de jumelage', edits: 'Autoriser la modification de mon plan', warning: 'Le client peut enregistrer les modifications sans autre confirmation.',
  connect: 'Connecter', disconnect: 'Déconnecter', back: 'Revenir au coach et déconnecter',
}
const es: typeof en = {
  open: 'Conectar Ride MCP', hint: 'Usa un asistente de IA local para analizar tu entrenamiento, planificar sesiones y preparar carreras.',
  guide: 'Guía de configuración', intro: 'Pide a tu cliente MCP local que compruebe la conexión con Ride. Introduce aquí el código de un solo uso en el mismo ordenador. Usa solo clientes de confianza.',
  share: 'Mientras esta pestaña esté abierta, el cliente podrá leer resúmenes de actividad, potencia, frecuencia cardíaca, resultados y planes de entrenamiento.',
  connected: 'Conectado', connecting: 'Conectando', disconnected: 'Desconectado', retry: 'Desconectado. Pide otro código al cliente MCP.',
  device: 'Este dispositivo', account: 'Cuenta conectada', login: 'Inicia sesión para ver el historial de la cuenta',
  code: 'Código de vinculación', edits: 'Permitir cambios en mi plan', warning: 'El cliente puede guardar cambios sin pedir otra confirmación.',
  connect: 'Conectar', disconnect: 'Desconectar', back: 'Volver al entrenador y desconectar',
}
export const mcpCopy = (language: string) => language.startsWith('fr') ? fr : language.startsWith('es') ? es : en
export const mcpGuide = 'https://github.com/gnicod/rideplanner-app/tree/main/rideplanner/mcp'
