const BOM = '﻿';
const ROW_END = '\r\n';

// Spreadsheet apps treat cells starting with these as formulas.
const FORMULA_PREFIXES = ['=', '+', '-', '@', '\t', '\r'];
const NEEDS_QUOTING = /[",\r\n]/;

const SLUG_FALLBACK = 'event';

const escapeCell = (value) => {
  if (value === null || value === undefined) return '';

  let text = String(value);

  if (typeof value === 'string' && FORMULA_PREFIXES.some((p) => text.startsWith(p))) {
    text = `'${text}`;
  }

  if (NEEDS_QUOTING.test(text)) {
    text = `"${text.replace(/"/g, '""')}"`;
  }

  return text;
};

/**
 * Serializes rows (arrays of cells) as RFC 4180 CSV with a UTF-8 BOM and a CRLF
 * after every row.
 */
const toCsv = (rows) => BOM + rows.map((row) => row.map(escapeCell).join(',') + ROW_END).join('');

/**
 * Lowercases, replaces each run of characters outside a-z and 0-9 with "-", and
 * trims leading and trailing "-". Falls back to "event" when nothing is left.
 */
const slugify = (name) => {
  const slug = String(name ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || SLUG_FALLBACK;
};

module.exports = { toCsv, escapeCell, slugify };
