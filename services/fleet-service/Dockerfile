# Build from the repo root: docker build -f services/fleet-service/Dockerfile -t fleetos/fleet-service .
FROM node:24-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @fleetos/fleet-service... build \
 && pnpm --filter @fleetos/fleet-service --prod deploy /out

# Prisma CLI for the separate migration step (a devDependency, so --prod leaves it out).
FROM node:24-alpine AS prisma-cli
RUN npm install --prefix /opt/prisma --no-audit --no-fund prisma@6.19.3

FROM node:24-alpine
ARG VERSION=dev
ARG GIT_SHA=unknown
ENV APP_VERSION=$VERSION GIT_SHA=$GIT_SHA
ENV NODE_ENV=production PORT=4002
WORKDIR /app
COPY --from=build --chown=node:node /out/node_modules ./node_modules
COPY --from=build --chown=node:node /out/dist ./dist
COPY --from=build --chown=node:node /repo/services/fleet-service/generated ./generated
COPY --from=build --chown=node:node /repo/services/fleet-service/prisma ./prisma
COPY --from=prisma-cli --chown=node:node /opt/prisma /opt/prisma
# Migrations are a separate step, never run on start-up:
#   docker run --rm -e DATABASE_URL=... <image> prisma migrate deploy
ENV PATH=/opt/prisma/node_modules/.bin:$PATH
ENV PHOTO_DIR=/data/photos
RUN mkdir -p /data/photos && chown node:node /data/photos
VOLUME /data/photos
USER node
EXPOSE 4002
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=5 \
  CMD wget -qO- http://127.0.0.1:4002/health >/dev/null || exit 1
CMD ["node", "dist/main.js"]
