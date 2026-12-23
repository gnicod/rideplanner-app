"""Run python3 tools/brand-icons.py [--check] with Pillow and rsvg-convert installed.

The source is public/favicon.svg, the exact homepage mark. Keep standalone
builds independent of hosted/ and update the static landing copy when present.
"""
from io import BytesIO
from pathlib import Path
import subprocess
import sys

from PIL import Image

public = Path(__file__).resolve().parents[1] / 'public'
source = (public / 'favicon.svg').read_text()


def emit(path, data):
    if '--check' in sys.argv:
        if path.read_bytes() != data:
            sys.exit(f'Stale icon: {path}')
    else:
        path.write_bytes(data)


def render(svg, size):
    return subprocess.check_output(
        ['rsvg-convert', '--width', str(size)], input=svg.encode())


def icons(folder, svg):
    if folder != public:
        emit(folder / 'icon.svg', svg.encode())
    for size in (192, 512):
        emit(folder / f'icon-{size}.png', render(svg, size))
    # iOS rounds the tile itself. Maskable icons also need a full-bleed
    # background and the complete mark within the central 40% radius.
    opaque = svg.replace(' rx="15"', '')
    emit(folder / 'apple-touch-icon.png', render(opaque, 180))
    padded = opaque.replace('  <path', '  <g transform="translate(6.4 6.4) scale(.8)"><path', 1)
    emit(folder / 'maskable-512.png', render(padded.replace('</svg>', '</g></svg>'), 512))


landing = public.parents[1] / 'hosted/site/landing'
if landing.is_dir():
    emit(landing / 'rideplanner.svg', source.encode())

icons(public, source)
# Retain the lime Ride tile and the inverse Companion treatment.
icons(public / 'ride', source.replace('#062b35', '#d9ff67').replace('#fff"', '#122d29"'))
icons(public / 'companion', source.replace('#062b35', '#102523').replace('#fff"', '#d9ff67"'))

ico = BytesIO()
Image.open(BytesIO(render(source, 64))).save(ico, 'ICO', sizes=[(16, 16), (32, 32), (48, 48)])
emit(public / 'favicon.ico', ico.getvalue())
