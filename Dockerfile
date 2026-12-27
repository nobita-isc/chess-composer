# Server and built client in one image. See docs/conventions/deployment/production.md.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/client/package.json packages/client/
COPY packages/server/package.json packages/server/
RUN npm ci --no-audit --no-fund
COPY packages/client packages/client
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY packages/server/package.json packages/server/
RUN npm ci --omit=dev --workspace=@chess-composer/server --no-audit --no-fund && npm cache clean --force
COPY packages/server/src packages/server/src
COPY --from=build /app/packages/client/dist packages/client/dist
# Runs as root: a Railway volume belongs to root. Node directly, not npm, so that it gets the stop signal.
CMD ["node", "packages/server/src/index.js"]
