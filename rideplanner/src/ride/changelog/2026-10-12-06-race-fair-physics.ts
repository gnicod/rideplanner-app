import type { ChangelogEntry } from '../../config/changelog'

const entry: ChangelogEntry = {
  id: 'ride-2026-10-12-race-fair-physics',
  date: '2026-10-12',
  type: 'fixed',
  title: 'Races: the AI riders lose their last small perks',
  description: 'We checked the race for any hidden help to the AI riders and removed what we found. On gravel, cobbles and dirt they now roll as hard as you do (they used to roll as if on asphalt). Sitting on a fast wheel above 54 km/h, in a descent or a lead-out train, now costs them the real price. On average they now recover their battery as fast as you and have the same air drag as you. Their legs are still built from your FTP and weight: if the field feels too strong, check the FTP in your profile.',
  fr: {
    title: 'Courses : les coureurs IA perdent leurs derniers petits avantages',
    description: 'Nous avons cherché dans la course toute aide cachée aux coureurs IA et retiré ce que nous avons trouvé. Sur gravier, pavés et terre, ils roulent maintenant aussi dur que vous (ils roulaient comme sur l’asphalte). Rester dans une roue rapide au-dessus de 54 km/h, en descente ou dans un train de sprint, leur coûte maintenant son vrai prix. En moyenne, ils récupèrent maintenant leur batterie aussi vite que vous et ont la même traînée que vous. Leurs jambes sont toujours calculées à partir de votre FTP et de votre poids : si le peloton vous semble trop fort, vérifiez la FTP de votre profil.',
  },
  es: {
    title: 'Carreras: los corredores IA pierden sus últimas pequeñas ventajas',
    description: 'Revisamos la carrera en busca de cualquier ayuda oculta a los corredores IA y quitamos lo que encontramos. En grava, adoquines y tierra ahora ruedan tan duro como tú (antes rodaban como sobre asfalto). Ir a rueda rápida por encima de 54 km/h, en bajada o en un tren de sprint, ahora les cuesta su precio real. De media, ahora recuperan la batería tan rápido como tú y tienen la misma resistencia al aire que tú. Sus piernas siguen calculándose a partir de tu FTP y tu peso: si el pelotón te parece demasiado fuerte, revisa el FTP de tu perfil.',
  },
}

export default entry
