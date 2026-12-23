#!/usr/bin/env bash
set -euo pipefail
: "${VITE_API_URL:?}" "${VITE_AUTH0_DOMAIN:?}" "${VITE_AUTH0_CLIENT_ID:?}" "${VITE_AUTH0_AUDIENCE:?}"
[[ $HOSTED_CONTENT == "$REGISTRY/"*@sha256:* ]]
docker pull "$HOSTED_CONTENT"
id=$(docker create "$HOSTED_CONTENT" /unused)
docker cp "$id:/rideplanner/." rideplanner/
docker rm "$id"
cp -R hosted/pages/. rideplanner/
cp hosted/nginx.conf rideplanner/hosted.conf
cp hosted/maps.sh rideplanner/
echo '!races/lines/*.gpx' >> rideplanner/.dockerignore
echo '!src/config/check-sample.gpx' >> rideplanner/.dockerignore
sed 's|^FROM node:|FROM mirror.gcr.io/library/node:|' rideplanner/backend/Dockerfile > "$RUNNER_TEMP/backend.Dockerfile"
build() {
  local name=$1
  shift
  docker buildx build --provenance=false --load -t "$REGISTRY/$IMAGE_PREFIX-$name:$GITHUB_SHA" "$@"
}
build frontend -f hosted/Dockerfile --secret id=sentry,env=VITE_SENTRY_DSN \
  --build-arg VITE_API_URL --build-arg VITE_AUTH0_DOMAIN --build-arg VITE_AUTH0_CLIENT_ID \
  --build-arg VITE_AUTH0_AUDIENCE --build-arg VITE_CUSTOM_TILES_URL --build-arg VITE_SOURCE_URL \
  --build-arg VITE_UMAMI_ENDPOINT --build-arg VITE_UMAMI_WEBSITE_ID \
  --build-arg VITE_UMAMI_RIDE_ID --build-arg VITE_UMAMI_COMPANION_ID rideplanner
build backend -f "$RUNNER_TEMP/backend.Dockerfile" rideplanner/backend
build poi-import rideplanner/poi-import
