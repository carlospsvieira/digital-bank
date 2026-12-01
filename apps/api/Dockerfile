# syntax=docker/dockerfile:1
# Multi-stage build for the API, run from the repo root:
#   docker build -f apps/api/Dockerfile -t digital-bank-api .
# `turbo prune` copies only the workspaces the API depends on, so web changes don't bust the cache.

FROM node:22-alpine AS base
WORKDIR /app

FROM base AS pruner
RUN npm install -g turbo@2.11.13
COPY . .
RUN turbo prune @bank/api --docker

FROM base AS builder
# 1) dependency manifests only → this layer is cached until package.json/lockfile change
COPY --from=pruner /app/out/json/ .
RUN npm ci
# 2) sources → build (tsup bundles @bank/contracts into dist/)
COPY --from=pruner /app/out/full/ .
RUN npx turbo run build --filter=@bank/api && npm prune --omit=dev

FROM base AS runner
ENV NODE_ENV=production PORT=4000
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=node:node /app/apps/api/drizzle ./apps/api/drizzle
USER node
WORKDIR /app/apps/api
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:4000/health || exit 1
CMD ["node", "dist/server.js"]
