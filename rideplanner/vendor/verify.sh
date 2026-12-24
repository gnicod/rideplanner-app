#!/usr/bin/env bash
# Rebuild the standalone release from the bundled, unmodified source.
set -euo pipefail
app=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
tar -xzf "$app/vendor/terrae-source.tar.gz"
version=$(node -p "require('./package.json').version")
archive="terrae-engine-$version.tgz"
url="https://github.com/gnicod/terrae/releases/download/v$version/$archive"
curl --fail --silent --show-error --location --retry 3 "$url" -o upstream.tgz
node --input-type=module - "$app" "$url" "$version" <<'JS'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const [, , root, url, version] = process.argv
const integrity = 'sha512-' + createHash('sha512').update(readFileSync('upstream.tgz')).digest('base64')
for (const dir of [root, root + '/backend']) {
  const pkg = JSON.parse(readFileSync(dir + '/package.json'))
  const lock = JSON.parse(readFileSync(dir + '/package-lock.json'))
  const engine = lock.packages['node_modules/@terrae/engine']
  assert.equal(pkg.dependencies['@terrae/engine'], url)
  assert.equal(engine.resolved, url)
  assert.equal(engine.version, version)
  assert.equal(engine.integrity, integrity)
}
JS
npm ci --no-audit
npm run typecheck
npm test -- --maxWorkers=2
npm pack --silent
mkdir expected actual
tar -xzf upstream.tgz -C expected
tar -xzf "$archive" -C actual
diff -qr expected actual
echo 'The standalone release matches both lockfiles and the rebuilt package.'
