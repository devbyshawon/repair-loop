
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import API from '../../services/authService';
import { getSession, clearSession } from '../../utils/authSession';
import QualityPanel from './QualityPanel';
import PartsPanel from './PartsPanel';
import './execution.css';

const subscribe = fn => {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
};

const snapshot = () =>
  window.location.hash.startsWith('#case/')
    ? window.location.hash.slice(6)
    : '';

const when = date => date ? new Date(date).toLocaleString() : '—';

const money = value =>
  new Intl.NumberFormat('en-BD', {
    style: 'currency',
    currency: 'BDT',
  }).format(value || 0);

const statusClass = value =>
  String(value || 'pending').toLowerCase().replaceAll(' ', '-');

function StatusBadge({ value }) {
  return <span className={`execution-status status-${statusClass(value)}`}>{value}</span>;
}

function Progress({ value = 0 }) {
  return (
    <div className="execution-progress">
      <div className="execution-progress-track">
        <span style={{ width: `${Math.min(100, Math.max(0, Number(value) || 0))}%` }} />
      </div>
      <strong>{value}%</strong>
    </div>
  );
}

function SectionHeading({ eyebrow, title, description, action }) {
  return (
    <div className="execution-section-heading">
      <div>
        {eyebrow && <p className="execution-eyebrow">{eyebrow}</p>}
        <h2>{title}</h2>
        {description && <p className="execution-description">{description}</p>}
      </div>
      {action}
    </div>
  );
}

function Assignment({
  record,
  technicians,
  onSaved,
  onError,
  locked,
  setLocked,
  disabled,
}) {
  const [selected, setSelected] = useState(record.assignedTechnician || '');

  async function save() {
    if (!selected) return;

    setLocked(true);
    onError('');

    try {
      const response = await API.patch(
        `/execution/cases/${record._id}/assignment`,
        {
          expectedVersion: record.__v,
          technicianId: selected,
        }
      );
      onSaved(response.data);
    } catch (error) {
      onError(error);
    } finally {
      setLocked(false);
    }
  }

  return (
    <section className="dashboard-card execution-card">
      <SectionHeading
        eyebrow="REPAIR MANAGEMENT"
        title="Technician assignment"
        description="Assign this repair to a technician responsible for carrying out the approved work."
      />

      <div className="execution-form-grid">
        <label className="dashboard-field">
          <span>Assigned technician</span>
          <select
            className="dashboard-input"
            value={selected}
            disabled={locked || disabled}
            onChange={event => setSelected(event.target.value)}
          >
            <option value="">Choose a technician</option>
            {record.assignedTechnician &&
              !technicians.some(person => person._id === record.assignedTechnician) && (
                <option value={record.assignedTechnician}>
                  Current technician (unavailable)
                </option>
              )}
            {technicians.map(person => (
              <option key={person._id} value={person._id}>
                {person.fullName}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="execution-actions">
        <button
          type="button"
          className="dashboard-button dashboard-button-primary"
          disabled={
            locked ||
            disabled ||
            !selected ||
            selected === record.assignedTechnician
          }
          onClick={save}
        >
          Save assignment
        </button>
      </div>

      {disabled && (
        <div className="dashboard-message execution-message-warning">
          Save or undo your pending work changes before reassigning this case.
        </div>
      )}
    </section>
  );
}

function WorkEditor({
  record,
  onSaved,
  onError,
  locked,
  setLocked,
  onDirty,
  readOnly,
  technicianName,
  externalDisabled,
}) {
  const initial = () => ({
    progress: record.execution.progress || 0,
    workNotes: record.execution.workNotes || '',
    delayReason: record.execution.delayReason || '',
    tasks: (record.execution.tasks || []).map(task => ({
      ...(task.id ? { id: task.id } : {}),
      title: task.title || '',
      status: task.status || 'Pending',
      notes: task.notes || '',
      blockedReason: task.blockedReason || '',
    })),
  });

  const [form, setForm] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [qualityDirty, setQualityDirty] = useState(false);

  function change(next) {
    setForm(next);
    setDirty(true);
    onDirty(true);
  }

  function taskChange(index, field, value) {
    change({
      ...form,
      tasks: form.tasks.map((task, i) =>
        i === index
          ? {
              ...task,
              [field]: value,
              ...(field === 'status' && value !== 'Blocked'
                ? { blockedReason: '' }
                : {}),
            }
          : task
      ),
    });
  }

  async function save(event) {
    event.preventDefault();

    if (locked || readOnly || qualityDirty || externalDisabled) return;

    setLocked(true);
    onError('');

    try {
      const response = await API.patch(
        `/execution/cases/${record._id}/work`,
        {
          expectedVersion: record.__v,
          execution: {
            ...form,
            progress: Number(form.progress),
          },
        }
      );

      onDirty(false);
      onSaved(response.data);
    } catch (error) {
      onError(error);
    } finally {
      setLocked(false);
    }
  }

  function undo() {
    setForm(initial());
    setDirty(false);
    onDirty(qualityDirty);
  }

  const completed = form.tasks.filter(task => task.status === 'Done').length;
  const blocked = form.tasks.filter(task => task.status === 'Blocked').length;

  return (
    <section className="dashboard-card execution-card">
      <SectionHeading
        eyebrow="FEATURE 5 · REPAIR EXECUTION"
        title="Work progress"
        description="Record repair activities, task progress and any delays against the approved repair scope."
        action={<StatusBadge value={record.status} />}
      />

      <div className="execution-authorised-work">
        <span className="execution-info-label">APPROVED REPAIR SCOPE</span>
        <p>
          {record.authorisedWork?.scope ||
            record.diagnosis.recommendedWork ||
            'See the approved quotation for the authorised repair scope.'}
        </p>
      </div>

      {dirty && (
        <div className="dashboard-message execution-message-warning" role="status">
          You have unsaved work changes.
        </div>
      )}

      <form onSubmit={save}>
        <fieldset
          className="execution-fieldset"
          disabled={locked || readOnly || qualityDirty || externalDisabled}
        >
          <div className="execution-form-grid execution-form-grid-two">
            <label className="dashboard-field">
              <span>Assigned technician</span>
              <input className="dashboard-input" value={technicianName} readOnly />
            </label>

            <label className="dashboard-field">
              <span>Repair progress (%)</span>
              <input
                className="dashboard-input"
                type="number"
                min="0"
                max="100"
                step="1"
                required
                value={form.progress}
                onChange={event =>
                  change({ ...form, progress: event.target.value })
                }
              />
            </label>

            <label className="dashboard-field execution-field-full">
              <span>Current work stage</span>
              <input
                className="dashboard-input"
                value={
                  record.execution.stage ||
                  (record.status === 'Approved' ? 'Not started' : record.status)
                }
                readOnly
              />
            </label>

            <label className="dashboard-field execution-field-full">
              <span>Work notes</span>
              <textarea
                className="dashboard-input execution-textarea"
                maxLength="8000"
                placeholder="Describe the work performed and observations during this repair..."
                value={form.workNotes}
                onChange={event =>
                  change({ ...form, workNotes: event.target.value })
                }
              />
            </label>

            <label className="dashboard-field execution-field-full">
              <span>Delay reason</span>
              <textarea
                className="dashboard-input execution-textarea"
                maxLength="4000"
                placeholder="Explain any delay affecting the repair."
                value={form.delayReason}
                onChange={event =>
                  change({ ...form, delayReason: event.target.value })
                }
              />
            </label>
          </div>

          <div className="execution-subsection">
            <div className="execution-subsection-heading">
              <div>
                <h3>Repair task checklist</h3>
                <p>Track each activity required to complete this repair.</p>
              </div>
              <div className="execution-task-counts">
                <span>{completed} completed</span>
                <span>{blocked} blocked</span>
              </div>
            </div>

            {!form.tasks.length && (
              <div className="execution-empty">
                No repair tasks have been recorded yet.
              </div>
            )}

            {form.tasks.map((task, index) => (
              <article className="execution-task-card" key={task.id || `new-${index}`}>
                <div className="execution-task-heading">
                  <span className="execution-task-number">
                    TASK {String(index + 1).padStart(2, '0')}
                  </span>
                  {task.status && <StatusBadge value={task.status} />}
                </div>

                <div className="execution-form-grid execution-form-grid-two">
                  <label className="dashboard-field execution-field-full">
                    <span>Task title</span>
                    <input
                      className="dashboard-input"
                      required
                      maxLength="300"
                      value={task.title}
                      onChange={event =>
                        taskChange(index, 'title', event.target.value)
                      }
                    />
                  </label>

                  <label className="dashboard-field execution-field-full">
                    <span>Task status</span>
                    <select
                      className="dashboard-input"
                      value={task.status}
                      onChange={event =>
                        taskChange(index, 'status', event.target.value)
                      }
                    >
                      {['Pending', 'In progress', 'Done', 'Blocked'].map(status => (
                        <option key={status}>{status}</option>
                      ))}
                    </select>
                  </label>

                  <label className="dashboard-field execution-field-full">
                    <span>Task notes</span>
                    <textarea
                      className="dashboard-input execution-textarea"
                      maxLength="4000"
                      value={task.notes}
                      onChange={event =>
                        taskChange(index, 'notes', event.target.value)
                      }
                    />
                  </label>

                  {task.status === 'Blocked' && (
                    <label className="dashboard-field execution-field-full">
                      <span>Blocking reason (required)</span>
                      <textarea
                        className="dashboard-input execution-textarea"
                        required
                        maxLength="4000"
                        value={task.blockedReason}
                        onChange={event =>
                          taskChange(index, 'blockedReason', event.target.value)
                        }
                      />
                    </label>
                  )}
                </div>

                {record.execution.tasks?.[index]?.updatedAt && (
                  <p className="execution-muted">
                    Last updated: {when(record.execution.tasks[index].updatedAt)}
                  </p>
                )}

                {!readOnly && index >= (record.execution.tasks || []).length && (
                  <button
                    type="button"
                    className="dashboard-button dashboard-button-ghost execution-remove-button"
                    onClick={() =>
                      change({
                        ...form,
                        tasks: form.tasks.filter((_, i) => i !== index),
                      })
                    }
                  >
                    Remove unsaved task
                  </button>
                )}
              </article>
            ))}

            {!readOnly && (
              <button
                type="button"
                className="dashboard-button dashboard-button-outline"
                disabled={form.tasks.length >= 100}
                onClick={() =>
                  change({
                    ...form,
                    tasks: [
                      ...form.tasks,
                      {
                        title: '',
                        status: 'Pending',
                        notes: '',
                        blockedReason: '',
                      },
                    ],
                  })
                }
              >
                + Add repair task
              </button>
            )}
          </div>

          {!readOnly && (
            <div className="execution-actions execution-actions-between">
              <div className="execution-action-note">
                100% progress records completed work. Quality verification is
                required before the device is ready for return.
              </div>
              <div className="execution-action-buttons">
                {dirty && (
                  <button
                    type="button"
                    className="dashboard-button dashboard-button-ghost"
                    onClick={undo}
                  >
                    Undo changes
                  </button>
                )}
                <button
                  type="submit"
                  className="dashboard-button dashboard-button-primary"
                  disabled={!dirty || !form.tasks.length}
                >
                  {locked ? 'Saving…' : 'Save progress'}
                </button>
              </div>
            </div>
          )}
        </fieldset>
      </form>

      <QualityPanel
        record={record}
        disabled={dirty || externalDisabled || readOnly}
        locked={locked}
        setLocked={setLocked}
        onSaved={onSaved}
        onError={onError}
        onDirty={value => {
          setQualityDirty(value);
          onDirty(dirty || value);
        }}
      />

      <History entries={record.execution.workLog || []} />
    </section>
  );
}

function History({ entries }) {
  return (
    <div className="execution-history">
      <SectionHeading
        eyebrow="ACTIVITY LOG"
        title="Saved work history"
        description="A record of previously saved repair activities and updates."
      />

      {!entries.length && (
        <div className="execution-empty">
          Progress history will appear here after work is saved.
        </div>
      )}

      {[...entries].reverse().map((entry, index) => (
        <details
          className="execution-history-entry"
          key={`${entry.recordedAt}-${index}`}
        >
          <summary>
            <span>
              <strong>{entry.event || 'Legacy work update'}</strong>
              <small>{when(entry.recordedAt)}</small>
            </span>
            <span className="execution-history-summary-meta">
              {entry.actorName || entry.technician || 'Recorded staff'}
              {' · '}
              {entry.progress || 0}%
            </span>
          </summary>

          <div className="execution-history-content">
            <p>
              Role: {entry.actorRole || 'Legacy record'}
              {' · '}
              Quotation: {entry.quotationVersion || 'Legacy record'}
            </p>

            {entry.event === 'Technician assignment' && (
              <p>
                Previous technician ID: {entry.previousTechnician || 'Unassigned'}
                {' · '}
                Assigned technician ID: {entry.assignedTechnician}
              </p>
            )}

            <p className="execution-preserve-lines">
              {entry.workNotes || 'No work notes.'}
            </p>

            {entry.delayReason && (
              <p className="execution-preserve-lines">
                Delay: {entry.delayReason}
              </p>
            )}

            <ul>
              {(entry.tasks || []).map((task, i) => (
                <li key={task.id || i}>
                  <strong>{task.title}</strong> — {task.status}
                  {task.blockedReason && ` · ${task.blockedReason}`}
                  {task.notes && (
                    <p className="execution-preserve-lines">{task.notes}</p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </details>
      ))}
    </div>
  );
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
          caseId
            ? API.get(`/execution/cases/${encodeURIComponent(caseId)}`)
            : Promise.resolve(null),
          manager ? API.get('/execution/technicians') : Promise.resolve({ data: [] }),
        ]);

        if (live) {
          setData(list.data);
          setRecord(detail?.data || null);
          setTechnicians(people.data);
          setError('');
          setDirty(false);
          setPartsDirty(false);
        }
      } catch (failure) {
        if (live) {
          setRecord(null);
          setError(
            failure.response?.data?.message ||
            'Could not load repair execution. Check that the backend is running.'
          );

          if (failure.response?.status === 401) {
            clearSession();
            navigate('/login');
          }
        }
      } finally {
        if (live) setLoading(false);
      }
    }

    load();
    return () => { live = false; };
  }, [caseId, page, tick, manager, navigate]);

  useEffect(() => {
    if (!dirty && !partsDirty) return;

    const warn = event => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, partsDirty]);

  function onError(failure) {
    setNotice('');

    if (!failure) {
      setError('');
      return;
    }

    setError(
      failure.response?.data?.message ||
      'Could not save this update. Check your connection, then refresh the case.'
    );

    if (failure.response?.status === 401) {
      clearSession();
      navigate('/login');
    }
  }

  function onSaved(saved) {
    setRecord(saved);
    setDirty(false);
    setPartsDirty(false);
    setNotice('Update saved successfully.');
    setError('');

    setData(previous => ({
      ...previous,
      cases: previous.cases.map(item =>
        item._id === saved._id ? saved : item
      ),
    }));
  }

  function refresh() {
    if (
      (dirty || partsDirty) &&
      !window.confirm('Discard your unsaved work changes and load the saved case?')
    ) return;

    setLoading(true);
    setNotice('');
    setTick(value => value + 1);
  }

  function goHome() {
    if (!caseId) {
      refresh();
      return;
    }

    if (
      (dirty || partsDirty) &&
      !window.confirm('Discard your unsaved work changes and return to the repair list?')
    ) return;

    setDirty(false);
    setLoading(true);
    window.location.hash = '';
  }

  const editorKey = record ? `${record._id}-${record.__v}` : '';

  const technicianName =
    record?.execution.technician ||
    technicians.find(person => person._id === record?.assignedTechnician)?.fullName ||
    (
      role === 'Technician' &&
      record?.assignedTechnician === session?.user?.id
        ? session.user.fullName
        : record?.assignedTechnician
          ? 'Assigned technician'
          : 'Unassigned'
    );

  const ready = data.cases.filter(item =>
    ['Approved', 'In repair', 'Quality check'].includes(item.status)
  );

  const other = data.cases.filter(item =>
    !['Approved', 'In repair', 'Quality check'].includes(item.status)
  );

  function rows(items) {
    return (
      <div className="execution-case-list">
        {items.map(item => (
          <button
            type="button"
            className="execution-case-row"
            key={item._id}
            onClick={() => {
              setLoading(true);
              setNotice('');
              window.location.hash = `case/${item._id}`;
            }}
          >
            <span className="execution-case-icon" aria-hidden="true">RL</span>

            <span className="execution-case-main">
              <strong>
                {[item.device.brand, item.device.model].filter(Boolean).join(' ') ||
                  item.device.category ||
                  'Device'}
              </strong>
              <small>
                {item.caseNumber}
                {staff && item.customer?.name ? ` · ${item.customer.name}` : ''}
              </small>
            </span>

            <StatusBadge value={item.status} />
            <span className="execution-case-arrow" aria-hidden="true">→</span>
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="dashboard-page execution-page">
      <div className="execution-page-header">
        <div>
          <p className="execution-eyebrow">REPAIRLOOP · FEATURE 5</p>
          <h1>{caseId ? record?.caseNumber || 'Repair case' : 'Repair execution'}</h1>
          <p className="dashboard-subtitle">
            Manage repair progress, parts consumption and quality verification.
          </p>
        </div>

        {caseId && (
          <button
            type="button"
            className="dashboard-button dashboard-button-outline"
            disabled={locked}
            onClick={refresh}
          >
            Refresh case
          </button>
        )}
      </div>

      {error && (
        <div className="dashboard-message dashboard-message-error" role="alert">
          {error}
        </div>
      )}

      {notice && (
        <div className="dashboard-message dashboard-message-success" role="status">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="dashboard-card execution-loading" role="status">
          Loading repair records…
        </div>
      ) : !caseId ? (
        <>
          <section className="dashboard-card execution-card">
            <SectionHeading
              eyebrow={staff ? 'APPROVED REPAIRS' : 'YOUR REPAIRS'}
              title={role === 'Customer' ? 'Your repair progress' : 'Repair work queue'}
              description={
                role === 'Customer'
                  ? 'Follow the progress of your repair cases.'
                  : 'Select a repair case to manage its execution and quality workflow.'
              }
              action={
                <button
                  type="button"
                  className="dashboard-button dashboard-button-outline"
                  onClick={refresh}
                  disabled={locked}
                >
                  Refresh
                </button>
              }
            />

            {(role === 'Customer' ? data.cases : ready).length ? (
              rows(role === 'Customer' ? data.cases : ready)
            ) : (
              <div className="execution-empty execution-empty-large">
                <span className="execution-empty-icon">RL</span>
                <h3>
                  {role === 'Customer'
                    ? 'No repair cases yet'
                    : data.total > 25
                      ? 'No approved repairs on this page'
                      : 'No approved repairs in the queue'}
                </h3>
                <p>
                  {role === 'Customer'
                    ? 'Your repair progress will appear here.'
                    : 'Cases appear here after a customer accepts a quotation.'}
                </p>
              </div>
            )}
          </section>

          {staff && other.length > 0 && (
            <section className="dashboard-card execution-card">
              <SectionHeading
                eyebrow="CASE RECORDS"
                title="Other repair records"
                description="Cases outside the active repair queue."
              />
              {rows(other)}
            </section>
          )}

          <div className="execution-pagination">
            <button
              type="button"
              className="dashboard-button dashboard-button-outline"
              disabled={page === 1}
              onClick={() => {
                setLoading(true);
                setPage(value => value - 1);
              }}
            >
              Previous
            </button>

            <span>Page {page} · {data.total} records</span>

            <button
              type="button"
              className="dashboard-button dashboard-button-outline"
              disabled={page * 25 >= data.total}
              onClick={() => {
                setLoading(true);
                setPage(value => value + 1);
              }}
            >
              Next
            </button>
          </div>
        </>
      ) : record ? (
        <>
          <div className="execution-breadcrumb">
            <button
              type="button"
              className="execution-back-link"
              disabled={locked}
              onClick={goHome}
            >
              Repair execution
            </button>
            <span>/</span>
            <strong>{record.caseNumber}</strong>
          </div>

          <section className="dashboard-card execution-case-overview">
            <div className="execution-case-overview-main">
              <span className="execution-case-icon execution-case-icon-large">RL</span>
              <div>
                <p className="execution-eyebrow">REPAIR CASE</p>
                <h2>
                  {[record.device.brand, record.device.model].filter(Boolean).join(' ') ||
                    record.device.category ||
                    'Device'}
                </h2>
                <p>
                  {record.caseNumber}
                  {staff ? ` · ${record.customer?.name || 'Recorded customer'}` : ''}
                </p>
              </div>
            </div>
            <StatusBadge value={record.status} />
          </section>

          {staff ? (
            <>
              <details className="dashboard-card execution-card execution-authorised-details">
                <summary>
                  <span>
                    <strong>Diagnosis &amp; approved quotation</strong>
                    <small>Review the diagnostic findings and authorised repair scope.</small>
                  </span>
                  <span className="execution-expand-indicator">+</span>
                </summary>

                <div className="execution-authorised-content">
                  <h3>Diagnostic findings</h3>
                  <p className="execution-preserve-lines">
                    {record.diagnosis.findings || 'No findings recorded.'}
                  </p>

                  {record.authorisedWork ? (
                    <>
                      <div className="execution-quote-meta">
                        <span>Quotation version {record.authorisedWork.version}</span>
                        <StatusBadge value={record.authorisedWork.status} />
                      </div>
                      <p className="execution-preserve-lines">
                        {record.authorisedWork.scope}
                      </p>

                      <div className="execution-quote-items">
                        {record.authorisedWork.items.map((item, index) => (
                          <div className="execution-quote-item" key={index}>
                            <span>{item.description}</span>
                            <strong>
                              {item.quantity} × {money(item.unitPrice)}
                            </strong>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <p>No quotation recorded.</p>
                  )}
                </div>
              </details>

              {record.permissions.readOnlyReason && (
                <div className="dashboard-message execution-message-warning">
                  {record.permissions.readOnlyReason}
                </div>
              )}

              {manager && record.permissions.canAssign && (
                <Assignment
                  key={`assign-${editorKey}`}
                  record={record}
                  technicians={technicians}
                  onSaved={onSaved}
                  onError={onError}
                  locked={locked}
                  setLocked={setLocked}
                  disabled={dirty || partsDirty}
                />
              )}

              {!record.permissions.readOnlyReason && !record.assignedTechnician && (
                <div className="dashboard-message execution-message-warning">
                  Ask a Manager or Admin to assign a Technician before recording repair work.
                </div>
              )}

              <WorkEditor
                key={editorKey}
                record={record}
                onSaved={onSaved}
                onError={onError}
                locked={locked}
                setLocked={setLocked}
                onDirty={setDirty}
                readOnly={!record.permissions.canUpdate}
                technicianName={technicianName}
                externalDisabled={partsDirty}
              />

              <PartsPanel
                key={`parts-${editorKey}`}
                record={record}
                disabled={dirty}
                locked={locked}
                setLocked={setLocked}
                onSaved={onSaved}
                onError={onError}
                onDirty={setPartsDirty}
              />
            </>
          ) : (
            <section className="dashboard-card execution-card">
              <SectionHeading
                eyebrow="REPAIR PROGRESS"
                title="Your repair status"
                description="Your repair team updates this information as work progresses."
                action={<StatusBadge value={record.status} />}
              />

              <Progress value={record.execution.progress} />

              <div className="execution-customer-details">
                <div>
                  <span>Last updated</span>
                  <strong>{when(record.updatedAt)}</strong>
                </div>

                {record.execution.outcome !== 'Pending' && (
                  <div>
                    <span>Repair outcome</span>
                    <strong>{record.execution.outcome}</strong>
                  </div>
                )}
              </div>

              {record.execution.outcomeReason && (
                <div className="execution-authorised-work">
                  <span className="execution-info-label">OUTCOME DETAILS</span>
                  <p>{record.execution.outcomeReason}</p>
                </div>
              )}

              <p className="execution-muted">
                Only your own repair records are shown.
              </p>
            </section>
          )}
        </>
      ) : (
        <div className="dashboard-card execution-empty">
          The requested repair case could not be found.
          <button
            type="button"
            className="dashboard-button dashboard-button-outline"
            onClick={goHome}
          >
            Return to repair list
          </button>
        </div>
      )}
    </div>
  );
}
