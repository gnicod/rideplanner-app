# Licensing and attribution

The original RidePlanner application, API and engine code and our own generated artwork included in the source export are licensed under GNU AGPL version 3 only. See LICENSE. Contributor history includes ovski and gnicod and records AI-assisted work.

This license grants no trademark rights. Third-party dependencies retain their own licenses. The public source export excludes personal ride data, third-party media and geographic datasets. Supply separately cleared data and preserve the applicable credits when enabling these features.

Preserve rideplanner/public/third-party-licenses.txt. Keep OpenStreetMap attribution and its Open Database License link visible on maps. See https://www.openstreetmap.org/copyright and the individual data providers' terms. A provider URL does not grant permission to redistribute its tiles.

For hosted releases provide a prominent source link to the corresponding build, including build scripts, changes and required notices.

The [browser dependency inventory](rideplanner/public/dependencies.txt) and [API inventory](rideplanner/backend/DEPENDENCIES.txt) list runtime lockfile versions and include license files found in the installed packages. Run python3 tools/notices.py in rideplanner/ after installing both trees. Platform-specific packages vary by host. For packages that omit a separate license file, the generator includes the license from the package README or a [version-specific upstream notice](rideplanner/tools/upstream-notices.json). Check those sources when upgrading dependencies. Keep the opening_hours source and replacement instructions in [third-party licenses](rideplanner/public/third-party-licenses.txt) available.

Included visual assets comprise the application icons, in-engine world thumbnails and original generated model libraries. No rights to external map tiles, third-party logos, geographic databases or personal ride recordings are granted.

The [Terrae engine distribution](rideplanner/vendor/README.md) includes the AGPL-3.0-only Terrae 0.3.1 source, RidePlanner patch, tests and packaged dependency. The cycling and fictional-world extensions live in rideplanner/packages.
