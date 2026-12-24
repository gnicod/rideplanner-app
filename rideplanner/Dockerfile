FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
COPY vendor/ ./vendor/
RUN npm ci --no-fund --no-audit
COPY . .
ARG VITE_LOCAL_ONLY=1
ARG VITE_API_URL
ARG VITE_AUTH0_DOMAIN
ARG VITE_AUTH0_CLIENT_ID
ARG VITE_AUTH0_AUDIENCE
ARG VITE_SOURCE_URL
ARG VITE_STYLE_URL
ARG VITE_WORLD_PACKS_URL
ARG VITE_MAPTERHORN_URL
ARG VITE_TILEJSON_URL
ARG VITE_TERRAIN_URL
RUN npx --no-install vite build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
