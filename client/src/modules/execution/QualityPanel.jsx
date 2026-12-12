import { useState } from 'react';
import API from '../../services/authService';

const when = date => date ? new Date(date).toLocaleString() : '—';
export default function QualityPanel({ record, disabled, locked, setLocked, onSaved, onError, onDirty }) {
  const initial = () => (record.execution.checks || []).map(({ name, result, notes }) => ({ name, result, notes: notes || '' }));
  const [checks, setChecks] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [outcome, setOutcome] = useState('Unsuccessful');
  const [reason, setReason] = useState('');
  const execution = record.execution;
  const eligible = ['In repair', 'Quality check'].includes(record.status) && execution.progress === 100 && execution.tasks?.length > 0 && execution.tasks.every(task => task.status === 'Done');
  const canFinish = eligible && record.status === 'Quality check' && execution.inspectionCurrent && execution.checks.length > 0 && execution.checks.every(check => check.result === 'Pass') && !dirty;
  function change(next) { setChecks(next); setDirty(true); onDirty(true); }
  function checkChange(index, key, value) { change(checks.map((check, i) => i === index ? { ...check, [key]: value } : check)); }
  async function save() {
    if (checks.some(check => !check.name.trim() || (check.result !== 'Pending' && !check.notes.trim()))) { onError({ response: { data: { message: 'Name every test and give supporting notes for each Pass or Fail result.' } } }); return; }
    setLocked(true); onError('');
    try { const response = await API.patch(`/execution/cases/${record._id}/quality`, { expectedVersion: record.__v, checks }); onDirty(false); onSaved(response.data); }
    catch (error) { onError(error); }
    finally { setLocked(false); }
  }
  async function close(finalOutcome) {
    if (!window.confirm(finalOutcome === 'Repaired' ? 'Mark this device successfully repaired and ready for return? The execution record will become read-only.' : `Close this repair as ${finalOutcome.toLowerCase()}? Actual task and test results will be retained.`)) return;
    setLocked(true); onError('');
    try { const response = await API.patch(`/execution/cases/${record._id}/outcome`, { expectedVersion: record.__v, outcome: finalOutcome, reason: finalOutcome === 'Repaired' ? '' : reason }); onSaved(response.data); }
    catch (error) { onError(error); }
    finally { setLocked(false); }
  }
  return <div className="quality-panel">
    <h3>Quality checklist</h3>
    {!record.permissions.canInspect && <p><small>Saved quality results are shown below.</small></p>}
    {record.permissions.canInspect && !eligible && <p><small>Save all repair tasks as Done and progress as 100% before recording quality tests.</small></p>}
    {execution.checksRecordedAt && !execution.inspectionCurrent && record.permissions.canInspect && <div className="notice ex-warning">The work or quotation changed. Repeat the required tests before marking ready for return.</div>}
    <fieldset disabled={locked || disabled || !record.permissions.canInspect || !eligible}>
      {checks.map((check, index) => <div className="quality-test" key={index}>
        {index >= execution.checks.length && <div className="wide"><label>Additional test name<input maxLength="200" value={check.name} onChange={event => checkChange(index, 'name', event.target.value)} /></label></div>}
        <div className="check"><b>{check.name || 'Additional repair test'}</b>
          <select aria-label={`${check.name || 'Additional test'} result`} value={check.result} onChange={event => checkChange(index, 'result', event.target.value)}><option>Pending</option><option>Pass</option><option>Fail</option></select>
          <input aria-label={`${check.name || 'Additional test'} notes`} placeholder="Supporting notes" maxLength="4000" value={check.notes} onChange={event => checkChange(index, 'notes', event.target.value)} />
        </div>
        {index >= execution.checks.length && <button type="button" className="text-btn" onClick={() => change(checks.filter((_, i) => i !== index))}>Remove unsaved test</button>}
      </div>)}
      {record.permissions.canInspect && <>
        <button type="button" className="secondary" disabled={checks.length >= 50} onClick={() => change([...checks, { name: '', result: 'Pending', notes: '' }])}>+ Add repair-specific test</button>
        <div className="form-actions">{dirty && <button type="button" className="text-btn" onClick={() => { setChecks(initial()); setDirty(false); onDirty(false); }}>Undo unsaved tests</button>}<button type="button" className="secondary" disabled={!dirty && execution.inspectionCurrent} onClick={save}>Save quality checks</button></div>
      </>}
    </fieldset>
    {record.permissions.canClose && <>
      <div className="form-actions"><button type="button" className="primary" disabled={locked || disabled || !canFinish} onClick={() => close('Repaired')}>Mark ready for return →</button></div>
      <p><small>Successful completion requires every task done and every required quality check passed for the current approved work.</small></p>
      <div className="unrepaired-closure"><h3>Close an unrepaired device</h3><p>Use this if the approved repair cannot be completed. Current task and test results will stay recorded.</p>
        <fieldset disabled={locked || disabled || dirty}>
          <label>Repair outcome<select value={outcome} onChange={event => setOutcome(event.target.value)}><option>Unsuccessful</option><option>Unrepairable</option></select></label>
          <label className="wide">Closure reason (required)<textarea maxLength="4000" value={reason} onChange={event => setReason(event.target.value)} /></label>
          <div className="form-actions"><button type="button" className="secondary" disabled={!reason.trim()} onClick={() => close(outcome)}>Close repair as {outcome.toLowerCase()}</button></div>
        </fieldset>
      </div>
    </>}
    {!record.permissions.canClose && execution.outcome !== 'Pending' && <div className="notice"><b>Outcome:</b> {execution.outcome}{execution.outcomeReason && <p>{execution.outcomeReason}</p>}<small>Closed: {when(execution.closedAt)}</small></div>}
    <h3>Inspection history</h3>
    {!execution.checkHistory?.length && <p><small>No earlier inspection snapshots recorded.</small></p>}
    {[...(execution.checkHistory || [])].reverse().map((attempt, index) => <details className="history-entry" key={index}><summary>Earlier inspection · {when(attempt.inspectedAt || attempt.recordedAt)} · {attempt.reason || 'Recorded tests'}</summary><p>Quotation {attempt.quotationVersion || 'Legacy record'} · Work revision {attempt.workRevision ?? 'Legacy record'}</p>{(attempt.checks || []).map((check, i) => <p key={i}><b>{check.name}:</b> {check.result}{check.notes ? ` — ${check.notes}` : ''}</p>)}</details>)}
  </div>;
}
