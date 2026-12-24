FROM node:24-alpine AS build

WORKDIR /app

COPY package*.json .npmrc ./
RUN npm ci --no-audit

COPY . .
RUN npm run build

# Production stage
FROM node:24-alpine AS production

WORKDIR /app

# Copy package files and install production dependencies only
COPY package*.json .npmrc ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy built application from build stage
COPY --from=build /app/dist ./dist

# Run as non-root user
USER node

EXPOSE 3000

CMD ["node", "dist/main.js"]
