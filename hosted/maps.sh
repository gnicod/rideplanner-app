#!/bin/sh
set -eu
case "${VITE_GOOGLE_MAPS_API_KEY:-}" in
  *[!A-Za-z0-9_-]*) exit 1 ;;
esac
find /usr/share/nginx/html/assets -name '*.js' -exec \
  sed -i "s|__GMAPS_KEY_PLACEHOLDER__|${VITE_GOOGLE_MAPS_API_KEY:-}|g" {} +
