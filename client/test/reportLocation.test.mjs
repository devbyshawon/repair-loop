import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultReportFilters, readReportLocation, reportSearchParams } from '../src/modules/reports/reportLocation.js';
const now = Date.parse('2026-12-21T12:00:00Z'), caseId = '6b23398f1b89bf86a9a5a05e';
const query = { from: '2026-12-17', to: '2026-12-17', category: 'Phone', model: 'Galaxy S22',
  technician: 'a'.repeat(24), outcome: 'Repaired', sort: 'partsCost', page: 2 };

test('applied report filters, sort, page and open details survive serialization/reload', () => {
  const url = reportSearchParams(query, caseId).toString();
  assert.deepEqual(readReportLocation(new URLSearchParams(url), now), { query, caseId });
});
test('closing details removes only case; filters and page are preserved', () => {
  const saved = readReportLocation(reportSearchParams(query, caseId), now);
  const next = reportSearchParams(saved.query);
  assert.equal(next.has('case'), false);
  assert.deepEqual(readReportLocation(next, now).query, query);
});
test('back/forward URLs restore their own independent report view', () => {
  const previous = reportSearchParams(query, caseId).toString();
  const nextQuery = { ...query, model: 'Other', page: 1 };
  const next = reportSearchParams(nextQuery).toString();
  assert.equal(readReportLocation(new URLSearchParams(previous), now).caseId, caseId);
  assert.deepEqual(readReportLocation(new URLSearchParams(next), now), { query: nextQuery, caseId: null });
});
test('case view parameter and unknown URL fields never enter API query', () => {
  const params = reportSearchParams(query, caseId); params.set('unknown', 'ignored');
  const saved = readReportLocation(params, now);
  assert.equal(saved.query.case, undefined); assert.equal(saved.query.unknown, undefined);
  assert.equal(saved.caseId, caseId);
});
test('new reports use the existing Dhaka date defaults, not saved data from another session', () => {
  const saved = readReportLocation(new URLSearchParams(), Date.parse('2026-12-20T20:00:00Z'));
  assert.equal(saved.query.to, '2026-12-21');
  assert.equal(saved.query.from, '2026-11-22');
  assert.equal(saved.query.page, 1); assert.equal(saved.caseId, null);
});
test('URL encoding preserves literal model/category text and rejects malformed page/case identifiers', () => {
  const q = { ...query, model: 'A+B & Screen/1', category: 'Mobile phone' };
  assert.deepEqual(readReportLocation(reportSearchParams(q), now).query, q);
  const bad = readReportLocation(new URLSearchParams('page=-1&case=invalid'), now);
  assert.equal(bad.query.page, 1); assert.equal(bad.caseId, null);
  assert.deepEqual(readReportLocation(reportSearchParams({ ...defaultReportFilters(now), page: 'NaN' }), now).query.page, 1);
});
