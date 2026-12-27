---
adf-template: .claude/templates/docs/conventions/deployment.md@1dd29fa19fa7ffed
description: Environments, how each deploys, secrets and migration policy. Read before any deploy or infrastructure change, then only the target environment's file in deployment/
---

# Deployment

Read this file, then only the target environment's file. A server of your own instead of Railway: [`docs/deployment-guide.md`](../deployment-guide.md).

## Environments

| Environment | File | URL | Trigger | Deploys via | Approves |
|---|---|---|---|---|---|
| local | [local.md](deployment/local.md) | http://localhost:3000 | manual | `npm run dev` | nobody |
| production | [production.md](deployment/production.md) | https://chess.sotatek.app | merge into `main` that changes the app | Railway, after the workflow `Tests` | project owner, with the merge |

There is no staging.

## Promotion

A pull request into `main` (see `git-workflow.md`), which the workflow `Tests` checks. **The merge is the deploy**: Railway releases `main` when the tests pass.

## Build

`docker build -t chess-composer .` makes one image with the server and the built client. The lock file must work with npm 11, the version in the image; `Tests` installs from it.

## Secrets

Names and store only, never values. Every variable the code reads is listed in `.env.example`. Production values are Railway service variables; `.railway/railway.ts` names them and holds no value.

## Migrations

They run at every server start, before it accepts requests; a failed one stops the start, and the app may be down until the previous version is redeployed. Migrations are additive and backward-compatible, so the previous release still runs against the new schema.

Agent guardrails: `.claude/rules/deployment.md`
