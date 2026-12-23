/** The user fields a public view may look at to name a route's author */
export interface AuthorSource {
  name?: string | null
  auth0Id?: string | null
  email?: string | null
}

/**
 * Display name shown next to a public or shared route, or null when there is no safe one.
 * Access tokens carry no name or email, so `users.name` often falls back to the Auth0
 * subject ('google-oauth2|1140…') or the email. Neither may leave the server.
 */
export function publicAuthorName(user?: AuthorSource | null): string | null {
  const name = user?.name?.trim()
  if (!name) return null
  if (name === user?.auth0Id || name === user?.email) return null
  // Auth0 subjects look like 'provider|id'; anything with an @ may be an email
  if (name.includes('|') || name.includes('@')) return null
  return name
}
