# Test report: Export event scores to CSV

Spec: `20261222-2016-export-scores-csv.md`. Plan: `20261222-2016-export-scores-csv.plan.md`.
Run on 2026-12-22 against the uncommitted working tree on branch `csv-export-feature`, using the `demoday_test` database (`DATABASE_URL_TEST` set).

**Verdict: PASS.** Every acceptance criterion is covered by at least one passing test.

## Results per level

| Level | Command | Passed | Failed | Not run |
|---|---|---|---|---|
| Unit (server) | `npm test` in `server/` (`csv.test.js`, `buildScoreRows.test.js`, `errorHandler.test.js`) | 31 | 0 | 0 |
| Integration (server) | `npm test` in `server/` (`exportScoresCsv.test.js`, `auth.smoke.test.js`) | 12 | 0 | 0 |
| Server total | `npm test` in `server/`: 5 suites | 43 | 0 | 0 |
| E2E | `npm run test:e2e` in `client/` | 7 | 0 | 0 |
| Client unit | none: CLAUDE.md lists no client unit command | – | – | not run: no command |

## Acceptance criteria

| AC | Covering tests | Status |
|---|---|---|
| AC1 button visible with scores | E2E "AC1 AC3 AC6-AC12 AC14"; integration "full CSV" | pass |
| AC2 no button without scores | E2E "AC2" | pass |
| AC3 file name / slug | E2E "AC1…" (`csv-export-<u>-scores.csv`), E2E "AC3 AC13" (`event-scores.csv`); unit `slugify` ×5; integration "Hebrew-only" | pass |
| AC4 busy and disabled while downloading | E2E "AC4" | pass |
| AC5 failure alert, retry clears it | E2E "AC5" | pass |
| AC6 header row | E2E "AC1…" (exact file); unit `buildScoreRows` header; integration "full CSV" | pass |
| AC7 row content | E2E "AC1…"; unit `buildScoreRows` ordering; integration "full CSV" | pass |
| AC8 ordering | E2E "AC1…" (judges joined in Z→A order); unit `buildScoreRows` (case-insensitive) | pass |
| AC9 unscored team gets one row | E2E "AC1…" (Gamma); unit `buildScoreRows` AC9; integration AC18 | pass |
| AC10 no rows for a judge who scored nothing | E2E "AC1…" (Bob/=Beta); unit `buildScoreRows` AC10 | pass |
| AC11 quoting, CRLF | E2E "AC1…" (comma, quote, LF comment); unit `escapeCell` quoting ×4, `toCsv` CRLF | pass |
| AC12 formula guard | E2E "AC1…" (`'=Beta`, `'-needs work`); unit `escapeCell` guard ×7 | pass |
| AC13 UTF-8 BOM, Hebrew intact | E2E "AC3 AC13" (BOM bytes, Hebrew content); unit `toCsv` BOM and non-Latin; integration "Hebrew-only" | pass |
| AC14 200, content type, disposition; any admin | integration "full CSV" (non-creator admin, headers); E2E "AC1…" (file name) | pass |
| AC15 401 | integration "401 without a token", "401 with an invalid token" | pass |
| AC16 judge 403 / no button | integration "403 with the JSON envelope"; E2E "AC16 (UI)" | pass |
| AC17 404 "Event not found" | integration "404" | pass |
| AC18 teams, no scores → 200 | integration "teams without scores" | pass |
| AC19 no teams → header only | integration "no teams"; unit `buildScoreRows` empty | pass |

## Locator changes
None.

## Failures
None.

## Uncovered criteria and gaps
- No uncovered acceptance criteria.
- The client code (`downloadScoresCsv`, `utils/saveBlob.js`, the `ScoringsSummaryPage` changes) has no unit tests, because the project has no client unit test framework. Only the E2E tests cover it.
- E2E runs only in Chromium. The `<a download>` behavior in other browsers was not checked.
- The CORS `exposedHeaders` change applies only when the client uses a cross-origin API (`VITE_API_URL`). No test covers it: E2E runs same-origin through the Vite proxy.
- The 400 for a malformed id is outside the spec. It comes from the plan and is covered by the integration test "400 for a malformed event id".
- Workflow note: this run came before the commit and the `code-reviewer` step that CLAUDE.md lists before `/qa`. Run `/qa` phase 2 again if review fixes change the code.
