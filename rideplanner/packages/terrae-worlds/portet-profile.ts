// One sector grid for the timed ride, summit furniture and camera turn.
// Sector 17 of 28 falls within 0.07% of the Tourmalet GPX station.
export const tourmalet = { sector: 17, altitude: 2115 }
export const portetGrades = [
  0, 1, 1, 2, 4, 6, 8, 9, // Soulor
  -8, -7, -4, -1, 0, 3, // Luz
  7, 9, 10, // Tourmalet
  -10, -9, -6, // La Mongie
  6, 8, -7, -5, // Hourquette and the valley
  7, 10, 11, 10, // Portet
]
export const tourmaletFraction = tourmalet.sector / portetGrades.length

// Keep the full 108 m gallery below the Hourquette, even when lower
// power compresses the descent into less than a kilometre. The normal
// course has 1,290 m left at the saddle and needs no correction.
export const hourquetteFraction = 22 / portetGrades.length
export function galleryShift(length: number) {
  return Math.max(0, 1120 + 126 - length * (1 - hourquetteFraction))
}
