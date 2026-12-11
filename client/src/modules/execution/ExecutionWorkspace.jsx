import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import API from '../../services/authService';
import { getSession, clearSession } from '../../utils/authSession';
import logo from '../../assets/brand/repairloop-logo.svg';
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
  return <section className="ex-card"><h2>Technician assignment</h2><p>Assign an approved repair to an active technician.</p>
    <label>Assigned technician<select value={selected} disabled={locked || disabled} onChange={event => setSelected(event.target.value)}>
      <option value="">Choose a technician</option>
      {record.assignedTechnician && !technicians.some(person => person._id === record.assignedTechnician) && <option value={record.assignedTechnician}>Current technician (unavailable)</option>}
      {technicians.map(person => <option key={person._id} value={person._id}>{person.fullName}</option>)}
    </select></label>
    <button disabled={locked || disabled || !selected || selected === record.assignedTechnician} onClick={save}>Save assignment</button>
    {disabled && <p className="ex-hint">Save your work changes, or undo them, before reassigning.</p>}
  </section>;
}

function WorkEditor({ record, onSaved, onError, locked, setLocked, onDirty }) {
  const initial = () => ({
    progress: record.execution.progress || 0, workNotes: record.execution.workNotes || '', delayReason: record.execution.delayReason || '',
    tasks: (record.execution.tasks || []).map(task => ({ ...(task.id ? { id: task.id } : {}), title: task.title || '', status: task.status || 'Pending', notes: task.notes || '', blockedReason: task.blockedReason || '' })),
  });
  const [form, setForm] = useState(initial);
  const [dirty, setDirty] = useState(false);
  function change(next) { setForm(next); setDirty(true); onDirty(true); }
  function taskChange(index, field, value) {
    change({ ...form, tasks: form.tasks.map((task, i) => i === index ? { ...task, [field]: value, ...(field === 'status' && value !== 'Blocked' ? { blockedReason: '' } : {}) } : task) });
  }
  async function save(event) {
    event.preventDefault(); setLocked(true); onError('');
    try {
      const response = await API.patch(`/execution/cases/${record._id}/work`, { expectedVersion: record.__v, execution: { ...form, progress: Number(form.progress) } });
      onDirty(false); onSaved(response.data);
    } catch (error) { onError(error); }
    finally { setLocked(false); }
  }
  return <form className="ex-card" onSubmit={save}><div className="ex-section-heading"><div><small>TECHNICIAN WORKSPACE</small><h2>Record repair work</h2></div>{dirty && <span className="ex-badge">Unsaved changes</span>}</div>
    <fieldset disabled={locked}>
      <label>Progress (%)<input type="number" min="0" max="100" step="1" required value={form.progress} onChange={event => change({ ...form, progress: event.target.value })} /></label>
      <p className="ex-hint">100% records completed work. It does not mark the device ready for return; quality verification is still required.</p>
      <h3>Repair tasks</h3>
      {!form.tasks.length && <p>Add the first task from the authorised repair scope.</p>}
      {form.tasks.map((task, index) => <div className="ex-task" key={task.id || `new-${index}`}>
        <div className="ex-section-heading"><h4>Task {index + 1}</h4>{index >= (record.execution.tasks || []).length && <button type="button" className="ex-link-button" onClick={() => change({ ...form, tasks: form.tasks.filter((_, i) => i !== index) })}>Remove unsaved task</button>}</div>
        <div className="ex-grid"><label>Task title<input required maxLength="300" value={task.title} onChange={event => taskChange(index, 'title', event.target.value)} /></label>
          <label>Status<select value={task.status} onChange={event => taskChange(index, 'status', event.target.value)}>{['Pending', 'In progress', 'Done', 'Blocked'].map(status => <option key={status}>{status}</option>)}</select></label></div>
        <label>Task notes<textarea maxLength="4000" value={task.notes} onChange={event => taskChange(index, 'notes', event.target.value)} /></label>
        {task.status === 'Blocked' && <label>Blocking reason<textarea required maxLength="4000" value={task.blockedReason} onChange={event => taskChange(index, 'blockedReason', event.target.value)} /></label>}
      </div>)}
      <button type="button" className="ex-secondary" disabled={form.tasks.length >= 100} onClick={() => change({ ...form, tasks: [...form.tasks, { title: '', status: 'Pending', notes: '', blockedReason: '' }] })}>+ Add repair task</button>
      <label>Work notes<textarea maxLength="8000" value={form.workNotes} onChange={event => change({ ...form, workNotes: event.target.value })} /></label>
      <label>Delay reason (if delayed)<textarea maxLength="4000" value={form.delayReason} onChange={event => change({ ...form, delayReason: event.target.value })} /></label>
      <div className="ex-actions"><button disabled={!dirty || !form.tasks.length}>{locked ? 'Saving…' : 'Save work update'}</button>
        {dirty && <button type="button" className="ex-secondary" onClick={() => { setForm(initial()); setDirty(false); onDirty(false); }}>Undo unsaved changes</button>}</div>
    </fieldset>
  </form>;
}

function History({ entries }) {
  return <section className="ex-card"><h2>Work history</h2><p>Saved updates are retained with their author and approved quotation version.</p>
    {!entries.length && <p>No execution updates recorded yet.</p>}
    {[...entries].reverse().map((entry, index) => <details className="ex-history" key={`${entry.recordedAt}-${index}`}><summary>{when(entry.recordedAt)} · {entry.event || 'Legacy work update'} · {entry.actorName || entry.technician || 'Recorded staff'} · {entry.progress || 0}%</summary>
      <p>Role: {entry.actorRole || 'Legacy record'} · Quotation: {entry.quotationVersion || 'Legacy record'}</p>
      {entry.event === 'Technician assignment' && <p>Previous technician ID: {entry.previousTechnician || 'Unassigned'} · Assigned technician ID: {entry.assignedTechnician}</p>}
      <p className="ex-multiline">{entry.workNotes || 'No work notes.'}</p>{entry.delayReason && <p className="ex-multiline">Delay: {entry.delayReason}</p>}
      <ul>{(entry.tasks || []).map((task, i) => <li key={task.id || i}><strong>{task.title}</strong> — {task.status}{task.blockedReason ? ` · ${task.blockedReason}` : ''}{task.notes && <p className="ex-multiline">{task.notes}</p>}</li>)}</ul>
    </details>)}
  </section>;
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
        if (live) { setData(list.data); setRecord(detail?.data || null); setTechnicians(people.data); setError(''); setDirty(false); }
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
    if (!dirty) return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  function onError(failure) {
    setNotice('');
    if (!failure) { setError(''); return; }
    setError(failure.response?.data?.message || 'Could not save this update. Check your connection, then refresh the case.');
    if (failure.response?.status === 401) { clearSession(); navigate('/login'); }
  }
  function onSaved(saved) {
    setRecord(saved); setDirty(false); setNotice('Update saved.'); setError('');
    setData(previous => ({ ...previous, cases: previous.cases.map(item => item._id === saved._id ? saved : item) }));
  }
  function refresh() {
    if (dirty && !window.confirm('Discard your unsaved work changes and load the saved case?')) return;
    setLoading(true); setNotice(''); setTick(value => value + 1);
  }
  function goHome() {
    if (!caseId) { refresh(); return; }
    if (dirty && !window.confirm('Discard your unsaved work changes and return to the repair list?')) return;
    setDirty(false); setLoading(true); window.location.hash = '';
  }
  const editorKey = record ? `${record._id}-${record.__v}` : '';
  return <div className="execution-shell"><aside className="ex-sidebar"><img src={logo} alt="RepairLoop" /><small>REPAIR CENTRE PORTAL</small>
    <button className="ex-nav" disabled={locked} onClick={goHome}>Repair execution</button>
    <Link to="/dashboard" onClick={event => { if (locked || (dirty && !window.confirm('Leave without saving work changes?'))) event.preventDefault(); }}>Shared dashboard</Link>
    <button className="ex-nav" disabled={locked} onClick={() => { if (dirty && !window.confirm('Log out without saving work changes?')) return; clearSession(); navigate('/login'); }}>Log out</button>
    <div className="ex-profile"><strong>{session?.user?.fullName}</strong><span>{role} · Repair execution</span></div></aside>
    <main className="ex-main"><header className="ex-page-heading"><div><small>REPAIR EXECUTION · PART 1</small><h1>{caseId ? record?.caseNumber || 'Repair case' : 'Repair workspace'}</h1></div><button disabled={locked} className="ex-secondary" onClick={refresh}>Refresh {caseId ? 'case' : 'cases'}</button></header>
      {error && <div className="ex-error" role="alert">{error}</div>}{notice && <div className="ex-success" role="status">{notice}</div>}
      {loading ? <p role="status">Loading repair records…</p> : !caseId ? <>
        <section className="ex-hero"><small>AUTHORISED WORK, RECORDED CLEARLY</small><h2>Every task moves a repair forward.</h2><p>{staff ? 'View the approved scope, assign a technician and keep an accountable record of the work.' : 'Follow the status and progress of your repair cases.'}</p><p>Parts consumption and final quality verification will be added in Part 2.</p></section>
        <section className="ex-card"><h2>{role === 'Technician' ? 'Your assigned repairs' : role === 'Customer' ? 'Your repair progress' : 'Repair cases'}</h2>
          {!data.cases.length && <p>No repair cases available for your account. Approved cases are created and authorised through intake and quotation approval.</p>}
          <div className="ex-case-grid">{data.cases.map(item => <a className="ex-case" key={item._id} href={`#case/${item._id}`} onClick={() => { setLoading(true); setNotice(''); }}><strong>{item.caseNumber}</strong><span>{[item.device.brand, item.device.model].filter(Boolean).join(' ') || item.device.category || 'Device'}</span><span className="ex-badge">{item.status}</span><Progress value={item.execution.progress} /></a>)}</div>
          <div className="ex-actions"><button className="ex-secondary" disabled={page === 1} onClick={() => { setLoading(true); setPage(value => value - 1); }}>Previous</button><span>Page {page} · {data.total} records</span><button className="ex-secondary" disabled={page * 25 >= data.total} onClick={() => { setLoading(true); setPage(value => value + 1); }}>Next</button></div>
        </section></> : record && <>
        <section className="ex-card"><div className="ex-section-heading"><h2>{[record.device.brand, record.device.model].filter(Boolean).join(' ') || record.device.category || 'Device'}</h2><span className="ex-badge">{record.status}</span></div><Progress value={record.execution.progress} /><p>Last saved: {when(record.updatedAt)}</p>
          {staff && <><p>Customer: {record.customer.name || 'Recorded customer'} · Technician: {record.execution.technician || 'See assignment below'}</p><h3>Diagnostic findings</h3><p className="ex-multiline">{record.diagnosis.findings || 'No findings recorded.'}</p><h3>Authorised work</h3>
            {record.authorisedWork ? <><p>Quotation version {record.authorisedWork.version} · {record.authorisedWork.status}</p><p className="ex-multiline">{record.authorisedWork.scope}</p><ul>{record.authorisedWork.items.map((item, index) => <li key={index}>{item.description} · {item.quantity} × {money(item.unitPrice)}</li>)}</ul></> : <p>No quotation recorded.</p>}
            {record.permissions.readOnlyReason && <p className="ex-warning">{record.permissions.readOnlyReason}</p>}</>}
          {role === 'Customer' && <p>Your repair team updates this status. Only your own repair records are shown.</p>}
        </section>
        {manager && record.permissions.canAssign && <Assignment key={`assign-${editorKey}`} record={record} technicians={technicians} onSaved={onSaved} onError={onError} locked={locked} setLocked={setLocked} disabled={dirty} />}
        {staff && !record.permissions.readOnlyReason && !record.assignedTechnician && <p className="ex-warning">Ask Manager or Admin to assign a Technician before recording repair work.</p>}
        {staff && record.permissions.canUpdate && <WorkEditor key={editorKey} record={record} onSaved={onSaved} onError={onError} locked={locked} setLocked={setLocked} onDirty={setDirty} />}
        {staff && !record.permissions.canUpdate && record.execution.tasks?.length > 0 && <section className="ex-card"><h2>Recorded tasks</h2><ul>{record.execution.tasks.map((task, index) => <li key={task.id || index}>{task.title} — {task.status}</li>)}</ul></section>}
        {staff && <History entries={record.execution.workLog} />}
      </>}
    </main>
  </div>;
}
