import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

import API from "../../services/authService";
import { clearSession } from "../../utils/authSession";

import "../../styles/f4f8.css";
import "../../styles/repair-warranty.css";
import "../../styles/manager-admin-dashboard.css";

const currency = (value) =>
    new Intl.NumberFormat("en-BD", {
        style: "currency",
        currency: "BDT",
    }).format(value);

const date = (value) => new Date(value).toLocaleString("en-GB");

const message = (error) =>
    error.response?.data?.message ||
    "Cannot reach the server. Check that the backend is running.";

const options = ["Undecided", "Repair", "Replacement"];

function Result({ comparison }) {
    const {
        repairFitsBudget,
        replacementFitsBudget,
        priceDifference,
        cheaperOption,
    } = comparison;

    let budgetMessage = "Neither option fits your budget.";

    if (repairFitsBudget && replacementFitsBudget) {
        budgetMessage = "Both options fit your budget.";
    } else if (repairFitsBudget) {
        budgetMessage = "Only repair fits your budget.";
    } else if (replacementFitsBudget) {
        budgetMessage = "Only replacement fits your budget.";
    }

    return (
<section className="warranty-detail-section">
<h3>Comparison results</h3>
<div className="warranty-detail-grid">
<div><span>Repair cost</span><strong>{currency(comparison.repairCost)}</strong>
<span className={`warranty-status warranty-status-${repairFitsBudget ? "covered" : "pending"}`}>{repairFitsBudget ? "Within budget" : "Over budget"}</span></div>
<div><span>Replacement price</span><strong>{currency(comparison.replacementPrice)}</strong>
<span className={`warranty-status warranty-status-${replacementFitsBudget ? "covered" : "pending"}`}>{replacementFitsBudget ? "Within budget" : "Over budget"}</span></div>
<div><span>Available budget</span><strong>{currency(comparison.budget)}</strong></div>
<div><span>Repair vs replacement</span><strong>{comparison.repairPercentage.toLocaleString("en-BD", { maximumFractionDigits: 2 })}%</strong></div>
</div>
<div className="warranty-resolution-line">
<span>{cheaperOption === "Equal" ? "Both options cost the same." : `${cheaperOption} costs ${currency(Math.abs(priceDifference))} less.`}</span>
<strong>{budgetMessage}</strong>
</div>
</section>
);
}

function CostComparisonPage() {
    const [viewId, setViewId] = useState("");
    const [creating, setCreating] = useState(false);
    const navigate = useNavigate();

    const [page, setPage] = useState(1);
    const [reload, setReload] = useState(0);

    const [data, setData] = useState({
        key: "",
        quotations: [],
        comparisons: [],
        total: 0,
        error: "",
    });

    const [repairCaseId, setRepairCaseId] = useState("");
    const [replacementPrice, setReplacementPrice] = useState("");
    const [budget, setBudget] = useState("");
    const [scenarioName, setScenarioName] = useState("");
    const [preferredOption, setPreferredOption] = useState("Undecided");

    const [preview, setPreview] = useState(null);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState(null);

    const key = `${page}:${reload}`;
    const loading = data.key !== key;

    const selected =
        data.quotations.find(
            (item) => item.repairCaseId === repairCaseId
        ) || data.quotations[0];

    const input = {
        repairCaseId: selected?.repairCaseId,
        quotationVersion: selected?.version,
        replacementPrice:
            replacementPrice === "" ? null : Number(replacementPrice),
        budget: budget === "" ? null : Number(budget),
    };

    const inputKey = JSON.stringify(input);

    const shownPreview =
        preview?.key === inputKey ? preview.comparison : null;

    useEffect(() => {
        const controller = new AbortController();

        async function load() {
            try {
                const [quotes, history] = await Promise.all([
                    API.get("/cost-comparisons/quotations", {
                        signal: controller.signal,
                    }),
                    API.get("/cost-comparisons", {
                        params: { page, limit: 10 },
                        signal: controller.signal,
                    }),
                ]);

                if (controller.signal.aborted) return;

                const lastPage = Math.max(
                    1,
                    Math.ceil(history.data.total / 10)
                );

                if (page > lastPage) {
                    setPage(lastPage);
                    return;
                }

                setData({
                    key,
                    quotations: quotes.data.quotations,
                    comparisons: history.data.comparisons,
                    total: history.data.total,
                    error: "",
                });
            } catch (error) {
                if (controller.signal.aborted) return;

                if (error.response?.status === 401) {
                    clearSession();
                    navigate("/login", { replace: true });
                    return;
                }

                setData({
                    key,
                    quotations: [],
                    comparisons: [],
                    total: 0,
                    error: message(error),
                });
            }
        }

        load();

        return () => controller.abort();
    }, [key, page, navigate]);

    async function mutate(action, success) {
        setBusy(true);
        setNotice(null);

        try {
            await action();

            if (success) {
                setNotice({
                    severity: "success",
                    text: success,
                });
            }
        } catch (error) {
            if (error.response?.status === 401) {
                clearSession();
                navigate("/login", { replace: true });
                return;
            }

            setNotice({
                severity: "error",
                text: message(error),
            });

            if (error.response?.status === 409) {
                setPreview(null);
                setReload((value) => value + 1);
            }
        } finally {
            setBusy(false);
        }
    }

    function compare(event) {
        event.preventDefault();

        mutate(async () => {
            const response = await API.post(
                "/cost-comparisons/preview",
                input
            );

            setPreview({
                key: inputKey,
                comparison: response.data.comparison,
            });
        });
    }

    function save(event) {
        event.preventDefault();

        mutate(
            async () => {
                await API.post("/cost-comparisons", {
                    ...input,
                    scenarioName,
                    preferredOption,
                });

                setScenarioName("");
                setPage(1);
                setReload((value) => value + 1);
            },
            "Comparison saved. Your quotation approval has not changed."
        );
    }

    function refresh() {
        setNotice(null);
        setReload((value) => value + 1);
    }

    function updatePreference(item, value) {
        mutate(
            async () => {
                await API.patch(
                    `/cost-comparisons/${item._id}/preference`,
                    { preferredOption: value }
                );

                setReload((count) => count + 1);
            },
            "Preference saved. Repair approval remains separate."
        );
    }

    function deleteComparison(item) {
        const confirmed = window.confirm(
            `Delete saved scenario "${item.scenarioName}"?`
        );

        if (!confirmed) return;

        mutate(
            async () => {
                await API.delete(`/cost-comparisons/${item._id}`);
                setReload((count) => count + 1);
            },
            "Saved scenario deleted."
        );
    }

    const lastPage = Math.max(1, Math.ceil(data.total / 10));

    const viewed = data.comparisons.find((item) => item._id === viewId);
    const preferenceSelect = (value, onChange) => (
        <select value={value} disabled={busy} onChange={onChange}>
            {options.map((option) => <option key={option} value={option}>{option}</option>)}
        </select>
    );
    const alert = notice && (
        <div className={`warranty-alert warranty-alert-${notice.severity === "success" ? "success" : "error"}`} role="status">
            <span>{notice.text}</span>
            <button type="button" aria-label="Dismiss notification" onClick={() => setNotice(null)}>×</button>
        </div>
    );

    return (
<main className="warranty-page">
<div className="warranty-page-inner">
<header className="warranty-page-header">
<div className="warranty-page-heading">
<h1>Repair or Replace?</h1>
<p>Compare a valid repair quotation with the price of a replacement device before making your decision.</p>
</div>
<button type="button" className="warranty-primary-action" onClick={() => setCreating(true)}>New Comparison</button>
</header>

<div className="warranty-alert warranty-alert-info" role="note">
Your preference helps you compare costs. It does not approve or reject repair work. Manage quotation approval through the original quotation page.
</div>
{alert}

{!loading && !data.error && (
<section className="customer-panel">
<div className="customer-panel-heading">
<div><h2>My saved comparisons</h2><p>Review previous scenarios and update your recorded preference.</p></div>
<span className="warranty-total-count">{data.total} saved</span>
</div>
{!data.comparisons.length ? (
<div className="customer-dashboard-empty"><h3>No saved comparisons yet</h3><p>Your saved repair-versus-replacement scenarios will appear here.</p></div>
) : (
<div className="warranty-table-wrap">
<table className="warranty-table">
<thead><tr><th>Scenario</th><th>Case</th><th>Device</th><th>Preference</th><th>Saved</th><th>Action</th></tr></thead>
<tbody>
{data.comparisons.map((item) => (
<tr key={item._id}>
<td><strong className="warranty-case-number">{item.scenarioName}</strong></td>
<td>{item.quotation.caseNumber} · v{item.quotation.version}</td>
<td>{item.quotation.device?.brand} {item.quotation.device?.model}</td>
<td><span className="warranty-status warranty-status-submitted">{item.preferredOption}</span></td>
<td>{date(item.createdAt)}</td>
<td><button type="button" className="warranty-view-details" onClick={() => setViewId(item._id)}>View Details</button></td>
</tr>
))}
</tbody>
</table>
</div>
)}
<div className="warranty-pagination">
<button type="button" className="warranty-pagination-button" disabled={busy || page === 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
<span>Page {page} of {lastPage}</span>
<button type="button" className="warranty-pagination-button" disabled={busy || page * 10 >= data.total} onClick={() => setPage((value) => value + 1)}>Next</button>
</div>
</section>
)}

</div>

{creating && (
<div className="warranty-modal-backdrop" style={{ margin: 0 }} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) { setCreating(false); setPreview(null); } }}>
<section className="warranty-modal" role="dialog" aria-modal="true" aria-labelledby="new-comparison-title">
<header className="warranty-modal-header">
<div>
<span className="warranty-modal-eyebrow">Repair or Replace</span>
<h2 id="new-comparison-title">New Comparison</h2>
</div>
<button type="button" className="warranty-modal-close" disabled={busy} onClick={() => { setCreating(false); setPreview(null); }} aria-label="Close dialog">×</button>
</header>
<div className="warranty-modal-body">
{alert}
<section className="customer-panel warranty-request-panel">
<div className="customer-panel-heading">
<div><h2>Create a comparison</h2><p>Select a current quotation and enter your replacement price and available budget.</p></div>
<button type="button" className="manager-refresh-button" disabled={loading || busy} onClick={refresh}>Refresh</button>
</div>

{loading && <div className="warranty-loading" role="status"><span className="warranty-loader" />Loading quotations and saved comparisons...</div>}
{!loading && data.error && <div className="warranty-alert warranty-alert-error" role="alert">{data.error}</div>}
{!loading && !data.error && (selected ? (
<form className="warranty-request-form" onSubmit={compare}>
<div className="warranty-form-grid">
<label className="warranty-field warranty-field-full">
<span>Repair quotation</span>
<select value={selected.repairCaseId} disabled={busy} onChange={(event) => { setRepairCaseId(event.target.value); setPreview(null); }}>
{data.quotations.map((quote) => (
<option key={quote.repairCaseId} value={quote.repairCaseId}>{quote.caseNumber} — {quote.device.brand} {quote.device.model} — v{quote.version}</option>
))}
</select>
</label>
</div>
<div className="warranty-information-box warranty-source-details">
<h3>Quotation Information</h3>
<div className="warranty-detail-grid">
<div><span>Quoted repair cost</span><strong>{currency(selected.total)}</strong></div>
<div><span>Quotation version</span><strong>v{selected.version}</strong></div>
<div><span>Status</span><span className="warranty-status warranty-status-covered">{selected.status}</span></div>
<div><span>Valid until</span><strong>{date(selected.validUntil)}</strong></div>
</div>
{selected.scope && (<><h4>Quotation scope</h4><p className="warranty-pre-wrap">{selected.scope}</p></>)}
</div>
<div className="warranty-form-grid">
<label className="warranty-field">
<span>Replacement price (BDT)</span>
<input type="number" required min="0.01" max="1000000000000" step="0.01" value={replacementPrice} disabled={busy} onChange={(event) => setReplacementPrice(event.target.value)} placeholder="Enter replacement price" />
</label>
<label className="warranty-field">
<span>Available budget (BDT)</span>
<input type="number" required min="0" max="1000000000000" step="0.01" value={budget} disabled={busy} onChange={(event) => setBudget(event.target.value)} placeholder="Enter your budget" />
</label>
</div>
<div className="warranty-form-actions">
<button type="submit" className="warranty-primary-action" disabled={busy}>{busy ? "Please wait..." : "Compare costs"}</button>
</div>
</form>
) : (
<div className="warranty-alert warranty-alert-info">No valid quotation available. A quotation must be issued by the repair centre before you can compare costs.</div>
))}
</section>

{!loading && !data.error && shownPreview && (
<>
<Result comparison={shownPreview} />
<section className="customer-panel">
<div className="customer-panel-heading"><div><h2>Save this comparison</h2><p>Give this scenario a name and record your current preference.</p></div></div>
<form className="warranty-request-form" onSubmit={save}>
<div className="warranty-form-grid">
<label className="warranty-field">
<span>Scenario name</span>
<input type="text" required maxLength={100} value={scenarioName} disabled={busy} onChange={(event) => setScenarioName(event.target.value)} placeholder="e.g. Laptop repair decision" />
</label>
<label className="warranty-field">
<span>My preferred option</span>
{preferenceSelect(preferredOption, (event) => setPreferredOption(event.target.value))}
</label>
</div>
<div className="warranty-form-actions"><button type="submit" className="warranty-primary-action" disabled={busy}>Save comparison</button></div>
</form>
</section>
</>
)}
</div>
</section>
</div>
)}

{viewed && !loading && (
<div className="warranty-modal-backdrop" style={{ margin: 0 }} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setViewId(""); }}>
<section className="warranty-modal" role="dialog" aria-modal="true" aria-labelledby="comparison-title">
<header className="warranty-modal-header">
<div>
<span className="warranty-modal-eyebrow">Comparison Details</span>
<h2 id="comparison-title">{viewed.scenarioName}</h2>
<span className="warranty-status warranty-status-submitted">{viewed.preferredOption}</span>
</div>
<button type="button" className="warranty-modal-close" disabled={busy} onClick={() => setViewId("")} aria-label="Close details">×</button>
</header>
<div className="warranty-modal-body">
{alert}
{viewed.sourceState !== "Current" && (
<div className="warranty-alert warranty-alert-info">Quotation status: {viewed.sourceState}. These are the prices saved in this scenario. Refresh and create a new comparison using a current valid quotation.</div>
)}
<Result comparison={viewed} />
<section className="warranty-detail-section">
<h3>Preference</h3>
<label className="warranty-field">
<span>My preferred option</span>
{preferenceSelect(viewed.preferredOption, (event) => updatePreference(viewed, event.target.value))}
</label>
</section>
</div>
<footer className="warranty-modal-footer">
<button type="button" className="warranty-danger-button" disabled={busy} onClick={() => deleteComparison(viewed)}>Delete comparison</button>
<button type="button" className="warranty-secondary-button" disabled={busy} onClick={() => setViewId("")}>Close</button>
</footer>
</section>
</div>
)}
</main>
    );
}

export default CostComparisonPage;