FROM node:24-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @fleetos/identity-service... build \
 && pnpm --filter @fleetos/identity-service --prod deploy /out

FROM node:24-alpine
ENV NODE_ENV=production PORT=4001
WORKDIR /app
COPY --from=build --chown=node:node /out/node_modules ./node_modules
COPY --from=build --chown=node:node /out/dist ./dist
USER node
EXPOSE 4001
CMD ["node", "dist/main.js"]
