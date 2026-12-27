---
title: "My profile: photo, display name, password"
status: completed
priority: P2
size: M
human_effort: 1-2h
branch: feat/my-profile
created: 2026-12-27
---

# My profile

Every signed-in person, admin or student, gets the page `#/profile` to change their photo, display name and password. Today only an admin can change a password, for anybody, under User Management.

## Requirements

- R1: The page `#/profile` is for both roles. It opens from the person's name and photo at the bottom of the sidebar, and on a phone from a photo button in the header next to Log out.
- R2: Display name: optional, trimmed, 1 to 50 characters, no control characters; empty removes it. Shown in the sidebar and the greeting instead of the username. It is not used to sign in and changes nothing in the teacher's lists: those show the student's name from the student record.
- R3: Photo: the person picks a PNG, JPEG or WebP file up to 15 MB; the browser crops the middle square and makes a 256 x 256 JPEG of it. The server takes only a JPEG data URL of at most 64 KB that says it is 256 x 256 pixels. The photo can be removed; then the first letter shows, as today.
- R4: The photo shows in the sidebar, the phone header, the profile page and the admin's list of users.
- R5: Password: current password, new password, new password again. The rules are those of `authService.validatePassword`. The new one must differ from the current one. The current one is checked first, also when the new one is refused. A wrong one counts in the same limits as failed sign-ins (10 in 15 minutes) and answers 400, not 401: the client answers a 401 with a sign-out.
- R6: Every password change, by the person, by an admin or by `set-admin-password.js`, ends the other sessions of that account: their refresh tokens stop working. Access tokens already given out end by themselves within 15 minutes. The browser where a person changes their own password stays signed in, also with other tabs open. An admin changes their own password on the profile page only: User Management does not ask for the current one.
- R7: Sessions that are open when this is deployed go on working.
- R8: The page shows username, role and, for a student, the linked student name, read-only, and says who can change them.
- R9: Nobody can change another person's profile here: the account always comes from the token, never from the request.

## Shared contracts

All need sign-in; answers are `{ success, data }` or `{ success: false, error }`.

| Request | Body | Answer |
|---|---|---|
| `GET /api/profile` | | `{ username, role, display_name, avatar, student_name }` |
| `PUT /api/profile` | `{ display_name }` | the same |
| `PUT /api/profile/avatar` | `{ image }`, a JPEG data URL | the same |
| `DELETE /api/profile/avatar` | | the same |
| `PUT /api/auth/password` | `{ current_password, new_password }` | `{ access_token, refresh_token }`; 400 wrong or weak, 429 with `Retry-After` |

`PUT /api/users/:id` answers 400 to a `password` for the admin's own account. `users` gets `display_name TEXT`, `avatar TEXT`, `token_version INTEGER NOT NULL DEFAULT 0`. Refresh tokens carry `version`; one without it counts as 0. Every new hash gets a new random version, because `copy-data` can bring back an account with an old one.

## Phases

| Phase | Title | Status | Depends on |
|---|---|---|---|
| [01](phase-01-server.md) | Server | completed | |
| [02](phase-02-page.md) | Page | completed | 01 |

## Risk Verdict: CAUTION

| Risk | Lens | Severity | Evidence | Mitigation (phase) |
|---|---|---|---|---|
| Everybody is signed out by the deploy | User impact | High | `AuthService.js` `refreshAccessToken` | A token without version counts as 0, the column's default (01, test) |
| A stolen open session guesses the password without end | Security | High | `routes/auth.js` limits only `/login` | Same counters (01, test) |
| A photo carries a script | Security | Medium | shown with `<img>` in admin pages | Only `data:image/jpeg` with strict base64, never SVG, escaped (01, 02) |
| A refresh at the same time ends the session, or puts the old tokens back | User impact | High | `AuthManager._doRefresh` clears or stores without looking | One lock for refresh and password change in all tabs (02, tests) |

**Lenses disagree on:** None

## Decisions

### Where photos are kept
- Chosen: in `users.avatar`, about 15 KB each, at most 64 KB
- Alternatives: the bucket, with signed links and removal of old files
- Why: no orphaned files, and the database backup includes them; the number of accounts is small
- Review later: yes

### Display name next to the student name
- Chosen: a separate name of the account
- Alternatives: students change `students.name`
- Why: teachers grade by that name; a student must not be able to rename themselves in the teacher's lists
- Review later: yes

### Username
- Chosen: read-only on the page; an admin changes it in User Management
- Alternatives: everybody changes their own
- Why: teachers give out usernames and look them up; sign-in limits count by it
- Review later: yes

Plan review: 1 round, 1 high and 6 smaller findings fixed

## Out of scope

Email address, forgotten-password mail, photos in the Students tab and grade lists, two-factor sign-in, a list of open sessions.
