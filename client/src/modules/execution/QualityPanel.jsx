
import { useState } from 'react';
import API from '../../services/authService';

const when = date => date ? new Date(date).toLocaleString() : '—';

export default function QualityPanel({
  record,
  disabled,
  locked,
  setLocked,
  onSaved,
  onError,
  onDirty,
}) {
  const initial = () =>
    (record.execution.checks || []).map(({ name, result, notes }) => ({
      name,
      result,
      notes: notes || '',
    }));

  const [checks, setChecks] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [outcome, setOutcome] = useState('Unsuccessful');
  const [reason, setReason] = useState('');

  const execution = record.execution;

  const eligible =
    ['In repair', 'Quality check'].includes(record.status) &&
    execution.progress === 100 &&
    execution.tasks?.length > 0 &&
    execution.tasks.every(task => task.status === 'Done');

  const canFinish =
    eligible &&
    record.status === 'Quality check' &&
    execution.inspectionCurrent &&
    execution.checks.length > 0 &&
    execution.checks.every(check => check.result === 'Pass') &&
    !dirty;

  function change(next) {
    setChecks(next);
    setDirty(true);
    onDirty(true);
  }

  function checkChange(index, key, value) {
    change(
      checks.map((check, i) =>
        i === index ? { ...check, [key]: value } : check
      )
    );
  }

  async function save() {
    if (
      checks.some(
        check =>
          !check.name.trim() ||
          (check.result !== 'Pending' && !check.notes.trim())
      )
    ) {
      onError({
        response: {
          data: {
            message:
              'Name every test and give supporting notes for each Pass or Fail result.',
          },
        },
      });
      return;
    }

    setLocked(true);
    onError('');

    try {
      const response = await API.patch(
        `/execution/cases/${record._id}/quality`,
        {
          expectedVersion: record.__v,
          checks,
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

  async function close(finalOutcome) {
    if (
      !window.confirm(
        finalOutcome === 'Repaired'
          ? 'Mark this device successfully repaired and ready for return? The execution record will become read-only.'
          : `Close this repair as ${finalOutcome.toLowerCase()}? Actual task and test results will be retained.`
      )
    ) return;

    setLocked(true);
    onError('');

    try {
      const response = await API.patch(
        `/execution/cases/${record._id}/outcome`,
        {
          expectedVersion: record.__v,
          outcome: finalOutcome,
          reason: finalOutcome === 'Repaired' ? '' : reason,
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
    <div className="execution-quality-panel">
      <div className="execution-subsection-heading">
        <div>
          <p className="execution-eyebrow">QUALITY ASSURANCE</p>
          <h3>Quality verification</h3>
          <p>Record the required tests before completing the repair.</p>
        </div>

        <span className="execution-section-icon">03</span>
      </div>

      {!record.permissions.canInspect && (
        <div className="execution-inline-hint">
          Saved quality results are shown below. You do not have permission
          to modify this inspection.
        </div>
      )}

      {record.permissions.canInspect && !eligible && (
        <div className="dashboard-message execution-message-warning">
          Save all repair tasks as Done and progress as 100% before recording
          quality tests.
        </div>
      )}

      {execution.checksRecordedAt &&
        !execution.inspectionCurrent &&
        record.permissions.canInspect && (
          <div className="dashboard-message execution-message-warning">
            The work or quotation changed. Repeat the required tests before
            marking the device ready for return.
          </div>
        )}

      <fieldset
        className="execution-fieldset"
        disabled={
          locked ||
          disabled ||
          !record.permissions.canInspect ||
          !eligible
        }
      >
        <div className="execution-quality-list">
          {checks.map((check, index) => (
            <article className="execution-quality-item" key={index}>
              <div className="execution-quality-item-heading">
                <span className="execution-task-number">
                  TEST {String(index + 1).padStart(2, '0')}
                </span>
                {check.result && (
                  <span className={`execution-quality-result result-${check.result.toLowerCase()}`}>
                    {check.result}
                  </span>
                )}
              </div>

              {index >= execution.checks.length ? (
                <label className="dashboard-field">
                  <span>Additional test name</span>
                  <input
                    className="dashboard-input"
                    maxLength="200"
                    value={check.name}
                    onChange={event =>
                      checkChange(index, 'name', event.target.value)
                    }
                  />
                </label>
              ) : (
                <strong className="execution-quality-name">
                  {check.name || 'Repair test'}
                </strong>
              )}

              <div className="execution-form-grid execution-form-grid-two">
                <label className="dashboard-field">
                  <span>Test result</span>
                  <select
                    className="dashboard-input"
                    aria-label={`${check.name || 'Additional test'} result`}
                    value={check.result}
                    onChange={event =>
                      checkChange(index, 'result', event.target.value)
                    }
                  >
                    <option>Pending</option>
                    <option>Pass</option>
                    <option>Fail</option>
                  </select>
                </label>

                <label className="dashboard-field">
                  <span>Supporting notes</span>
                  <input
                    className="dashboard-input"
                    aria-label={`${check.name || 'Additional test'} notes`}
                    placeholder="Evidence or observations"
                    maxLength="4000"
                    value={check.notes}
                    onChange={event =>
                      checkChange(index, 'notes', event.target.value)
                    }
                  />
                </label>
              </div>

              {index >= execution.checks.length && (
                <button
                  type="button"
                  className="dashboard-button dashboard-button-ghost execution-remove-button"
                  onClick={() =>
                    change(checks.filter((_, i) => i !== index))
                  }
                >
                  Remove unsaved test
                </button>
              )}
            </article>
          ))}
        </div>

        {record.permissions.canInspect && (
          <>
            <button
              type="button"
              className="dashboard-button dashboard-button-outline"
              disabled={checks.length >= 50}
              onClick={() =>
                change([
                  ...checks,
                  { name: '', result: 'Pending', notes: '' },
                ])
              }
            >
              + Add repair-specific test
            </button>

            <div className="execution-actions execution-actions-between">
              {dirty ? (
                <button
                  type="button"
                  className="dashboard-button dashboard-button-ghost"
                  onClick={() => {
                    setChecks(initial());
                    setDirty(false);
                    onDirty(false);
                  }}
                >
                  Undo unsaved tests
                </button>
              ) : (
                <span />
              )}

              <button
                type="button"
                className="dashboard-button dashboard-button-primary"
                disabled={!dirty && execution.inspectionCurrent}
                onClick={save}
              >
                Save quality checks
              </button>
            </div>
          </>
        )}
      </fieldset>

      {record.permissions.canClose && (
        <>
          <div className="execution-completion-panel">
            <div>
              <p className="execution-eyebrow">REPAIR COMPLETION</p>
              <h3>Ready for return?</h3>
              <p>
                Successful completion requires every task to be done and
                every required quality check to pass for the current approved work.
              </p>
            </div>

            <button
              type="button"
              className="dashboard-button dashboard-button-primary"
              disabled={locked || disabled || !canFinish}
              onClick={() => close('Repaired')}
            >
              Mark ready for return →
            </button>
          </div>

          <div className="execution-requote-panel execution-closure-panel">
            <div>
              <p className="execution-eyebrow">ALTERNATIVE OUTCOME</p>
              <h3>Close an unrepaired device</h3>
              <p>
                Use this if the approved repair cannot be completed. Current
                task and test results will remain recorded.
              </p>
            </div>

            <fieldset
              className="execution-fieldset"
              disabled={locked || disabled || dirty}
            >
              <div className="execution-form-grid execution-form-grid-two">
                <label className="dashboard-field">
                  <span>Repair outcome</span>
                  <select
                    className="dashboard-input"
                    value={outcome}
                    onChange={event => setOutcome(event.target.value)}
                  >
                    <option>Unsuccessful</option>
                    <option>Unrepairable</option>
                  </select>
                </label>

                <label className="dashboard-field execution-field-full">
                  <span>Closure reason (required)</span>
                  <textarea
                    className="dashboard-input execution-textarea"
                    maxLength="4000"
                    value={reason}
                    onChange={event => setReason(event.target.value)}
                  />
                </label>
              </div>

              <div className="execution-actions">
                <button
                  type="button"
                  className="dashboard-button dashboard-button-outline"
                  disabled={!reason.trim()}
                  onClick={() => close(outcome)}
                >
                  Close repair as {outcome.toLowerCase()}
                </button>
              </div>
            </fieldset>
          </div>
        </>
      )}

      {!record.permissions.canClose && execution.outcome !== 'Pending' && (
        <div className="dashboard-message execution-message-success">
          <strong>Outcome: {execution.outcome}</strong>
          {execution.outcomeReason && <p>{execution.outcomeReason}</p>}
          <small>Closed: {when(execution.closedAt)}</small>
        </div>
      )}

      <div className="execution-subsection execution-inspection-history">
        <div className="execution-subsection-heading">
          <div>
            <h3>Inspection history</h3>
            <p>Previously recorded quality inspections.</p>
          </div>
        </div>

        {!execution.checkHistory?.length && (
          <div className="execution-empty">
            No earlier inspection snapshots recorded.
          </div>
        )}

        {[...(execution.checkHistory || [])].reverse().map((attempt, index) => (
          <details className="execution-history-entry" key={index}>
            <summary>
              <span>
                <strong>Earlier inspection</strong>
                <small>
                  {when(attempt.inspectedAt || attempt.recordedAt)}
                </small>
              </span>
              <span>{attempt.reason || 'Recorded tests'}</span>
            </summary>

            <div className="execution-history-content">
              <p>
                Quotation {attempt.quotationVersion || 'Legacy record'}
                {' · '}
                Work revision {attempt.workRevision ?? 'Legacy record'}
              </p>

              {(attempt.checks || []).map((check, i) => (
                <div className="execution-history-test" key={i}>
                  <strong>{check.name}:</strong> {check.result}
                  {check.notes && <p>{check.notes}</p>}
                </div>
              ))}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
