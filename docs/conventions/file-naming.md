---
adf-template: .claude/templates/docs/conventions/file-naming.md@98f5c544c15fef97
description: How to name source files, folders, tests, migrations, documents, plans, branches and environment variables
---

# File naming

This is a starting point. Three rules decide between names, in this order:

1. The language's or framework's own convention, when it has one (`UserService.java`, `page.tsx`, `test_orders.py`).
2. What the folder already does. Do not rename existing files only to match this document.
3. The table below.

## Names

| What | Pattern | Example |
|---|---|---|
| Source files and folders | `kebab-case`, saying what is inside | `order-price-calculator.ts` |
| Tests | the source file's name plus the test suffix the project uses | `order-price-calculator.test.ts` |
| Database migrations | the tool's own order prefix, then what changes | `0042-add-order-status.sql` |
| Documents in `docs/` | `kebab-case.md`, no date and no version | `system-architecture.md` |
| Decisions | `NNNN-<short-title>.md`, numbers never reused | `0007-use-postgres.md` |
| Use cases and test cases | `<module>/<id>-<short-title>.md` | `orders/uc-orders-005-cancel-order.md` |
| Plans | `plans/<yymmdd-hhmm>-<short-title>/plan.md` | `plans/260315-0930-order-export/plan.md` |
| Reports | the kind of report, `<yymmdd-hhmm>` and a short title, in the plan's `reports/` folder or in `plans/reports/` | `plans/reports/test-260316-1400-order-export.md` |
| Branches | `<type>/<short-title>` or `<type>/<issue>`, as the git workflow says; a name another framework's own steps need wins | `feat/order-export` |
| Environment variables | `UPPER_SNAKE_CASE`, with a prefix per service | `PAYMENT_API_URL` |
| Images and other media | `kebab-case`, saying what it shows | `checkout-error-state.png` |

## Rules

- **Say what it is.** A longer clear name is better than a short vague one. Avoid `utils`, `helpers`, `misc`, `new`, `final`, `temp` and `v2`.
- **ASCII letters, digits, `-`, `_` and `.` only.** No spaces and no accents: they break scripts, links and some systems.
- **Never let two names differ only in upper and lower case.** macOS and Windows treat them as one file.
- **No date, author or status in the name of a living document.** Git keeps the history. Dates belong in `plans/`.
- **No plan, phase or ticket numbers in source, test or migration names.** Describe the behaviour.
- **Rename with `git mv`**, in a commit of its own, and fix the links and imports in the same commit.

## This project's exceptions

<!-- For example: "SQL views are named v_<subject>". -->
