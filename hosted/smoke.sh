#!/usr/bin/env bash
set -euo pipefail
base="$REGISTRY/$IMAGE_PREFIX"
docker network create smoke
docker run -d --name postgres --network smoke -e POSTGRES_PASSWORD=temporary postgis/postgis:16-3.4
docker run -d --name redis --network smoke mirror.gcr.io/library/redis:7-alpine
docker run -d --name web -p 127.0.0.1:8080:80 "$base-frontend:$GITHUB_SHA"
docker run -d --name api --network smoke -p 127.0.0.1:3000:3000 \
  -e NODE_ENV=production -e LOCAL_SCHEMA_SYNC=true -e PORT=3000 \
  -e DATABASE_URL=postgresql://postgres:temporary@postgres:5432/postgres \
  -e REDIS_URL=redis://redis:6379 -e AUTH0_DOMAIN=example.invalid -e AUTH0_AUDIENCE=smoke \
  "$base-backend:$GITHUB_SHA"
trap 'docker logs api 2>&1 | tail -40; docker logs web 2>&1 | tail -15' ERR
for page in / /ride/ /companion/ /about /sitemap.xml; do
  curl -fsS --retry 10 --retry-delay 2 --retry-all-errors "http://127.0.0.1:8080$page" -o /dev/null
done
docker exec web sh -c 'test -s /usr/share/nginx/html/ride/index.html && test -s /usr/share/nginx/html/companion/index.html && test -d /usr/share/nginx/html/world3d'
curl --retry-all-errors --retry 18 --retry-delay 4 -fsS http://127.0.0.1:3000/v1/health | jq -e '.status == "ok"'
[[ $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/v1/routes) == 401 ]]
