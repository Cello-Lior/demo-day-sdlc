# Plan: Export event scores to CSV

Spec: `specs/features/20261222-2016-export-scores-csv.md`
E2E (written by `/qa`, failing as expected): `client/e2e/export-scores-csv.spec.js`

## Approach
- **New admin endpoint** `GET /api/events/:eventId/scoring-summary/export`. It is mounted on the existing `scoringsSummaryRoutes.js` with `auth` and `requireRole('admin')`, and goes routes → validator → controller → service.
- **No duplicated query or ranking logic.** `scoreService.getScoresCsv(eventId)` calls the existing `getScoringsSummaryAdmin(eventId)` (which throws the 404 "Event not found") and turns its result into rows with a pure function, `buildScoreRows(summary)`. The CSV therefore has the same ranks and averages as the page, including the documented quirks (spec: out of scope).
- **CSV serialization** goes in a new dependency-free util, `server/src/utils/csv.js`:
  - `toCsv(rows)`: UTF-8 BOM, CRLF after every row, RFC 4180 quoting. String cells that start with `= + - @ \t \r` get a leading `'`.
  - `slugify(name)`: lowercase, each run of characters outside `a-z0-9` becomes `-`, leading and trailing `-` are trimmed. If the result is empty, the fallback is `event`.
- **The controller** sets `Content-Type: text/csv; charset=utf-8` and `Content-Disposition: attachment; filename="<slug>-scores.csv"`, then sends the string.
- **Client**:
  - `scoreService.downloadScoresCsv(eventId)` gets the file as a blob through `api.js`, so the JWT header and the 401 handling still apply. It returns `{ blob, filename }`, with the file name parsed from `Content-Disposition`.
  - A small helper, `utils/saveBlob.js`, triggers the browser download through an object URL.
  - `ScoringsSummaryPage` adds a "Download CSV" `Button` (`primary`: it is the page's one main action, per the design brief's page-header and button rules) to the right of the h1, with its own `isDownloading` / `downloadError` state.

### Revisions after plan-reviewer (user-approved)
- The button variant changed from `secondary` to `primary` (design brief).
- `Average Score` is passed to the CSV as a number, so the formula guard applies only to text columns, as AC12 says.
- `docs/architecture.md`: the repo layout lists `server/src/utils/csv.js` and the new `client/src/utils/`.
- The flow doc says the "malformed id probably 500" limitation still applies to `GET /scoring-summary`, while the export returns 400.
- The integration test adds a second admin, created through the model, to cover AC14's "not the creator" case.

### Tradeoffs for the reviewer
1. **Envelope exception.** A successful response is a CSV file, not `{ data, error }`. Errors still go through `next(err)` → `errorHandler`, so 401/403/404/400 keep the JSON envelope (AC16 asserts this). This is the only way to make the download a real file.
2. **CORS.** `cors({ origin, exposedHeaders: ['Content-Disposition'] })` in `app.js`. In development the Vite proxy makes requests same-origin, but with a cross-origin `VITE_API_URL` the browser would hide the header and the file name would be lost. If the header is missing anyway, the client falls back to `event-scores.csv`.
3. **Error color token.** CLAUDE.md forbids hardcoded colors, but existing alerts use `text-red-500` (a known gap in the design brief). I add a `--color-danger` token and a Tailwind `danger` color, and use `text-danger` for the new alert only. I don't touch existing screens (no scope creep).
4. **Malformed `eventId`.** A `param('eventId').isUUID()` validator returns 400 (the standard validation envelope) instead of the probable 500 the flow doc mentions. The spec doesn't cover this; it only defines 404 for a well-formed id that doesn't exist.
5. **Performance.** The export loads every score of one event into memory, the same as the summary page does today. That is fine at demo-day sizes, so there is no streaming.

## Coverage

| Spec item | Change that satisfies it |
|---|---|
| AC1 button visible with scores | `ScoringsSummaryPage.jsx`: the header renders `Button` "Download CSV" when `!hasNoScores` |
| AC2 no button without scores | Same condition: the button is not rendered when `hasNoScores` |
| AC3 file name and slug rules | `utils/csv.js` `slugify` (with fallback `event`) → the controller's `Content-Disposition`. The client reads the name from the header and falls back to `event-scores.csv` |
| AC4 busy/disabled while downloading | `isLoading={isDownloading}` on `Button` (sets `aria-busy`, disables it) |
| AC5 failure alert, retry clears it | `downloadError` state → `<p role="alert" className="text-danger …">Failed to download CSV. Try again.</p>` near the button. Cleared when a download starts. The summary data is untouched |
| AC6 header row | `buildScoreRows`: the constant `CSV_HEADER` |
| AC7 row content | `buildScoreRows`: rank = index + 1 in `summary.teams`, `averageScore` as shown on the page (`String(n)`), judge and criterion names looked up by id, comment from `team.comments` |
| AC8 ordering | Teams in summary order. Within a team, judges sorted by `localeCompare(…, { sensitivity: 'base' })`, then criteria in `sortOrder` (already ordered by the service) |
| AC9 unscored team gets one row | `buildScoreRows`: if no rows were emitted for a team → `[rank, name, '', '', '', '', '']` |
| AC10 no rows for a judge who scored nothing | Rows are emitted only for existing score values |
| AC11 quoting, CRLF | `toCsv` / `escapeCell` |
| AC12 formula guard | `escapeCell`: string cells that start with `=+-@\t\r` get a `'` prefix (before quoting) |
| AC13 UTF-8 BOM | `toCsv` prefixes `﻿`. The controller sets `charset=utf-8` |
| AC14 200, content type, disposition; any admin | Controller headers. The route uses `requireRole('admin')` with no creator check |
| AC15 401 | `auth` middleware (existing) |
| AC16 judge 403 JSON | `requireRole('admin')` (existing) → 403 `{ data: null, error: "Insufficient permissions" }`. The page sits behind `AdminRoute` (existing) |
| AC17 404 "Event not found" | Reused from `getScoringsSummaryAdmin` |
| AC18 teams, no scores → 200 | The API never refuses: AC9 gives header + one row per team |
| AC19 no teams → header only | `buildScoreRows` with an empty `teams` returns only the header |
| UI: route admin-only | Unchanged `AdminRoute` on `/events/:id/scoring-summary` |
| UI: labels "Download CSV", "Failed to download CSV. Try again." | Used verbatim in `ScoringsSummaryPage.jsx` |
| UI: key states (has scores / none / downloading / failed / success) | As AC1, AC2, AC4, AC5. On success no message is shown |
| UI: no test ids | None added |

## Files to change

### Server
- `server/src/utils/csv.js` (new): `toCsv(rows)`, `escapeCell(value)`, `slugify(name)`.
- `server/src/services/scoreService.js`: add `CSV_HEADER`, pure `buildScoreRows(summary)`, and `getScoresCsv(eventId)` → `{ filename, csv }`. Export them.
- `server/src/validators/scoreValidators.js`: add `exportScoresValidators` (`param('eventId').isUUID()`).
- `server/src/controllers/scoreController.js`: add `exportScoresCsv` (it sets the headers, sends the CSV, and passes errors to `next(err)`).
- `server/src/routes/scoringsSummaryRoutes.js`: add `GET /scoring-summary/export` with `requireRole('admin')`, `exportScoresValidators`, `validate`.
- `server/src/app.js`: add `exposedHeaders: ['Content-Disposition']` to the `cors` options.

### Client
- `client/src/services/scoreService.js`: add `downloadScoresCsv(eventId)` → `{ blob, filename }` (`responseType: 'blob'`, parses `Content-Disposition`, falls back to `event-scores.csv`).
- `client/src/utils/saveBlob.js` (new): `saveBlob(blob, filename)`, which creates an object URL, clicks a temporary `<a download>`, then revokes the URL.
- `client/src/pages/ScoringsSummaryPage.jsx`: header row (h1 on the left, button on the right when there are scores), `handleDownload`, `isDownloading` and `downloadError` state, and the alert line.
- `client/src/styles/tokens.css`: add `--color-danger`.
- `client/tailwind.config.js`: add the `danger: 'var(--color-danger)'` color.

### Docs
- `docs/flows/admin-views-results.md`: the new step, API call, files, and "export" removed from the limitations.
- `docs/architecture.md`: add "Export scores (CSV)" to the role table (admin yes, judge no), and note the CSV exception to the envelope rule.
- `docs/design-brief.md`: list the `danger` token as the start of the fix for the raw-red gap.

## Migrations
None.

## Tests to add

| File | Level | Covers |
|---|---|---|
| `server/src/__tests__/csv.test.js` | unit (no DB) | `escapeCell`: plain, comma, quote, CR, LF, null/undefined → empty, numbers untouched, formula guard for each of `= + - @ \t \r`, a guarded value that also needs quoting. `toCsv`: BOM, CRLF after every row including the last, header only. `slugify`: the spec example "Spring Demo Day 2026!" → `spring-demo-day-2026`, collapsed separators, trimming, Hebrew-only → `event`, mixed Hebrew and Latin. (AC3, AC11, AC12, AC13) |
| `server/src/__tests__/buildScoreRows.test.js` | unit (no DB) | A hand-built summary object: header (AC6), row content and ranks (AC7), judge-name order that differs from input order, including case-insensitivity, and criteria order (AC8), an unscored team gets one row (AC9), a judge who scored nothing gets no rows (AC10), a score by a judge not in `judges` is left out (spec: out of scope), comment present and absent (AC7), no teams → header only (AC19). |
| `server/src/__tests__/exportScoresCsv.test.js` | integration (supertest, `demoday_test`) | Data is created through the API (admin login, event, criteria, teams, invite + two judge joins, judge PUT scores), with unique names. Each test cleans up by deleting its events. Cases: admin 200, `text/csv; charset=utf-8`, `attachment; filename="<slug>-scores.csv"`, exact body (AC1/AC6–AC14). Teams but no scores → header + one row per team (AC18). No teams → header only (AC19). No token → 401 and invalid token → 401 (AC15). Judge token → 403 with JSON `{ data: null, error }` (AC16). Unknown UUID → 404 "Event not found" (AC17). Malformed id → 400 (tradeoff 4). |

- Client: CLAUDE.md lists no client unit test framework, so `downloadScoresCsv`, `saveBlob` and the page changes get no unit tests. The `/qa` Playwright tests cover them (AC1–AC5, AC13, AC16 UI). I will name them as untested at unit level in the report.
- Before running anything I check that `DATABASE_URL_TEST` is set. Commands: `npm run lint` and `npm test` in `server/`, and `npm run lint` in `client/`.

## Risks and assumptions
- **Average format.** `String(averageScore)` gives `4` / `2.5`, the same as the page (`${team.averageScore}`). The E2E test expects exactly this.
- **The judge comment repeats on every row** of that judge for that team, and **ranks use list position**. These are the spec's open-question defaults. If the user changes them, the spec changes first.
- **Scores from removed judges** are left out of the rows but still count in the team's average, because the average comes from the existing summary. That matches the page, and it cannot happen through the app.
- **Download error text.** Any failure (network, 403, 500) shows the same message. A 401 still redirects to login through the existing `api.js` interceptor.
- **The blob download** relies on `<a download>` with an object URL. That is supported in all current browsers and in Playwright Chromium (used by the E2E tests).
- `getScoringsSummaryAdmin` loads the event twice (existing behavior). I'm not changing that.
