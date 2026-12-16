import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import API from '../../services/authService';
import { getSession, clearSession } from '../../utils/authSession';
import logo from '../../assets/brand/repairloop-logo.svg';
import '../execution/execution.css';
import './rework.css';

const subscribe = fn => { window.addEventListener('hashchange', fn); return () => window.removeEventListener('hashchange', fn); };
const snapshot = () => window.location.hash.startsWith('#case/') ? window.location.hash.slice(6) : '';
const when = value => value ? new Date(value).toLocaleString() : '—';
function Checks({ checks }) {
  return <div className="rw-table"><table><thead><tr><th>Check</th><th>Result</th><th>Notes</th></tr></thead><tbody>{checks.map((check, index) => <tr key={index}><td>{check.name}</td><td><strong>{check.result}</strong></td><td className="ex-multiline">{check.notes || '—'}</td></tr>)}</tbody></table></div>;
}
function Technician({ technicians, value, onChange, manager, disabled }) {
  return <label>Responsible technician<select required value={value} disabled={disabled || !manager} onChange={event => onChange(event.target.value)}><option value="">Choose a technician</option>
    {value && !technicians.some(person => person._id === value) && <option value={value}>Current technician (unavailable)</option>}
    {technicians.map(person => <option key={person._id} value={person._id}>{person.fullName}</option>)}</select></label>;
}
function OpenRecord({ record, technicians, mutate, busy }) {
  const [reason, setReason] = useState('');
  const [technicianId, setTechnicianId] = useState(record.assignedTechnician);
  return <section className="execution-card"><p className="eyebrow">FAILED QUALITY VERIFICATION</p><h2>Open corrective work</h2>
    {record.sourceFailure ? <Checks checks={record.sourceFailure.checks} /> : <p>No unresolved failed inspection is available.</p>}
    {record.permissions.canOpen ? <form onSubmit={event => { event.preventDefault(); mutate('post', 'open', { reason, technicianId }); }}><fieldset disabled={busy}>
      <Technician technicians={technicians} value={technicianId} onChange={setTechnicianId} manager={record.permissions.isManager} />
      <label className="wide">Reason for failure and corrective work<textarea required maxLength="4000" value={reason} onChange={event => setReason(event.target.value)} /></label>
      <div className="form-actions"><button className="primary">Open rework record</button></div>
    </fieldset></form> : <p>Rework must start from failed F5 checks before final case closure. Completed repair records remain read-only.</p>}
  </section>;
}
function Plan({ record, technicians, mutate, busy, setDirty }) {
  const r = record.rework;
  const initial = () => ({ technicianId: record.assignedTechnician, notes: r.notes || '', requiredParts: [],
    tasks: r.tasks.map(({ id, title, status, action, blockedReason }) => ({ id, title, status, action, blockedReason })) });
  const [form, setForm] = useState(initial);
  const [changed, setChanged] = useState(false);
  const editable = record.permissions.canEdit && record.permissions.approvalReady && r.state === 'Open' && !r.requiredParts.length;
  const change = next => { setForm(next); setChanged(true); setDirty(true); };
  const task = (index, field, value) => change({ ...form, tasks: form.tasks.map((row, i) => i === index ? { ...row, [field]: value } : row) });
  return <section className="execution-card"><div className="section-title"><div><p className="eyebrow">CORRECTIVE WORK</p><h2>Rework plan &amp; actions</h2></div><span className="status">{r.state}</span></div>
    <p className="ex-multiline"><b>Reason:</b> {r.reason}</p>
    {!record.permissions.approvalReady && record.permissions.canEdit && <div className="notice ex-warning">The latest repair scope needs customer approval before corrective work.</div>}
    <p className="ex-hint">Record corrective actions within the accepted repair scope. Additional work or parts require a revised quotation. Parts consumption and repeat testing will be available in the following parts.</p>
    {changed && <p role="status">Unsaved changes</p>}
    <form onSubmit={event => { event.preventDefault(); mutate('patch', 'plan', form); }}><fieldset disabled={!editable || busy}>
      <Technician technicians={technicians} value={form.technicianId} onChange={value => change({ ...form, technicianId: value })} manager={record.permissions.isManager} />
      <label className="wide">Corrective work notes<textarea maxLength="8000" value={form.notes} onChange={event => change({ ...form, notes: event.target.value })} /></label>
      <h3>Corrective tasks</h3>{!form.tasks.length && <p>Add the corrective actions needed for the failed checks.</p>}
      {form.tasks.map((row, index) => <div className="repair-task" key={row.id || `task-${index}`}>
        <label>Task {index + 1}<input required maxLength="300" value={row.title} onChange={event => task(index, 'title', event.target.value)} /></label>
        <label className="wide">Status<select value={row.status} onChange={event => task(index, 'status', event.target.value)}>{['Pending', 'In progress', 'Done', 'Blocked'].map(value => <option key={value}>{value}</option>)}</select></label>
        <label className="wide">Corrective action and observations<textarea required={row.status === 'Done'} maxLength="4000" value={row.action} onChange={event => task(index, 'action', event.target.value)} /></label>
        {row.status === 'Blocked' && <label className="wide">Blocking reason<textarea required maxLength="4000" value={row.blockedReason} onChange={event => task(index, 'blockedReason', event.target.value)} /></label>}
        {!row.id && <button type="button" className="text-btn" onClick={() => change({ ...form, tasks: form.tasks.filter((_, i) => i !== index) })}>Remove unsaved task</button>}
      </div>)}
      <button type="button" className="secondary" disabled={form.tasks.length >= 100} onClick={() => change({ ...form, tasks: [...form.tasks, { title: '', status: 'Pending', action: '', blockedReason: '' }] })}>+ Add corrective task</button>
      <div className="form-actions">{changed && <button type="button" className="text-btn" onClick={() => { setForm(initial()); setChanged(false); setDirty(false); }}>Undo unsaved changes</button>}<button className="primary" disabled={!changed || !form.tasks.length}>Save corrective plan</button></div>
    </fieldset></form>
  </section>;
}
function History({ record }) {
  return <section className="execution-card"><h2>Saved rework history</h2>{[...record.rework.history].reverse().map((entry, index) => <details className="history-entry" key={index}><summary>{when(entry.recordedAt)} · {entry.event} · {entry.actorName}</summary>{entry.reason && <p className="ex-multiline">{entry.reason}</p>}{entry.tasks?.map(task => <p key={task.id}><b>{task.title}</b> · {task.status} · {task.responsibleName}<br />{task.action}{task.blockedReason ? ` · ${task.blockedReason}` : ''}</p>)}</details>)}</section>;
}
export default function ReworkWorkspace() {
  const session = getSession(), navigate = useNavigate();
  const name = session.user.fullName || 'RepairLoop user', role = session.user.role;
  const staff = ['Manager', 'Admin', 'Technician'].includes(role);
  const caseId = useSyncExternalStore(subscribe, snapshot);
  const [record, setRecord] = useState(null), [data, setData] = useState({ cases: [], total: 0 });
  const [technicians, setTechnicians] = useState([]), [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [dirty, setDirty] = useState(false), [refreshKey, setRefreshKey] = useState(0), [loadedKey, setLoadedKey] = useState('');
  const requestKey = `${caseId}-${page}-${refreshKey}`;
  useEffect(() => {
    const listener = event => { if (dirty || busy) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', listener); return () => window.removeEventListener('beforeunload', listener);
  }, [dirty, busy]);
  useEffect(() => {
    let active = true;
    const url = caseId ? `/rework/cases/${caseId}` : `/rework/cases?page=${page}`;
    Promise.all([API.get(url), staff ? API.get('/rework/technicians') : Promise.resolve({ data: [] })])
      .then(([response, people]) => { if (!active) return; if (caseId) setRecord(response.data); else setData(response.data); setTechnicians(people.data); setDirty(false); })
      .catch(err => { if (active) { setRecord(null); setError(err.response?.data?.message || 'Could not contact the API. Check that the backend is running.'); } })
      .finally(() => { if (active) setLoadedKey(`${caseId}-${page}-${refreshKey}`); });
    return () => { active = false; };
  }, [caseId, page, refreshKey, staff]);
  function refresh() { if (busy || (dirty && !window.confirm('Discard unsaved fields and refresh?'))) return; setDirty(false); setError(''); setNotice(''); setRefreshKey(value => value + 1); }
  function go(id = '') { if (busy || (dirty && !window.confirm('Leave with unsaved changes?'))) return; setDirty(false); setRecord(null); setError(''); setNotice(''); window.location.hash = id ? `case/${id}` : ''; }
  async function mutate(method, path, body) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try { setRecord((await API[method](`/rework/cases/${record._id}/${path}`, { ...body, expectedVersion: record.__v })).data); setDirty(false); setNotice('Saved successfully.'); }
    catch (err) { setError(err.response?.data?.message || 'Could not save. Refresh before retrying.'); }
    finally { setBusy(false); }
  }
  return <div className="execution-shell rework-shell"><aside><div className="brand"><img src={logo} alt="RepairLoop" width="1960" height="395" /></div><p className="nav-title">MAIN MENU</p>
    <Link className="nav" to="/dashboard" onClick={event => { if (busy || (dirty && !window.confirm('Leave with unsaved changes?'))) event.preventDefault(); }}><span className="nav-icon">▦</span>Dashboard</Link>
    <button className="nav on" disabled={busy} onClick={() => go()}><span className="nav-icon">↻</span>Failed-test rework</button>
    <button className="nav" disabled={busy} onClick={() => { if (dirty && !window.confirm('Log out with unsaved changes?')) return; clearSession(); navigate('/login'); }}><span className="nav-icon">↪</span>Log out</button>
    <div className="side-note"><b>{name}</b><small>{role} · Failed-test rework</small></div></aside><main>
    <header><div><p className="eyebrow">REPAIR CENTRE PORTAL</p><h1>{caseId ? record?.caseNumber || 'Repair case' : 'Failed-test rework'}</h1></div><div className="avatar">{name.split(' ').map(word => word[0]).slice(0, 2).join('')}</div></header>
    {error && <div className="notice ex-error" role="alert">{error}</div>}{notice && <div className="notice" role="status">{notice}</div>}
    {loadedKey !== requestKey ? <p role="status">Loading rework records…</p> : !caseId ? <><section className="panel"><div className="section-title"><div><p className="eyebrow">QUALITY FOLLOW-UP</p><h2>{staff ? 'Failed inspections & rework records' : 'Your rework status'}</h2></div><button className="text-btn" onClick={refresh}>Refresh cases</button></div>
      {!data.cases.length && <p>{staff ? 'No failed inspections or rework records found. Save a failed quality check through Feature 5 first.' : 'No rework records available for your account.'}</p>}
      <div className="case-list">{data.cases.map(item => <button className="case-row" key={item._id} onClick={() => go(item._id)}><span className="device-icon">⌁</span><span><b>{[item.device.brand, item.device.model].filter(Boolean).join(' ') || 'Device'}</b><small>{item.caseNumber}{item.customerName ? ` · ${item.customerName}` : ''}</small></span><span className="status">{item.rework?.state || (item.permissions.canOpen ? 'Failed inspection' : item.status)}</span><span className="arrow">→</span></button>)}</div></section>
      <div className="form-actions"><button className="secondary" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous</button><small>Page {page} · {data.total} records</small><button className="secondary" disabled={page * 25 >= data.total} onClick={() => setPage(value => value + 1)}>Next</button></div></> : record && <>
      <div className="crumb"><button className="text-btn" disabled={busy} onClick={() => go()}>Rework cases</button> / {record.caseNumber}</div>
      <div className="case-heading"><span className="device-icon large">⌁</span><div><h2>{record.device.brand} {record.device.model}</h2><p>{record.caseNumber}{record.customerName ? ` · ${record.customerName}` : ''}</p></div><span className="status">{record.status}</span></div>
      <div className="tabs"><span className="active">Corrective work</span><button className="text-btn" disabled={busy} onClick={refresh}>Refresh case</button></div>
      {staff ? <>
        <details className="panel"><summary>Diagnosis &amp; approved work</summary><p>{record.diagnosis}</p><p>Quotation v{record.authorisedWork?.version} · {record.authorisedWork?.status}</p><p className="ex-multiline">{record.authorisedWork?.scope}</p></details>
        {!record.rework ? <OpenRecord key={record.__v} {...{ record, technicians, mutate, busy }} /> : <>
          <details className="panel"><summary>Original failed inspection</summary><p className="ex-multiline">{record.rework.reason}</p><p>Opened {when(record.rework.openedAt)} · {record.rework.openedByName}</p><Checks checks={record.rework.source.checks} /></details>
          <Plan key={record.__v} {...{ record, technicians, mutate, busy, setDirty }} /><History record={record} />
        </>}
      </> : <section className="execution-card"><h2>Rework status</h2><p>{record.rework?.state || 'No rework record'} · {record.rework?.outcome || ''}</p>{record.rework?.outcomeReason && <p>{record.rework.outcomeReason}</p>}</section>}
    </>}
  </main></div>;
}
