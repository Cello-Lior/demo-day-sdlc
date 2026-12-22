const { buildScoreRows, CSV_HEADER } = require('../services/scoreService');
const { sequelize } = require('../models');

// buildScoreRows is pure; the models import only opens a lazy pool.
afterAll(async () => {
  await sequelize.close();
});

const criteria = [
  { id: 'c2', name: 'Execution', sortOrder: 1 },
  { id: 'c1', name: 'Innovation', sortOrder: 0 },
];

// Input order is deliberately not alphabetical; "bob" is lowercase to check
// that the sort ignores case.
const judges = [
  { id: 'jz', name: 'Zed' },
  { id: 'jb', name: 'bob' },
  { id: 'ja', name: 'Alice' },
];

const team = (overrides) => ({
  averageScore: null,
  totalScores: 0,
  scores: [],
  comments: [],
  ...overrides,
});

describe('buildScoreRows', () => {
  it('returns only the header when there are no teams (AC6, AC19)', () => {
    expect(buildScoreRows({ criteria, judges, teams: [] })).toEqual([CSV_HEADER]);
    expect(CSV_HEADER).toEqual(['Rank', 'Team', 'Average Score', 'Judge', 'Criterion', 'Score', 'Comment']);
  });

  it('emits one row per score, ordered by rank, judge name and criterion order (AC7, AC8)', () => {
    const rows = buildScoreRows({
      criteria,
      judges,
      teams: [
        team({
          id: 't1',
          name: 'Alpha',
          averageScore: 4,
          scores: [
            { judgeId: 'jz', criterionId: 'c2', value: 3 },
            { judgeId: 'jz', criterionId: 'c1', value: 4 },
            { judgeId: 'ja', criterionId: 'c2', value: 4 },
            { judgeId: 'ja', criterionId: 'c1', value: 5 },
            { judgeId: 'jb', criterionId: 'c1', value: 4 },
          ],
          comments: [{ judgeId: 'ja', comment: 'Great' }],
        }),
        team({
          id: 't2',
          name: 'Beta',
          averageScore: 2.5,
          scores: [{ judgeId: 'jb', criterionId: 'c2', value: 2 }],
        }),
      ],
    });

    expect(rows.slice(1)).toEqual([
      [1, 'Alpha', 4, 'Alice', 'Innovation', 5, 'Great'],
      [1, 'Alpha', 4, 'Alice', 'Execution', 4, 'Great'],
      [1, 'Alpha', 4, 'bob', 'Innovation', 4, ''],
      [1, 'Alpha', 4, 'Zed', 'Innovation', 4, ''],
      [1, 'Alpha', 4, 'Zed', 'Execution', 3, ''],
      [2, 'Beta', 2.5, 'bob', 'Execution', 2, ''],
    ]);
  });

  it('gives a team with no scores a single row with only rank and name (AC9)', () => {
    const rows = buildScoreRows({
      criteria,
      judges,
      teams: [team({ id: 't1', name: 'Gamma' })],
    });

    expect(rows.slice(1)).toEqual([[1, 'Gamma', '', '', '', '', '']]);
  });

  it('gives no rows to a judge who scored nothing for a team (AC10)', () => {
    const rows = buildScoreRows({
      criteria,
      judges,
      teams: [
        team({
          id: 't1',
          name: 'Alpha',
          averageScore: 5,
          scores: [{ judgeId: 'ja', criterionId: 'c1', value: 5 }],
        }),
      ],
    });

    expect(rows.slice(1).map((r) => r[3])).toEqual(['Alice']);
  });

  it('sorts a judge with a null name first instead of throwing', () => {
    const rows = buildScoreRows({
      criteria,
      judges: [{ id: 'ja', name: 'Alice' }, { id: 'jn', name: null }],
      teams: [
        team({
          id: 't1',
          name: 'Alpha',
          averageScore: 4,
          scores: [
            { judgeId: 'ja', criterionId: 'c1', value: 5 },
            { judgeId: 'jn', criterionId: 'c1', value: 3 },
          ],
        }),
      ],
    });

    expect(rows.slice(1)).toEqual([
      [1, 'Alpha', 4, null, 'Innovation', 3, ''],
      [1, 'Alpha', 4, 'Alice', 'Innovation', 5, ''],
    ]);
  });

  it('leaves out scores from users who are not assigned judges', () => {
    const rows = buildScoreRows({
      criteria,
      judges,
      teams: [
        team({
          id: 't1',
          name: 'Alpha',
          averageScore: 3,
          scores: [{ judgeId: 'removed', criterionId: 'c1', value: 3 }],
        }),
      ],
    });

    // No known-judge rows left, so the team falls back to its single row.
    expect(rows.slice(1)).toEqual([[1, 'Alpha', '', '', '', '', '']]);
  });
});
