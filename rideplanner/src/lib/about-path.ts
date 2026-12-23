/** The static /about page in the app's language (about/copy.ts holds the three pages) */
export function aboutPath(language: string | undefined): string {
  if (language?.startsWith('fr')) return '/fr/about'
  if (language?.startsWith('es')) return '/es/about'
  return '/about'
}
