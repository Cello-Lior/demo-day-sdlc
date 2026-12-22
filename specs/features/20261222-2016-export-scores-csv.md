# Export event scores to CSV

## Summary
Admins can see an event's scores only on the Scoring Summary screen, and the flow doc lists "no export" as a known limitation. This feature adds a "Download CSV" action to the Scoring Summary page. It downloads every score of the event as one CSV file, with one row per score, so admins can share, archive or analyze the results in a spreadsheet.

## User stories
- As an admin, I want to download all scores of an event as a CSV file so that I can share and analyze the results outside the app.
- As an admin, I want each row to show the team, its rank and average, the judge, the criterion, the score and the judge's comment so that I can filter and pivot the data without looking anything up.
- As an admin, I want teams that received no scores to still appear in the file so that I can see who was not scored.
- As an admin, I want team names and comments that contain commas, quotes, line breaks or non-Latin (e.g. Hebrew) text to come through intact so that the file opens correctly in Excel.
- As a judge, I must not be able to download other judges' scores, so that results stay with the organizers.

## Acceptance criteria

### Download (UI)
- **AC1** On `/events/:id/scoring-summary`, when at least one team has scores, an admin sees a "Download CSV" button.
- **AC2** When no team has scores (the page shows "No scores have been submitted yet. Judges need to complete scoring first."), the "Download CSV" button is not shown.
- **AC3** Clicking "Download CSV" downloads one file named `<event-slug>-scores.csv`. `<event-slug>` is the event name lowercased, with each run of characters other than `a-z` and `0-9` replaced by a single `-`, and with leading and trailing `-` removed. If the slug is empty (for example, a name with only Hebrew letters), the file is named `event-scores.csv`. Example: "Spring Demo Day 2026!" → `spring-demo-day-2026-scores.csv`.
- **AC4** While the download is in progress, the button shows its loading state and is disabled, so it cannot be clicked twice.
- **AC5** If the download fails, the message "Failed to download CSV. Try again." appears near the button with `role="alert"`. The rest of the page stays as it was, and the button can be clicked again. A later successful download clears the message.

### File content
- **AC6** The first line is the header row, exactly: `Rank,Team,Average Score,Judge,Criterion,Score,Comment`.
- **AC7** There is one data row for each score submitted for the event by a judge assigned to the event. Each row contains:
  - Rank: the team's position on the Scoring Summary page (1-based).
  - Team: the team name.
  - Average Score: the same value the summary page shows (for example `4.5` or `4`).
  - Judge: the judge's name.
  - Criterion: the criterion name.
  - Score: the value, 1–5.
  - Comment: that judge's comment on that team, or empty if there is none.
- **AC8** Rows are ordered by team rank (same order as the Scoring Summary page). Within a team, they are ordered by judge name (A→Z, case-insensitive), then by criterion order (the event's criteria order).
- **AC9** A team with no scores appears as exactly one row with its Rank and Team filled in and every other column empty.
- **AC10** A judge who is assigned to the event but scored nothing for a team has no rows for that team.
- **AC11** A value that contains a comma, double quote, carriage return or line feed is wrapped in double quotes, and any double quotes inside it are doubled. Rows end with CRLF.
- **AC12** A text value (team, judge, criterion or comment) that starts with `=`, `+`, `-`, `@`, a tab or a carriage return is prefixed with a single quote `'`, so spreadsheet apps do not run it as a formula.
- **AC13** The file is UTF-8 with a byte-order mark, so non-Latin text (e.g. Hebrew team names) shows correctly when opened in Excel.

### API and permissions
- **AC14** An authenticated admin requesting the export for an existing event gets HTTP 200, a `text/csv; charset=utf-8` content type, and an attachment disposition with the file name from AC3. The admin does not have to be the event's creator.
- **AC15** A request with no token or an invalid one gets 401.
- **AC16** A judge's request (even for their own event) gets 403 with a JSON `{ data: null, error }` body.
- **AC17** A request for an event id that does not exist gets 404 with `error` "Event not found".
- **AC18** An event with teams but no scores still exports successfully over the API (200): the header row plus one row per team, as described in AC9. The UI hides the button in this case (AC2), but the API does not refuse it.
- **AC19** An event with no teams exports as the header row only (200).

## UI contract

### Routes and roles
- `/events/:id/scoring-summary`: admin only. This is unchanged: a judge who opens it is redirected to their event page by the existing admin-route behavior, so judges never see the button.

### Labels and messages (exact)
- Page heading (existing): "Scoring Summary"
- Button: "Download CSV"
- Download error: "Failed to download CSV. Try again."
- Existing empty-state text, where the button must be absent: "No scores have been submitted yet. Judges need to complete scoring first."

### Key states
- **Has scores**: the "Download CSV" button is visible and enabled.
- **No scores**: there is no "Download CSV" button.
- **Downloading**: the button is busy (`aria-busy="true"`) and disabled.
- **Download failed**: there is an alert with the error text, and the button is enabled again.
- **Success**: the browser receives the download with the file name from AC3. No other message is shown.

### Assumed test data (each test creates its own, with unique names)
- One admin: the seeded `admin@demoday.com`.
- One event, for example "CSV Export <unique>", with two criteria in order: "Innovation", "Execution".
- Three teams:
  - Team A, scored by both judges.
  - Team B, scored by one judge only.
  - Team C, with no scores.
- Two judges who joined through the event's invite link, for example "Alice <unique>" and "Bob <unique>".
- One judge comment that contains a comma and a double quote. One team name, or a comment, that starts with `=`.
- A separate event with teams but no scores, for AC2 and AC18.

### Test ids
- None. Every element can be found by its role and name.

## Out of scope
- XLSX or any other format; one file per team; choosing which columns to include.
- Export for judges (of their own scores).
- Filtering or date ranges.
- Changing how the average or rank is computed. The known limitations in `docs/flows/admin-views-results.md` still apply: pooled averages, tied teams getting different ranks, and rounding before sorting. The CSV matches the page exactly, including those quirks.
- Scores from a user who is no longer an assigned judge. This cannot happen through the app; such rows are left out.
- An export link on the event detail page or the event list.

## Open questions
1. **Should the Rank column show tied teams as tied (e.g. 1, 1, 3)?** Default: no. Use list position, the same as the summary page, so the two match.
2. **Should a judge's comment be repeated on each of their criterion rows, or appear only on the first one?** Default: repeat it on every row, so each row stands on its own when filtered.
3. **Should the file name include the date?** Default: no. Use `<event-slug>-scores.csv`.
