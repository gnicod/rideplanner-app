import { banks, type Stage } from './tour-banks'
import { tourSites } from './tour-sites'

const white = '#fff9e8'
const red = '#dd1736'
const blue = '#1355b4'
const gold = '#ffcb26'
const black = '#171a28'

// Draw in the proportions of the flying cloth. The atlas itself is square.
// These are supporter designs, with bold shapes that work from either side.
export function supporterFlag(c: CanvasRenderingContext2D, key: Stage, size: number) {
  c.save()
  c.scale(size / 640, size / 384)
  const rect = (ink: string, x = 0, y = 0, w = 640, h = 384) => {
    c.fillStyle = ink
    c.fillRect(x, y, w, h)
  }
  const dot = (ink: string, x: number, y: number, r: number) => {
    c.fillStyle = ink
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
  }
  const path = (ink: string, shape: string) => {
    c.fillStyle = ink
    c.fill(new Path2D(shape))
  }
  const cross = (bg: string, ink: string) => {
    rect(bg)
    rect(ink, 282, 0, 76)
    rect(ink, 0, 154, 640, 76)
  }

  switch (key) {
    case 'gt-carlisle':
      rect('#0966bb')
      path(white, 'M0 -43L640 341V427L0 43Z M0 341L640 -43V43L0 427Z')
      // The overlapping diagonals need a solid centre regardless of winding.
      path(white, 'M248 192L320 149L392 192L320 235Z')
      break
    case 'gt-mersey':
    case 'gt-milano':
      cross(white, red)
      break
    case 'gt-sallanches':
    case 'gt-saisies':
      cross(red, white)
      break
    case 'gt-cardiff':
      rect(white)
      rect('#07834e', 0, 192)
      // A Welsh dragon with a forked tongue, ribbed wing and spade tail.
      path(
        red,
        'M91 117L121 98L162 97L181 77L174 104L226 82L207 117L239 117L221 134L245 145L220 159L243 181Q259 189 290 174Q366 155 419 185C470 220 517 200 489 171C443 128 465 76 536 72L530 46L586 81L525 116L534 91C480 100 496 128 522 158C557 206 509 262 436 222Q428 246 467 267L475 302L502 319H418L430 307L446 301L438 283L384 260L363 228L302 237L271 228L249 264L204 279L196 301L210 316H129L148 299L171 297L181 256L213 231Q152 219 184 144L153 128L129 139L102 135L111 124Z',
      )
      path(
        red,
        'M294 192L252 139L263 36L277 61Q357 98 447 41L428 79L464 94Q407 93 421 126Q372 114 386 158L339 139L350 177Z M181 200L134 197L115 166L129 154L100 158L76 182L101 182L119 224L198 234Z M347 222L348 266L316 294L282 297L259 316H343L341 300L394 271L397 220Z M111 127L70 133L56 120L60 144L40 153L77 148Z',
      )
      path('#941937', 'M280 77L301 160L295 99L348 135L305 88L396 107Z')
      dot(gold, 147, 108, 6)
      break
    case 'gt-plumelec':
      rect(white)
      for (let j = 0; j < 9; j += 2) rect(black, 0, (384 * j) / 9, 640, 43)
      rect(white, 0, 0, 292, (384 * 5) / 9)
      for (let row = 0; row < 3; row++) {
        for (let i = 0; i < (row === 1 ? 3 : 4); i++) {
          c.save()
          c.translate(42 + 69 * i + (row === 1 ? 34 : 0), 32 + 65 * row)
          path(black, 'M0 -5L18 24L6 19L0 28L-6 19L-18 24Z')
          for (const x of [-11, 0, 11]) dot(black, x, x ? -7 : -18, 5)
          c.restore()
        }
      }
      break
    case 'gt-koper':
      rect(white)
      rect('#164eb0', 0, 128)
      rect('#e42c3e', 0, 256)
      path(red, 'M107 74Q165 46 223 74L218 146Q210 185 165 205Q120 185 112 146Z')
      path('#164eb0', 'M113 72Q165 49 217 72L212 144Q205 180 165 198Q125 180 118 144Z')
      path(white, 'M121 145L143 111L150 122L165 96L180 122L187 111L209 145Q173 192 165 191Q139 182 121 145Z')
      for (const y of [146, 157]) {
        c.translate(0, y)
        path(
          blue,
          'M124 0Q134 7 145 0Q153 -6 165 0Q175 7 185 0Q195 -6 206 0V6Q195 0 185 6Q175 13 165 6Q153 0 145 6Q134 13 124 6Z',
        )
        c.translate(0, -y)
      }
      for (const x of [147, 165, 183]) dot(gold, x, x === 165 ? 87 : 72, 5)
      break
    case 'gt-peyrou':
    case 'gt-mende':
    case 'gt-albi':
    case 'gt-capitole':
    case 'gt-portet':
    case 'gt-laruns':
      rect('#d01c31')
      c.translate(320, 192)
      for (let j = 0; j < 4; j++) {
        c.rotate(Math.PI / 2)
        c.strokeStyle = gold
        c.lineWidth = 16
        c.beginPath()
        c.moveTo(-26, -26)
        c.lineTo(-56, -111)
        c.lineTo(0, -146)
        c.lineTo(56, -111)
        c.lineTo(26, -26)
        c.stroke()
        for (const x of [-56, 0, 56]) dot(gold, x, x ? -111 : -146, 17)
      }
      break
    case 'gt-sacre-coeur':
      rect('#134695')
      rect('#e1233b', 320)
      break
    default: {
      // Local supporters' club silk. Use the same pigments as the village
      // and the stage profile rather than unrelated national tricolours.
      const { flags, motif } = tourSites[key]
      const [sky, sun, land] = flags
      rect(sky)
      dot(sun, 428, 157, 97)
      if (banks[key][2] === 'pass' || motif === 'chalet' || motif === 'pines') {
        path(land, 'M0 271L105 177L167 238L311 58L491 258L553 170L640 248V384H0Z')
        path(white, 'M226 164L311 58L405 162L339 137L313 169L294 139Z')
      } else if (motif === 'fishing' || key === 'gt-napoli') {
        for (let i = 0; i < 3; i++) {
          c.translate(0, 52)
          path(i === 1 ? white : land, 'M0 145Q84 88 164 145T322 145T480 145T640 145V384H0Z')
        }
      } else {
        path(land, 'M0 136Q158 102 334 207T640 185V384H0Z')
        path(white, 'M0 226Q165 170 344 249T640 206V248Q537 341 323 280T0 312Z')
      }
    }
  }
  c.restore()
}
