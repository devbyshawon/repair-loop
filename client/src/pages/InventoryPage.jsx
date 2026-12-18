import { useEffect, useMemo, useState } from "react";

import { getSession as getAuthSession } from "../utils/authSession";
import { createInventoryService } from "../services/inventoryService";
import RequestAdjustmentDialog from "../components/RequestAdjustmentDialog";
import InventoryAdjustmentsDialog from "../components/InventoryAdjustmentsDialog";

import "../styles/inventory.css";

const emptyForm = {
    partCode: "",
    name: "",
    description: "",
    compatibleModels: "",
    unitCost: "",
    reorderLevel: "5",
    openingQuantity: "0",
};

const movementLabels = {
    OPENING: "Opening stock",
    RECEIPT: "Stock received",
    DAMAGE: "Damaged stock",
    ADJUSTMENT_IN: "Adjustment in",
    ADJUSTMENT_OUT: "Adjustment out",
    REPAIR_ISSUE: "Issued for repair",
};

const textFields = [
    {
        name: "partCode",
        label: "Part code",
        maxLength: 50,
        helperText: "Use a unique code for each part.",
    },
    { name: "name", label: "Part name", maxLength: 150 },
    {
        name: "description",
        label: "Description",
        maxLength: 1000,
        multiline: true,
    },
    {
        name: "compatibleModels",
        label: "Compatible models",
        helperText: "Separate multiple models with commas.",
    },
];

function formatDate(value) {
    if (!value) return "—";

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleString("en-GB", {
        timeZone: "Asia/Dhaka",
        dateStyle: "medium",
        timeStyle: "short",
    });
}

function formatMoney(value) {
    return Number(value || 0).toLocaleString("en-BD", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
}

function getStockStatus(part) {
    if (part.isOutOfStock) return "out";
    if (part.isLowStock) return "low";
    return "in";
}

function getStockStatusLabel(part) {
    if (part.isOutOfStock) return "Out of stock";
    if (part.isLowStock) return "Low stock";
    return "In stock";
}

export default function InventoryPage() {
    const [token] = useState(() => getAuthSession()?.token || null);

    const api = useMemo(
        () => createInventoryService(token),
        [token]
    );

    const [session, setSession] = useState(null);
    const canManageStock = Boolean(session?.permissions?.canManageStock);

    const [searchInput, setSearchInput] = useState("");
    const [filters, setFilters] = useState({
        search: "",
        lowStock: false,
        page: 1,
    });

    const [parts, setParts] = useState([]);
    const [pages, setPages] = useState(0);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(Boolean(token));
    const [error, setError] = useState("");
    const [refresh, setRefresh] = useState(0);
    const [success, setSuccess] = useState("");

    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingPart, setEditingPart] = useState(null);
    const [form, setForm] = useState({ ...emptyForm });
    const [formError, setFormError] = useState("");
    const [saving, setSaving] = useState(false);
    const isEditing = Boolean(editingPart);

    const [historyPart, setHistoryPart] = useState(null);
    const [movements, setMovements] = useState([]);
    const [historyPage, setHistoryPage] = useState(1);
    const [historyPages, setHistoryPages] = useState(0);
    const [historyTotal, setHistoryTotal] = useState(0);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [historyError, setHistoryError] = useState("");

    const [damagePart, setDamagePart] = useState(null);
    const [damageForm, setDamageForm] = useState({
        quantity: "",
        reason: "",
    });
    const [damageKey, setDamageKey] = useState("");
    const [damageError, setDamageError] = useState("");
    const [damageSaving, setDamageSaving] = useState(false);
    const [damageNeedsCheck, setDamageNeedsCheck] = useState(false);

    const [adjustmentPart, setAdjustmentPart] = useState(null);
    const [adjustmentsOpen, setAdjustmentsOpen] = useState(false);

    useEffect(() => {
        if (!token) return undefined;

        let active = true;

        Promise.all([
            api.getSession(),
            api.listParts({
                search: filters.search,
                lowStock: String(filters.lowStock),
                page: filters.page,
                limit: 20,
            }),
        ])
            .then(([sessionData, data]) => {
                if (!active) return;

                setSession(sessionData);
                setParts(data.parts);
                setPages(data.pagination.pages);
                setTotal(data.pagination.total);
                setError("");
            })
            .catch((requestError) => {
                if (!active) return;

                setSession(null);
                setParts([]);
                setPages(0);
                setTotal(0);
                setError(
                    requestError.response?.data?.message ||
                    "Could not load inventory. Please try again."
                );
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [api, token, filters, refresh]);

    useEffect(() => {
        if (!token || !historyPart) return undefined;

        let active = true;

        api.getStockHistory(historyPart._id, {
            page: historyPage,
            limit: 10,
        })
            .then((data) => {
                if (!active) return;

                setMovements(data.movements);
                setHistoryPages(data.pagination.pages);
                setHistoryTotal(data.pagination.total);
                setHistoryError("");
            })
            .catch((requestError) => {
                if (!active) return;

                setMovements([]);
                setHistoryPages(0);
                setHistoryTotal(0);
                setHistoryError(
                    requestError.response?.data?.message ||
                    "Could not load stock history."
                );
            })
            .finally(() => {
                if (active) setHistoryLoading(false);
            });

        return () => {
            active = false;
        };
    }, [api, token, historyPart, historyPage]);

    const refreshList = () => {
        setLoading(true);
        setRefresh((current) => current + 1);
    };

    const applySearch = (event) => {
        event.preventDefault();
        setLoading(true);
        setFilters((current) => ({
            ...current,
            search: searchInput.trim(),
            page: 1,
        }));
    };

    const openAddForm = () => {
        if (!canManageStock) return;

        setEditingPart(null);
        setForm({ ...emptyForm });
        setFormError("");
        setSuccess("");
        setDialogOpen(true);
    };

    const openEditForm = (part) => {
        if (!canManageStock) return;

        setEditingPart(part);
        setForm({
            partCode: part.partCode,
            name: part.name,
            description: part.description,
            compatibleModels: part.compatibleModels.join(", "),
            unitCost: String(part.unitCost),
            reorderLevel: String(part.reorderLevel),
            openingQuantity: "0",
        });
        setFormError("");
        setSuccess("");
        setDialogOpen(true);
    };

    const closeForm = () => {
        if (!saving) setDialogOpen(false);
    };

    const updateForm = (event) => {
        const { name, value } = event.target;
        setForm((current) => ({ ...current, [name]: value }));
    };

    const openHistory = (part) => {
        setMovements([]);
        setHistoryPage(1);
        setHistoryPages(0);
        setHistoryTotal(0);
        setHistoryError("");
        setHistoryLoading(true);
        setHistoryPart(part);
    };

    const savePart = async (event) => {
        event.preventDefault();
        if (saving || !canManageStock) return;

        setFormError("");

        const compatibleModels = [
            ...new Set(
                form.compatibleModels
                    .split(",")
                    .map((model) => model.trim())
                    .filter(Boolean)
            ),
        ];

        if (!form.partCode.trim() || !form.name.trim() || !form.description.trim()) {
            setFormError("Enter a part code, name, and description.");
            return;
        }

        if (!compatibleModels.length || compatibleModels.length > 100) {
            setFormError(
                "Enter between 1 and 100 compatible models, separated by commas."
            );
            return;
        }

        if (
            form.unitCost.trim() === "" ||
            form.reorderLevel.trim() === "" ||
            (!isEditing && form.openingQuantity.trim() === "")
        ) {
            setFormError("Complete all required number fields.");
            return;
        }

        const unitCost = Number(form.unitCost);
        const reorderLevel = Number(form.reorderLevel);
        const openingQuantity = Number(form.openingQuantity);

        if (!Number.isFinite(unitCost) || unitCost < 0) {
            setFormError("Unit cost must be a valid number of zero or more.");
            return;
        }

        if (!Number.isSafeInteger(reorderLevel) || reorderLevel < 0) {
            setFormError("Reorder level must be a whole number of zero or more.");
            return;
        }

        if (
            !isEditing &&
            (!Number.isSafeInteger(openingQuantity) || openingQuantity < 0)
        ) {
            setFormError("Opening quantity must be a whole number of zero or more.");
            return;
        }

        const body = {
            partCode: form.partCode.trim(),
            name: form.name.trim(),
            description: form.description.trim(),
            compatibleModels,
            unitCost,
            reorderLevel,
        };

        setSaving(true);

        try {
            if (isEditing) {
                await api.updatePart(editingPart._id, body);
            } else {
                await api.createPart({ ...body, openingQuantity });
            }

            setDialogOpen(false);
            setSuccess(
                isEditing
                    ? "Part updated successfully."
                    : "Part created successfully."
            );
            setEditingPart(null);
            setForm({ ...emptyForm });
            setSearchInput("");
            setLoading(true);
            setFilters({ search: "", lowStock: false, page: 1 });
        } catch (requestError) {
            setFormError(
                requestError.response?.data?.message ||
                "Could not confirm that the part was saved. Refresh the list before trying again."
            );
        } finally {
            setSaving(false);
        }
    };

    const openDamage = (part) => {
        if (!canManageStock) return;

        setDamagePart(part);
        setDamageForm({ quantity: "", reason: "" });
        setDamageKey(crypto.randomUUID());
        setDamageError("");
        setDamageNeedsCheck(false);
        setSuccess("");
    };

    const closeDamage = () => {
        if (damageSaving) return;
        setDamagePart(null);
        refreshList();
    };

    const saveDamage = async (event) => {
        event.preventDefault();

        if (
            damageSaving ||
            damageNeedsCheck ||
            !damagePart ||
            !canManageStock
        ) {
            return;
        }

        setDamageError("");

        const quantity = Number(damageForm.quantity);
        const reason = damageForm.reason.trim();

        if (!Number.isSafeInteger(quantity) || quantity <= 0) {
            setDamageError("Enter a positive whole number for quantity.");
            return;
        }

        if (quantity > damagePart.availableQuantity) {
            setDamageError(
                `Only ${damagePart.availableQuantity} units were available when this form opened.`
            );
            return;
        }

        if (!reason || reason.length > 1000) {
            setDamageError("Enter a reason between 1 and 1000 characters.");
            return;
        }

        setDamageSaving(true);

        try {
            await api.recordDamage(damagePart._id, {
                quantity,
                reason,
                operationKey: damageKey,
            });

            setDamagePart(null);
            setSuccess(
                `Recorded ${quantity} damaged unit${quantity === 1 ? "" : "s"} for ${damagePart.name}.`
            );
            refreshList();
        } catch (requestError) {
            const status = requestError.response?.status;

            if (!status || status >= 500 || status === 409) {
                setDamageNeedsCheck(true);
                setDamageError(
                    (
                        requestError.response?.data?.message ||
                        "Could not confirm whether the damage was recorded."
                    ) +
                    " Close this form, check History and the current stock before recording it again."
                );
            } else {
                setDamageError(
                    requestError.response?.data?.message ||
                    "Could not record damaged stock."
                );
            }
        } finally {
            setDamageSaving(false);
        }
    };

    return (
        <main className="inventory-page repair-page">
            <div className="inventory-content">
                <header className="repair-page-header inventory-header">
                    <div className="inventory-header-info">
                        <p className="repair-eyebrow">PARTS & STOCK CONTROL</p>
                        <h1>Spare-Part Inventory</h1>
                        <p>Manage compatible parts and monitor available stock.</p>
                        {session && (
                            <span className="inventory-user-info">
                                Signed in as {session.user.fullName} · {session.user.role}
                            </span>
                        )}
                    </div>

                    {session && (
                        <div className="inventory-header-actions">
                            <button
                                type="button"
                                className="repair-secondary-btn"
                                onClick={() => setAdjustmentsOpen(true)}
                            >
                                Adjustment Requests
                            </button>
                            {canManageStock && (
                                <button
                                    type="button"
                                    className="repair-primary-btn"
                                    onClick={openAddForm}
                                >
                                    Add Part
                                </button>
                            )}
                        </div>
                    )}
                </header>

                {!token ? (
                    <div className="inventory-notice inventory-notice--info" role="status">
                        Please sign in with an authorized staff account.
                    </div>
                ) : (
                    <>
                        {success && (
                            <div className="repair-success" role="status">
                                <span>{success}</span>
                                <button
                                    type="button"
                                    className="inventory-notice-close"
                                    aria-label="Dismiss success message"
                                    onClick={() => setSuccess("")}
                                >
                                    ×
                                </button>
                            </div>
                        )}

                        <form className="inventory-toolbar repair-list-card" onSubmit={applySearch}>
                            <div className="inventory-search-field">
                                <label htmlFor="inventory-search">Search inventory</label>
                                <input
                                    id="inventory-search"
                                    type="search"
                                    value={searchInput}
                                    maxLength={100}
                                    placeholder="Search by name, code, or model"
                                    onChange={(event) => setSearchInput(event.target.value)}
                                />
                            </div>

                            <button
                                type="submit"
                                className="repair-primary-btn"
                                disabled={loading}
                            >
                                Search
                            </button>

                            <label className="inventory-checkbox">
                                <input
                                    type="checkbox"
                                    checked={filters.lowStock}
                                    disabled={loading}
                                    onChange={(event) => {
                                        const checked = event.target.checked;
                                        setLoading(true);
                                        setFilters((current) => ({
                                            ...current,
                                            lowStock: checked,
                                            page: 1,
                                        }));
                                    }}
                                />
                                <span>Low stock only</span>
                            </label>

                            <button
                                type="button"
                                className="repair-secondary-btn inventory-refresh"
                                disabled={loading}
                                onClick={refreshList}
                            >
                                Refresh
                            </button>
                        </form>

                        {error && (
                            <div className="repair-alert" role="alert">{error}</div>
                        )}

                        {loading ? (
                            <div className="inventory-loading" role="status">
                                <span className="inventory-spinner" aria-hidden="true" />
                                <span>Loading inventory…</span>
                            </div>
                        ) : !error ? (
                            <>
                                <div className="inventory-results">
                                    <strong>{total} matching parts</strong>
                                    <span>
                                        Showing page {filters.page} of {Math.max(pages, 1)}
                                    </span>
                                </div>

                                <section className="repair-list-card inventory-table-card">
                                    <div className="repair-list-heading">
                                        <div>
                                            <h2>Inventory List</h2>
                                            <p>Current stock levels and part details.</p>
                                        </div>
                                        <span className="inventory-total-pill">{total} parts</span>
                                    </div>

                                    <div className="repair-table-wrapper inventory-table-wrapper">
                                        <table className="repair-table inventory-table" aria-label="Spare-part inventory">
                                            <thead>
                                                <tr>
                                                    <th scope="col">Part Code</th>
                                                    <th scope="col">Part Name</th>
                                                    <th scope="col">Compatible Models</th>
                                                    <th scope="col">Unit Cost (BDT)</th>
                                                    <th scope="col">Available</th>
                                                    <th scope="col">Reorder Level</th>
                                                    <th scope="col">Status</th>
                                                    <th scope="col">Actions</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {parts.map((part) => (
                                                    <tr key={part._id}>
                                                        <td data-label="Part Code">
                                                            <strong>{part.partCode}</strong>
                                                        </td>
                                                        <td data-label="Part Name">{part.name}</td>
                                                        <td data-label="Compatible Models" className="inventory-part-models">
                                                            {part.compatibleModels.join(", ")}
                                                        </td>
                                                        <td data-label="Unit Cost (BDT)" className="inventory-number">
                                                            {formatMoney(part.unitCost)}
                                                        </td>
                                                        <td data-label="Available" className="inventory-number">
                                                            <strong>{part.availableQuantity}</strong>
                                                        </td>
                                                        <td data-label="Reorder Level" className="inventory-number">
                                                            {part.reorderLevel}
                                                        </td>
                                                        <td data-label="Status">
                                                            <span className={`inventory-status inventory-status--${getStockStatus(part)}`}>
                                                                {getStockStatusLabel(part)}
                                                            </span>
                                                        </td>
                                                        <td data-label="Actions" className="inventory-actions-cell">
                                                            <div className="inventory-actions">
                                                                <div className="inventory-action-row">
                                                                    {canManageStock && (
                                                                        <button
                                                                            type="button"
                                                                            className="inventory-text-btn"
                                                                            onClick={() => openEditForm(part)}
                                                                            aria-label={`Edit ${part.name}`}
                                                                        >
                                                                            Edit
                                                                        </button>
                                                                    )}
                                                                    <button
                                                                        type="button"
                                                                        className="inventory-text-btn"
                                                                        onClick={() => openHistory(part)}
                                                                        aria-label={`View history for ${part.name}`}
                                                                    >
                                                                        History
                                                                    </button>
                                                                </div>

                                                                {canManageStock && (
                                                                    <>
                                                                        <button
                                                                            type="button"
                                                                            className="inventory-text-btn inventory-text-btn--danger"
                                                                            disabled={part.availableQuantity === 0}
                                                                            onClick={() => openDamage(part)}
                                                                            aria-label={`Record damage for ${part.name}`}
                                                                        >
                                                                            Record Damage
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            className="inventory-text-btn"
                                                                            onClick={() => {
                                                                                setSuccess("");
                                                                                setAdjustmentPart(part);
                                                                            }}
                                                                            aria-label={`Request adjustment for ${part.name}`}
                                                                        >
                                                                            Request Adjustment
                                                                        </button>
                                                                    </>
                                                                )}
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))}

                                                {parts.length === 0 && (
                                                    <tr>
                                                        <td colSpan={8} className="inventory-empty-state">
                                                            <strong>No parts found</strong>
                                                            <span>No parts match your current search or filter.</span>
                                                        </td>
                                                    </tr>
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                </section>

                                {pages > 1 && (
                                    <nav className="inventory-pagination" aria-label="Inventory pages">
                                        <button
                                            type="button"
                                            className="repair-secondary-btn"
                                            disabled={filters.page <= 1 || loading}
                                            onClick={() => {
                                                setLoading(true);
                                                setFilters((current) => ({ ...current, page: current.page - 1 }));
                                            }}
                                        >
                                            Previous
                                        </button>
                                        <span>Page {filters.page} of {pages}</span>
                                        <button
                                            type="button"
                                            className="repair-secondary-btn"
                                            disabled={filters.page >= pages || loading}
                                            onClick={() => {
                                                setLoading(true);
                                                setFilters((current) => ({ ...current, page: current.page + 1 }));
                                            }}
                                        >
                                            Next
                                        </button>
                                    </nav>
                                )}
                            </>
                        ) : null}
                    </>
                )}
            </div>

            {/* ADD / EDIT PART */}
            {dialogOpen && canManageStock && (
                <div className="inventory-modal-backdrop" onMouseDown={(event) => {
                    if (event.target === event.currentTarget) closeForm();
                }}>
                    <section
                        className="inventory-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="part-form-title"
                    >
                        <form onSubmit={savePart}>
                            <header className="inventory-modal-header">
                                <div>
                                    <p className="repair-eyebrow">INVENTORY MANAGEMENT</p>
                                    <h2 id="part-form-title">{isEditing ? "Edit Part" : "Add Part"}</h2>
                                    <p>{isEditing ? "Update the part details below." : "Add a spare part to the inventory."}</p>
                                </div>
                                <button type="button" className="repair-modal-close" onClick={closeForm} disabled={saving} aria-label="Close dialog">×</button>
                            </header>

                            <div className="inventory-modal-content">
                                {formError && <div className="repair-alert" role="alert">{formError}</div>}

                                <div className="inventory-form-grid">
                                    {textFields.map((field, index) => (
                                        <label
                                            key={field.name}
                                            className={`repair-field ${field.multiline ? "inventory-field-full" : ""}`}
                                        >
                                            <span>{field.label} <i>*</i></span>
                                            {field.multiline ? (
                                                <textarea
                                                    autoFocus={index === 0}
                                                    required
                                                    name={field.name}
                                                    value={form[field.name]}
                                                    onChange={updateForm}
                                                    disabled={saving}
                                                    maxLength={field.maxLength}
                                                    rows={4}
                                                />
                                            ) : (
                                                <input
                                                    autoFocus={index === 0}
                                                    required
                                                    name={field.name}
                                                    value={form[field.name]}
                                                    onChange={updateForm}
                                                    disabled={saving}
                                                    maxLength={field.maxLength}
                                                />
                                            )}
                                            {field.helperText && <small>{field.helperText}</small>}
                                        </label>
                                    ))}

                                    <label className="repair-field">
                                        <span>Unit cost (BDT) <i>*</i></span>
                                        <input
                                            required
                                            type="number"
                                            name="unitCost"
                                            min="0"
                                            step="any"
                                            value={form.unitCost}
                                            onChange={updateForm}
                                            disabled={saving}
                                        />
                                    </label>

                                    <label className="repair-field">
                                        <span>Reorder level <i>*</i></span>
                                        <input
                                            required
                                            type="number"
                                            name="reorderLevel"
                                            min="0"
                                            step="1"
                                            value={form.reorderLevel}
                                            onChange={updateForm}
                                            disabled={saving}
                                        />
                                    </label>

                                    {!isEditing && (
                                        <label className="repair-field">
                                            <span>Opening quantity <i>*</i></span>
                                            <input
                                                required
                                                type="number"
                                                name="openingQuantity"
                                                min="0"
                                                step="1"
                                                value={form.openingQuantity}
                                                onChange={updateForm}
                                                disabled={saving}
                                            />
                                            <small>Stock already on hand when this part is first added.</small>
                                        </label>
                                    )}
                                </div>

                                {isEditing ? (
                                    <div className="inventory-notice inventory-notice--info">
                                        Available quantity: <strong>{editingPart.availableQuantity}</strong>.
                                        Stock changes are recorded through stock movements and approved adjustments.
                                    </div>
                                ) : (
                                    <div className="inventory-notice inventory-notice--info">
                                        A positive opening quantity creates an opening stock history record.
                                    </div>
                                )}
                            </div>

                            <footer className="inventory-modal-footer">
                                <button type="button" className="repair-secondary-btn" onClick={closeForm} disabled={saving}>Cancel</button>
                                <button type="submit" className="repair-primary-btn" disabled={saving}>
                                    {saving ? "Saving…" : isEditing ? "Save Changes" : "Save Part"}
                                </button>
                            </footer>
                        </form>
                    </section>
                </div>
            )}

            {/* STOCK HISTORY */}
            {historyPart && (
                <div className="inventory-modal-backdrop" onMouseDown={(event) => {
                    if (event.target === event.currentTarget) setHistoryPart(null);
                }}>
                    <section
                        className="inventory-modal inventory-modal--wide"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="stock-history-title"
                    >
                        <header className="inventory-modal-header">
                            <div>
                                <p className="repair-eyebrow">INVENTORY RECORD</p>
                                <h2 id="stock-history-title">Stock History</h2>
                                <p>{historyPart.name} · {historyPart.partCode}</p>
                            </div>
                            <button type="button" className="repair-modal-close" onClick={() => setHistoryPart(null)} aria-label="Close dialog">×</button>
                        </header>

                        <div className="inventory-modal-content">
                            <p className="inventory-history-summary">
                                {historyTotal} stock movements. Times shown in Bangladesh time.
                            </p>

                            {historyLoading ? (
                                <div className="inventory-loading"><span className="inventory-spinner" /> Loading stock history…</div>
                            ) : historyError ? (
                                <div className="repair-alert" role="alert">{historyError}</div>
                            ) : (
                                <>
                                    <div className="repair-table-wrapper inventory-history-table-wrapper">
                                        <table className="repair-table inventory-history-table" aria-label="Stock movement history">
                                            <thead>
                                                <tr>
                                                    <th scope="col">Date</th>
                                                    <th scope="col">Movement</th>
                                                    <th scope="col">Quantity</th>
                                                    <th scope="col">Balance After</th>
                                                    <th scope="col">Reason</th>
                                                    <th scope="col">Recorded By</th>
                                                    <th scope="col">Approved By</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {movements.map((movement) => {
                                                    const outgoing = [
                                                        "DAMAGE",
                                                        "ADJUSTMENT_OUT",
                                                        "REPAIR_ISSUE",
                                                    ].includes(movement.type);

                                                    return (
                                                        <tr key={movement._id}>
                                                            <td data-label="Date">{formatDate(movement.createdAt)}</td>
                                                            <td data-label="Movement">{movementLabels[movement.type] || movement.type}</td>
                                                            <td data-label="Quantity">
                                                                <strong className={outgoing ? "inventory-quantity--out" : "inventory-quantity--in"}>
                                                                    {outgoing ? "−" : "+"}{movement.quantity}
                                                                </strong>
                                                            </td>
                                                            <td data-label="Balance After">{movement.balanceAfter}</td>
                                                            <td data-label="Reason">{movement.reason}</td>
                                                            <td data-label="Recorded By">{movement.recordedBy?.fullName || "—"}</td>
                                                            <td data-label="Approved By">{movement.approvedBy?.fullName || "—"}</td>
                                                        </tr>
                                                    );
                                                })}
                                                {movements.length === 0 && (
                                                    <tr>
                                                        <td colSpan={7} className="inventory-empty-state">
                                                            <strong>No stock movements recorded</strong>
                                                        </td>
                                                    </tr>
                                                )}
                                            </tbody>
                                        </table>
                                    </div>

                                    {historyPages > 1 && (
                                        <nav className="inventory-pagination" aria-label="Stock history pages">
                                            <button
                                                type="button"
                                                className="repair-secondary-btn"
                                                disabled={historyPage <= 1 || historyLoading}
                                                onClick={() => {
                                                    setHistoryLoading(true);
                                                    setHistoryPage((current) => current - 1);
                                                }}
                                            >
                                                Previous
                                            </button>
                                            <span>Page {historyPage} of {historyPages}</span>
                                            <button
                                                type="button"
                                                className="repair-secondary-btn"
                                                disabled={historyPage >= historyPages || historyLoading}
                                                onClick={() => {
                                                    setHistoryLoading(true);
                                                    setHistoryPage((current) => current + 1);
                                                }}
                                            >
                                                Next
                                            </button>
                                        </nav>
                                    )}
                                </>
                            )}
                        </div>

                        <footer className="inventory-modal-footer inventory-modal-footer--end">
                            <button type="button" className="repair-secondary-btn" onClick={() => setHistoryPart(null)}>Close</button>
                        </footer>
                    </section>
                </div>
            )}

            {/* RECORD DAMAGE */}
            {damagePart && canManageStock && (
                <div className="inventory-modal-backdrop" onMouseDown={(event) => {
                    if (event.target === event.currentTarget) closeDamage();
                }}>
                    <section
                        className="inventory-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="damage-title"
                    >
                        <form onSubmit={saveDamage}>
                            <header className="inventory-modal-header">
                                <div>
                                    <p className="repair-eyebrow">STOCK CONTROL</p>
                                    <h2 id="damage-title">Record Damaged Stock</h2>
                                    <p>{damagePart.name}</p>
                                </div>
                                <button type="button" className="repair-modal-close" onClick={closeDamage} disabled={damageSaving} aria-label="Close dialog">×</button>
                            </header>

                            <div className="inventory-modal-content">
                                <div className="inventory-notice inventory-notice--warning">
                                    Available when opened: <strong>{damagePart.availableQuantity}</strong>.
                                    Saving reduces available stock and adds a damage record to its history.
                                </div>

                                {damageError && <div className="repair-alert" role="alert">{damageError}</div>}

                                <label className="repair-field">
                                    <span>Damaged quantity <i>*</i></span>
                                    <input
                                        autoFocus
                                        required
                                        type="number"
                                        min="1"
                                        max={damagePart.availableQuantity}
                                        step="1"
                                        value={damageForm.quantity}
                                        disabled={damageSaving || damageNeedsCheck}
                                        onChange={(event) => setDamageForm((current) => ({
                                            ...current,
                                            quantity: event.target.value,
                                        }))}
                                    />
                                </label>

                                <label className="repair-field">
                                    <span>Reason for damage <i>*</i></span>
                                    <textarea
                                        required
                                        rows={4}
                                        maxLength={1000}
                                        value={damageForm.reason}
                                        disabled={damageSaving || damageNeedsCheck}
                                        onChange={(event) => setDamageForm((current) => ({
                                            ...current,
                                            reason: event.target.value,
                                        }))}
                                    />
                                    <small>Maximum 1,000 characters.</small>
                                </label>
                            </div>

                            <footer className="inventory-modal-footer">
                                <button type="button" className="repair-secondary-btn" onClick={closeDamage} disabled={damageSaving}>
                                    {damageNeedsCheck ? "Close" : "Cancel"}
                                </button>
                                <button type="submit" className="repair-primary-btn inventory-danger-submit" disabled={damageSaving || damageNeedsCheck}>
                                    {damageSaving ? "Saving…" : "Record Damage"}
                                </button>
                            </footer>
                        </form>
                    </section>
                </div>
            )}

            {adjustmentPart && canManageStock && (
                <RequestAdjustmentDialog
                    key={adjustmentPart._id}
                    part={adjustmentPart}
                    api={api}
                    onClose={() => setAdjustmentPart(null)}
                    onRequested={() => {
                        setAdjustmentPart(null);
                        setSuccess("Adjustment requested. Stock will change only after manager approval.");
                        refreshList();
                    }}
                />
            )}

            {adjustmentsOpen && session && (
                <InventoryAdjustmentsDialog
                    api={api}
                    onClose={() => {
                        setAdjustmentsOpen(false);
                        refreshList();
                    }}
                />
            )}
        </main>
    );
}
