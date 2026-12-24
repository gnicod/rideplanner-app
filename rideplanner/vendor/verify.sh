#!/usr/bin/env bash
# Rebuild the npm dependency from the accompanying source in isolation.
set -euo pipefail
vendor=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
tar -xzf "$vendor/terrae-0.3.1-source.tar.gz"
git apply "$vendor/terrae-engine-0.3.2-ride.0.patch"
git apply "$vendor/terrae-engine-0.3.2-ride.3.patch"
git apply "$vendor/terrae-engine-0.3.2-ride.5.patch"
git apply "$vendor/terrae-engine-0.3.2-ride.6.patch"
git apply "$vendor/terrae-engine-0.3.2-ride.7.patch"
npm ci --no-audit
npm run typecheck
npm test -- --maxWorkers=2
package=$(npm pack --silent)
mkdir expected actual
tar -xzf "$vendor/$package" -C expected
tar -xzf "$package" -C actual
diff -qr expected actual
echo 'Terrae package contents match the bundled dependency.'
