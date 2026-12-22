const { toCsv, escapeCell, slugify } = require('../utils/csv');

describe('escapeCell', () => {
  it('returns plain text unchanged', () => {
    expect(escapeCell('Alpha Team')).toBe('Alpha Team');
  });

  it('returns an empty string for null and undefined', () => {
    expect(escapeCell(null)).toBe('');
    expect(escapeCell(undefined)).toBe('');
  });

  it('converts numbers without guarding them', () => {
    expect(escapeCell(4)).toBe('4');
    expect(escapeCell(2.5)).toBe('2.5');
    expect(escapeCell(-1)).toBe('-1');
  });

  it.each([
    ['a,b', '"a,b"'],
    ['say "hi"', '"say ""hi"""'],
    ['line1\nline2', '"line1\nline2"'],
    ['line1\r\nline2', '"line1\r\nline2"'],
  ])('quotes %j', (input, expected) => {
    expect(escapeCell(input)).toBe(expected);
  });

  it.each(['=', '+', '-', '@'])('prefixes text starting with %j with a quote', (prefix) => {
    expect(escapeCell(`${prefix}SUM(A1)`)).toBe(`'${prefix}SUM(A1)`);
  });

  it('guards text starting with a tab', () => {
    expect(escapeCell('\tx')).toBe("'\tx");
  });

  it('guards and then quotes text starting with a carriage return', () => {
    expect(escapeCell('\rx')).toBe('"\'\rx"');
  });

  it('guards and quotes a formula that also contains a comma', () => {
    expect(escapeCell('=HYPERLINK("x","y")')).toBe('"\'=HYPERLINK(""x"",""y"")"');
  });

  it('does not guard a formula character in the middle of text', () => {
    expect(escapeCell('a=b')).toBe('a=b');
  });
});

describe('toCsv', () => {
  it('starts with a UTF-8 BOM and ends every row with CRLF', () => {
    expect(toCsv([['a', 'b'], ['c', 'd']])).toBe('﻿a,b\r\nc,d\r\n');
  });

  it('serializes a header-only file', () => {
    expect(toCsv([['Rank', 'Team']])).toBe('﻿Rank,Team\r\n');
  });

  it('keeps non-Latin text intact', () => {
    expect(toCsv([['צוות', 'עבודה מצוינת']])).toBe('﻿צוות,עבודה מצוינת\r\n');
  });

  it('escapes cells and leaves empty cells empty', () => {
    expect(toCsv([[1, 'x,y', null, '']])).toBe('﻿1,"x,y",,\r\n');
  });
});

describe('slugify', () => {
  it('matches the spec example', () => {
    expect(slugify('Spring Demo Day 2026!')).toBe('spring-demo-day-2026');
  });

  it('collapses runs of separators and trims dashes', () => {
    expect(slugify('  --Hello,,  World--  ')).toBe('hello-world');
  });

  it('falls back to "event" for a Hebrew-only name', () => {
    expect(slugify('יום הדגמה')).toBe('event');
  });

  it('keeps the Latin part of a mixed name', () => {
    expect(slugify('יום Demo 2026')).toBe('demo-2026');
  });

  it('falls back to "event" for an empty or missing name', () => {
    expect(slugify('')).toBe('event');
    expect(slugify(undefined)).toBe('event');
  });
});
