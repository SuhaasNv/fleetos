# Build from the repo root: docker build -f services/notification-service/Dockerfile -t fleetos/notification-service .
FROM node:24-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @fleetos/notification-service... build \
 && pnpm --filter @fleetos/notification-service --prod deploy /out

# Prisma CLI for the separate migration step (a devDependency, so --prod leaves it out).
FROM node:24-alpine AS prisma-cli
RUN npm install --prefix /opt/prisma --no-audit --no-fund prisma@6.19.3

FROM node:24-alpine
ARG VERSION=dev
ARG GIT_SHA=unknown
ENV APP_VERSION=$VERSION GIT_SHA=$GIT_SHA
ENV NODE_ENV=production PORT=4005
WORKDIR /app
COPY --from=build --chown=node:node /out/node_modules ./node_modules
COPY --from=build --chown=node:node /out/dist ./dist
COPY --from=build --chown=node:node /repo/services/notification-service/generated ./generated
COPY --from=build --chown=node:node /repo/services/notification-service/prisma ./prisma
COPY --from=prisma-cli --chown=node:node /opt/prisma /opt/prisma
# Migrations are a separate step, never run on start-up:
#   docker run --rm -e DATABASE_URL=... <image> prisma migrate deploy
ENV PATH=/opt/prisma/node_modules/.bin:$PATH
USER node
EXPOSE 4005
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=5 \
  CMD wget -qO- http://127.0.0.1:4005/health >/dev/null || exit 1
CMD ["node", "dist/main.js"]
