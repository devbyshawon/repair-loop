import { useEffect, useRef, useState } from 'react';
import logo from './repairloop-logo.svg';
import './intake.css';
import { AiPanel, QuotationPanel } from './FeatureOnePanels';
import { caseRequest as api } from './featureApi';
import { Link, useNavigate } from 'react-router-dom';
import API from '../../services/authService';
import { getSession, clearSession } from '../../utils/authSession';

const initial = { customer: { name: '', email: '', phone: '' }, device: { category: 'Mobile phone', brand: '', model: '', serialNumber: '', accessories: [], reportedFaults: '', photos: [] }, intake: { method: 'Walk-in' } };

export default function IntakeWorkspace() {
  const session = getSession();
  const user = session.user;
  const go = useNavigate();
  const canCreate = ['Customer', 'Manager', 'Admin'].includes(user.role);
  const [cases, setCases] = useState([]);
  const [screen, setScreen] = useState(window.location.hash.slice(1) || 'dashboard');
  const [active, setActive] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const navigate = value => { window.location.hash = value; };
  const load = async () => setCases(await api('/cases'));
  useEffect(() => {
    const change = () => setScreen(window.location.hash.slice(1) || 'dashboard');
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  useEffect(() => {
    let ignore = false;
    async function read() {
      setLoading(true); setError(''); setActive(null);
      try {
        const data = screen.startsWith('case/') ? await api(`/cases/${screen.slice(5)}`) : await api('/cases');
        if (!ignore) {
          if (screen.startsWith('case/')) setActive(data);
          else setCases(data);
        }
      } catch (err) { if (!ignore) setError(err.message); }
      finally { if (!ignore) setLoading(false); }
    }
    read();
    return () => { ignore = true; };
  }, [screen]);
  const save = async body => {
    const updated = await api(`/cases/${active._id}`, { method: 'PATCH', body: JSON.stringify(body) });
    setActive(updated);
    return updated;
  };
  return <div className="farah-intake"><div className="shell">
    <aside><div className="brand"><img src={logo} alt="RepairLoop"/></div><p className="nav-title">MAIN MENU</p>
      <button className="nav" onClick={() => navigate('dashboard')}>▦ Dashboard</button>
      {canCreate && <button className="nav" onClick={() => navigate('new')}>＋ New repair case</button>}
      <Link className="nav" to="/dashboard">Shared dashboard</Link>
      <button className="nav" onClick={() => { clearSession(); go('/login'); }}>Log out</button>
      <div className="side-note"><b>{user.fullName}</b><small>{user.role} · Intake & assessment</small></div>
    </aside>
    <main><header><div><p className="eyebrow">REPAIR CENTRE PORTAL</p>
      <h1>{screen === 'new' ? 'Create repair case' : active?.caseNumber || 'Repair cases'}</h1></div><div className="avatar">{user.fullName?.slice(0, 2).toUpperCase()}</div></header>
      {error && <div className="notice" role="alert">{error}</div>}
      {loading ? <p role="status">Loading repair cases…</p> : <>
        {screen === 'dashboard' && <><section className="hero"><div><span className="pill">INTAKE & ASSESSMENT</span><h2>Make every repair<br/>clear and accountable.</h2><p>Record the customer's device, accessories and physical condition.</p>{canCreate && <button className="primary" onClick={() => navigate('new')}>Create a repair case →</button>}</div><div className="hero-art"><img src={logo} alt=""/><em>Every device deserves another loop.</em></div></section>
          <section className="panel"><div className="panel-head"><h2>Repair cases</h2><button className="text-btn" onClick={() => load().catch(err => setError(err.message))}>Refresh cases</button></div>
            {!cases.length && <p>No repair cases available for your account.</p>}
            {cases.map(record => <button key={record._id} className="case-row" onClick={() => navigate(`case/${record._id}`)}><div><b>{record.device?.brand} {record.device?.model}</b><small>{record.caseNumber} · {record.customer?.name}</small></div><span className="status">{record.status}</span><span>→</span></button>)}
          </section></>}
        {screen === 'new' && canCreate && <NewCase user={user} key="new" done={record => navigate(`case/${record._id}`)}/>}
        {active && <Assessment key={`${active._id}-${active.__v}`} record={active} save={save} onUpdate={setActive}/>}
      </>}
    </main></div></div>;
}

function Assessment({ record, save, onUpdate }) {
  const [intake, setIntake] = useState({ receivedAt: record.intake?.receivedAt || null, physicalCondition: record.intake?.physicalCondition || '' });
  const [diagnosis, setDiagnosis] = useState(() => {
    const result = {};
    for (const field of ['findings', 'faultyComponents', 'recommendedWork', 'estimatedParts', 'estimatedLabour', 'unrepairable', 'unrepairableReason']) {
      if (record.diagnosis?.[field] !== undefined) result[field] = record.diagnosis[field];
    }
    return result;
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [working, setWorking] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [reviewDirty, setReviewDirty] = useState(false);
  const editable = record.canEditAssessment;
  const change = (key, value) => { setDirty(true); setDiagnosis(previous => ({ ...previous, [key]: value })); };
  const changeIntake = (key, value) => { setDirty(true); setIntake(previous => ({ ...previous, [key]: value })); };
  const localDateTime = value => {
    if (!value) return '';
    const date = new Date(value);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  const submit = async event => {
    event.preventDefault(); setBusy(true); setMessage('');
    try { await save({ intake, diagnosis, expectedVersion: record.__v }); }
    catch (err) { setMessage(err.message); }
    finally { setBusy(false); }
  };
  return <><div className="case-heading"><h2>{record.device?.brand} {record.device?.model}</h2><p>{record.customer?.name} · {record.device?.reportedFaults}</p><span className="status">{record.status}</span></div>
    <SavedConditionPhotos data={record}/>
    {record.canAssignTechnician && <TechnicianAssignment record={record} onUpdate={onUpdate} disabled={busy || working || dirty || reviewDirty} onBusyChange={setWorking}/>}
    <div className="assessment-layout"><section className="form-card"><p className="eyebrow">INTAKE & DIAGNOSIS</p><h2>Assessment record</h2>
      {record.diagnosis?.assessedAt && <p role="status">Assessment saved · {new Date(record.diagnosis.assessedAt).toLocaleString()}</p>}
      {!editable && <div className="notice">This assessment is read-only for your account or the current case status.</div>}
      {message && <div className="notice" role="alert">{message}</div>}
      <form onSubmit={submit}><fieldset disabled={busy || working || reviewDirty || !editable}>
        <Step n="01" title="Physical receipt"/>
        <Field label="Received at the repair centre" type="datetime-local" value={localDateTime(intake.receivedAt)} onChange={value => changeIntake('receivedAt', value ? new Date(value).toISOString() : null)}/>
        <p><small>Confirm actual arrival. An existing receipt date cannot be removed.</small></p>
        <Field label="Physical condition" area maxLength={4000} value={intake.physicalCondition} onChange={value => changeIntake('physicalCondition', value)}/>
        <Step n="02" title="Diagnostic findings"/>
        <Field label="Findings" area maxLength={4000} value={diagnosis.findings || ''} onChange={value => change('findings', value)}/>
        <Field label="Faulty components" maxLength={4000} value={diagnosis.faultyComponents || ''} onChange={value => change('faultyComponents', value)}/>
        <Field label="Recommended work" area maxLength={4000} value={diagnosis.recommendedWork || ''} onChange={value => change('recommendedWork', value)}/>
        <div className="grid two">{[['estimatedParts', 'Estimated parts (BDT)'], ['estimatedLabour', 'Estimated labour (BDT)']].map(([key, label]) => <Field key={key} label={label} type="number" min="0" step="0.01" value={diagnosis[key] ?? ''} onChange={value => change(key, value === '' ? 0 : Number(value))}/>)}</div>
        <label className="check"><input type="checkbox" checked={!!diagnosis.unrepairable} onChange={event => change('unrepairable', event.target.checked)}/><span>Assessment found this device unrepairable</span></label>
        {diagnosis.unrepairable && <Field label="Reason the device cannot be repaired" area required maxLength={4000} value={diagnosis.unrepairableReason || ''} onChange={value => change('unrepairableReason', value)}/>}
        <div className="form-actions"><button className="primary" type="submit">{busy ? 'Saving…' : diagnosis.unrepairable ? 'Close unrepairable case' : 'Save assessment'}</button></div>
      </fieldset></form>
    </section>
    {(record.canAnalysePhoto || record.aiAnalysedAt) && <AiPanel record={record} onUpdate={onUpdate} disabled={busy || working || dirty} onBusyChange={setWorking} onDraftChange={setReviewDirty}/>}
    </div>
    {(dirty || reviewDirty) && <p role="status">Save your assessment or observation review before starting another action.</p>}
    <QuotationPanel record={record} onUpdate={onUpdate} disabled={busy || working || dirty || reviewDirty} onBusyChange={setWorking}/>
    </>;
}

function IntakePhotoPreview({ file }) {
  const ref = useRef(null);
  useEffect(() => { const objectUrl = URL.createObjectURL(file); ref.current.src = objectUrl; return () => URL.revokeObjectURL(objectUrl); }, [file]);
  return <img ref={ref} alt={file.name} style={{ width: 120, height: 90, objectFit: 'cover', borderRadius: 4 }}/>;
}
function NewCase({ done, user }) {
  const own = user.role === 'Customer';
  const [form, setForm] = useState(() => ({ ...initial, customer: own ? { name: user.fullName, email: user.email || '', phone: user.phone || '' } : initial.customer }));
  const [accessories, setAccessories] = useState('');
  const [files, setFiles] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const change = (group, key, value) => setForm(previous => ({ ...previous, [group]: { ...previous[group], [key]: value } }));
  const chooseFiles = event => {
    const selected = [...event.target.files]; event.target.value = ''; setError('');
    const combined = [...files, ...selected];
    if (combined.length > 5) { setError('Attach at most five photos. Remove a photo before adding another.'); return; }
    if (combined.some(file => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))) { setError('Use JPG, PNG, or WebP photos.'); return; }
    if (combined.some(file => file.size > 5 * 1024 * 1024) || combined.reduce((sum, file) => sum + file.size, 0) > 10 * 1024 * 1024) { setError('Each photo must be 5 MB or less; all photos together must be 10 MB or less.'); return; }
    setFiles(combined);
  };
  const submit = async event => {
    event.preventDefault(); setError('');
    const names = accessories.split('\n').map(value => value.trim()).filter(Boolean);
    if (names.length > 20) { setError('Use at most 20 accessories, one per line.'); return; }
    setSaving(true);
    try {
      const body = new FormData();
      body.append('case', JSON.stringify({ ...form, device: { ...form.device, accessories: names } }));
      files.forEach(file => body.append('photos', file));
      const response = await API.post('/cases', body, { headers: { 'Content-Type': undefined } });
      done(response.data);
    } catch (err) { setError(err.response?.data?.message || err.message || 'Could not contact the server.'); }
    finally { setSaving(false); }
  };
  return <form className="form-card" onSubmit={submit}>
    {error && <div className="notice" role="alert" style={{ background: '#fff0ed', color: '#842029' }}>{error}</div>}
    <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      <Step n="01" title="Customer details"/>
      {own && <p><small>The server uses your signed-in account as the owner of this request.</small></p>}
      {!own && <Field label="Customer account ID (optional for a walk-in)" value={form.customerUser || ''} maxLength={24} onChange={value => setForm(previous => ({ ...previous, customerUser: value }))}/>}
      <fieldset disabled={own}>
      <div className="grid three"><Field label="Full name" value={form.customer.name} onChange={value => change('customer', 'name', value)} required={!form.customerUser} maxLength={200}/><Field label="Email address" type="email" value={form.customer.email} onChange={value => change('customer', 'email', value)} maxLength={200}/><Field label="Phone number" value={form.customer.phone} onChange={value => change('customer', 'phone', value)} maxLength={100}/></div>
      </fieldset>
      <Step n="02" title="Device & issue"/>
      <div className="grid three"><Select label="Device category" value={form.device.category} onChange={value => change('device', 'category', value)} options={['Mobile phone', 'Laptop', 'Tablet', 'Desktop', 'Other']}/><Field label="Brand" value={form.device.brand} onChange={value => change('device', 'brand', value)} required maxLength={200}/><Field label="Model" value={form.device.model} onChange={value => change('device', 'model', value)} required maxLength={200}/><Field label="Serial / IMEI (optional)" value={form.device.serialNumber} onChange={value => change('device', 'serialNumber', value)} maxLength={200}/><Select label="Arrival method" value={form.intake.method} onChange={value => change('intake', 'method', value)} options={['Walk-in', 'Pickup']}/></div>
      <Field label="Reported faults" area value={form.device.reportedFaults} onChange={value => change('device', 'reportedFaults', value)} required maxLength={4000}/>
      <Step n="03" title="Accessories & condition photos"/>
      <Field label="Accompanying accessories (optional, one per line)" area value={accessories} onChange={setAccessories} placeholder={'Charger\nUSB cable\nProtective case'}/>
      <p><small>Attach up to five JPG, PNG, or WebP photos: 5 MB per photo, 10 MB total. Photos are saved with this case.</small></p>
      <label><span>Add condition photos (optional)</span><input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={chooseFiles}/></label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 16 }}>{files.map((file, index) => <div key={`${file.name}-${index}`} style={{ width: 150 }}><IntakePhotoPreview file={file}/><p style={{ overflowWrap: 'anywhere', fontSize: 12 }}>{file.name}</p><button type="button" className="text-btn" onClick={() => setFiles(previous => previous.filter((_, i) => i !== index))}>Remove photo</button></div>)}</div>
      <div className="form-actions"><button className="primary" type="submit">{saving ? 'Saving request and photos…' : 'Create repair case →'}</button></div>
    </fieldset>
  </form>;
}
function SavedConditionPhotos({ data }) {
  return <section className="panel" style={{ marginBottom: 20 }}>
    <p><b>Accompanying accessories:</b> {data.device?.accessories?.length ? data.device.accessories.join(', ') : 'None recorded'}</p>
    <h3 style={{ marginTop: 16 }}>Condition photos</h3>
    {!data.conditionPhotos?.length ? <p><small>No condition photos were attached at submission.</small></p> : <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18 }}>{data.conditionPhotos.map(photo => <SavedPhoto key={photo._id} caseId={data._id} photo={photo}/>)}</div>}
  </section>;
}

function SavedPhoto({ caseId, photo }) {
  const [state, setState] = useState({ url: '', error: '' });
  useEffect(() => {
    let disposed = false;
    let objectUrl;
    API.get(`/cases/${caseId}/photos/${photo._id}`, { responseType: 'blob' }).then(response => {
      if (disposed) return;
      objectUrl = URL.createObjectURL(response.data);
      setState({ url: objectUrl, error: '' });
    }).catch(() => { if (!disposed) setState({ url: '', error: 'Could not load this photo with your current access.' }); });
    return () => { disposed = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [caseId, photo._id]);
  return <figure style={{ margin: 0, width: 145 }}>
    {state.url && <a href={state.url} target="_blank" rel="noreferrer"><img src={state.url} alt={photo.filename} style={{ width: 140, height: 105, objectFit: 'cover', borderRadius: 4 }}/></a>}
    {state.error && <p role="alert">{state.error}</p>}
    <figcaption style={{ overflowWrap: 'anywhere', fontSize: 12, marginTop: 6 }}>{photo.filename}</figcaption>
  </figure>;
}

function TechnicianAssignment({ record, onUpdate, disabled, onBusyChange }) {
  const [technicians, setTechnicians] = useState([]);
  const [selected, setSelected] = useState(record.assignedTechnician || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let ignore = false;
    api('/cases/technicians').then(data => { if (!ignore) setTechnicians(data); })
      .catch(err => { if (!ignore) setError(err.message); });
    return () => { ignore = true; };
  }, []);
  const assign = async () => {
    setBusy(true); onBusyChange(true); setError('');
    try { onUpdate(await api(`/cases/${record._id}/assignment`, { method: 'PATCH', body: JSON.stringify({ assignedTechnician: selected || null, expectedVersion: record.__v }) })); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); onBusyChange(false); }
  };
  return <section className="panel"><h2>Assessment assignment</h2>
    {error && <p role="alert">{error}</p>}
    <label><span>Assigned technician</span><select disabled={busy || disabled} value={selected} onChange={event => setSelected(event.target.value)}><option value="">Unassigned</option>{record.assignedTechnician && !technicians.some(user => user._id === record.assignedTechnician) && <option value={record.assignedTechnician}>Current technician (inactive or unavailable)</option>}{technicians.map(user => <option key={user._id} value={user._id}>{user.fullName}</option>)}</select></label>
    <button type="button" className="secondary" disabled={busy || disabled} onClick={assign}>{busy ? 'Saving…' : 'Save assignment'}</button>
  </section>;
}

function Field({ label, value, onChange, area, ...props }) { return <label className={area ? 'wide' : ''}><span>{label}</span>{area ? <textarea value={value} onChange={e => onChange(e.target.value)} {...props}/> : <input value={value} onChange={e => onChange(e.target.value)} {...props}/>}</label> }
function Select({ label, value, onChange, options }) { return <label><span>{label}</span><select value={value} onChange={e => onChange(e.target.value)}>{options.map(x => <option key={x}>{x}</option>)}</select></label> }
function Step({ n, title }) { return <div className="step"><i>{n}</i><h2>{title}</h2></div> }
