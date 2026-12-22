import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Spec: specs/features/20261222-2016-export-scores-csv.md
// Credentials come from server/src/seeders/20260323000001-admin-user.js
const ADMIN = { email: 'admin@demoday.com', password: 'Admin123!' };

const BUTTON = 'Download CSV';
const ERROR_TEXT = 'Failed to download CSV. Try again.';
const HEADER = 'Rank,Team,Average Score,Judge,Criterion,Score,Comment';
const BOM = '﻿';

// ---------- data setup helpers (API, through the Vite /api proxy) ----------

const unique = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;

// Unique but with no Latin letters or digits, so the file name falls back to event-scores.csv.
const HEBREW_DIGITS = 'אבגדהוזחטי';
const hebrewUnique = () => unique().replace(/\d/g, (d) => HEBREW_DIGITS[d]);

// A few days ahead: the create-event validator rejects past dates.
const futureDate = () => {
  const d = new Date();
  d.setDate(d.getDate() + 3);
  return d.toISOString().slice(0, 10);
};

async function apiOk(response) {
  expect(response.ok(), `${response.url()} -> ${response.status()}`).toBeTruthy();
  if (response.status() === 204) return null;
  return (await response.json()).data;
}

async function adminToken(request) {
  const data = await apiOk(await request.post('/api/auth/login', { data: ADMIN }));
  return data.token;
}

const bearer = (token) => ({ Authorization: `Bearer ${token}` });

/**
 * Creates an event with criteria (in order), teams, and judges who join through
 * the invite link. Default criteria seeded on event creation are removed so the
 * event has exactly the given criteria. Criterion names must not clash with the
 * seeded defaults.
 */
async function createEvent(request, { name, criteria, teams, judges }) {
  const token = await adminToken(request);
  const headers = bearer(token);

  const event = await apiOk(
    await request.post('/api/events', { headers, data: { name, date: futureDate() } })
  );

  // Add ours first: the API refuses to delete an event's last criterion.
  const defaults = await apiOk(await request.get(`/api/events/${event.id}/criteria`, { headers }));

  const criteriaByName = {};
  for (const criterionName of criteria) {
    const c = await apiOk(
      await request.post(`/api/events/${event.id}/criteria`, { headers, data: { name: criterionName } })
    );
    criteriaByName[criterionName] = c.id;
  }

  for (const c of defaults) {
    await apiOk(await request.delete(`/api/events/${event.id}/criteria/${c.id}`, { headers }));
  }

  const teamsByName = {};
  for (const teamName of teams) {
    const t = await apiOk(
      await request.post(`/api/events/${event.id}/teams`, {
        headers,
        data: { name: teamName, members: 'Member One, Member Two' },
      })
    );
    teamsByName[teamName] = t.id;
  }

  const judgeTokens = {};
  if (judges.length > 0) {
    const invite = await apiOk(await request.post(`/api/events/${event.id}/judge-invite`, { headers }));
    for (const judgeName of judges) {
      const joined = await apiOk(
        await request.post(`/api/judge-invite/${invite.judge_invite_token}/join`, {
          data: { name: judgeName, title: 'Engineer', company: 'Acme Corp' },
        })
      );
      judgeTokens[judgeName] = joined;
    }
  }

  return { event, criteriaByName, teamsByName, judgeTokens };
}

async function submitScores(request, setup, { judge, team, values, comment }) {
  const { event, criteriaByName, teamsByName, judgeTokens } = setup;
  const scores = Object.entries(values).map(([criterionName, value]) => ({
    criterionId: criteriaByName[criterionName],
    value,
  }));
  await apiOk(
    await request.put(`/api/events/${event.id}/teams/${teamsByName[team]}/scores`, {
      headers: bearer(judgeTokens[judge].token),
      data: { scores, comment: comment ?? null },
    })
  );
}

// ---------- UI helpers ----------

async function loginAsAdmin(page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(ADMIN.email);
  await page.getByLabel('Password').fill(ADMIN.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('/');
}

async function openSummary(page, eventId) {
  await page.goto(`/events/${eventId}/scoring-summary`);
  await expect(page.getByRole('heading', { name: 'Scoring Summary' })).toBeVisible();
}

async function download(page) {
  const button = page.getByRole('button', { name: BUTTON });
  await expect(button).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await button.click();
  const file = await downloadPromise;
  const bytes = await readFile(await file.path());
  return { file, bytes, text: bytes.toString('utf8') };
}

// Fixture shared by several tests (each test builds its own copy).
//   Criteria (in order): Innovation, Execution
//   Alpha: Alice 5,4 + comment with comma, quote and line break; Bob 3,4, no comment -> avg 4
//   =Beta: Alice 2,3 + comment starting with "-"; Bob nothing          -> avg 2.5
//   Gamma: no scores                                                   -> no average
async function createScoredEvent(request) {
  const u = unique();
  const names = {
    event: `CSV Export ${u}`,
    alpha: `Alpha ${u}`,
    beta: `=Beta ${u}`,
    gamma: `Gamma ${u}`,
    alice: `Alice ${u}`,
    bob: `Bob ${u}`,
  };
  const alphaComment = 'Great demo, said "wow"\nRecommend';
  const betaComment = '-needs work';

  const setup = await createEvent(request, {
    name: names.event,
    criteria: ['Innovation', 'Execution'],
    teams: [names.alpha, names.beta, names.gamma],
    judges: [names.bob, names.alice], // join order deliberately not alphabetical
  });

  await submitScores(request, setup, {
    judge: names.bob, team: names.alpha, values: { Innovation: 3, Execution: 4 },
  });
  await submitScores(request, setup, {
    judge: names.alice, team: names.alpha, values: { Innovation: 5, Execution: 4 }, comment: alphaComment,
  });
  await submitScores(request, setup, {
    judge: names.alice, team: names.beta, values: { Innovation: 2, Execution: 3 }, comment: betaComment,
  });

  const expectedRows = [
    `1,${names.alpha},4,${names.alice},Innovation,5,"Great demo, said ""wow""\nRecommend"`,
    `1,${names.alpha},4,${names.alice},Execution,4,"Great demo, said ""wow""\nRecommend"`,
    `1,${names.alpha},4,${names.bob},Innovation,3,`,
    `1,${names.alpha},4,${names.bob},Execution,4,`,
    `2,'${names.beta},2.5,${names.alice},Innovation,2,'${betaComment}`,
    `2,'${names.beta},2.5,${names.alice},Execution,3,'${betaComment}`,
    `3,${names.gamma},,,,,`,
  ];

  return { setup, names, u, expectedRows };
}

// ---------- tests ----------

test.describe('Export scores to CSV', () => {
  test('AC1 AC3 AC6-AC12 AC14: admin downloads the full score file', async ({ page, request }) => {
    const { setup, u, expectedRows } = await createScoredEvent(request);

    await loginAsAdmin(page);
    await openSummary(page, setup.event.id);

    // AC1
    await expect(page.getByRole('button', { name: BUTTON })).toBeVisible();

    const { file, text } = await download(page);

    // AC3 / AC14: file name from the event slug
    expect(file.suggestedFilename()).toBe(`csv-export-${u}-scores.csv`);

    // AC6 header, AC7 row content, AC8 order, AC9 unscored team, AC10 no rows for
    // Bob on =Beta, AC11 quoting + CRLF, AC12 formula guard, AC13 BOM.
    const expected = BOM + [HEADER, ...expectedRows].join('\r\n') + '\r\n';
    expect(text).toBe(expected);
  });

  test('AC2: no button when no team has scores', async ({ page, request }) => {
    const u = unique();
    const setup = await createEvent(request, {
      name: `CSV Empty ${u}`,
      criteria: ['Innovation'],
      teams: [`Solo ${u}`],
      judges: [`Carol ${u}`],
    });

    await loginAsAdmin(page);
    await openSummary(page, setup.event.id);

    await expect(
      page.getByText('No scores have been submitted yet. Judges need to complete scoring first.')
    ).toBeVisible();
    await expect(page.getByRole('button', { name: BUTTON })).toHaveCount(0);
  });

  test('AC3 AC13: Hebrew-only event name falls back to event-scores.csv; Hebrew text and BOM intact', async ({ page, request }) => {
    const u = unique();
    const hebrewTeam = `צוות אלפא ${u}`;
    const judge = `Dana ${u}`;
    const setup = await createEvent(request, {
      name: `יום הדגמה ${hebrewUnique()}`,
      criteria: ['חדשנות'],
      teams: [hebrewTeam],
      judges: [judge],
    });
    await submitScores(request, setup, {
      judge, team: hebrewTeam, values: { 'חדשנות': 4 }, comment: 'עבודה מצוינת',
    });

    await loginAsAdmin(page);
    await openSummary(page, setup.event.id);

    const { file, bytes, text } = await download(page);

    expect(file.suggestedFilename()).toBe('event-scores.csv');
    // AC13: UTF-8 byte-order mark
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(text).toBe(
      BOM + [HEADER, `1,${hebrewTeam},4,${judge},חדשנות,4,עבודה מצוינת`].join('\r\n') + '\r\n'
    );
  });

  test('AC4: button is busy and disabled while downloading', async ({ page, request }) => {
    const { setup } = await createScoredEvent(request);

    await loginAsAdmin(page);
    await openSummary(page, setup.event.id);
    const button = page.getByRole('button', { name: BUTTON });
    await expect(button).toBeVisible();

    // Hold every API request made after the page has loaded until released.
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    await page.route('**/api/**', async (route) => {
      await gate;
      await route.continue();
    });

    const downloadPromise = page.waitForEvent('download');
    await button.click();

    await expect(button).toHaveAttribute('aria-busy', 'true');
    await expect(button).toBeDisabled();

    release();
    await downloadPromise;
    await expect(button).toBeEnabled();
  });

  test('AC5: failed download shows an alert, page stays, retry succeeds and clears it', async ({ page, request }) => {
    const { setup, names } = await createScoredEvent(request);

    await loginAsAdmin(page);
    await openSummary(page, setup.event.id);
    const button = page.getByRole('button', { name: BUTTON });
    await expect(button).toBeVisible();

    // Fail every API request made after the page has loaded.
    await page.route('**/api/**', (route) => route.abort());
    await button.click();

    const alert = page.getByRole('alert').filter({ hasText: ERROR_TEXT });
    await expect(alert).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Scoring Summary' })).toBeVisible();
    await expect(page.getByText(names.alpha)).toBeVisible();
    await expect(button).toBeEnabled();

    // Retry succeeds and clears the message.
    await page.unroute('**/api/**');
    const { file } = await download(page);
    expect(file.suggestedFilename()).toMatch(/-scores\.csv$/);
    await expect(page.getByText(ERROR_TEXT)).toHaveCount(0);
  });

  test('AC16 (UI): a judge opening the summary route never sees the button', async ({ page, request }) => {
    const { setup, names } = await createScoredEvent(request);
    const judge = setup.judgeTokens[names.alice];

    await page.addInitScript(({ token, user, eventId }) => {
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      localStorage.setItem('judgeEventId', eventId);
    }, { token: judge.token, user: judge.user, eventId: setup.event.id });

    await page.goto(`/events/${setup.event.id}/scoring-summary`);

    await expect(page).toHaveURL(`/events/${setup.event.id}`);
    await expect(page.getByRole('button', { name: BUTTON })).toHaveCount(0);
  });
});
