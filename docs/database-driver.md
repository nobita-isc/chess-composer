# Database: Postgres and SQLite

The app runs on both. Production uses Postgres and accepts nothing else; without any setting, development uses the SQLite file.

| Setting | Result |
|---|---|
| nothing | SQLite, `packages/server/data/puzzles.db` or `SQLITE_PATH` |
| `DATABASE_URL` | Postgres |
| `DATABASE_DRIVER=sqlite` or `postgres` | overrules the above |

The first lines of the server log name the database in use. Local Postgres: [`conventions/deployment/local.md`](conventions/deployment/local.md).

## Copy SQLite to Postgres

```bash
DATABASE_URL=<address> npm run db:migrate-to-postgres -w @chess-composer/server
```

It creates the schema, copies all tables and compares the counts. The SQLite file is only read, in one transaction, so the dev server may keep running. 1.8 million puzzles take about a minute locally. `-- --help` lists the options.

| Exit code | Meaning |
|---|---|
| 0 | all counts match |
| 1 | counts differ |
| 2 | could not run |

- **Rows without a parent** (for example results of a deleted student) cannot exist in Postgres. They are left out and counted in the column "without parent".
- **The target is not empty:** the copy stops. `--allow-non-empty` goes on with an interrupted copy; rows that are already there stay as they are and are not compared, so stop the local server until the copy is complete. It is no way to bring over later changes. The account a server makes on its first start does not count and is replaced.
- **Remote target:** add `?uselibpqcompat=true&sslmode=require` to the address. Without encryption the tool warns. With `pg` 8, `sslmode=require` alone also checks the certificate and fails on self-made ones.
- **Missing upload files** are listed at the end: rows name them, the uploads folder does not hold them.

## Writing queries for both

- Repositories use `database.query/queryOne/run` with `?`; the Postgres driver turns them into `$1`.
- New row ids: `INSERT ... RETURNING id` with `queryOne`. `lastInsertId` is empty on Postgres.
- Already there: `isUniqueViolation(error, 'column')` from `database/unique-violation.js`, or `ON CONFLICT DO NOTHING`. Never look into the message.
- Postgres refuses decimals and empty text in INTEGER columns: check with `shared/whole-numbers.js` and answer 400.
- `LIKE` minds upper and lower case on Postgres: use `LOWER(...)` on both sides.
- `COUNT(*)` and BIGINT come back as numbers.
- Milliseconds since 1970 need BIGINT on Postgres.
- Migrations get a handle with `name` (`'sqlite'` or `'postgres'`); `getDialectForDb(db)` has the differing SQL.
- `transaction(fn)`: use only the handle `fn` gets. Not nested.

## Theme search

SQLite keeps an index of all puzzles in memory. Postgres searches in SQL (`database/puzzle-search.js`): it starts at a random place in the order of `md5(id)`, takes the next 20 times as many matches as wanted and picks among them. Migration 015 has the indexes. Measured on 1.8 million puzzles: 1 to 53 ms.

## Tests

```bash
TEST_DATABASE_URL=<server where databases may be created> npm run test:postgres
E2E_DATABASE_URL=<a prepared copy, "e2e" in its name> npm run test:e2e
```
