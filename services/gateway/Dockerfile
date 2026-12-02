# Build from the repo root: docker build -f services/gateway/Dockerfile -t fleetos/gateway .
FROM node:24-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @fleetos/gateway... build \
 && pnpm --filter @fleetos/gateway --prod deploy /out

FROM node:24-alpine
ARG VERSION=dev
ARG GIT_SHA=unknown
ENV APP_VERSION=$VERSION GIT_SHA=$GIT_SHA
ENV NODE_ENV=production PORT=4000
WORKDIR /app
COPY --from=build --chown=node:node /out/node_modules ./node_modules
COPY --from=build --chown=node:node /out/dist ./dist
USER node
EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=5 \
  CMD wget -qO- http://127.0.0.1:4000/health >/dev/null || exit 1
CMD ["node", "dist/main.js"]
