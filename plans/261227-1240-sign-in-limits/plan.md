---
title: "Sign-in limits"
status: completed
size: M
human_effort: 1h
---

# Sign-in limits

Needed before the app gets a public address.

Risk verdict: CAUTION (sign-in). Limits that are too strict lock out a class that shares one address.

## Requirements
- R1: Failed logins are counted for 15 minutes from the first one: 10 per username and address together, 100 per address, 100 per username.
- R2: At a limit `POST /api/auth/login` answers 429 with `Retry-After` in seconds and the text "Too many attempts. Try again in N minutes." ("a few seconds" below one minute) The password is not checked then, right or wrong, and the attempt is not counted.
- R3: A successful login is not counted and clears the counter of that username and address. The other two counters stay as they were.
- R4: Running attempts count towards a limit. When a limit is full only because of them, the wait is 5 seconds. Checking and counting happen in one step without waiting in between, so requests at the same time cannot get past a limit. A success or an error takes back exactly what its own attempt counted, once.
- R5: A login that ends in a server error, or is refused because the account needs a new password, is not counted.
- R6: Unknown usernames are counted, answered and timed like known ones. Username and password must be text, the username at most 100 characters, else 400.
- R7: The address is `X-Real-IP` in production, where the proxy sets it, else the address of the connection. IPv6 addresses count per /64 network.
- R8: Known browser: a successful login sets a signed HttpOnly cookie for that username (180 days). One cookie per account, at most 20. With it, its own counter of 10 applies, and one of 100 for all known browsers of that username; so failures of others lock nobody out of a browser they used before.
- R9: Each kind of counter is kept in memory, at most 10,000; ended ones go first, then those with the lowest count.
- R10: Only access tokens open `/api/*`. A refresh token works at `POST /api/auth/refresh` alone, the browser cookie at the login alone.

## Phases
| Phase | File | Status |
|---|---|---|
| 1 | [phase-01-limits-and-tokens.md](phase-01-limits-and-tokens.md) | completed |

## Decisions
### Where the counters live
- Chosen: in the memory of the server
- Alternatives: the database; a library
- Why: production runs one instance (a second one needs shared counters), a restart may forget them, and a new package needs the owner's approval
- Review later: yes
### Several addresses against one account
- Chosen: the limit of 100 per username, whatever the address
- Alternatives: none; a lower number
- Why: without it many addresses guess without end. The limit allows 9,600 guesses a day per username, twice that for somebody whose browser once logged in to it, against passwords of 8 characters and more
- Review later: no
### Locking others out
- Chosen: a known browser has its own counter (R8)
- Alternatives: accept that wrong passwords for a teacher's name lock the teacher out for 15 minutes; a captcha
- Why: students and teachers share an address, so the prank would be easy. Accepted: in a browser never used before for that account, 10 wrong passwords for a name, or 100 for any names, still block a school's address for 15 minutes
- Review later: yes

### Usernames that differ only in upper and lower case
- Chosen: they share counters and the cookie
- Alternatives: refuse such names when an account is created
- Why: otherwise changing the case would give new tries; changing the rules for names is another topic
- Review later: no

## Out of scope
- Forced sign-out after a changed role: access tokens end after 15 minutes
- A second factor, captchas, a list of blocked addresses

Plan review: 1 round, 1 critical and 6 important findings taken in (known browser, exact counting rules, errors, unknown names, removal order, forged address).
Code review: 1 high (collected cookies), 3 medium, 5 low; all fixed, except names that differ in case (see Decisions).
