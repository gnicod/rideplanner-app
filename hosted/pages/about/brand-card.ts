// All three 1200×630 About cards have the same 60px logo slot on ink.
// Keep the original localized wordmark, headline and profile untouched.
export function brandCard(card: string, logo: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630">
    <image width="1200" height="630" xlink:href="data:image/png;base64,${card}"/>
    <rect x="56" y="56" width="60" height="60" fill="#15181d"/>
    <image x="56" y="56" width="56" height="56" xlink:href="data:image/svg+xml;base64,${logo}"/>
  </svg>`
}
