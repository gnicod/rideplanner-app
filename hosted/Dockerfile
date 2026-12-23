FROM mirror.gcr.io/library/node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
COPY vendor/ ./vendor/
RUN npm ci --no-fund --no-audit
COPY . .
ARG VITE_API_URL
ARG VITE_AUTH0_DOMAIN
ARG VITE_AUTH0_CLIENT_ID
ARG VITE_AUTH0_AUDIENCE
ARG VITE_CUSTOM_TILES_URL
ARG VITE_UMAMI_ENDPOINT
ARG VITE_UMAMI_WEBSITE_ID
ARG VITE_UMAMI_RIDE_ID
ARG VITE_UMAMI_COMPANION_ID
ARG VITE_SOURCE_URL
ENV VITE_GOOGLE_MAPS_API_KEY=__GMAPS_KEY_PLACEHOLDER__
RUN --mount=type=secret,id=sentry VITE_SENTRY_DSN="$(cat /run/secrets/sentry)" npx --no-install vite build --config vite.hosted.ts && node tools/terrae-size.mjs dist

FROM mirror.gcr.io/library/nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY hosted.conf /etc/nginx/conf.d/default.conf
COPY --chmod=755 maps.sh /docker-entrypoint.d/40-maps.sh
