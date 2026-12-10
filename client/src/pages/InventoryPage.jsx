import { useEffect, useMemo, useState } from "react";
import {
    Alert, Box, Button, Checkbox, Chip, CircularProgress,
    Dialog, DialogActions, DialogContent, DialogTitle,
    FormControlLabel, Pagination, Paper, Stack,
    Table, TableBody, TableCell, TableContainer,
    TableHead, TableRow, TextField, Typography,
} from "@mui/material";

import { getSession as getAuthSession } from "../utils/authSession";
import { createInventoryService } from "../services/inventoryService";
import RequestAdjustmentDialog from "../components/RequestAdjustmentDialog";
import InventoryAdjustmentsDialog from "../components/InventoryAdjustmentsDialog";

const emptyForm = {
    partCode: "",
    name: "",
    description: "",
    compatibleModels: "",
    unitCost: "",
    reorderLevel: "5",
    openingQuantity: "0",
};

const primaryButtonStyle = {
    backgroundColor: "#45142A",
    "&:hover": { backgroundColor: "#62203D" },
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

const movementLabels = {
    OPENING: "Opening stock",
    RECEIPT: "Stock received",
    DAMAGE: "Damaged stock",
    ADJUSTMENT_IN: "Adjustment in",
    ADJUSTMENT_OUT: "Adjustment out",
    REPAIR_ISSUE: "Issued for repair",
};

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

export default function InventoryPage() {
    const [token] = useState(() =>
        (getAuthSession()?.token || null)
    );
    const api = useMemo(() => createInventoryService(token), [token]);

    const [session, setSession] = useState(null);
    const canManageStock = Boolean(
        session?.permissions?.canManageStock
    );

    const [searchInput, setSearchInput] = useState("");
    const [filters, setFilters] = useState({
        search: "", lowStock: false, page: 1,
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
        quantity: "", reason: "",
    });
    const [damageKey, setDamageKey] = useState("");
    const [damageError, setDamageError] = useState("");
    const [damageSaving, setDamageSaving] = useState(false);
    const [damageNeedsCheck, setDamageNeedsCheck] = useState(false);

    const [adjustmentPart, setAdjustmentPart] = useState(null);
    const [adjustmentsOpen, setAdjustmentsOpen] = useState(false);

    useEffect(() => {
        if (!token) return;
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

        return () => { active = false; };
    }, [api, token, filters, refresh]);

    useEffect(() => {
        if (!token || !historyPart) return;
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

        return () => { active = false; };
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
                form.compatibleModels.split(",")
                    .map((model) => model.trim()).filter(Boolean)
            ),
        ];

        if (
            !form.partCode.trim() ||
            !form.name.trim() ||
            !form.description.trim()
        ) {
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
            setFormError(
                "Opening quantity must be a whole number of zero or more."
            );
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
            damageSaving || damageNeedsCheck ||
            !damagePart || !canManageStock
        ) return;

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
                    (requestError.response?.data?.message ||
                        "Could not confirm whether the damage was recorded.") +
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
        <Box sx={{
            minHeight: "100vh",
            backgroundColor: "#FFF8F0",
            p: { xs: 2, md: 5 },
            color: "#45142A",
        }}>
            <Box sx={{ maxWidth: 1400, mx: "auto" }}>
                <Stack
                    direction={{ xs: "column", md: "row" }}
                    justifyContent="space-between"
                    alignItems={{ xs: "flex-start", md: "center" }}
                    spacing={2}
                    sx={{ mb: 3 }}
                >
                    <Box>
                        <Typography variant="h4" component="h1" fontWeight={700}>
                            Spare-Part Inventory
                        </Typography>

                        <Typography sx={{ mt: 1 }}>
                            Manage compatible parts and monitor available stock.
                        </Typography>

                        {session && (
                            <Typography
                                variant="body2"
                                color="text.secondary"
                                sx={{ mt: 1 }}
                            >
                                Signed in as {session.user.fullName}
                                {" · "}
                                {session.user.role}
                            </Typography>
                        )}
                    </Box>

                    {session && (
                        <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                            <Button
                                variant="outlined"
                                onClick={() => setAdjustmentsOpen(true)}
                                sx={{
                                    color: "#45142A",
                                    borderColor: "#45142A",
                                }}
                            >
                                Adjustment Requests
                            </Button>

                            {canManageStock && (
                                <Button
                                    variant="contained"
                                    onClick={openAddForm}
                                    sx={primaryButtonStyle}
                                >
                                    Add Part
                                </Button>
                            )}
                        </Stack>
                    )}
                </Stack>

                {!token ? (
                    <Alert severity="info">
                        Please sign in with an authorized staff account.
                    </Alert>
                ) : (
                    <>
                        {success && (
                            <Alert
                                severity="success"
                                sx={{ mb: 2 }}
                                onClose={() => setSuccess("")}
                            >
                                {success}
                            </Alert>
                        )}

                        <Paper sx={{ p: 2, mb: 3 }}>
                            <Stack
                                component="form"
                                onSubmit={applySearch}
                                direction={{ xs: "column", md: "row" }}
                                spacing={2}
                                alignItems={{ md: "center" }}
                            >
                                <TextField
                                    label="Search by name, code, or model"
                                    value={searchInput}
                                    onChange={(event) =>
                                        setSearchInput(event.target.value)}
                                    slotProps={{ htmlInput: { maxLength: 100 } }}
                                    size="small"
                                    sx={{ flex: 1 }}
                                />

                                <Button type="submit" variant="contained"
                                    disabled={loading} sx={primaryButtonStyle}>
                                    Search
                                </Button>

                                <FormControlLabel
                                    label="Low stock only"
                                    control={
                                        <Checkbox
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
                                    }
                                />

                                <Button disabled={loading} onClick={refreshList}>
                                    Refresh
                                </Button>
                            </Stack>
                        </Paper>

                        {error && (
                            <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>
                        )}

                        {loading ? (
                            <Box sx={{ py: 6, textAlign: "center" }}>
                                <CircularProgress aria-label="Loading inventory" />
                            </Box>
                        ) : !error ? (
                            <>
                                <Typography sx={{ mb: 1 }}>
                                    {total} matching parts
                                </Typography>

                                <TableContainer component={Paper}>
                                    <Table aria-label="Spare-part inventory">
                                        <TableHead>
                                            <TableRow>
                                                <TableCell>Part Code</TableCell>
                                                <TableCell>Part Name</TableCell>
                                                <TableCell>Compatible Models</TableCell>
                                                <TableCell align="right">Unit Cost (BDT)</TableCell>
                                                <TableCell align="right">Available</TableCell>
                                                <TableCell align="right">Reorder Level</TableCell>
                                                <TableCell>Status</TableCell>
                                                <TableCell>Actions</TableCell>
                                            </TableRow>
                                        </TableHead>

                                        <TableBody>
                                            {parts.map((part) => (
                                                <TableRow key={part._id}>
                                                    <TableCell>{part.partCode}</TableCell>
                                                    <TableCell>{part.name}</TableCell>
                                                    <TableCell>
                                                        {part.compatibleModels.join(", ")}
                                                    </TableCell>
                                                    <TableCell align="right">
                                                        {part.unitCost.toLocaleString("en-BD", {
                                                            minimumFractionDigits: 2,
                                                            maximumFractionDigits: 2,
                                                        })}
                                                    </TableCell>
                                                    <TableCell align="right">
                                                        {part.availableQuantity}
                                                    </TableCell>
                                                    <TableCell align="right">
                                                        {part.reorderLevel}
                                                    </TableCell>
                                                    <TableCell>
                                                        <Chip
                                                            size="small"
                                                            label={part.isOutOfStock
                                                                ? "Out of stock"
                                                                : part.isLowStock
                                                                  ? "Low stock" : "In stock"}
                                                            color={part.isOutOfStock
                                                                ? "error"
                                                                : part.isLowStock
                                                                  ? "warning" : "success"}
                                                        />
                                                    </TableCell>

                                                    <TableCell>
                                                        <Stack spacing={1} alignItems="flex-start">
                                                            <Stack direction="row" spacing={1}>
                                                                {canManageStock && (
                                                                    <Button
                                                                        size="small"
                                                                        variant="outlined"
                                                                        onClick={() => openEditForm(part)}
                                                                        aria-label={`Edit ${part.name}`}
                                                                    >
                                                                        Edit
                                                                    </Button>
                                                                )}

                                                                <Button
                                                                    size="small"
                                                                    onClick={() => openHistory(part)}
                                                                    aria-label={`View history for ${part.name}`}
                                                                >
                                                                    History
                                                                </Button>
                                                            </Stack>

                                                            {canManageStock && (
                                                                <>
                                                                    <Button
                                                                        size="small"
                                                                        color="error"
                                                                        disabled={part.availableQuantity === 0}
                                                                        onClick={() => openDamage(part)}
                                                                        aria-label={`Record damage for ${part.name}`}
                                                                    >
                                                                        Record Damage
                                                                    </Button>

                                                                    <Button
                                                                        size="small"
                                                                        sx={{ color: "#45142A" }}
                                                                        onClick={() => {
                                                                            setSuccess("");
                                                                            setAdjustmentPart(part);
                                                                        }}
                                                                        aria-label={`Request adjustment for ${part.name}`}
                                                                    >
                                                                        Request Adjustment
                                                                    </Button>
                                                                </>
                                                            )}
                                                        </Stack>
                                                    </TableCell>
                                                </TableRow>
                                            ))}

                                            {parts.length === 0 && (
                                                <TableRow>
                                                    <TableCell colSpan={8} align="center">
                                                        No parts match your search.
                                                    </TableCell>
                                                </TableRow>
                                            )}
                                        </TableBody>
                                    </Table>
                                </TableContainer>

                                {pages > 1 && (
                                    <Pagination
                                        sx={{ mt: 3 }}
                                        count={pages}
                                        page={filters.page}
                                        onChange={(_, page) => {
                                            setLoading(true);
                                            setFilters((current) => ({ ...current, page }));
                                        }}
                                    />
                                )}
                            </>
                        ) : null}
                    </>
                )}

                <Dialog
                    open={dialogOpen && canManageStock}
                    onClose={closeForm}
                    fullWidth maxWidth="sm"
                    disableEscapeKeyDown={saving}
                    aria-labelledby="part-form-title"
                >
                    <Box component="form" onSubmit={savePart}>
                        <DialogTitle id="part-form-title" sx={{ color: "#45142A" }}>
                            {isEditing ? "Edit Part" : "Add Part"}
                        </DialogTitle>

                        <DialogContent dividers>
                            <Stack spacing={2}>
                                {formError && <Alert severity="error">{formError}</Alert>}

                                {textFields.map((field, index) => (
                                    <TextField
                                        key={field.name}
                                        autoFocus={index === 0}
                                        required fullWidth
                                        label={field.label}
                                        name={field.name}
                                        value={form[field.name]}
                                        onChange={updateForm}
                                        disabled={saving}
                                        helperText={field.helperText}
                                        multiline={Boolean(field.multiline)}
                                        minRows={field.multiline ? 3 : undefined}
                                        slotProps={{
                                            htmlInput: { maxLength: field.maxLength },
                                        }}
                                    />
                                ))}

                                <TextField
                                    required fullWidth type="number"
                                    label="Unit cost (BDT)" name="unitCost"
                                    value={form.unitCost} onChange={updateForm}
                                    disabled={saving}
                                    slotProps={{ htmlInput: { min: 0, step: "any" } }}
                                />

                                <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                                    <TextField
                                        required fullWidth type="number"
                                        label="Reorder level" name="reorderLevel"
                                        value={form.reorderLevel} onChange={updateForm}
                                        disabled={saving}
                                        slotProps={{ htmlInput: { min: 0, step: 1 } }}
                                    />

                                    {!isEditing && (
                                        <TextField
                                            required fullWidth type="number"
                                            label="Opening quantity" name="openingQuantity"
                                            value={form.openingQuantity}
                                            onChange={updateForm} disabled={saving}
                                            slotProps={{ htmlInput: { min: 0, step: 1 } }}
                                        />
                                    )}
                                </Stack>

                                {isEditing ? (
                                    <Alert severity="info">
                                        Available quantity: {editingPart.availableQuantity}.
                                        Stock changes are recorded through stock
                                        movements and approved adjustments.
                                    </Alert>
                                ) : (
                                    <Typography variant="body2" color="text.secondary">
                                        Opening quantity is the stock already on hand.
                                        A positive quantity creates an opening
                                        stock history record.
                                    </Typography>
                                )}
                            </Stack>
                        </DialogContent>

                        <DialogActions sx={{ p: 2 }}>
                            <Button onClick={closeForm} disabled={saving}>Cancel</Button>
                            <Button
                                type="submit" variant="contained"
                                disabled={saving} sx={primaryButtonStyle}
                            >
                                {saving ? "Saving..." : isEditing ? "Save Changes" : "Save Part"}
                            </Button>
                        </DialogActions>
                    </Box>
                </Dialog>

                <Dialog
                    open={Boolean(historyPart)}
                    onClose={() => setHistoryPart(null)}
                    fullWidth maxWidth="lg"
                    aria-labelledby="stock-history-title"
                >
                    <DialogTitle id="stock-history-title" sx={{ color: "#45142A" }}>
                        Stock History
                        <Typography
                            component="span" display="block"
                            variant="body2" color="text.secondary"
                        >
                            {historyPart?.name} — {historyPart?.partCode}
                        </Typography>
                    </DialogTitle>

                    <DialogContent dividers>
                        {historyLoading ? (
                            <Box sx={{ py: 5, textAlign: "center" }}>
                                <CircularProgress aria-label="Loading stock history" />
                            </Box>
                        ) : historyError ? (
                            <Alert severity="error">{historyError}</Alert>
                        ) : (
                            <>
                                <Typography sx={{ mb: 2 }}>
                                    {historyTotal} stock movements.
                                    Times shown in Bangladesh time.
                                </Typography>

                                <TableContainer>
                                    <Table
                                        size="small" sx={{ minWidth: 900 }}
                                        aria-label="Stock movement history"
                                    >
                                        <TableHead>
                                            <TableRow>
                                                <TableCell>Date</TableCell>
                                                <TableCell>Movement</TableCell>
                                                <TableCell align="right">Quantity</TableCell>
                                                <TableCell align="right">Balance After</TableCell>
                                                <TableCell>Reason</TableCell>
                                                <TableCell>Recorded By</TableCell>
                                                <TableCell>Approved By</TableCell>
                                            </TableRow>
                                        </TableHead>

                                        <TableBody>
                                            {movements.map((movement) => {
                                                const outgoing = [
                                                    "DAMAGE", "ADJUSTMENT_OUT", "REPAIR_ISSUE",
                                                ].includes(movement.type);

                                                return (
                                                    <TableRow key={movement._id}>
                                                        <TableCell sx={{ whiteSpace: "nowrap" }}>
                                                            {formatDate(movement.createdAt)}
                                                        </TableCell>
                                                        <TableCell>
                                                            {movementLabels[movement.type] || movement.type}
                                                        </TableCell>
                                                        <TableCell align="right" sx={{
                                                            color: outgoing ? "error.main" : "success.main",
                                                            fontWeight: 700,
                                                        }}>
                                                            {outgoing ? "−" : "+"}{movement.quantity}
                                                        </TableCell>
                                                        <TableCell align="right">
                                                            {movement.balanceAfter}
                                                        </TableCell>
                                                        <TableCell sx={{ minWidth: 200 }}>
                                                            {movement.reason}
                                                        </TableCell>
                                                        <TableCell>
                                                            {movement.recordedBy?.fullName || "—"}
                                                        </TableCell>
                                                        <TableCell>
                                                            {movement.approvedBy?.fullName || "—"}
                                                        </TableCell>
                                                    </TableRow>
                                                );
                                            })}

                                            {movements.length === 0 && (
                                                <TableRow>
                                                    <TableCell colSpan={7} align="center" sx={{ py: 3 }}>
                                                        No stock movements recorded.
                                                    </TableCell>
                                                </TableRow>
                                            )}
                                        </TableBody>
                                    </Table>
                                </TableContainer>

                                {historyPages > 1 && (
                                    <Pagination
                                        sx={{ mt: 3 }} count={historyPages}
                                        page={historyPage}
                                        onChange={(_, page) => {
                                            setHistoryLoading(true);
                                            setHistoryPage(page);
                                        }}
                                    />
                                )}
                            </>
                        )}
                    </DialogContent>

                    <DialogActions sx={{ p: 2 }}>
                        <Button onClick={() => setHistoryPart(null)}>Close</Button>
                    </DialogActions>
                </Dialog>

                <Dialog
                    open={Boolean(damagePart) && canManageStock}
                    onClose={closeDamage}
                    fullWidth maxWidth="sm"
                    disableEscapeKeyDown={damageSaving}
                    aria-labelledby="damage-title"
                >
                    <Box component="form" onSubmit={saveDamage}>
                        <DialogTitle id="damage-title" sx={{ color: "#45142A" }}>
                            Record Damaged Stock
                        </DialogTitle>

                        <DialogContent dividers>
                            <Stack spacing={2}>
                                <Typography fontWeight={700}>
                                    {damagePart?.name}
                                </Typography>

                                <Alert severity="warning">
                                    Available when opened: {damagePart?.availableQuantity}.
                                    Saving reduces available stock and adds a damage
                                    record to its history.
                                </Alert>

                                {damageError && (
                                    <Alert severity="error">{damageError}</Alert>
                                )}

                                <TextField
                                    autoFocus required fullWidth type="number"
                                    label="Damaged quantity"
                                    value={damageForm.quantity}
                                    disabled={damageSaving || damageNeedsCheck}
                                    onChange={(event) =>
                                        setDamageForm((current) => ({
                                            ...current, quantity: event.target.value,
                                        }))}
                                    slotProps={{
                                        htmlInput: {
                                            min: 1,
                                            max: damagePart?.availableQuantity,
                                            step: 1,
                                        },
                                    }}
                                />

                                <TextField
                                    required fullWidth multiline minRows={3}
                                    label="Reason for damage"
                                    value={damageForm.reason}
                                    disabled={damageSaving || damageNeedsCheck}
                                    onChange={(event) =>
                                        setDamageForm((current) => ({
                                            ...current, reason: event.target.value,
                                        }))}
                                    slotProps={{ htmlInput: { maxLength: 1000 } }}
                                />
                            </Stack>
                        </DialogContent>

                        <DialogActions sx={{ p: 2 }}>
                            <Button onClick={closeDamage} disabled={damageSaving}>
                                {damageNeedsCheck ? "Close" : "Cancel"}
                            </Button>
                            <Button
                                type="submit" variant="contained" color="error"
                                disabled={damageSaving || damageNeedsCheck}
                            >
                                {damageSaving ? "Saving..." : "Record Damage"}
                            </Button>
                        </DialogActions>
                    </Box>
                </Dialog>

                {adjustmentPart && canManageStock && (
                    <RequestAdjustmentDialog
                        key={adjustmentPart._id}
                        part={adjustmentPart}
                        api={api}
                        onClose={() => setAdjustmentPart(null)}
                        onRequested={() => {
                            setAdjustmentPart(null);
                            setSuccess(
                                "Adjustment requested. Stock will change only after manager approval."
                            );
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
            </Box>
        </Box>
    );
}