# The built client behind Caddy, which passes /api, /uploads and /health on to the api service.
# See docs/conventions/deployment/production.md. The api cannot be reached while this image is made.
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/client/package.json packages/client/
COPY packages/server/package.json packages/server/
RUN npm ci --workspace=@chess-composer/client --no-audit --no-fund
COPY packages/client packages/client
RUN npm run build

FROM caddy:2-alpine
# The right to use ports below 1024 is not needed, and can keep an ordinary user from starting it.
RUN setcap -r /usr/bin/caddy
COPY --from=build /app/packages/client/dist /srv
COPY docker/Caddyfile /etc/caddy/Caddyfile
USER nobody
# Without the address every page would open and nothing would work.
CMD ["sh", "-c", ": \"${API_UPSTREAM:?is missing: host:port of the api}\" && exec caddy run --config /etc/caddy/Caddyfile"]
