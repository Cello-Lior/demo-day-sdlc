# Admin views results

An admin sees the ranked scoring summary for an event and can download its scores as a CSV file. Scores come from [judge-scores-team](judge-scores-team.md). See [architecture](../architecture.md).

## Roles
- Admin only. Server: `requireRole('admin')`. Client: `AdminRoute`. Judges get 403 from the API and are redirected by the client. There is no creator check: any admin can view any event.

## User-visible steps
1. On `/events/:id`, the admin clicks "View Scoring Summary".
2. `/events/:id/scoring-summary` shows a skeleton, then either "Failed to load scoring summary" with Retry, or "No scores have been submitted yet…" when no team has scores.
3. Otherwise a ranked list of teams. Each row shows rank (list position), team name, average score out of 5 (or "No scores") and a Complete / "Incomplete (x/y judges)" badge (shown only if the event has judges).
4. Clicking a row expands it (one at a time): a criteria-by-judge table ("—" for missing values, "Missing" under judges who scored nothing) and each judge's comment.
5. "← Back to <event name>" returns to the event.
6. When any team has scores, a primary "Download CSV" button sits to the right of the "Scoring Summary" heading. Clicking it shows the button's loading state and downloads `<event-slug>-scores.csv`. The slug is the lowercased event name with each run of characters outside `a-z0-9` turned into `-`; `event` if nothing is left. On failure, "Failed to download CSV. Try again." appears under the button (`role="alert"`) and clears on the next attempt. The button is not shown in the no-scores state.

## CSV format
One row per score, with the header `Rank,Team,Average Score,Judge,Criterion,Score,Comment`. Rows are ordered by the summary's rank, then judge name (case-insensitive; a judge with no name sorts first), then criterion order. Rank and average are the same as on the page. The judge's comment for the team repeats on each of their rows. A team with no scores gets one row with only Rank and Team. Scores from users who are not assigned judges are left out. The file is UTF-8 with a BOM and CRLF line endings, with RFC 4180 quoting. Text cells that start with `= + - @`, a tab or a CR get a leading `'` so spreadsheets don't run them as formulas.

## Files
Client (`client/src/`):
- `App.jsx`, `components/AdminRoute.jsx`, `components/ProtectedRoute.jsx`
- `pages/EventDetailPage.jsx`, `pages/ScoringsSummaryPage.jsx`
- `components/TeamSummaryRow.jsx`
- `services/scoreService.js` (`getScoringsSummary`, `downloadScoresCsv`), `services/api.js`
- `utils/saveBlob.js`

Server (`server/src/`):
- `routes/scoringsSummaryRoutes.js`
- `controllers/scoreController.js` (`getScoringsSummaryAdmin`, `exportScoresCsv`)
- `validators/scoreValidators.js` (`exportScoresValidators`), `middleware/validate.js`
- `services/scoreService.js` (`getScoringsSummaryAdmin`, `buildScoreRows`, `getScoresCsv`)
- `utils/csv.js` (`toCsv`, `escapeCell`, `slugify`)
- `models/Event.js`, `Team.js`, `Criterion.js`, `Score.js`, `TeamComment.js`, `User.js`, `EventJudge.js`

## API calls
`GET /api/events/:eventId/scoring-summary` (Bearer JWT, admin)
- 200 `{ data: { event: { id, name }, criteria: [{ id, name, sortOrder }], judges: [{ id, name }], teams: [{ id, name, averageScore | null, totalScores, expectedScores, isComplete, scores: [{ criterionId, judgeId, value }], comments: [{ judgeId, comment }] }] } }`
- 401, 403, 404 `"Event not found"`.

`GET /api/events/:eventId/scoring-summary/export` (Bearer JWT, admin)
- 200: the CSV file (not the envelope), `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="<event-slug>-scores.csv"`, `Cache-Control: no-store` (the file holds every judge's scores and comments). CORS exposes `Content-Disposition`.
- 400 validation array for a malformed `eventId`; 401; 403; 404 `"Event not found"`. These all use the JSON envelope.

## Tables touched (all read only)
`events`, `users` and `event_judges` (assigned judges), `criteria`, `teams`, `scores`, `team_comments`.

Computation is in JavaScript (`scoreService.getScoringsSummaryAdmin`), not SQL:
- `averageScore` is the mean of all of a team's score rows (pooled across judges and criteria), rounded to one decimal; null when there are no scores.
- `expectedScores` = criteria count × judge count; `isComplete` = expected > 0 and total equals expected.
- Teams are sorted by `averageScore` descending, null last. Ties keep name-ascending order (teams are loaded ordered by name). The client uses list position as the rank, so tied teams get different ranks.

## Known limitations
- Averages are pooled over score rows, not per judge, so a partly scored team can outrank a fully scored one.
- Ties are not shared ranks, and rounding before sorting turns near-ties into exact ties.
- The scores query is not filtered to current judges or criteria; scores from a judge no longer in the list still count toward `totalScores` but have no column (there is no judge removal in the app, so this only matters for direct database changes).
- If a judge has several comments for a team the client keeps the last; the schema allows one per judge and team.
- No auto-refresh or pagination. Export is CSV only (no XLSX), and the CSV has the same rank and average quirks as the page.
- A separate judge-only route, `GET /teams/scores-summary` (`scoreRoutes.js`), has a similar name but is unrelated (it is part of the judge scoring flow).
- A malformed `eventId` on `GET /scoring-summary` probably yields a 500 (unverified). The export route validates it and returns 400.
