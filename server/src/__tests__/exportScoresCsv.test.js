const request = require('supertest');
const jwt = require('jsonwebtoken');
const { randomUUID } = require('crypto');
const app = require('../app');
const { sequelize, Event, User } = require('../models');

// Credentials come from server/src/seeders/20260323000001-admin-user.js
const ADMIN = { email: 'admin@demoday.com', password: 'Admin123!' };
const BOM = '﻿';
const HEADER = 'Rank,Team,Average Score,Judge,Criterion,Score,Comment';
const EVENT_DAYS_AHEAD = 3;

const unique = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;

// Unique but with no Latin letters or digits, so slugify falls back to "event".
const HEBREW_DIGITS = 'אבגדהוזחטי';
const hebrewUnique = () => unique().replace(/\d/g, (d) => HEBREW_DIGITS[d]);

const futureDate = () => {
  const d = new Date();
  d.setDate(d.getDate() + EVENT_DAYS_AHEAD);
  return d.toISOString().slice(0, 10);
};

const csvBody = (rows) => BOM + rows.map((r) => `${r}\r\n`).join('');

// Supertest buffers text/* bodies; parse as raw UTF-8 so the BOM is kept.
const rawText = (res, cb) => {
  const chunks = [];
  res.on('data', (c) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks).toString('utf8')));
};

const exportUrl = (eventId) => `/api/events/${eventId}/scoring-summary/export`;

let adminToken;
let otherAdmin;
let otherAdminToken;
const createdEventIds = [];
const createdJudgeIds = [];

const auth = (token) => ({ Authorization: `Bearer ${token}` });

async function createEvent({ name, criteria = [], teams = [], judges = [] }) {
  const headers = auth(adminToken);

  const eventRes = await request(app).post('/api/events').set(headers).send({ name, date: futureDate() });
  expect(eventRes.status).toBe(201);
  const event = eventRes.body.data;
  createdEventIds.push(event.id);

  // Add ours before removing the seeded defaults: the last criterion cannot be deleted.
  const defaults = (await request(app).get(`/api/events/${event.id}/criteria`).set(headers)).body.data;
  const criteriaByName = {};
  for (const criterionName of criteria) {
    const res = await request(app).post(`/api/events/${event.id}/criteria`).set(headers).send({ name: criterionName });
    expect(res.status).toBe(201);
    criteriaByName[criterionName] = res.body.data.id;
  }
  if (criteria.length > 0) {
    for (const c of defaults) {
      const res = await request(app).delete(`/api/events/${event.id}/criteria/${c.id}`).set(headers);
      expect(res.status).toBe(204);
    }
  }

  const teamsByName = {};
  for (const teamName of teams) {
    const res = await request(app)
      .post(`/api/events/${event.id}/teams`)
      .set(headers)
      .send({ name: teamName, members: 'Member One' });
    expect(res.status).toBe(201);
    teamsByName[teamName] = res.body.data.id;
  }

  const judgeTokens = {};
  if (judges.length > 0) {
    const invite = await request(app).post(`/api/events/${event.id}/judge-invite`).set(headers);
    for (const judgeName of judges) {
      const res = await request(app)
        .post(`/api/judge-invite/${invite.body.data.judge_invite_token}/join`)
        .send({ name: judgeName, title: 'Engineer', company: 'Acme Corp' });
      expect(res.status).toBe(201);
      judgeTokens[judgeName] = res.body.data.token;
      createdJudgeIds.push(res.body.data.user.id);
    }
  }

  const score = async (judge, team, values, comment) => {
    const scores = Object.entries(values).map(([c, value]) => ({ criterionId: criteriaByName[c], value }));
    const res = await request(app)
      .put(`/api/events/${event.id}/teams/${teamsByName[team]}/scores`)
      .set(auth(judgeTokens[judge]))
      .send({ scores, comment: comment ?? null });
    expect(res.status).toBe(200);
  };

  return { event, judgeTokens, score };
}

beforeAll(async () => {
  const login = await request(app).post('/api/auth/login').send(ADMIN);
  adminToken = login.body.data.token;

  // An admin who did not create any event (AC14: any admin may export).
  otherAdmin = await User.create({ email: `admin-${unique()}@example.com`, role: 'admin', name: 'Other Admin' });
  otherAdminToken = jwt.sign(
    { id: otherAdmin.id, email: otherAdmin.email, role: 'admin' },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
});

afterAll(async () => {
  await Event.destroy({ where: { id: createdEventIds } });
  await User.destroy({ where: { id: [...createdJudgeIds, otherAdmin.id] } });
  await sequelize.close();
});

describe('GET /api/events/:eventId/scoring-summary/export', () => {
  it('is connected to the test database', () => {
    expect(sequelize.config.database).toBe('demoday_test');
  });

  it('returns the full CSV to an admin who is not the creator (AC1, AC6-AC14)', async () => {
    const u = unique();
    const n = {
      alpha: `Alpha ${u}`, beta: `=Beta ${u}`, gamma: `Gamma ${u}`,
      alice: `Alice ${u}`, bob: `Bob ${u}`,
    };
    const { event, score } = await createEvent({
      name: `CSV Export ${u}`,
      criteria: ['Innovation', 'Execution'],
      teams: [n.alpha, n.beta, n.gamma],
      judges: [n.bob, n.alice],
    });
    await score(n.bob, n.alpha, { Innovation: 3, Execution: 4 });
    await score(n.alice, n.alpha, { Innovation: 5, Execution: 4 }, 'Great demo, said "wow"\nRecommend');
    await score(n.alice, n.beta, { Innovation: 2, Execution: 3 }, '-needs work');

    const res = await request(app)
      .get(exportUrl(event.id))
      .set(auth(otherAdminToken))
      .buffer(true)
      .parse(rawText);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toBe(`attachment; filename="csv-export-${u}-scores.csv"`);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toBe(csvBody([
      HEADER,
      `1,${n.alpha},4,${n.alice},Innovation,5,"Great demo, said ""wow""\nRecommend"`,
      `1,${n.alpha},4,${n.alice},Execution,4,"Great demo, said ""wow""\nRecommend"`,
      `1,${n.alpha},4,${n.bob},Innovation,3,`,
      `1,${n.alpha},4,${n.bob},Execution,4,`,
      `2,'${n.beta},2.5,${n.alice},Innovation,2,'-needs work`,
      `2,'${n.beta},2.5,${n.alice},Execution,3,'-needs work`,
      `3,${n.gamma},,,,,`,
    ]));
  });

  it('uses event-scores.csv for a Hebrew-only event name and keeps Hebrew text (AC3, AC13)', async () => {
    const u = unique();
    const teamName = `צוות ${u}`;
    const judge = `Dana ${u}`;
    const { event, score } = await createEvent({
      name: `יום הדגמה ${hebrewUnique()}`,
      criteria: ['חדשנות'],
      teams: [teamName],
      judges: [judge],
    });
    await score(judge, teamName, { 'חדשנות': 4 }, 'עבודה מצוינת');

    const res = await request(app).get(exportUrl(event.id)).set(auth(adminToken)).buffer(true).parse(rawText);

    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toBe('attachment; filename="event-scores.csv"');
    expect(res.body).toBe(csvBody([HEADER, `1,${teamName},4,${judge},חדשנות,4,עבודה מצוינת`]));
  });

  it('exports teams without scores as one row each (AC18)', async () => {
    const u = unique();
    const { event } = await createEvent({
      name: `CSV Unscored ${u}`,
      criteria: ['Innovation'],
      teams: [`Bravo ${u}`, `Alpha ${u}`],
      judges: [`Carol ${u}`],
    });

    const res = await request(app).get(exportUrl(event.id)).set(auth(adminToken)).buffer(true).parse(rawText);

    expect(res.status).toBe(200);
    // Unscored teams keep the summary's name-ascending order.
    expect(res.body).toBe(csvBody([HEADER, `1,Alpha ${u},,,,,`, `2,Bravo ${u},,,,,`]));
  });

  it('exports only the header for an event with no teams (AC19)', async () => {
    const { event } = await createEvent({ name: `CSV No Teams ${unique()}` });

    const res = await request(app).get(exportUrl(event.id)).set(auth(adminToken)).buffer(true).parse(rawText);

    expect(res.status).toBe(200);
    expect(res.body).toBe(csvBody([HEADER]));
  });

  it('returns 401 without a token (AC15)', async () => {
    const { event } = await createEvent({ name: `CSV 401 ${unique()}` });

    const res = await request(app).get(exportUrl(event.id));

    expect(res.status).toBe(401);
    expect(res.body.data).toBeNull();
  });

  it('returns 401 with an invalid token (AC15)', async () => {
    const { event } = await createEvent({ name: `CSV 401b ${unique()}` });

    const res = await request(app).get(exportUrl(event.id)).set(auth('not-a-jwt'));

    expect(res.status).toBe(401);
    expect(res.body.data).toBeNull();
  });

  it('returns 403 with the JSON envelope to a judge of the event (AC16)', async () => {
    const u = unique();
    const judge = `Erin ${u}`;
    const { event, judgeTokens } = await createEvent({
      name: `CSV 403 ${u}`,
      criteria: ['Innovation'],
      teams: [`Team ${u}`],
      judges: [judge],
    });

    const res = await request(app).get(exportUrl(event.id)).set(auth(judgeTokens[judge]));

    expect(res.status).toBe(403);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({ data: null, error: expect.any(String) });
  });

  it('returns 404 "Event not found" for an unknown event (AC17)', async () => {
    const res = await request(app).get(exportUrl(randomUUID())).set(auth(adminToken));

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ data: null, error: 'Event not found' });
  });

  it('returns 400 for a malformed event id', async () => {
    const res = await request(app).get(exportUrl('not-a-uuid')).set(auth(adminToken));

    expect(res.status).toBe(400);
    expect(res.body.data).toBeNull();
    expect(res.body.error).toEqual([expect.objectContaining({ field: 'eventId' })]);
  });
});
