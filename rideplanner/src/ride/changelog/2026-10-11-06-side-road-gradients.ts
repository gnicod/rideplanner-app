import type { ChangelogEntry } from '../../config/changelog'

const entry: ChangelogEntry = {
  id: 'ride-2026-10-11-side-road-gradients',
  date: '2026-10-11',
  type: 'fixed',
  title: 'Side roads with real gradients',
  description: 'The roads around you no longer climb walls. A side road used to follow the bumps of the ground map, so on a hillside or where it met your road it could look like 40 to 70%. Now every road keeps its real gradient, never steeper than a public road (25%), a farm track (30%) or a footpath (45%), and meets your road on the level.',
  fr: {
    title: 'Des routes autour avec de vraies pentes',
    description: 'Les routes autour de vous ne grimpent plus de murs. Une route secondaire suivait les bosses de la carte du relief : à flanc de montagne ou là où elle rejoignait votre route, elle pouvait sembler à 40 ou 70 %. Maintenant chaque route garde sa vraie pente, jamais plus raide qu’une route (25 %), un chemin agricole (30 %) ou un sentier (45 %), et rejoint votre route à niveau.',
  },
  es: {
    title: 'Carreteras laterales con pendientes reales',
    description: 'Las carreteras a tu alrededor ya no suben paredes. Una carretera lateral seguía los baches del mapa del relieve: en una ladera o donde se unía a tu carretera podía parecer del 40 o el 70 %. Ahora cada carretera mantiene su pendiente real, nunca más empinada que una carretera (25 %), una pista agrícola (30 %) o un sendero (45 %), y se une a tu carretera a nivel.',
  },
}

export default entry
