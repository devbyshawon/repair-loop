import { useEffect, useRef, useState } from 'react';
import '../styles/intake.css';
import '../styles/repairs.css';
import { AiPanel, QuotationPanel } from '../components/intake/FeatureOnePanels';
import { caseRequest as api } from '../services/intakeService';
import API from '../services/authService';
import { getSession } from '../utils/authSession';

const initial = {
    customer: { name: '', email: '', phone: '' },
    device: {
        category: 'Mobile phone',
        brand: '',
        model: '',
        serialNumber: '',
        accessories: [],
        reportedFaults: '',
        photos: [],
    },
    intake: { method: 'Walk-in' },
};

export default function IntakeWorkspace() {
    const session = getSession();
    const user = session?.user;

    const canCreate = ['Customer', 'Manager', 'Admin'].includes(user?.role);

    const [cases, setCases] = useState([]);
    const [active, setActive] = useState(null);

    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [caseLoading, setCaseLoading] = useState(false);

    const [showCreateModal, setShowCreateModal] = useState(false);

    const loadCases = async () => {
        setLoading(true);
        setError('');

        try {
            const data = await api('/cases');
            setCases(data);
        } catch (err) {
            setError(err.message || 'Could not load repair cases.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadCases();
    }, []);

    useEffect(() => {
        if (!showCreateModal && !active) return;

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                if (showCreateModal) setShowCreateModal(false);
                else setActive(null);
            }
        };

        window.addEventListener('keydown', handleKeyDown);

        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [showCreateModal, active]);

    const save = async (body) => {
        const updated = await api(`/cases/${active._id}`, {
            method: 'PATCH',
            body: JSON.stringify(body),
        });

        setActive(updated);

        setCases(previous =>
            previous.map(record =>
                record._id === updated._id ? updated : record
            )
        );

        return updated;
    };

    const openCase = async (caseId) => {
        setCaseLoading(true);
        setError('');

        try {
            const data = await api(`/cases/${caseId}`);
            setActive(data);
        } catch (err) {
            setError(err.message || 'Could not load repair case.');
        } finally {
            setCaseLoading(false);
        }
    };

    const closeCase = () => {
        setActive(null);
    };

    const totalCases = cases.length;

    const unassignedCases = cases.filter(
        record => !record.assignedTechnician
    ).length;

    const assignedCases = cases.filter(
        record => Boolean(record.assignedTechnician)
    ).length;

    const quotationCases = cases.filter(
        record => record.quotations?.length > 0
    ).length;

    const createCase = async (record) => {
        setShowCreateModal(false);

        await loadCases();

        try {
            const latest = await api(`/cases/${record._id}`);
            setActive(latest);
        } catch {
            setActive(record);
        }
    };

    return (
        <div className="farah-intake admin-intake repair-page">
            <div className="intake-page-header repair-page-header">
                <div>
                    <h1>Repair Intake & Assessment</h1>

                    <p>
                        Manage repair requests, technician assignments,
                        assessments and quotations.
                    </p>
                </div>

                {canCreate && (
                    <button
                        type="button"
                        className="repair-primary-btn"
                        onClick={() => setShowCreateModal(true)}
                    >
                        Create Repair Case
                    </button>
                )}
            </div>

            {error && (
                <div className="repair-alert" role="alert">
                    {error}
                </div>
            )}

            <section className="intake-stats">
                <div className="intake-stat-card">
                    <span>Total Repair Cases</span>
                    <strong>{totalCases}</strong>
                    <small>All accessible repair cases</small>
                </div>

                <div className="intake-stat-card">
                    <span>Unassigned Cases</span>
                    <strong>{unassignedCases}</strong>
                    <small>Awaiting technician assignment</small>
                </div>

                <div className="intake-stat-card">
                    <span>Assigned Cases</span>
                    <strong>{assignedCases}</strong>
                    <small>Cases with a technician</small>
                </div>

                <div className="intake-stat-card">
                    <span>Quotation Cases</span>
                    <strong>{quotationCases}</strong>
                    <small>Cases with quotation history</small>
                </div>
            </section>

            <section className="intake-case-card repair-list-card">
                <div className="intake-section-heading repair-list-heading">
                    <div>
                        <h2>All Repair Cases</h2>

                        <p>
                            Review customer requests and manage their
                            repair progress.
                        </p>
                    </div>

                    <button
                        type="button"
                        className="repair-refresh-btn"
                        onClick={loadCases}
                        disabled={loading}
                    >
                        {loading ? 'Refreshing...' : 'Refresh'}
                    </button>
                </div>

                {loading ? (
                    <div className="intake-loading">
                        Loading repair cases...
                    </div>
                ) : cases.length === 0 ? (
                    <div className="intake-empty repair-empty">
                        <h3>No repair cases found</h3>

                        <p>
                            Repair requests will appear here after
                            they are submitted.
                        </p>

                        {canCreate && (
                            <button
                                type="button"
                                className="repair-primary-btn"
                                onClick={() => setShowCreateModal(true)}
                            >
                                Create First Repair Case
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="customer-repairs-table-wrap intake-table-wrapper repair-table-wrapper">
                        <table className="customer-repairs-table intake-case-table repair-table">
                            <colgroup>
                                <col className="repair-col-case" />
                                <col className="repair-col-customer" />
                                <col className="repair-col-device" />
                                <col className="repair-col-technician" />
                                <col className="repair-col-status" />
                                <col className="repair-col-date" />
                                <col className="repair-col-action" />
                            </colgroup>

                            <thead>
                                <tr>
                                    <th>Case Number</th>
                                    <th>Customer</th>
                                    <th>Device</th>
                                    <th>Technician</th>
                                    <th>Status</th>
                                    <th>Submitted</th>
                                    <th>Action</th>
                                </tr>
                            </thead>

                            <tbody>
                                {cases.map(record => (
                                    <tr key={record._id}>
                                        <td>
                                            <strong className="repair-case-number">
                                                {record.caseNumber || '—'}
                                            </strong>
                                        </td>

                                        <td>
                                            {record.customer?.name || '—'}
                                        </td>

                                        <td className="repair-device-cell">
                                            {[
                                                record.device?.brand,
                                                record.device?.model,
                                            ].filter(Boolean).join(' ') || '—'}
                                        </td>

                                        <td>
                                            <span
                                                className={
                                                    record.assignedTechnician
                                                        ? 'intake-assignment-status assigned'
                                                        : 'intake-assignment-status unassigned'
                                                }
                                            >
                                                {record.assignedTechnician
                                                    ? 'Assigned'
                                                    : 'Unassigned'}
                                            </span>
                                        </td>

                                        <td>
                                            <span
                                                className={`repair-status repair-status--${String(
                                                    record.status || 'unknown'
                                                )
                                                    .toLowerCase()
                                                    .replace(/[^a-z0-9]+/g, '-')}`}
                                            >
                                                {record.status || 'Unknown'}
                                            </span>
                                        </td>

                                        <td className="repair-date-cell">
                                            {record.createdAt
                                                ? new Date(
                                                    record.createdAt
                                                ).toLocaleDateString()
                                                : '—'}
                                        </td>

                                        <td>
                                            <button
                                                type="button"
                                                className="repair-view-btn"
                                                onClick={() => openCase(record._id)}
                                            >
                                                View Case
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            {showCreateModal && (
                <div
                    className="repair-modal-backdrop"
                    onMouseDown={event => {
                        if (event.target === event.currentTarget) {
                            setShowCreateModal(false);
                        }
                    }}
                >
                    <section
                        className="repair-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="admin-create-repair-title"
                    >
                        <div className="repair-modal-header">
                            <div>
                                <h2 id="admin-create-repair-title">
                                    Create Repair Case
                                </h2>

                                <p>
                                    Enter customer, device and repair
                                    request information.
                                </p>
                            </div>

                            <button
                                type="button"
                                className="repair-modal-close"
                                aria-label="Close modal"
                                onClick={() => setShowCreateModal(false)}
                            >
                                ×
                            </button>
                        </div>

                        <NewCase
                            user={user}
                            done={createCase}
                            onCancel={() => setShowCreateModal(false)}
                        />
                    </section>
                </div>
            )}

            {(active || caseLoading) && (
                <div
                    className="repair-modal-backdrop"
                    onMouseDown={event => {
                        if (event.target === event.currentTarget) {
                            closeCase();
                        }
                    }}
                >
                    <section
                        className="repair-modal repair-details-modal admin-case-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="admin-view-case-title"
                    >
                        <div className="repair-modal-header">
                            <div>
                                <p className="repair-eyebrow">
                                    CASE MANAGEMENT
                                </p>

                                <h2 id="admin-view-case-title">
                                    {active?.caseNumber || 'Repair Case Details'}
                                </h2>

                                <p>
                                    Review the repair request, assessment,
                                    technician assignment and quotation.
                                </p>
                            </div>

                            <button
                                type="button"
                                className="repair-modal-close"
                                aria-label="Close modal"
                                onClick={closeCase}
                            >
                                ×
                            </button>
                        </div>

                        <div className="repair-modal-content repair-details-content admin-case-content">
                            {caseLoading || !active ? (
                                <div className="intake-loading">
                                    Loading repair case...
                                </div>
                            ) : (
                                <Assessment
                                    key={`${active._id}-${active.__v}`}
                                    record={active}
                                    save={save}
                                    onUpdate={setActive}
                                />
                            )}
                        </div>

                        <div className="repair-modal-footer repair-details-footer">
                            <button
                                type="button"
                                className="repair-secondary-btn"
                                onClick={closeCase}
                            >
                                Close
                            </button>
                        </div>
                    </section>
                </div>
            )}
        </div>
    );
}

function Assessment({ record, save, onUpdate }) {
    const [intake, setIntake] = useState({
        receivedAt: record.intake?.receivedAt || null,
        physicalCondition: record.intake?.physicalCondition || "",
    });

    const [diagnosis, setDiagnosis] = useState(() => {
        const result = {};

        for (const field of [
            "findings",
            "faultyComponents",
            "recommendedWork",
            "estimatedParts",
            "estimatedLabour",
            "unrepairable",
            "unrepairableReason",
        ]) {
            if (record.diagnosis?.[field] !== undefined) {
                result[field] = record.diagnosis[field];
            }
        }

        return result;
    });

    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    const [working, setWorking] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [reviewDirty, setReviewDirty] = useState(false);

    const editable = record.canEditAssessment;

    const change = (key, value) => {
        setDirty(true);
        setDiagnosis((previous) => ({
            ...previous,
            [key]: value,
        }));
    };

    const changeIntake = (key, value) => {
        setDirty(true);
        setIntake((previous) => ({
            ...previous,
            [key]: value,
        }));
    };

    const localDateTime = (value) => {
        if (!value) return "";

        const date = new Date(value);

        return new Date(
            date.getTime() - date.getTimezoneOffset() * 60000
        )
            .toISOString()
            .slice(0, 16);
    };

    const submit = async (event) => {
        event.preventDefault();

        setBusy(true);
        setMessage("");

        try {
            await save({
                intake,
                diagnosis,
                expectedVersion: record.__v,
            });
        } catch (err) {
            setMessage(err.message || "Could not save assessment.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="intake-assessment-page">
            <section className="intake-case-summary">
                <div>
                    <p className="intake-eyebrow">CASE OVERVIEW</p>

                    <h2>
                        {record.device?.brand} {record.device?.model}
                    </h2>

                    <p>{record.caseNumber}</p>
                    <p>Customer: {record.customer?.name || "—"}</p>
                    <p>
                        Reported issue:{" "}
                        {record.device?.reportedFaults || "—"}
                    </p>
                </div>

                <span className="intake-status intake-status-current">
                    {record.status}
                </span>
            </section>

            <SavedConditionPhotos data={record} />

            {record.canAssignTechnician && (
                <TechnicianAssignment
                    record={record}
                    onUpdate={onUpdate}
                    disabled={
                        busy || working || dirty || reviewDirty
                    }
                    onBusyChange={setWorking}
                />
            )}

            <section className="intake-assessment-card">
                <div className="intake-section-heading">
                    <div>
                        <p className="intake-eyebrow">
                            INTAKE & DIAGNOSIS
                        </p>
                        <h2>Assessment Record</h2>
                    </div>
                </div>

                {record.diagnosis?.assessedAt && (
                    <div className="intake-success">
                        Assessment saved ·{" "}
                        {new Date(
                            record.diagnosis.assessedAt
                        ).toLocaleString()}
                    </div>
                )}

                {!editable && (
                    <div className="intake-alert">
                        This assessment is read-only for your account or
                        the current case status.
                    </div>
                )}

                {message && (
                    <div className="intake-alert" role="alert">
                        {message}
                    </div>
                )}

                <form onSubmit={submit}>
                    <fieldset
                        disabled={
                            busy ||
                            working ||
                            reviewDirty ||
                            !editable
                        }
                    >
                        <div className="intake-form-section">
                            <span className="intake-step-number">01</span>
                            <div>
                                <h3>Physical Receipt</h3>
                                <p>
                                    Record when the device arrived and its
                                    physical condition.
                                </p>
                            </div>
                        </div>

                        <div className="intake-form-grid">
                            <Field
                                label="Received at the repair centre"
                                type="datetime-local"
                                value={localDateTime(intake.receivedAt)}
                                onChange={(value) =>
                                    changeIntake(
                                        "receivedAt",
                                        value
                                            ? new Date(value).toISOString()
                                            : null
                                    )
                                }
                            />

                            <Field
                                label="Physical condition"
                                area
                                maxLength={4000}
                                value={intake.physicalCondition}
                                onChange={(value) =>
                                    changeIntake(
                                        "physicalCondition",
                                        value
                                    )
                                }
                            />
                        </div>

                        <div className="intake-form-section">
                            <span className="intake-step-number">02</span>
                            <div>
                                <h3>Diagnostic Findings</h3>
                                <p>
                                    Document the inspection and recommended
                                    repair work.
                                </p>
                            </div>
                        </div>

                        <div className="intake-form-grid">
                            <Field
                                label="Findings"
                                area
                                maxLength={4000}
                                value={diagnosis.findings || ""}
                                onChange={(value) =>
                                    change("findings", value)
                                }
                            />

                            <Field
                                label="Faulty components"
                                maxLength={4000}
                                value={diagnosis.faultyComponents || ""}
                                onChange={(value) =>
                                    change("faultyComponents", value)
                                }
                            />

                            <Field
                                label="Recommended work"
                                area
                                maxLength={4000}
                                value={diagnosis.recommendedWork || ""}
                                onChange={(value) =>
                                    change("recommendedWork", value)
                                }
                            />

                            <Field
                                label="Estimated parts (BDT)"
                                type="number"
                                min="0"
                                step="0.01"
                                value={diagnosis.estimatedParts ?? ""}
                                onChange={(value) =>
                                    change(
                                        "estimatedParts",
                                        value === "" ? 0 : Number(value)
                                    )
                                }
                            />

                            <Field
                                label="Estimated labour (BDT)"
                                type="number"
                                min="0"
                                step="0.01"
                                value={diagnosis.estimatedLabour ?? ""}
                                onChange={(value) =>
                                    change(
                                        "estimatedLabour",
                                        value === "" ? 0 : Number(value)
                                    )
                                }
                            />
                        </div>

                        <label className="intake-checkbox">
                            <input
                                type="checkbox"
                                checked={!!diagnosis.unrepairable}
                                onChange={(event) =>
                                    change(
                                        "unrepairable",
                                        event.target.checked
                                    )
                                }
                            />
                            <span>
                                Assessment found this device unrepairable
                            </span>
                        </label>

                        {diagnosis.unrepairable && (
                            <Field
                                label="Reason the device cannot be repaired"
                                area
                                required
                                maxLength={4000}
                                value={diagnosis.unrepairableReason || ""}
                                onChange={(value) =>
                                    change(
                                        "unrepairableReason",
                                        value
                                    )
                                }
                            />
                        )}

                        <div className="intake-form-actions">
                            <button
                                className="intake-primary-button"
                                type="submit"
                                disabled={busy}
                            >
                                {busy
                                    ? "Saving..."
                                    : diagnosis.unrepairable
                                      ? "Close Unrepairable Case"
                                      : "Save Assessment"}
                            </button>
                        </div>
                    </fieldset>
                </form>
            </section>

            {(record.canAnalysePhoto || record.aiAnalysedAt) && (
                <AiPanel
                    record={record}
                    onUpdate={onUpdate}
                    disabled={busy || working || dirty}
                    onBusyChange={setWorking}
                    onDraftChange={setReviewDirty}
                />
            )}

            {(dirty || reviewDirty) && (
                <div className="intake-alert">
                    Save your assessment or observation review before
                    starting another action.
                </div>
            )}

            <QuotationPanel
                record={record}
                onUpdate={onUpdate}
                disabled={
                    busy || working || dirty || reviewDirty
                }
                onBusyChange={setWorking}
            />
        </div>
    );
}

function IntakePhotoPreview({ file }) {
    const ref = useRef(null);

    useEffect(() => {
        const objectUrl = URL.createObjectURL(file);
        ref.current.src = objectUrl;

        return () => URL.revokeObjectURL(objectUrl);
    }, [file]);

    return (
        <img
            ref={ref}
            alt={file.name}
            style={{
                width: 120,
                height: 90,
                objectFit: 'cover',
                borderRadius: 4,
            }}
        />
    );
}

function NewCase({ done, user, onCancel }) {
    const [step, setStep] = useState(0);

    const [form, setForm] = useState(() => ({
        ...initial,
        customer: {
            name: '',
            email: '',
            phone: '',
        },
    }));

    const [customerUser, setCustomerUser] = useState('');
    const [accessories, setAccessories] = useState('');
    const [files, setFiles] = useState([]);

    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const steps = [
        'Customer Details',
        'Device Information',
        'Accessories',
        'Issue & Photos',
        'Review & Submit',
    ];

    const change = (group, key, value) => {
        setForm(previous => ({
            ...previous,
            [group]: {
                ...previous[group],
                [key]: value,
            },
        }));
    };

    const chooseFiles = event => {
        const selected = [...event.target.files];
        event.target.value = '';
        setError('');

        const combined = [...files, ...selected];

        if (combined.length > 5) {
            setError('Attach at most five photos. Remove a photo before adding another.');
            return;
        }

        if (
            combined.some(file =>
                !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
            )
        ) {
            setError('Use JPG, PNG, or WebP photos.');
            return;
        }

        if (
            combined.some(file => file.size > 5 * 1024 * 1024) ||
            combined.reduce((sum, file) => sum + file.size, 0) >
                10 * 1024 * 1024
        ) {
            setError(
                'Each photo must be 5 MB or less; all photos together must be 10 MB or less.'
            );
            return;
        }

        setFiles(combined);
    };

    const validateStep = () => {
        setError('');

        if (step === 0) {
            if (!customerUser && !form.customer.name.trim()) {
                setError('Enter the customer name or provide a customer account ID.');
                return false;
            }

            return true;
        }

        if (step === 1) {
            if (!form.device.brand.trim() || !form.device.model.trim()) {
                setError('Enter the device brand and model.');
                return false;
            }

            return true;
        }

        if (step === 3 && !form.device.reportedFaults.trim()) {
            setError('Describe the reported device problem.');
            return false;
        }

        if (step === 4) {
            const names = accessories
                .split('\n')
                .map(value => value.trim())
                .filter(Boolean);

            if (names.length > 20) {
                setError('Use at most 20 accessories, one per line.');
                return false;
            }
        }

        return true;
    };

    const nextStep = () => {
        if (!validateStep()) return;
        setStep(previous => Math.min(previous + 1, 4));
    };

    const previousStep = () => {
        setError('');
        setStep(previous => Math.max(previous - 1, 0));
    };

    const submit = async event => {
        event.preventDefault();

        if (!validateStep()) return;

        setSaving(true);
        setError('');

        try {
            const names = accessories
                .split('\n')
                .map(value => value.trim())
                .filter(Boolean);

            const body = new FormData();

            body.append(
                'case',
                JSON.stringify({
                    ...form,
                    ...(customerUser.trim()
                        ? { customerUser: customerUser.trim() }
                        : {}),
                    device: {
                        ...form.device,
                        accessories: names,
                    },
                })
            );

            files.forEach(file => body.append('photos', file));

            const response = await API.post('/cases', body, {
                headers: { 'Content-Type': undefined },
            });

            done(response.data);
        } catch (err) {
            setError(
                err.response?.data?.message ||
                err.message ||
                'Could not create repair case.'
            );
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            <div className="repair-stepper">
                {steps.map((label, index) => (
                    <div
                        key={label}
                        className={`repair-step ${
                            index === step ? 'current' : ''
                        } ${index < step ? 'completed' : ''}`}
                    >
                        <span>
                            {index < step ? '✓' : index + 1}
                        </span>

                        <small>{label}</small>
                    </div>
                ))}
            </div>

            <form onSubmit={submit}>
                <div className="repair-modal-content">
                    {error && (
                        <div className="repair-alert" role="alert">
                            {error}
                        </div>
                    )}

                    {step === 0 && (
                        <>
                            <h3>Customer Details</h3>
                            <p>
                                Enter the customer information associated
                                with this repair case.
                            </p>

                            <RepairField
                                label="Customer account ID (optional)"
                                value={customerUser}
                                maxLength={24}
                                onChange={setCustomerUser}
                                placeholder="Enter an existing customer account ID"
                            />

                            <div className="repair-form-grid">
                                <RepairField
                                    label="Full name"
                                    value={form.customer.name}
                                    onChange={value =>
                                        change('customer', 'name', value)
                                    }
                                    required={!customerUser.trim()}
                                    maxLength={200}
                                    disabled={!!customerUser.trim()}
                                />

                                <RepairField
                                    label="Email address"
                                    type="email"
                                    value={form.customer.email}
                                    onChange={value =>
                                        change('customer', 'email', value)
                                    }
                                    maxLength={200}
                                    disabled={!!customerUser.trim()}
                                />

                                <RepairField
                                    label="Phone number"
                                    value={form.customer.phone}
                                    onChange={value =>
                                        change('customer', 'phone', value)
                                    }
                                    maxLength={100}
                                    disabled={!!customerUser.trim()}
                                />
                            </div>

                            <p className="repair-details-muted">
                                If an account ID is supplied, the server
                                will associate the case with that customer.
                                Otherwise, the entered details will be used
                                for a walk-in customer.
                            </p>
                        </>
                    )}

                    {step === 1 && (
                        <>
                            <h3>Device Information</h3>
                            <p>
                                Provide the device identification and
                                arrival information.
                            </p>

                            <div className="repair-form-grid">
                                <RepairSelect
                                    label="Device category"
                                    value={form.device.category}
                                    onChange={value =>
                                        change('device', 'category', value)
                                    }
                                    options={[
                                        'Mobile phone',
                                        'Laptop',
                                        'Tablet',
                                        'Desktop',
                                        'Other',
                                    ]}
                                />

                                <RepairField
                                    label="Brand"
                                    value={form.device.brand}
                                    onChange={value =>
                                        change('device', 'brand', value)
                                    }
                                    required
                                    maxLength={200}
                                />

                                <RepairField
                                    label="Model"
                                    value={form.device.model}
                                    onChange={value =>
                                        change('device', 'model', value)
                                    }
                                    required
                                    maxLength={200}
                                />

                                <RepairField
                                    label="Serial / IMEI (optional)"
                                    value={form.device.serialNumber}
                                    onChange={value =>
                                        change('device', 'serialNumber', value)
                                    }
                                    maxLength={200}
                                />

                                <RepairSelect
                                    label="Arrival method"
                                    value={form.intake.method}
                                    onChange={value =>
                                        change('intake', 'method', value)
                                    }
                                    options={['Walk-in', 'Pickup']}
                                />
                            </div>
                        </>
                    )}

                    {step === 2 && (
                        <>
                            <h3>Accessories & Included Items</h3>
                            <p>
                                Record any accessories submitted with
                                the device.
                            </p>

                            <RepairField
                                label="Accompanying accessories (one per line)"
                                area
                                value={accessories}
                                onChange={setAccessories}
                                placeholder={'Charger\nUSB cable\nProtective case'}
                            />

                            <p className="repair-details-muted">
                                Accessories are optional. You can leave
                                this section empty if the customer did
                                not submit any.
                            </p>
                        </>
                    )}

                    {step === 3 && (
                        <>
                            <h3>Reported Issue & Condition Photos</h3>
                            <p>
                                Describe the reported problem and attach
                                photos of the device's condition.
                            </p>

                            <RepairField
                                label="Reported faults"
                                area
                                value={form.device.reportedFaults}
                                onChange={value =>
                                    change('device', 'reportedFaults', value)
                                }
                                required
                                maxLength={4000}
                                placeholder="Describe the problem reported by the customer..."
                            />

                            <label className="repair-field">
                                <span>Add condition photos (optional)</span>

                                <input
                                    type="file"
                                    multiple
                                    accept="image/jpeg,image/png,image/webp"
                                    onChange={chooseFiles}
                                />

                                <small>
                                    Maximum five photos. JPG, PNG or WebP.
                                    5 MB per photo and 10 MB total.
                                </small>
                            </label>

                            {files.length > 0 && (
                                <div className="repair-details-photos">
                                    {files.map((file, index) => (
                                        <div
                                            className="repair-details-photo"
                                            key={`${file.name}-${index}`}
                                        >
                                            <IntakePhotoPreview file={file} />

                                            <span>{file.name}</span>

                                            <button
                                                type="button"
                                                className="repair-view-btn"
                                                onClick={() =>
                                                    setFiles(previous =>
                                                        previous.filter(
                                                            (_, i) => i !== index
                                                        )
                                                    )
                                                }
                                            >
                                                Remove photo
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </>
                    )}

                    {step === 4 && (
                        <>
                            <h3>Review Repair Case</h3>
                            <p>
                                Verify the information before creating
                                the repair case.
                            </p>

                            <div className="repair-review">
                                <h4>Customer Information</h4>
                                <p>
                                    <strong>Name:</strong>{' '}
                                    {form.customer.name || 'Account-linked customer'}
                                </p>
                                <p>
                                    <strong>Email:</strong>{' '}
                                    {form.customer.email || '—'}
                                </p>
                                <p>
                                    <strong>Phone:</strong>{' '}
                                    {form.customer.phone || '—'}
                                </p>
                                <p>
                                    <strong>Account ID:</strong>{' '}
                                    {customerUser || 'Walk-in customer'}
                                </p>

                                <h4>Device Information</h4>
                                <p>
                                    <strong>Category:</strong>{' '}
                                    {form.device.category}
                                </p>
                                <p>
                                    <strong>Brand:</strong>{' '}
                                    {form.device.brand}
                                </p>
                                <p>
                                    <strong>Model:</strong>{' '}
                                    {form.device.model}
                                </p>
                                <p>
                                    <strong>Serial / IMEI:</strong>{' '}
                                    {form.device.serialNumber || '—'}
                                </p>
                                <p>
                                    <strong>Arrival:</strong>{' '}
                                    {form.intake.method}
                                </p>

                                <h4>Accessories</h4>
                                <p>
                                    {accessories.trim() || 'None recorded'}
                                </p>

                                <h4>Reported Issue</h4>
                                <p>
                                    {form.device.reportedFaults || '—'}
                                </p>

                                <h4>Condition Photos</h4>
                                <p>
                                    {files.length
                                        ? `${files.length} photo(s) attached`
                                        : 'No photos attached'}
                                </p>
                            </div>
                        </>
                    )}
                </div>

                <div className="repair-modal-footer">
                    <button
                        type="button"
                        className="repair-secondary-btn"
                        onClick={step === 0 ? onCancel : previousStep}
                        disabled={saving}
                    >
                        {step === 0 ? 'Cancel' : 'Previous'}
                    </button>

                    {step < 4 ? (
                        <button
                            type="button"
                            className="repair-primary-btn"
                            onClick={nextStep}
                            disabled={saving}
                        >
                            Continue
                        </button>
                    ) : (
                        <button
                            type="submit"
                            className="repair-primary-btn"
                            disabled={saving}
                        >
                            {saving ? 'Creating Repair Case...' : 'Create Repair Case'}
                        </button>
                    )}
                </div>
            </form>
        </>
    );
}

function RepairField({
    label,
    value,
    onChange,
    area = false,
    ...props
}) {
    return (
        <label className="repair-field">
            <span>{label}</span>

            {area ? (
                <textarea
                    value={value}
                    onChange={event => onChange(event.target.value)}
                    {...props}
                />
            ) : (
                <input
                    value={value}
                    onChange={event => onChange(event.target.value)}
                    {...props}
                />
            )}
        </label>
    );
}

function RepairSelect({ label, value, onChange, options }) {
    return (
        <label className="repair-field">
            <span>{label}</span>

            <select
                value={value}
                onChange={event => onChange(event.target.value)}
            >
                {options.map(option => (
                    <option key={option} value={option}>
                        {option}
                    </option>
                ))}
            </select>
        </label>
    );
}

function SavedConditionPhotos({ data }) {
    return (
        <section className="panel" style={{ marginBottom: 20 }}>
            <p>
                <b>Accompanying accessories:</b>{' '}
                {data.device?.accessories?.length
                    ? data.device.accessories.join(', ')
                    : 'None recorded'}
            </p>

            <h3 style={{ marginTop: 16 }}>Condition photos</h3>

            {!data.conditionPhotos?.length ? (
                <p>
                    <small>
                        No condition photos were attached at submission.
                    </small>
                </p>
            ) : (
                <div
                    style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 18,
                    }}
                >
                    {data.conditionPhotos.map(photo => (
                        <SavedPhoto
                            key={photo._id}
                            caseId={data._id}
                            photo={photo}
                        />
                    ))}
                </div>
            )}
        </section>
    );
}

function SavedPhoto({ caseId, photo }) {
    const [state, setState] = useState({ url: '', error: '' });

    useEffect(() => {
        let disposed = false;
        let objectUrl;

        API.get(`/cases/${caseId}/photos/${photo._id}`, {
            responseType: 'blob',
        })
            .then(response => {
                if (disposed) return;

                objectUrl = URL.createObjectURL(response.data);
                setState({ url: objectUrl, error: '' });
            })
            .catch(() => {
                if (!disposed) {
                    setState({
                        url: '',
                        error: 'Could not load this photo with your current access.',
                    });
                }
            });

        return () => {
            disposed = true;

            if (objectUrl) {
                URL.revokeObjectURL(objectUrl);
            }
        };
    }, [caseId, photo._id]);

    return (
        <figure style={{ margin: 0, width: 145 }}>
            {state.url && (
                <a href={state.url} target="_blank" rel="noreferrer">
                    <img
                        src={state.url}
                        alt={photo.filename}
                        style={{
                            width: 140,
                            height: 105,
                            objectFit: 'cover',
                            borderRadius: 4,
                        }}
                    />
                </a>
            )}

            {state.error && (
                <p role="alert">{state.error}</p>
            )}

            <figcaption
                style={{
                    overflowWrap: 'anywhere',
                    fontSize: 12,
                    marginTop: 6,
                }}
            >
                {photo.filename}
            </figcaption>
        </figure>
    );
}

function TechnicianAssignment({ record, onUpdate, disabled, onBusyChange }) {
    const [technicians, setTechnicians] = useState([]);
    const [selected, setSelected] = useState(
        record.assignedTechnician || ""
    );
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    useEffect(() => {
        let ignore = false;

        api("/cases/technicians")
            .then((data) => {
                if (!ignore) setTechnicians(data);
            })
            .catch((err) => {
                if (!ignore) {
                    setError(err.message || "Could not load technicians.");
                }
            });

        return () => {
            ignore = true;
        };
    }, []);

    const assign = async () => {
        setBusy(true);
        onBusyChange(true);
        setError("");
        setSuccess("");

        try {
            const updated = await api(
                `/cases/${record._id}/assignment`,
                {
                    method: "PATCH",
                    body: JSON.stringify({
                        assignedTechnician: selected || null,
                        expectedVersion: record.__v,
                    }),
                }
            );

            onUpdate(updated);
            setSuccess("Technician assignment updated successfully.");
        } catch (err) {
            setError(err.message || "Could not update assignment.");
        } finally {
            setBusy(false);
            onBusyChange(false);
        }
    };

    return (
        <section className="intake-assignment-card">
            <div className="intake-section-heading">
                <div>
                    <p className="intake-eyebrow">CASE MANAGEMENT</p>
                    <h2>Technician Assignment</h2>
                    <p>
                        Assign this repair case to an active technician.
                    </p>
                </div>
            </div>

            {error && (
                <div className="intake-alert" role="alert">
                    {error}
                </div>
            )}

            {success && (
                <div className="intake-success" role="status">
                    {success}
                </div>
            )}

            <div className="intake-assignment-controls">
                <label className="intake-field">
                    <span>Assigned Technician</span>

                    <select
                        disabled={busy || disabled}
                        value={selected}
                        onChange={(event) => {
                            setSelected(event.target.value);
                            setSuccess("");
                        }}
                    >
                        <option value="">Unassigned</option>

                        {record.assignedTechnician &&
                            !technicians.some(
                                (user) =>
                                    user._id === record.assignedTechnician
                            ) && (
                                <option value={record.assignedTechnician}>
                                    Current technician (inactive or unavailable)
                                </option>
                            )}

                        {technicians.map((technician) => (
                            <option
                                key={technician._id}
                                value={technician._id}
                            >
                                {technician.fullName}
                            </option>
                        ))}
                    </select>
                </label>

                <button
                    type="button"
                    className="intake-primary-button"
                    disabled={busy || disabled}
                    onClick={assign}
                >
                    {busy ? "Saving..." : "Save Assignment"}
                </button>
            </div>
        </section>
    );
}

function Field({ label, value, onChange, area, ...props }) {
    return (
        <label className={area ? 'wide' : ''}>
            <span>{label}</span>

            {area ? (
                <textarea
                    value={value}
                    onChange={e => onChange(e.target.value)}
                    {...props}
                />
            ) : (
                <input
                    value={value}
                    onChange={e => onChange(e.target.value)}
                    {...props}
                />
            )}
        </label>
    );
}

function Select({ label, value, onChange, options }) {
    return (
        <label>
            <span>{label}</span>

            <select
                value={value}
                onChange={e => onChange(e.target.value)}
            >
                {options.map(x => (
                    <option key={x}>{x}</option>
                ))}
            </select>
        </label>
    );
}

function Step({ n, title }) {
    return (
        <div className="step">
            <i>{n}</i>
            <h2>{title}</h2>
        </div>
    );
}