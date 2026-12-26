const KEYS = ['from', 'to', 'category', 'model', 'technician', 'outcome', 'sort'];
const localDate = value => new Date(value + 21600000).toISOString().slice(0, 10);
export const defaultReportFilters = (now = Date.now()) => ({
  from: localDate(now - 29 * 86400000), to: localDate(now),
  category: '', model: '', technician: '', outcome: '', sort: 'received',
});
const pageNumber = value => /^[1-9]\d{0,5}$/.test(String(value || '')) ? Number(value) : 1;
const caseIdentifier = value => /^[a-f\d]{24}$/i.test(value || '') ? value.toLowerCase() : null;
export function readReportLocation(params, now = Date.now()) {
  const query = defaultReportFilters(now);
  for (const key of KEYS) if (params.has(key)) query[key] = params.get(key);
  query.page = pageNumber(params.get('page'));
  return { query, caseId: caseIdentifier(params.get('case')) };
}
export function reportSearchParams(query, caseId = null) {
  const params = new URLSearchParams();
  for (const key of KEYS) params.set(key, String(query[key] ?? ''));
  params.set('page', String(pageNumber(query.page)));
  const id = caseIdentifier(caseId);
  if (id) params.set('case', id);
  return params;
}
