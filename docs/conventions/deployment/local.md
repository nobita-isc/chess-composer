---
description: How the app runs on a developer's computer, with SQLite or a local Postgres; read before changing the local setup
environment: local
url: "http://localhost:3000"
last_verified: "2026-12-27"
---

# Local

`<password>` below is the one in `docker-compose.dev.yml`; that Postgres listens on this computer only.

## Prerequisites

Node 22.9 or newer; Docker for Postgres.

## Setup

```bash
npm install
npm run build:db:test      # SQLite file with 1000 puzzles; build:db for all
```

Postgres instead of SQLite:

```bash
docker compose -f docker-compose.dev.yml up -d
export DATABASE_URL=postgres://postgres:<password>@127.0.0.1:5433/postgres
npm run db:migrate-to-postgres -w @chess-composer/server   # once: copies the SQLite data, about a minute
```

Then put the same `DATABASE_URL` into `.env` in the project root, and remove a `DATABASE_DRIVER=sqlite` line from an older copy of `.env.example`: it would win. Remove the line to go back to SQLite; what was written to Postgres meanwhile stays there. All settings: `.env.example`. Only `npm run dev` reads `.env`.

## Run and test

```bash
npm run dev                # client on 3000, API on 3001
curl http://localhost:3001/health
npm test
TEST_DATABASE_URL=postgres://postgres:<password>@127.0.0.1:5433/postgres npm run test:postgres
```

The first lines of the server log name the database in use. More tests: `docs/testing-guide.md`.

## Seed data

`npm run build:db` or `build:db:test`; Postgres gets a copy of the SQLite file. Reset Postgres: `docker compose -f docker-compose.dev.yml down -v` deletes its data.

## Common problems

- "Database file does not exist": run `npm run build:db:test`, or set `DATABASE_URL`.
- The copy says the target is not empty: reset it, or go on with `-- --allow-non-empty`.
- The server stops at start: a migration or a setting failed; the last log line names it.

The default admin password and token secret are public. Do not open these ports to a network.
