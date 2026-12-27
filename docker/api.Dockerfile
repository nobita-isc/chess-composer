# The server alone. See docs/conventions/deployment/production.md.
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY packages/server/package.json packages/server/
RUN npm ci --omit=dev --workspace=@chess-composer/server --no-audit --no-fund && npm cache clean --force
COPY packages/server/src packages/server/src
USER node
# Node directly, not npm, so that it gets the stop signal.
CMD ["node", "packages/server/src/index.js"]
