# All dependencies, dev included: needed to build and to run migrations.
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# npm silently skips an optional package it fails to download, and esbuild's
# binary is one. Running it here fails the build instead of the migrations.
RUN npm ci --ignore-scripts --no-audit --no-fund \
  && node_modules/.bin/esbuild --version

# Production dependencies only.
FROM node:24-alpine AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM deps AS source
COPY nest-cli.json tsconfig.json ./
COPY apps ./apps
COPY libs ./libs

# One-shot container that applies pending migrations, then exits.
FROM source AS migrate
USER node
CMD ["npm", "run", "migration:run"]

FROM source AS build
RUN npm run build

FROM node:24-alpine AS api
ENV NODE_ENV=production
WORKDIR /app
# package.json is needed at runtime: it marks the bundle as an ES module.
COPY package.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist/apps/api ./dist/apps/api
COPY proto ./proto
RUN mkdir uploads && chown node:node uploads
USER node
EXPOSE 3000
CMD ["node", "dist/apps/api/main.js"]
