// Cut the eight 5-second samples made by ride-video.mjs --jerseys in
// classification order. Labels sit below the horizon, clear of the rider.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const [, , folder, output] = process.argv
const captions = [
  ['Maillot jaune', '21', 'Paris · Tour Eiffel', 'ffdc48'],
  ['Maillot vert', '10', 'Ponts de la Caille', '59df81'],
  ['Maillot à pois', '18', 'Col du Tourmalet', 'ff6859'],
  ['Maillot blanc', '14', 'Cirque de Navacelles', 'ffffff'],
  ['Maglia rosa', '08', 'Ponte Real Ferdinando', 'ff99bc'],
  ['Maglia ciclamino', '11', 'Città di Castello', 'f851b9'],
  ['Maglia azzurra', '16', 'Passo di Gavia', '52b6ff'],
  ['Maglia bianca', '18', 'Lago di Tenno', 'ffffff'],
]
const videos = captions.map((_, i) => join(folder, i + 1 + '.mp4'))
const labels = captions.map(([jersey, stage, site, shade], i) => {
  const file = videos[i]
  const count = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=nb_frames', '-of', 'csv=p=0', file])
  if (Number(count) !== 120) throw Error('Expected 120 frames for ' + file)
  return [
    '[' + i + ':v]drawbox=x=30:y=602:w=378:h=88:color=0x10201e@0.91:t=fill',
    'drawbox=x=30:y=602:w=6:h=88:color=0x' + shade + ':t=fill',
    "drawtext=font='Noto Sans Bold':text='" + jersey + "':x=53:y=617:fontsize=28:fontcolor=white",
    "drawtext=font='Noto Sans':text='" +
      stage +
      '    /    ' +
      site +
      "':x=53:y=654:fontsize=18:fontcolor=0xe6ecdb[v" +
      i +
      ']',
  ].join(',')
})
const concat = captions.map((_, i) => '[v' + i + ']').join('') + 'concat=n=8:v=1:a=0[v]'
execFileSync(
  'ffmpeg',
  [
    '-y',
    '-loglevel',
    'error',
    '-filter_complex_threads',
    '2',
    ...videos.flatMap((file) => ['-threads', '1', '-i', file]),
    '-filter_complex',
    [...labels, concat].join(';'),
    '-map',
    '[v]',
    '-an',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-threads',
    '3',
    '-crf',
    '17',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    output,
  ],
  { stdio: 'inherit' },
)
