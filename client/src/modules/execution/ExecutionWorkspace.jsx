import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import API from '../../services/authService';
import { getSession, clearSession } from '../../utils/authSession';
import logo from '../../assets/brand/repairloop-logo.svg';
import QualityPanel from './QualityPanel';
import PartsPanel from './PartsPanel';
import './execution.css';

const subscribe = fn => { window.addEventListener('hashchange', fn); return () => window.removeEventListener('hashchange', fn); };
const snapshot = () => window.location.hash.startsWith('#case/') ? window.location.hash.slice(6) : '';
const when = date => date ? new Date(date).toLocaleString() : '—';
const money = value => new Intl.NumberFormat('en-BD', { style: 'currency', currency: 'BDT' }).format(value || 0);

function Progress({ value }) {
  return <div className="ex-progress"><progress max="100" value={value} aria-label={`Repair progress ${value}%`} /><strong>{value}%</strong></div>;
}

function Assignment({ record, technicians, onSaved, onError, locked, setLocked, disabled }) {
  const [selected, setSelected] = useState(record.assignedTechnician || '');
  async function save() {
    if (!selected) return;
    setLocked(true); onError('');
    try { onSaved((await API.patch(`/execution/cases/${record._id}/assignment`, { expectedVersion: record.__v, technicianId: selected })).data); }
    catch (error) { onError(error); }
    finally { setLocked(false); }
  }
  return <section className="execution-card assignment-card"><div className="section-title"><div><p className="eyebrow">REPAIR ASSIGNMENT</p><h2>Technician assignment</h2></div></div>
    <label>Assigned technician<select value={selected} disabled={locked || disabled} onChange={event => setSelected(event.target.value)}>
      <option value="">Choose a technician</option>
      {record.assignedTechnician && !technicians.some(person => person._id === record.assignedTechnician) && <option value={record.assignedTechnician}>Current technician (unavailable)</option>}
      {technicians.map(person => <option key={person._id} value={person._id}>{person.fullName}</option>)}
    </select></label>
    <div className="form-actions"><button className="secondary" disabled={locked || disabled || !selected || selected === record.assignedTechnician} onClick={save}>Save assignment</button></div>
    {disabled && <p className="ex-hint">Save your work changes, or undo them, before reassigning.</p>}
  </section>;
}

function WorkEditor({ record, onSaved, onError, locked, setLocked, onDirty, readOnly, technicianName, externalDisabled }) {
  const initial = () => ({
    progress: record.execution.progress || 0, workNotes: record.execution.workNotes || '', delayReason: record.execution.delayReason || '',
    tasks: (record.execution.tasks || []).map(task => ({ ...(task.id ? { id: task.id } : {}), title: task.title || '', status: task.status || 'Pending', notes: task.notes || '', blockedReason: task.blockedReason || '' })),
  });
  const [form, setForm] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [qualityDirty, setQualityDirty] = useState(false);
  function change(next) { setForm(next); setDirty(true); onDirty(true); }
  function taskChange(index, field, value) {
    change({ ...form, tasks: form.tasks.map((task, i) => i === index ? { ...task, [field]: value, ...(field === 'status' && value !== 'Blocked' ? { blockedReason: '' } : {}) } : task) });
  }
  async function save(event) {
    event.preventDefault();
    if (locked || readOnly || qualityDirty || externalDisabled) return;
    setLocked(true); onError('');
    try {
      const response = await API.patch(`/execution/cases/${record._id}/work`, { expectedVersion: record.__v, execution: { ...form, progress: Number(form.progress) } });
      onDirty(false); onSaved(response.data);
    } catch (error) { onError(error); }
    finally { setLocked(false); }
  }
  return <section className="execution-card">
    <div className="section-title"><div><p className="eyebrow">FEATURE 5</p><h2>Repair execution &amp; quality verification</h2></div><span className={`status ${record.status.toLowerCase().replaceAll(' ', '-')}`}>{record.status}</span></div>
    <div className="notice"><b>Authorised work:</b> {record.authorisedWork?.scope || record.diagnosis.recommendedWork || 'See the approved quotation.'}</div>
    {dirty && <p className="ex-hint" role="status">Unsaved changes</p>}
    <form onSubmit={save}><fieldset disabled={locked || readOnly || qualityDirty || externalDisabled}>
      <div className="grid two"><label>Assigned technician<input value={technicianName} readOnly /></label>
        <label>Progress (%)<input type="number" min="0" max="100" step="1" required value={form.progress} onChange={event => change({ ...form, progress: event.target.value })} /></label></div>
      <div className="wide"><label>Work stage<input value={record.execution.stage || (record.status === 'Approved' ? 'Not started' : record.status)} readOnly /></label></div>
      <label className="wide">Work notes<textarea maxLength="8000" placeholder="Work performed and observations during this repair..." value={form.workNotes} onChange={event => change({ ...form, workNotes: event.target.value })} /></label>
      <label className="wide">Delay reason (if delayed)<textarea maxLength="4000" placeholder="Explain the delay. Each blocked task also needs its own reason." value={form.delayReason} onChange={event => change({ ...form, delayReason: event.target.value })} /></label>
      <h3>Repair tasks</h3>
      <p><small>{form.tasks.filter(task => task.status === 'Done').length} of {form.tasks.length} completed · {form.tasks.filter(task => task.status === 'Blocked').length} blocked</small></p>
      {!form.tasks.length && <p>No repair tasks recorded yet.</p>}
      {form.tasks.map((task, index) => <div className="repair-task" key={task.id || `new-${index}`}>
        <label>Task {index + 1}<input required maxLength="300" value={task.title} onChange={event => taskChange(index, 'title', event.target.value)} /></label>
        <label className="wide">Task status<select value={task.status} onChange={event => taskChange(index, 'status', event.target.value)}>{['Pending', 'In progress', 'Done', 'Blocked'].map(status => <option key={status}>{status}</option>)}</select></label>
        <label className="wide">Task notes<textarea maxLength="4000" value={task.notes} onChange={event => taskChange(index, 'notes', event.target.value)} /></label>
        {task.status === 'Blocked' && <label className="wide">Blocking reason (required)<textarea required maxLength="4000" value={task.blockedReason} onChange={event => taskChange(index, 'blockedReason', event.target.value)} /></label>}
        {record.execution.tasks?.[index]?.updatedAt && <p><small>Last updated: {when(record.execution.tasks[index].updatedAt)}</small></p>}
        {!readOnly && index >= (record.execution.tasks || []).length && <button type="button" className="text-btn" onClick={() => change({ ...form, tasks: form.tasks.filter((_, i) => i !== index) })}>Remove unsaved task</button>}
      </div>)}
      {!readOnly && <button type="button" className="secondary" disabled={form.tasks.length >= 100} onClick={() => change({ ...form, tasks: [...form.tasks, { title: '', status: 'Pending', notes: '', blockedReason: '' }] })}>+ Add repair task</button>}
      {!readOnly && <><div className="form-actions">
        {dirty && <button type="button" className="text-btn" onClick={() => { setForm(initial()); setDirty(false); onDirty(qualityDirty); }}>Undo unsaved changes</button>}
        <button className="secondary" disabled={!dirty || !form.tasks.length}>{locked ? 'Saving…' : 'Save progress'}</button>
      </div><p><small>100% records completed work. Quality verification is required before the device is ready for return.</small></p></>}
    </fieldset></form>
    <QualityPanel record={record} disabled={dirty || externalDisabled || readOnly} locked={locked} setLocked={setLocked} onSaved={onSaved} onError={onError} onDirty={value => { setQualityDirty(value); onDirty(dirty || value); }} />
    <History entries={record.execution.workLog || []} />
  </section>;
}

function History({ entries }) {
  return <div className="work-history"><h3>Saved work history</h3>
    {!entries.length && <p>Progress history will appear after saving work.</p>}
    {[...entries].reverse().map((entry, index) => <details className="history-entry" key={`${entry.recordedAt}-${index}`}><summary>{when(entry.recordedAt)} · {entry.event || 'Legacy work update'} · {entry.actorName || entry.technician || 'Recorded staff'} · {entry.progress || 0}%</summary>
      <p>Role: {entry.actorRole || 'Legacy record'} · Quotation: {entry.quotationVersion || 'Legacy record'}</p>
      {entry.event === 'Technician assignment' && <p>Previous technician ID: {entry.previousTechnician || 'Unassigned'} · Assigned technician ID: {entry.assignedTechnician}</p>}
      <p className="ex-multiline">{entry.workNotes || 'No work notes.'}</p>{entry.delayReason && <p className="ex-multiline">Delay: {entry.delayReason}</p>}
      <ul>{(entry.tasks || []).map((task, i) => <li key={task.id || i}><strong>{task.title}</strong> — {task.status}{task.blockedReason ? ` · ${task.blockedReason}` : ''}{task.notes && <p className="ex-multiline">{task.notes}</p>}</li>)}</ul>
    </details>)}
  </div>;
}

export default function ExecutionWorkspace() {
  const navigate = useNavigate();
  const [session] = useState(getSession);
  const role = session?.user?.role;
  const staff = ['Admin', 'Manager', 'Technician'].includes(role);
  const manager = ['Admin', 'Manager'].includes(role);
  const caseId = useSyncExternalStore(subscribe, snapshot);
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [data, setData] = useState({ cases: [], total: 0 });
  const [record, setRecord] = useState(null);
  const [technicians, setTechnicians] = useState([]);
  const [loading, setLoading] = useState(true);
  const [locked, setLocked] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [partsDirty, setPartsDirty] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const [list, detail, people] = await Promise.all([
          API.get(`/execution/cases?page=${page}&limit=25`),
          caseId ? API.get(`/execution/cases/${encodeURIComponent(caseId)}`) : Promise.resolve(null),
          manager ? API.get('/execution/technicians') : Promise.resolve({ data: [] }),
        ]);
        if (live) { setData(list.data); setRecord(detail?.data || null); setTechnicians(people.data); setError(''); setDirty(false); setPartsDirty(false); }
      } catch (failure) {
        if (live) {
          setRecord(null); setError(failure.response?.data?.message || 'Could not load repair execution. Check that the backend is running.');
          if (failure.response?.status === 401) { clearSession(); navigate('/login'); }
        }
      } finally { if (live) setLoading(false); }
    }
    load();
    return () => { live = false; };
  }, [caseId, page, tick, manager, navigate]);
  useEffect(() => {
    if (!dirty && !partsDirty) return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, partsDirty]);
  function onError(failure) {
    setNotice('');
    if (!failure) { setError(''); return; }
    setError(failure.response?.data?.message || 'Could not save this update. Check your connection, then refresh the case.');
    if (failure.response?.status === 401) { clearSession(); navigate('/login'); }
  }
  function onSaved(saved) {
    setRecord(saved); setDirty(false); setPartsDirty(false); setNotice('Update saved.'); setError('');
    setData(previous => ({ ...previous, cases: previous.cases.map(item => item._id === saved._id ? saved : item) }));
  }
  function refresh() {
    if ((dirty || partsDirty) && !window.confirm('Discard your unsaved work changes and load the saved case?')) return;
    setLoading(true); setNotice(''); setTick(value => value + 1);
  }
  function goHome() {
    if (!caseId) { refresh(); return; }
    if ((dirty || partsDirty) && !window.confirm('Discard your unsaved work changes and return to the repair list?')) return;
    setDirty(false); setLoading(true); window.location.hash = '';
  }
  const editorKey = record ? `${record._id}-${record.__v}` : '';
  const technicianName = record?.execution.technician || technicians.find(person => person._id === record?.assignedTechnician)?.fullName || (role === 'Technician' && record?.assignedTechnician === session.user.id ? session.user.fullName : record?.assignedTechnician ? 'Assigned technician' : 'Unassigned');
  const name = session?.user?.fullName || 'RepairLoop user';
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(word => word[0]).join('').toUpperCase();
  const ready = data.cases.filter(item => ['Approved', 'In repair', 'Quality check'].includes(item.status));
  const other = data.cases.filter(item => !['Approved', 'In repair', 'Quality check'].includes(item.status));
  function rows(items) {
    return <div className="case-list">{items.map(item => <button type="button" className="case-row" key={item._id} onClick={() => { setLoading(true); setNotice(''); window.location.hash = `case/${item._id}`; }}>
      <div className="device-icon" aria-hidden="true">⌁</div>
      <div><b>{[item.device.brand, item.device.model].filter(Boolean).join(' ') || item.device.category || 'Device'}</b><small>{item.caseNumber}{staff && item.customer?.name ? ` · ${item.customer.name}` : ''}</small></div>
      <span className={`status ${item.status.toLowerCase().replaceAll(' ', '-')}`}>{item.status}</span><span className="arrow" aria-hidden="true">→</span>
    </button>)}</div>;
  }
  return <div className="execution-shell"><aside>
    <div className="brand"><img src={logo} alt="RepairLoop" width="1960" height="395" /></div>
    <p className="nav-title">MAIN MENU</p>
    <Link className="nav" to="/dashboard" onClick={event => { if (locked || ((dirty || partsDirty) && !window.confirm('Leave without saving work changes?'))) event.preventDefault(); }}><span aria-hidden="true" className="nav-icon">▦</span><span>Dashboard</span></Link>
    <button className="nav on" disabled={locked} onClick={goHome}><span aria-hidden="true" className="nav-icon">✓</span><span>Repair execution</span></button>
    <button className="nav" disabled={locked} onClick={() => { if ((dirty || partsDirty) && !window.confirm('Log out without saving work changes?')) return; clearSession(); navigate('/login'); }}><span aria-hidden="true" className="nav-icon">↪</span><span>Log out</span></button>
    <div className="side-note"><b>{name}</b><small>{role} · Repair execution</small></div>
    </aside><main>
      <header><div><p className="eyebrow">REPAIR CENTRE PORTAL</p><h1>{caseId ? record?.caseNumber || 'Repair case' : 'Repair execution & quality'}</h1></div><div className="avatar" aria-label={name}>{initials}</div></header>
      {error && <div className="notice ex-error" role="alert">{error}</div>}{notice && <div className="notice" role="status">{notice}</div>}
      {loading ? <p role="status">Loading repair records…</p> : !caseId ? <>
        <section className="panel"><div className="panel-head"><div><p className="eyebrow">{staff ? 'APPROVED REPAIRS' : 'YOUR REPAIRS'}</p><h2>{role === 'Customer' ? 'Your repair progress' : 'Work queue'}</h2></div><button className="text-btn" onClick={refresh} disabled={locked}>Refresh cases</button></div>
          {(role === 'Customer' ? data.cases : ready).length ? rows(role === 'Customer' ? data.cases : ready) : <div className="empty"><div aria-hidden="true">⌁</div><h3>{role === 'Customer' ? 'No repair cases yet' : data.total > 25 ? 'No approved repairs on this page' : 'No approved repairs in queue'}</h3><p>{role === 'Customer' ? 'Your repair progress will appear here.' : 'Once a customer accepts a quotation, their case will appear here.'}</p></div>}
        </section>
        {staff && other.length > 0 && <section className="panel"><div className="panel-head"><div><p className="eyebrow">OTHER CASES</p><h2>Repair records</h2></div></div>{rows(other)}</section>}
        <div className="pagination"><button className="secondary" disabled={page === 1} onClick={() => { setLoading(true); setPage(value => value - 1); }}>Previous</button><small>Page {page} · {data.total} records</small><button className="secondary" disabled={page * 25 >= data.total} onClick={() => { setLoading(true); setPage(value => value + 1); }}>Next</button></div>
      </> : record && <>
        <div className="crumb"><button className="text-btn" disabled={locked} onClick={goHome}>Repair execution</button> / {record.caseNumber}</div>
        <div className="case-heading"><div className="device-icon large" aria-hidden="true">⌁</div><div><h2>{[record.device.brand, record.device.model].filter(Boolean).join(' ') || record.device.category || 'Device'}</h2><p>{record.caseNumber}{staff ? ` · ${record.customer.name || 'Recorded customer'}` : ''}</p></div><span className={`status ${record.status.toLowerCase().replaceAll(' ', '-')}`}>{record.status}</span></div>
        <div className="tabs"><span className="active">Execution &amp; quality</span><button className="text-btn refresh-case" disabled={locked} onClick={refresh}>Refresh case</button></div>
        {staff ? <>
          <details className="panel authorised-details"><summary>Diagnosis &amp; approved quotation</summary><h3>Diagnostic findings</h3><p className="ex-multiline">{record.diagnosis.findings || 'No findings recorded.'}</p>
            {record.authorisedWork ? <><p>Quotation version {record.authorisedWork.version} · {record.authorisedWork.status}</p><p className="ex-multiline">{record.authorisedWork.scope}</p><ul>{record.authorisedWork.items.map((item, index) => <li key={index}>{item.description} · {item.quantity} × {money(item.unitPrice)}</li>)}</ul></> : <p>No quotation recorded.</p>}
          </details>
          {record.permissions.readOnlyReason && <div className="notice ex-warning">{record.permissions.readOnlyReason}</div>}
          {manager && record.permissions.canAssign && <Assignment key={`assign-${editorKey}`} record={record} technicians={technicians} onSaved={onSaved} onError={onError} locked={locked} setLocked={setLocked} disabled={dirty || partsDirty} />}
          {!record.permissions.readOnlyReason && !record.assignedTechnician && <div className="notice ex-warning">Ask Manager or Admin to assign a Technician before recording repair work.</div>}
          <WorkEditor key={editorKey} record={record} onSaved={onSaved} onError={onError} locked={locked} setLocked={setLocked} onDirty={setDirty} readOnly={!record.permissions.canUpdate} technicianName={technicianName} externalDisabled={partsDirty} />
          <PartsPanel key={`parts-${editorKey}`} record={record} disabled={dirty} locked={locked} setLocked={setLocked} onSaved={onSaved} onError={onError} onDirty={setPartsDirty} />
        </> : <section className="execution-card"><div className="section-title"><h2>Repair progress</h2><span className="status">{record.status}</span></div><Progress value={record.execution.progress} /><p>Last saved: {when(record.updatedAt)}</p>{record.execution.outcome !== 'Pending' && <p>Outcome: {record.execution.outcome}{record.execution.outcomeReason ? ` — ${record.execution.outcomeReason}` : ''}</p>}<p>Your repair team updates this status. Only your own repair records are shown.</p></section>}
      </>}
    </main>
  </div>;
}
