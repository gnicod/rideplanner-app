# Run from rideplanner after installing both lockfiles.
import json
from pathlib import Path

supplements = json.loads(Path('tools/upstream-notices.json').read_text())
readme_notices = {'pgpass@1.0.5', 'pg-types@2.2.0', 'murmurhash-js@1.0.0'}

for base, output in [(Path('.'), Path('public/dependencies.txt')),
                     (Path('backend'), Path('backend/DEPENDENCIES.txt'))]:
    packages = json.loads((base / 'package-lock.json').read_text())['packages']
    rows = []
    notices = {}
    for location, data in sorted(packages.items()):
        if not location or data.get('dev'):
            continue
        folder = base / location
        name = location.split('node_modules/')[-1]
        version = data['version']
        key = name + '@' + version
        label = data.get('license', '')
        lookup = '@msgpackr-extract/*@' + version if name.startswith('@msgpackr-extract/') else key
        supplement = supplements.get(lookup)
        if supplement:
            text = supplement['source'] + '\n' + supplement['notice']
            notices.setdefault(text, []).append(key)
        if folder.is_dir():
            manifest = json.loads((folder / 'package.json').read_text())
            assert manifest['version'] == version, key
            label = label or manifest.get('license') or {
                '@mapbox/jsonlint-lines-primitives@2.0.2': 'MIT',
                'pause@0.0.1': 'MIT',
                'suncalc@2.0.2': 'BSD-2-Clause',
            }.get(key) or manifest['licenses'][0]['type']
            files = sorted(f for f in folder.iterdir() if f.is_file() and
                           f.name.lower().startswith(('license', 'licence', 'copying', 'notice')))
            if name == 'opening_hours':
                files.append(folder / 'LICENSES/LGPL-3.0-only.txt')
            if name == 'pause':
                notices.setdefault((folder / 'Readme.md').read_text().split('## License')[1].strip(), []).append(key)
                files = []
            for f in files:
                content = f.read_text(errors='replace').strip()
                if content:
                    notices.setdefault(content, []).append(key)
            if key in readme_notices:
                readme = (folder / 'README.md').read_text()
                text = readme[readme.index('Copyright (c)'):].strip()
                assert 'Permission is hereby granted' in text and 'SOFTWARE.' in text, key
                notices.setdefault(text, []).append(key)
            elif not files and name != 'pause' and not supplement:
                raise RuntimeError('Review missing notice for ' + key)
        elif not data.get('optional'):
            raise RuntimeError('Missing ' + key)
        if not label:
            raise RuntimeError('Missing license for ' + key)
        source = f'https://www.npmjs.com/package/{name}/v/{version}'
        if data.get('resolved', '').startswith('file:vendor/'):
            source = 'rideplanner/vendor/ (included source and patch)'
        rows.append(f'{key}  {label}  {source}')
    output.write_text('Runtime dependencies including platform options\n\n' +
                      '\n'.join(sorted(rows)) + '\n\n' +
                      '\n\n'.join(', '.join(names) + '\n' + body for body, names in notices.items()) + '\n')
