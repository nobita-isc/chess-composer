---
adf-template: .claude/templates/docs/conventions/glossary.md@4bbdcbf2c37f993e
description: Project terms and look-alike words with the one meaning this project uses; read when a request, plan or doc uses a domain term, or two terms that could mean the same thing
---

# Glossary

Each term here has one meaning in this project. When a request uses a listed term, that meaning applies. When a request uses a term that has two readings and is not listed, ask which one is meant (when nobody can answer, take the meaning the code uses and say so), then add the term here. Keep entries short; the longer explanation belongs in the PRD or the SRS.

## Terms

| Term | Meaning in this project | Not the same as | Where it appears |
|---|---|---|---|
| Settled puzzle | A puzzle of a weekly exercise that has its result: solved or solution opened. A puzzle left after a wrong move stays open. It no longer changes the score | Solved | `solve-progress.js`, `puzzle-points.js` |
| Finalize score | The teacher makes the points the grade (`status` graded) | Close for the student (`is_final`): no more points can be earned, but no grade yet | Results of a student |
<!-- Example:
| Order | A customer's confirmed purchase, created when payment succeeds | A cart, or a quote that has not been paid | `orders` table, the Orders page, UC-05 |
-->

## Look-alike terms

<!-- Pairs people confuse, and the difference, for example:
- Booking and Order: a booking reserves a slot and can expire; an order is paid and final.
- Customer and Account: a customer is a person; an account is the login that can belong to several customers. -->

## Words we do not use

| Word | Use instead |
|---|---|
<!-- Example:
| Client | Customer (the person) or API consumer (the program) |
-->
