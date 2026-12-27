# Design system

How Chess Trainer looks, and where each part lives in the code. The drawn screens are in the design file: https://claude.ai/artifact/MRsJXZFAPBsDKrSSk2zWZq (private to its owner). A local copy sits in `plans/261227-0009-chess-trainer-design-implementation/design/`.

## Color

Values are CSS variables in `packages/client/public/css/design/tokens.css`. Do not write hex values in components.

| Role | Variables | Admin | Student |
|---|---|---|---|
| Main buttons, active items | `--accent-fill` | `#1d63d8` | `#047857` |
| Links, active text | `--accent-text` | `#1a4fb0` | `#047857` |
| Selected rows, soft backgrounds | `--accent-soft`, `--accent-line` | `#eff6ff`, `#bfdbfe` | `#ecfdf5`, `#a7f3d0` |
| Sidebar, puzzle screen header | `--accent-nav` | `#172554` | `#064e3b` |

- The student colors apply when `<html>` has the class `role-student`. Dialogs follow the role too.
- Text: `--ink`, then `--text-2`, then `--text-3`. Surfaces: `--surface`, `--surface-page`, `--surface-muted`. Lines: `--line`, `--line-strong`, and `--line-control` for inputs.
- Status: `--success-*`, `--warning-*`, `--danger-*`, `--info-*`, each with `soft`, `text`, `fill` and `line`. Always pair the color with a word or an icon.
- The older `--color-*` names point at these values. Use the new names in new code.
- Printed pages (`PrintPreview.js`, `content-download-helper.js`) are separate documents and keep their own colors.

## Type and shape

- Inter for everything, Fira Code for FEN and PGN only.
- Sizes: 30, 24, 20, 16, 14, 13, 12 px. Radius: 4, 8, 12 px, or fully round.

## Parts

| Need | Use | File in `packages/client/src/shared/` |
|---|---|---|
| Button, badge, card, table, tabs, page head, banner, empty, loading and error states | `button()`, `badge()`, `statCard()`, `table()`, `tabs()`, `pageHead()`, `banner()`, ... | `ui-parts.js` |
| Icon | `icon(name, size)` | `ui-icons.js` |
| Dialog | `openDialog({ title, bodyHtml, footerHtml, width })` | `dialog.js` |
| Question or notice | `showAppConfirm()`, `showAppAlert()` | `app-dialogs.js` |
| Short message | `showToast(text, kind)` | `toast.js` |
| Row menu | `rowMoreButton()`, `openActionMenu()` | `row-more-button.js`, `action-menu.js` |
| Still board | `positionBoard()`, `boardFrame()` | `position-board.js` |
| Playable board | `InteractivePuzzleBoard` inside `.ct-board-live` | `interactive-puzzle-board.js` |

The sidebar and the phone bar are in `src/core/app-frame.js`. On a phone the admin gets a bar at the top and five tabs at the bottom, the last one opening a menu with the other sections; `table()` turns each row into a card, unless it has three columns or fewer (`admin-phone.css`). Solving, reviewing, grading and trying generated puzzles all use one screen, `src/exercises/ExercisePuzzleViewer.js`.

New class names start with `ct-`. Styles live in `packages/client/public/css/design/`, one file per area. They load after `styles.css`, which holds what the older parts still need.

## Rules

- Write button labels as actions, in sentence case: "Create exercise", "Grade 3 remaining".
- Buttons with only an icon need a name (`button('', { icon, name })`).
- Text contrast is at least 4.5:1. On a phone, touch targets are at least 44 px.
- Only dialogs, menus and toasts have shadows. Cards use a 1 px line.
- Show only values the app has. Leave a number out instead of guessing it.
- Text from users or the server goes through `escapeHtml()` before it becomes markup.
- Move list: the rating icon comes directly after the move. Book moves have no icon; they are brown, and a key explains that.

## Checking the look

```bash
npx playwright test --config e2e/design-fidelity/playwright.config.js
```

This starts the client on port 3100 with fixed sample answers, so it can run next to the dev servers. It compares each drawn screen with its artboard (position, size, color, type) and opens the screens without a drawing to find errors. Screenshots go to `test-results/design-fidelity/`. Accepted differences are listed with their reason in `e2e/design-fidelity/screens.js`.
