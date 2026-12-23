# Contributing

Open an issue for significant design changes. Submit focused pull requests with tests and reproduction steps. Use TypeScript, relative imports, two spaces and single quotes. Keep the Terrae engine independent of the application. Follow the build instructions in rideplanner/README.md.

Submit only work you are authorized to contribute under the project's applicable license. Include source, license and attribution for assets and data. Replace rider data with synthetic fixtures. Never submit API keys, personal ride recordings or production configuration.

For private reports follow SECURITY.md.

## Check a change

Create a topic branch from main. From rideplanner/ run the following with a clean environment.

    npm ci
    npm test -- --maxWorkers=2
    npm run test:tools -- --maxWorkers=2
    node tools/engine-boundary.mjs --check
    node tools/engine-boundary.mjs --starter
    npm run build
    npm run build:static
    node tools/terrae-size.mjs dist
    npm --prefix e2e ci
    (cd e2e && npx playwright install chromium)
    npm --prefix e2e test

From rideplanner/backend/ run npm ci, npm run build and npm test -- --runInBand. Keep tests independent of real accounts and paid services.

Explain the change and how you tested it in your pull request. Include screenshots for visual changes using synthetic data. Keep production credentials and deployment workflows out of pull requests. Check [architecture](ARCHITECTURE.md) before changing engine imports.

## Upgrading Terrae

The [engine source and build instructions](rideplanner/vendor/README.md) are included. Keep cycling and world extensions in RidePlanner. For an engine upgrade, include the new source, license, tests and any patches alongside the npm archive. Update the filenames in `vendor/verify.sh`.

From `rideplanner/`, set VERSION to the new package version and run

    bash vendor/verify.sh
    npm install --save-exact "./vendor/terrae-engine-$VERSION.tgz"
    npm ci
    python3 tools/notices.py
    npm run build
    npm --prefix e2e test -- --worlds

Remove the superseded archive and commit the new one with the manifests and notices. Review the peer ranges of both extensions for each minor version before 1.0. Use the supported package exports in production. The tooling subpaths are reserved for offline builds, diagnostics and the scene testbed.

Set TERRAE_DIR to the absolute path of a separate Terrae checkout before regenerating shared Blender models. Review and commit shared geometry there. Keep regional outputs here.

## Releasing the application

Develop on topic branches here and merge into `main`. After the full CI suite
passes on the current main commit, GitHub Actions advances `verified` by
fast-forward. Leave that branch to CI. The hosted service consumes verified
revisions independently. Pull requests and forks cannot start a deployment
through this workflow.
