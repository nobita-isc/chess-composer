# Deployment Guide

Instructions for setting up Chess Composer in development and production.

- Railway: [`conventions/deployment/production.md`](conventions/deployment/production.md)
- Local Postgres: [`conventions/deployment/local.md`](conventions/deployment/local.md)
- This file: development with SQLite, and a server of your own

## Prerequisites

- **Node.js** v22.9+ (check: `node --version`)
- **npm** v10+ (check: `npm --version`)
- **Git** for version control
- **2GB disk space** for SQLite database
- **500MB RAM** for the theme index (SQLite only)
- **Modern browser** (Chrome, Firefox, Safari, Edge)

### Optional
- **Docker** for containerization
- **Docker Compose** for multi-container setup
- **PostgreSQL** 16+ (required in production)

## Development Setup

### 1. Clone & Install

```bash
git clone https://github.com/your-org/chess-composer.git
cd chess-composer

npm ci
```

### 2. Build SQLite Database

Choose one:

```bash
# Option A: Build full Lichess database (3.5M puzzles, takes 5-10 min)
npm run build:db

# Option B: Build test database (1000 puzzles, <30 seconds, for testing)
npm run build:db:test
```

Output: `packages/server/data/puzzles.db`

### 3. Configure Environment (optional)

Copy `.env.example` to `.env` in the project root and change what you need. `npm run dev` reads it.

### 4. Start Development Servers

```bash
# Both client (3000) and server (3001) concurrently
npm run dev

# OR separately:
npm run dev:client    # Client only (Vite HMR)
npm run dev:server    # Server only (auto-reload)
```

### 5. Database Schema

Migrations run at every server start. A failed migration stops the server.

### 6. Admin User

A database without an admin gets the account `admin`. Its password is the development default in `packages/server/src/auth/public-defaults.js`. Change it in the app under User Management. In production no account is made; see below.

### 7. Test Local Setup

```bash
# Check client loads
curl http://localhost:3000

# Check server health
curl http://localhost:3001/health
```

## Production on Your Own Server

One image holds the server and the client. You need Docker, a Postgres 16+ and a reverse proxy with HTTPS.

```bash
docker build -t chess-composer .

# Copy the data once, before the first start
DATABASE_URL=<address> npm run db:migrate-to-postgres -w @chess-composer/server

docker run -d --name chess-composer --restart unless-stopped \
  -p 127.0.0.1:3001:3001 -v chess-uploads:/data --env-file /etc/chess-composer.env chess-composer
```

`/etc/chess-composer.env` (mode 600) sets `PORT=3001`, `UPLOADS_DIR=/data`, `DATABASE_URL` and `JWT_SECRET`; see `.env.example`. The server refuses to start in production with SQLite or with a missing or public secret, and says what is wrong.

Then set the admin password on the running server. It is typed unseen, goes to standard input and is stored only as a hash:

```bash
read -rs PASSWORD; printf %s "$PASSWORD" | docker exec -i chess-composer node packages/server/src/cli/set-admin-password.js; unset PASSWORD
```

Let the proxy send everything to `127.0.0.1:3001` and allow bodies of 510 MB (nginx: `client_max_body_size 510m`), the size of a video upload. It must also set the visitor's address itself, because login attempts are counted by it (nginx: `proxy_set_header X-Real-IP $remote_addr;`). Its access log should leave out the query (nginx: `$request_method $uri` instead of `$request` in `log_format`): it holds keys to lesson files and downloads.

### Checklist

- [ ] HTTPS in front, port 3001 closed to the outside
- [ ] `curl https://<address>/health` answers `{"status":"ok"}`
- [ ] Backups of Postgres (`pg_dump`) and of the uploads volume, and one tried restore
- [ ] The proxy overwrites `X-Real-IP` ([check](conventions/deployment/production.md#verify))

## Monitoring & Maintenance

### Common Issues

| Issue | Cause | Fix |
|-------|-------|-----|
| Server does not start | A setting or a migration | Read the last log lines, they name it |
| Database locked | Concurrent writes | Increase WAL timeout in SqliteDatabase.js |
| JWT token invalid | Secret changed | Update all sessions |
| Out of disk space | Database too large | Archive old results, increase disk |
| File upload fails | Disk full / permissions | Check that `UPLOADS_DIR` is writable |
| Content descriptions empty | Client-side rendering issue | Verify `safe-markdown.js` is loaded |

### Log Files

`docker logs -f chess-composer`

### Database Maintenance (SQLite)

```bash
# Vacuum database (optimize)
sqlite3 packages/server/data/puzzles.db "VACUUM;"

# Check integrity
sqlite3 packages/server/data/puzzles.db "PRAGMA integrity_check;"

# Backup
cp packages/server/data/puzzles.db /backups/puzzles-$(date +%Y%m%d).db
```

## Troubleshooting

### Client won't load

```bash
# Check client build
ls packages/client/dist/

# Check the server serves it
curl -v http://localhost:3001/
```

### Server won't start

```bash
# Check Node.js
node --version

# Check port available
lsof -i :3001

# Run with debug logging
NODE_DEBUG=* node packages/server/src/index.js
```

### Database errors

```bash
# Check file exists
ls -lah packages/server/data/puzzles.db

# Check permissions
stat packages/server/data/puzzles.db

# Check disk space
df -h

# Rebuild if corrupted. The file also holds students, exercises and results: keep a copy.
mv packages/server/data/puzzles.db puzzles-damaged.db
npm run build:db
```

## Getting Help

- **GitHub Issues**: Report bugs and request features
- **Documentation**: See other docs in `./docs/`
- **Local Testing**: Reproduce issue in `npm run dev` first
- **Server Logs**: Check systemd/Docker logs for errors
