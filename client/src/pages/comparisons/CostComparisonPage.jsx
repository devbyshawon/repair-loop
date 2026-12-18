import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import API from "../../services/authService";
import { clearSession } from "../../utils/authSession";

import "../../styles/f4f8.css";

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
        <section className="repair-list-card f8-result-panel">
            <div className="repair-list-heading">
                <div>
                    <p className="repair-eyebrow">COST ANALYSIS</p>
                    <h2>Comparison results</h2>
                </div>
            </div>

            <div className="f8-result-grid">
                <div className="f8-result-item">
                    <span className="f8-result-label">Repair cost</span>
                    <strong>{currency(comparison.repairCost)}</strong>

                    <span
                        className={`repair-status ${
                            repairFitsBudget
                                ? "repair-status--approved"
                                : "repair-status--pending"
                        }`}
                    >
                        {repairFitsBudget ? "Within budget" : "Over budget"}
                    </span>
                </div>

                <div className="f8-result-item">
                    <span className="f8-result-label">
                        Replacement price
                    </span>
                    <strong>
                        {currency(comparison.replacementPrice)}
                    </strong>

                    <span
                        className={`repair-status ${
                            replacementFitsBudget
                                ? "repair-status--approved"
                                : "repair-status--pending"
                        }`}
                    >
                        {replacementFitsBudget
                            ? "Within budget"
                            : "Over budget"}
                    </span>
                </div>

                <div className="f8-result-item">
                    <span className="f8-result-label">Available budget</span>
                    <strong>{currency(comparison.budget)}</strong>
                </div>
            </div>

            <div className="f8-result-summary">
                <p>
                    {cheaperOption === "Equal"
                        ? "Both options cost the same."
                        : `${cheaperOption} costs ${currency(
                              Math.abs(priceDifference)
                          )} less.`}
                </p>

                <p>
                    Repair cost is{" "}
                    <strong>
                        {comparison.repairPercentage.toLocaleString(
                            "en-BD",
                            { maximumFractionDigits: 2 }
                        )}
                        %
                    </strong>{" "}
                    of the replacement price.
                </p>
            </div>

            <div
                className={`repair-alert ${
                    repairFitsBudget || replacementFitsBudget
                        ? "f4-alert-info"
                        : "f4-alert-warning"
                }`}
                role="status"
            >
                {budgetMessage}
            </div>
        </section>
    );
}

function CostComparisonPage() {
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

    return (
        <main className="repair-page f8-workspace">
            <header className="repair-page-header">
                <div>
                    <h1>Repair or Replace?</h1>
                    <p>
                        Compare a valid repair quotation with the price of a
                        replacement device before making your decision.
                    </p>
                </div>
            </header>

            <div className="repair-alert f4-alert-info" role="note">
                Your preference helps you compare costs. It does not approve
                or reject repair work. Manage quotation approval through the
                original quotation page.
            </div>

            {notice && (
                <div
                    className={`repair-alert ${
                        notice.severity === "success"
                            ? "f4-alert-success"
                            : "f4-alert-error"
                    }`}
                    role="status"
                >
                    <span>{notice.text}</span>
                    <button
                        type="button"
                        className="f4-alert-close"
                        aria-label="Dismiss notification"
                        onClick={() => setNotice(null)}
                    >
                        ×
                    </button>
                </div>
            )}

            <section className="repair-list-card f8-comparison-workspace">
                <div className="repair-list-heading">
                    <div>
                        <h2>Create a comparison</h2>
                        <p>
                            Select a current quotation and enter your
                            replacement price and available budget.
                        </p>
                    </div>

                    <button
                        type="button"
                        className="repair-refresh-btn"
                        disabled={loading || busy}
                        onClick={refresh}
                    >
                        Refresh
                    </button>
                </div>

                {loading && (
                    <div className="repair-empty" role="status">
                        <p>Loading quotations and saved comparisons...</p>
                    </div>
                )}

                {!loading && data.error && (
                    <div className="repair-alert f4-alert-error" role="alert">
                        {data.error}
                    </div>
                )}

                {!loading && !data.error && (
                    <>
                        {selected ? (
                            <form
                                className="f8-comparison-form"
                                onSubmit={compare}
                            >
                                <div className="repair-form-grid">
                                    <label className="repair-field f8-field-full">
                                        <span>Repair quotation</span>
                                        <select
                                            value={selected.repairCaseId}
                                            disabled={busy}
                                            onChange={(event) => {
                                                setRepairCaseId(
                                                    event.target.value
                                                );
                                                setPreview(null);
                                            }}
                                        >
                                            {data.quotations.map((quote) => (
                                                <option
                                                    key={quote.repairCaseId}
                                                    value={quote.repairCaseId}
                                                >
                                                    {quote.caseNumber} —{" "}
                                                    {quote.device.brand}{" "}
                                                    {quote.device.model} — v
                                                    {quote.version}
                                                </option>
                                            ))}
                                        </select>
                                    </label>

                                    <div className="f8-quotation-summary">
                                        <div>
                                            <span className="f8-result-label">
                                                Quoted repair cost
                                            </span>
                                            <strong>
                                                {currency(selected.total)}
                                            </strong>
                                        </div>

                                        <div>
                                            <span className="f8-result-label">
                                                Quotation version
                                            </span>
                                            <strong>
                                                v{selected.version}
                                            </strong>
                                        </div>

                                        <div>
                                            <span className="f8-result-label">
                                                Status
                                            </span>
                                            <span className="repair-status repair-status--approved">
                                                {selected.status}
                                            </span>
                                        </div>

                                        <div>
                                            <span className="f8-result-label">
                                                Valid until
                                            </span>
                                            <strong>
                                                {date(selected.validUntil)}
                                            </strong>
                                        </div>
                                    </div>

                                    {selected.scope && (
                                        <div className="f8-quotation-scope">
                                            <span className="f8-result-label">
                                                Quotation scope
                                            </span>
                                            <p>{selected.scope}</p>
                                        </div>
                                    )}

                                    <label className="repair-field">
                                        <span>
                                            Replacement price (BDT)
                                        </span>
                                        <input
                                            type="number"
                                            required
                                            min="0.01"
                                            max="1000000000000"
                                            step="0.01"
                                            value={replacementPrice}
                                            disabled={busy}
                                            onChange={(event) =>
                                                setReplacementPrice(
                                                    event.target.value
                                                )
                                            }
                                            placeholder="Enter replacement price"
                                        />
                                    </label>

                                    <label className="repair-field">
                                        <span>Available budget (BDT)</span>
                                        <input
                                            type="number"
                                            required
                                            min="0"
                                            max="1000000000000"
                                            step="0.01"
                                            value={budget}
                                            disabled={busy}
                                            onChange={(event) =>
                                                setBudget(event.target.value)
                                            }
                                            placeholder="Enter your budget"
                                        />
                                    </label>
                                </div>

                                <div className="f8-form-actions">
                                    <button
                                        type="submit"
                                        className="repair-primary-btn"
                                        disabled={busy}
                                    >
                                        {busy
                                            ? "Please wait..."
                                            : "Compare costs"}
                                    </button>
                                </div>
                            </form>
                        ) : (
                            <div className="repair-empty">
                                <h3>No valid quotation available</h3>
                                <p>
                                    A quotation must be issued by the repair
                                    centre before you can compare repair and
                                    replacement costs.
                                </p>
                            </div>
                        )}
                    </>
                )}
            </section>

            {!loading && !data.error && shownPreview && (
                <>
                    <Result comparison={shownPreview} />

                    <section className="repair-list-card f8-save-panel">
                        <div className="repair-list-heading">
                            <div>
                                <p className="repair-eyebrow">SAVE ANALYSIS</p>
                                <h2>Save this comparison</h2>
                                <p>
                                    Give this scenario a name and record your
                                    current preference.
                                </p>
                            </div>
                        </div>

                        <form
                            className="f8-comparison-form"
                            onSubmit={save}
                        >
                            <div className="repair-form-grid">
                                <label className="repair-field">
                                    <span>Scenario name</span>
                                    <input
                                        type="text"
                                        required
                                        maxLength={100}
                                        value={scenarioName}
                                        disabled={busy}
                                        onChange={(event) =>
                                            setScenarioName(event.target.value)
                                        }
                                        placeholder="e.g. Laptop repair decision"
                                    />
                                </label>

                                <label className="repair-field">
                                    <span>My preferred option</span>
                                    <select
                                        value={preferredOption}
                                        disabled={busy}
                                        onChange={(event) =>
                                            setPreferredOption(
                                                event.target.value
                                            )
                                        }
                                    >
                                        {options.map((option) => (
                                            <option
                                                key={option}
                                                value={option}
                                            >
                                                {option}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            </div>

                            <div className="f8-form-actions">
                                <button
                                    type="submit"
                                    className="repair-primary-btn"
                                    disabled={busy}
                                >
                                    Save comparison
                                </button>
                            </div>
                        </form>
                    </section>
                </>
            )}

            {!loading && !data.error && (
                <section className="repair-list-card f8-history-section">
                    <div className="repair-list-heading">
                        <div>
                            <h2>My saved comparisons</h2>
                            <p>
                                Review previous scenarios and update your
                                recorded preference.
                            </p>
                        </div>

                        <span className="f8-total-count">
                            {data.total} saved
                        </span>
                    </div>

                    {!data.comparisons.length ? (
                        <div className="repair-empty">
                            <h3>No saved comparisons yet</h3>
                            <p>
                                Your saved repair-versus-replacement
                                scenarios will appear here.
                            </p>
                        </div>
                    ) : (
                        <div className="f8-history-list">
                            {data.comparisons.map((item) => (
                                <article
                                    className="f8-history-card"
                                    key={item._id}
                                >
                                    <div className="f8-history-header">
                                        <div>
                                            <h3>{item.scenarioName}</h3>
                                            <p>
                                                {item.quotation.caseNumber}
                                                {" · "}
                                                {item.quotation.device?.brand}
                                                {" "}
                                                {item.quotation.device?.model}
                                            </p>
                                            <p>
                                                Quotation v
                                                {item.quotation.version}
                                                {" · Saved "}
                                                {date(item.createdAt)}
                                            </p>
                                        </div>

                                        <span className="repair-status repair-status--submitted">
                                            {item.preferredOption}
                                        </span>
                                    </div>

                                    {item.sourceState !== "Current" && (
                                        <div className="repair-alert f4-alert-warning">
                                            Quotation status: {item.sourceState}.
                                            These are the prices saved in this
                                            scenario. Refresh and create a new
                                            comparison using a current valid
                                            quotation.
                                        </div>
                                    )}

                                    <Result comparison={item} />

                                    <div className="f8-history-actions">
                                        <label className="repair-field f8-preference-field">
                                            <span>My preferred option</span>
                                            <select
                                                value={item.preferredOption}
                                                disabled={busy}
                                                onChange={(event) =>
                                                    updatePreference(
                                                        item,
                                                        event.target.value
                                                    )
                                                }
                                            >
                                                {options.map((option) => (
                                                    <option
                                                        key={option}
                                                        value={option}
                                                    >
                                                        {option}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>

                                        <button
                                            type="button"
                                            className="repair-secondary-btn f8-delete-btn"
                                            disabled={busy}
                                            onClick={() =>
                                                deleteComparison(item)
                                            }
                                        >
                                            Delete comparison
                                        </button>
                                    </div>
                                </article>
                            ))}
                        </div>
                    )}

                    <div className="f8-pagination">
                        <button
                            type="button"
                            className="repair-secondary-btn"
                            disabled={busy || page === 1}
                            onClick={() =>
                                setPage((value) => value - 1)
                            }
                        >
                            Previous
                        </button>

                        <span>
                            Page {page} of {lastPage}
                            {" · "}
                            {data.total} saved
                        </span>

                        <button
                            type="button"
                            className="repair-secondary-btn"
                            disabled={busy || page * 10 >= data.total}
                            onClick={() =>
                                setPage((value) => value + 1)
                            }
                        >
                            Next
                        </button>
                    </div>
                </section>
            )}
        </main>
    );
}

export default CostComparisonPage;