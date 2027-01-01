// Single brush strokes in an 8 by 14 grid. Stretch the letters along
// the climb so they read from a bike looking almost along the tarmac.
const strokes: Record<string, number[][]> = {
  A: [[0,14, 3.8,0, 4.7,0, 8,14], [1.4,9, 6.8,8.5]],
  B: [[0,14, 0,0, 5,0, 7.5,1.8, 7.2,5, 5,6.6, .3,7], [5,6.6, 8,8.6, 7.6,12.4, 5,14, 0,14]],
  C: [[8,2, 6.3,0, 2.4,.2, .4,3, 0,9.6, 1.8,13.3, 5,14, 8,12]],
  D: [[0,14, .3,0, 4.6,.1, 7.8,3, 8,9, 6,13, 3,14, 0,14]],
  E: [[8,0, 0,.3, 0,14, 8,13.5], [.2,7, 6,6.5]],
  F: [[8,0, .3,0, 0,14], [0,7.6, 6.3,7]],
  G: [[8,2, 6,0, 2.4,.3, .2,3.8, 0,10, 2,14, 6,13.8, 8,11, 8,7.3, 4.5,7.3]],
  H: [[.3,0, 0,14], [8,0, 7.6,14], [0,7.3, 8,6.5]],
  I: [[1.8,0, 1.5,14]],
  J: [[3,0, 8,0, 7.7,11, 5.3,14, 2,13.6, 0,11]],
  K: [[0,0, .2,14], [8,0, .4,8], [3,5.6, 8,14]],
  L: [[.4,0, 0,14, 8,13.6]],
  M: [[0,14, .3,0, 4.2,8, 8,0, 8,14]],
  N: [[0,14, .2,0, 7.7,14, 8,0]],
  O: [[4,0, 1.3,1, 0,5, .2,11, 2.3,14, 6,13.6, 8,10, 7.9,3, 6,0, 4,0]],
  P: [[0,14, .1,0, 5.6,0, 8,2.4, 7.8,6, 5,8, .3,8.2]],
  Q: [[4,0, 1,1.2, 0,5.3, .3,11, 2,13.8, 6,13.5, 8,10, 7.9,3, 6,0, 4,0], [5,10, 8.6,14.4]],
  R: [[0,14, .1,0, 5.6,0, 8,2.4, 7.7,5.6, 5,7.3, .2,7.6], [3.7,7.5, 8,14]],
  S: [[8,1.4, 6,0, 2,.2, 0,2.5, .5,5, 7,8, 8,10.6, 6,13.7, 2.4,14, 0,12.3]],
  T: [[0,.4, 8,0], [4.1,.2, 3.7,14]],
  U: [[0,0, .2,11.3, 2,14, 6,13.7, 7.8,11, 8,0]],
  V: [[0,0, 3.8,14, 4.4,14, 8,0]],
  W: [[0,0, .8,14, 4,7, 7.4,14, 8,0]],
  X: [[0,0, 8,14], [8,0, 0,14]],
  Y: [[0,0, 3.8,7, 8,0], [3.8,7, 3.6,14]],
  Z: [[0,.4, 8,0, 0,14, 8,13.6]],
  '!': [[1.7,0, 1.3,9], [1.3,13, 1.4,14]],
  '’': [[1.9,-.6, .6,2.6]],
  '-': [[0,7.3, 6,7]],
  ' ': [],
}
const accents: Record<string, number[]> = {
  '\u0301': [3,-2, 6,-3.6],
  '\u0300': [2,-3.6, 5,-2],
  '\u0302': [1,-2, 4,-3.6, 7,-2],
}
function width(letter: string) {
  return 'I!’ '.includes(letter) ? 3 : letter === '-' ? 6 : 8
}

export function paintLettering(c: CanvasRenderingContext2D, text: string, ink: string, random: () => number) {
  const letters = Array.from(text.replaceAll("'", '’'), ch => ch.normalize('NFD'))
  if (letters.some(([ch, mark]) => !strokes[ch] || (mark && !accents[mark]))) {
    // Preserve the full local spelling if a new route needs other glyphs.
    c.save()
    c.font = 'italic 900 142px sans-serif'
    c.textAlign = 'center'
    c.scale(1, 1.55)
    c.fillStyle = ink
    c.fillText(text, 0, 39, 334)
    c.restore()
    return
  }
  // Use two lines when a long place name would crush the brush strokes.
  // Break at the word boundary closest to the middle of the name.
  let split = -1
  if (letters.length > 11) {
    for (let i = 0; i < letters.length; i++) {
      if (letters[i] === ' ' && Math.abs(2 * i - letters.length) < Math.abs(2 * split - letters.length)) split = i
    }
  }
  c.save()
  c.lineCap = c.lineJoin = 'round'
  c.strokeStyle = ink
  if (split < 0) {
    if (letters.length > 11) c.scale(1, .74)
    paintRow(c, letters, random)
  } else {
    c.translate(0, -50)
    c.scale(1, .5)
    paintRow(c, letters.slice(0, split), random)
    c.translate(0, 200)
    paintRow(c, letters.slice(split + 1), random)
  }
  c.restore()
}

function paintRow(c: CanvasRenderingContext2D, letters: string[], random: () => number) {
  const span = letters.reduce((sum, ch) => sum + width(ch[0]) + 4.6, -4.6)
  const sx = Math.min(10, 305 / span)
  let x = -span * sx / 2
  for (const [ch, mark] of letters) {
    c.save()
    c.translate(x, -70 + random() * 12)
    c.transform(sx, random() * .75 - .375, -(.36 + random() * .69), 10.1 + random() * 1.3, 0, 0)
    function stroke(points: number[], weight: number) {
      c.lineWidth = weight
      c.beginPath()
      c.moveTo(points[0], points[1])
      for (let j = 2; j < points.length; j += 2) c.lineTo(points[j], points[j + 1])
      c.stroke()
    }
    for (const points of strokes[ch]) stroke(points, 2.2 + random() * .39)
    if (mark) stroke(accents[mark], 1.25)
    c.restore()
    x += sx * (width(ch) + 4.6)
  }
}
