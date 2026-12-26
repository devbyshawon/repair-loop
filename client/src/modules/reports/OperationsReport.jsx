import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import API from '../../services/authService';
import { clearSession, getSession } from '../../utils/authSession';
import logo from '../../assets/brand/repairloop-logo.svg';
import '../execution/execution.css';
import './reports.css';
import { defaultReportFilters as defaults, readReportLocation, reportSearchParams } from './reportLocation';

const bdt = paisa => new Intl.NumberFormat('en-BD', { style: 'currency', currency: 'BDT' }).format(paisa / 100);
const hours = value => value === null ? 'N/A' : value.toFixed(1) + ' h';
const when = value => value ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' }).format(new Date(value)) : '—';
function Breakdown({ title, rows }) {
  return <section className="panel"><h2>{title}</h2><div className="report-scroll"><table><thead><tr><th>Group</th><th>Cases</th><th>Repaired</th><th>Blocked</th><th>Collected</th><th>Parts cost</th></tr></thead><tbody>{rows.map(row => <tr key={row.name}><td>{row.name}</td><td>{row.cases}</td><td>{row.completed}</td><td>{row.blocked}</td><td>{bdt(row.collectedPaisa)}</td><td>{bdt(row.partsCostPaisa)}</td></tr>)}</tbody></table></div></section>;
}
function Detail({ row, close }) {
  return <section className="panel" aria-label="Case report details"><div className="section-title"><h2>{row.caseNumber}</h2><button className="text-btn" onClick={close}>Close details</button></div>
    <p>{row.brand} {row.model} · {row.technician} · {row.status} · {row.outcome}</p>
    <p>Received: {when(row.receivedAt)} · Ready: {when(row.readyAt)} · Turnaround: {hours(row.turnaroundHours)}</p>
    <p>Accepted quotation versions: {row.acceptedQuotations} · First completed inspection: {row.firstInspection || 'Unknown / no completed inspection'}</p>
    <h3>Recorded payments · {bdt(row.paymentPaisa)}</h3>
    <p>Successful BDT payments from linked Feature 7 invoices. These are separate from quotation values and parts costs.</p>
    <div className="report-scroll"><table><thead><tr><th>Invoice</th><th>Transaction</th><th>Method</th><th>Paid</th><th>Amount</th></tr></thead><tbody>{row.payments.map(p => <tr key={p.id}><td>{p.invoiceNumber}<small>{p.invoiceId}</small></td><td>{p.transactionId}</td><td>{p.method}</td><td>{when(p.paidAt)}</td><td>{bdt(p.amountPaisa)}</td></tr>)}</tbody></table></div>
    {!row.payments.length && <p>No eligible payment records.</p>}
    <h3>Recorded parts issues · {bdt(row.partsCostPaisa)}</h3>
    <div className="report-scroll"><table><thead><tr><th>Part</th><th>Quantity</th><th>Unit cost</th><th>Cost</th><th>Issued</th><th>Source</th></tr></thead><tbody>{row.parts.map((p, i) => <tr key={p.operationId || i}><td>{p.name}<small>{p.operationId || 'Legacy issue without operation ID'}</small></td><td>{p.quantity}</td><td>{bdt(p.unitCostPaisa)}</td><td>{bdt(p.costPaisa)}</td><td>{when(p.consumedAt)}</td><td>{p.rework ? 'F9' : 'F5 / legacy'}</td></tr>)}</tbody></table></div>
    {!row.parts.length && <p>No eligible recorded parts costs.</p>}
    <p><Link to={'/repairs/rework#case/' + row.id}>Open rework record</Link></p>
  </section>;
}
export default function OperationsReport() {
  const [params, setParams] = useSearchParams();
  const search = params.toString();
  const saved = useMemo(() => readReportLocation(new URLSearchParams(search)), [search]);
  return <ReportWorkspace key={search} initialQuery={saved.query} initialCaseId={saved.caseId} setParams={setParams} />;
}
function ReportWorkspace({ initialQuery, initialCaseId, setParams }) {
  const navigate = useNavigate(), user = getSession()?.user;
  const query = initialQuery;
  const [form, setForm] = useState(() => ({ ...initialQuery }));
  const [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(true);
  const [technicians, setTechnicians] = useState([]);
  const [detail, setDetail] = useState(null), [detailBusy, setDetailBusy] = useState(Boolean(initialCaseId));
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    API.get('/reports/technicians', { signal: controller.signal }).then(r => setTechnicians(r.data.technicians))
      .catch(e => { if (!controller.signal.aborted) setError(e.response?.data?.message || 'Could not load technician choices.'); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    API.get('/reports/operations', { params: query, signal: controller.signal }).then(response => {
      setData(response.data); setBusy(false);
    }).catch(e => { if (!controller.signal.aborted) { setError(e.response?.data?.message || 'Could not load report. Check the server connection.'); setBusy(false); } });
    return () => controller.abort();
  }, [query, refresh]);
  useEffect(() => {
    if (!initialCaseId) return undefined;
    const controller = new AbortController();
    API.get('/reports/cases/' + initialCaseId, { params: query, signal: controller.signal })
      .then(response => { setDetail(response.data); setDetailBusy(false); })
      .catch(e => {
        if (!controller.signal.aborted) {
          setError(e.response?.data?.message || 'Could not load source records.');
          setDetailBusy(false);
        }
      });
    return () => controller.abort();
  }, [initialCaseId, query, refresh]);
  const changeQuery = next => {
    setBusy(true); setData(null); setError(''); setDetail(null);
    setParams(reportSearchParams(next));
    setRefresh(value => value + 1);
  };
  const show = id => setParams(reportSearchParams(query, id));
  const summary = data?.summary;
  const stats = summary ? [
    ['Received cases', summary.receivedCases], ['Accepted quotations', summary.approvedQuotations],
    ['Completed repairs', summary.completedRepairs], ['Waiting cases', summary.waitingCases],
    ['Blocked cases', summary.blockedCases],
    ['Average turnaround', hours(summary.averageTurnaroundHours)],
    ['First-pass quality', summary.firstPassRate === null ? 'N/A' : summary.firstPassRate.toFixed(1) + '%'],
    ['Collected payments', bdt(summary.collectedPaisa)], ['Recorded parts cost', bdt(summary.partsCostPaisa)]
  ] : [];
  return <div className="execution-shell reports-shell"><aside><div className="brand"><img src={logo} alt="RepairLoop" /></div><p className="nav-title">MAIN MENU</p>
    <Link className="nav" to="/dashboard">Dashboard</Link><Link className="nav" to="/repairs/rework">Failed-test rework</Link>
    <Link className="nav on" to="/reports/operations">Operations &amp; costs</Link>
    <button className="nav" onClick={() => { clearSession(); navigate('/login'); }}>Log out</button>
    <div className="side-note"><b>{user?.fullName || 'Staff'}</b><small>{user?.role} · Reporting</small></div></aside>
    <main><header><div><p className="eyebrow">REPAIR CENTRE PORTAL</p><h1>Repair operations &amp; costs</h1></div><div className="avatar">RP</div></header>
      <section className="panel"><h2>Report filters</h2>
        <p>Date range selects cases by physical receipt date in Asia/Dhaka. Figures show their recorded activity through report generation, including payments and costs outside the receipt dates.</p>
        <form className="report-filters" onSubmit={e => { e.preventDefault(); changeQuery({ ...form, page: 1 }); }}>
          <label>Received from<input type="date" required value={form.from} onChange={e => setForm({ ...form, from: e.target.value })} /></label>
          <label>Received through<input type="date" required value={form.to} onChange={e => setForm({ ...form, to: e.target.value })} /></label>
          <label>Device category<input maxLength="100" placeholder="All categories" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} /></label>
          <label>Device model<input maxLength="150" placeholder="All models" value={form.model} onChange={e => setForm({ ...form, model: e.target.value })} /></label>
          <label>Assigned technician<select value={form.technician} onChange={e => setForm({ ...form, technician: e.target.value })}><option value="">All technicians</option>{technicians.map(t => <option key={t.id} value={t.id}>{t.name}{t.active ? '' : ' (inactive)'}</option>)}</select></label>
          <label>Repair outcome<select value={form.outcome} onChange={e => setForm({ ...form, outcome: e.target.value })}><option value="">All outcomes</option>{['Pending', 'Rework pending', 'Repaired', 'Unsuccessful', 'Unrepairable'].map(v => <option key={v}>{v}</option>)}</select></label>
          <label>Record order<select value={form.sort} onChange={e => setForm({ ...form, sort: e.target.value })}><option value="received">Most recently received</option><option value="partsCost">Highest parts cost</option><option value="turnaround">Longest turnaround</option></select></label>
          <div className="form-actions"><button className="primary" disabled={busy || detailBusy}>Apply filters</button><button type="button" className="secondary" disabled={busy || detailBusy} onClick={() => { const value = defaults(); setForm(value); changeQuery({ ...value, page: 1 }); }}>Reset</button>
          <button type="button" className="text-btn" disabled={busy || detailBusy} onClick={() => { setBusy(true); setData(null); setDetail(null); setDetailBusy(Boolean(initialCaseId)); setError(''); setRefresh(n => n + 1); }}>Refresh report</button></div>
        </form>
      </section>
      {error && <p className="notice error" role="alert">{error}</p>}
      {busy && <p role="status">Loading report…</p>}
      {data && <><p className="report-muted">Generated {when(data.generatedAt)} · {data.timezone} · {data.total} cases</p>
        <div className="stats">{stats.map(([label, value]) => <a className="stat" href="#report-records" key={label}><span>{label}</span><strong>{value}</strong><small>View underlying cases ↓</small></a>)}</div>
        <section className="panel"><h2>How these figures are calculated</h2><p>First-pass quality: {summary.firstPassCases} / {summary.inspectedCases} cases with a first completed inspection. A later rework pass does not turn an earlier failure into a first pass.</p>
          <p>Average turnaround uses {summary.turnaroundCases} cases with valid receipt and ready-for-return timestamps. Unsuccessful or unrepairable repair closure counts as ready for return; delivery itself is separate. No completed observations means N/A.</p>
          <p>Accepted quotations count distinct accepted versions, including superseded versions, across {summary.approvedCases} cases. Waiting is the current pre-work, approval or quality queue; blocked cases may overlap.</p>
          <p>Payments are collected amounts, not invoice totals. Parts costs use saved issue-time costs, not current inventory prices. These figures do not calculate profit.</p>
          {Object.values(data.warnings).some(Boolean) && <p role="status">Data needing review — unknown inspection order: {data.warnings.unknownInspectionOrder}; missing ready timestamps: {data.warnings.missingReadyTimestamp}; excluded invalid parts issues: {data.warnings.excludedParts}; excluded payment records: {data.warnings.excludedPayments}.</p>}
        </section>
        <Breakdown title="By device category" rows={data.byCategory} /><Breakdown title="By assigned technician" rows={data.byTechnician} />
        <section className="panel" id="report-records"><h2>Underlying repair records</h2><p>View source records for quotation counts, quality, payments and parts costs.</p>
          <div className="report-scroll"><table><thead><tr><th>Case / device</th><th>Technician</th><th>Outcome / queue</th><th>Received / ready</th><th>Accepted quotes</th><th>First inspection</th><th>Turnaround</th><th>Collected</th><th>Parts cost</th><th>Records</th></tr></thead><tbody>
            {data.rows.map(row => <tr key={row.id}><td>{row.caseNumber}<small>{row.category} · {row.brand} {row.model}</small></td><td>{row.technician}<small>{row.technicianId}</small></td><td>{row.outcome}<small>{row.status}{row.waiting ? ' · Waiting' : ''}{row.blocked ? ' · Blocked' : ''}</small></td><td>{when(row.receivedAt)}<small>{when(row.readyAt)}</small></td><td>{row.acceptedQuotations}</td><td>{row.firstInspection || 'N/A'}</td><td>{hours(row.turnaroundHours)}</td><td>{bdt(row.paymentPaisa)}</td><td>{bdt(row.partsCostPaisa)}</td><td><button className="text-btn" disabled={detailBusy} onClick={() => show(row.id)}>View records</button></td></tr>)}
          </tbody></table></div>
          {!data.rows.length && <p>No physically received cases match these filters.</p>}
          <div className="form-actions"><button className="secondary" disabled={query.page <= 1 || detailBusy} onClick={() => changeQuery({ ...query, page: query.page - 1 })}>Previous</button><span>Page {query.page} · {data.total} records</span><button className="secondary" disabled={query.page * data.pageSize >= data.total || detailBusy} onClick={() => changeQuery({ ...query, page: query.page + 1 })}>Next</button></div>
        </section>
      </>}
      {detailBusy && <p role="status">Loading source records…</p>}
      {detail && <Detail row={detail} close={() => setParams(reportSearchParams(query))} />}
    </main></div>;
}
