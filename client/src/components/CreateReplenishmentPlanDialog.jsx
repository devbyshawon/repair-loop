import { useEffect, useRef, useState } from "react";
import {
    Alert,
    Button,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    MenuItem,
    Paper,
    Stack,
    TextField,
    Typography,
} from "@mui/material";

import {
    formatReplenishmentDate,
    loadReplenishmentParts,
    parseReplenishmentQuantity,
    replenishmentButtonStyle,
    replenishmentError,
    replenishmentOutcomeUncertain,
} from "../utils/replenishmentUtils";

export default function CreateReplenishmentPlanDialog({
    api,
    onClose,
    onCreated,
}) {
    const [parts, setParts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [allowed, setAllowed] = useState(false);
    const [selectedPart, setSelectedPart] = useState("");
    const [targets, setTargets] = useState([]);
    const [snapshot, setSnapshot] = useState(null);
    const [quantities, setQuantities] = useState({});
    const [reasons, setReasons] = useState({});
    const [title, setTitle] = useState("");
    const [note, setNote] = useState("");
    const [busy, setBusy] = useState(false);
    const [locked, setLocked] = useState(false);
    const [error, setError] = useState("");
    const [operationKey] = useState(() => crypto.randomUUID());

    const inFlight = useRef(false);

    useEffect(() => {
        let active = true;

        Promise.all([
            loadReplenishmentParts(api),
            api.getSession(),
        ])
            .then(([loadedParts, session]) => {
                if (!active) return;

                setParts(loadedParts);
                setAllowed(
                    session.permissions?.canPreparePlans === true
                );
            })
            .catch((requestError) => {
                if (active) {
                    setError(replenishmentError(requestError));
                }
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [api]);

    const disabled = loading || busy || locked || !allowed;

    const invalidateSuggestions = () => {
        setSnapshot(null);
        setQuantities({});
        setReasons({});
        setError("");
    };

    const addPart = () => {
        const part = parts.find(
            (item) => item._id === selectedPart
        );

        if (
            !part ||
            targets.length >= 100 ||
            targets.some((item) => item.partId === part._id)
        ) {
            return;
        }

        setTargets((current) => [
            ...current,
            {
                partId: part._id,
                partName: part.name,
                partCode: part.partCode,
                targetLevel: String(part.reorderLevel),
            },
        ]);

        setSelectedPart("");
        invalidateSuggestions();
    };

    const changeTarget = (partId, value) => {
        setTargets((current) =>
            current.map((item) =>
                item.partId === partId
                    ? { ...item, targetLevel: value }
                    : item
            )
        );

        invalidateSuggestions();
    };

    const removePart = (partId) => {
        setTargets((current) =>
            current.filter((item) => item.partId !== partId)
        );

        invalidateSuggestions();
    };

    const validTargets =
        targets.length > 0 &&
        targets.every(
            (item) =>
                parseReplenishmentQuantity(item.targetLevel) !== null
        );

    const calculate = async () => {
        if (inFlight.current || disabled || !validTargets) return;

        inFlight.current = true;
        setBusy(true);
        setError("");
        setSnapshot(null);

        try {
            const result = await api.getSuggestions(
                targets.map((item) => ({
                    partId: item.partId,
                    targetLevel:
                        parseReplenishmentQuantity(item.targetLevel),
                }))
            );

            setSnapshot(result);
            setQuantities(
                Object.fromEntries(
                    result.items.map((item) => [
                        item.partId,
                        String(item.suggestedQuantity),
                    ])
                )
            );
            setReasons({});
        } catch (requestError) {
            setError(replenishmentError(requestError));
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    };

    const validItems =
        snapshot?.items?.length > 0 &&
        snapshot.items.every((item) => {
            const quantity = parseReplenishmentQuantity(
                quantities[item.partId] ?? ""
            );

            return (
                quantity !== null &&
                (
                    quantity === item.suggestedQuantity ||
                    Boolean(reasons[item.partId]?.trim())
                )
            );
        }) &&
        snapshot.items.some(
            (item) =>
                parseReplenishmentQuantity(
                    quantities[item.partId] ?? ""
                ) > 0
        );

    const save = async () => {
        if (
            inFlight.current ||
            disabled ||
            !title.trim() ||
            !validItems
        ) {
            return;
        }

        inFlight.current = true;
        setBusy(true);
        setError("");

        try {
            const result = await api.createPlan({
                title: title.trim(),
                note: note.trim(),
                operationKey,
                items: snapshot.items.map((item) => ({
                    partId: item.partId,
                    targetLevel: item.targetLevel,
                    plannedQuantity: parseReplenishmentQuantity(
                        quantities[item.partId]
                    ),
                    adjustmentReason:
                        reasons[item.partId]?.trim() || "",
                })),
            });

            onCreated(result.data);
        } catch (requestError) {
            setError(replenishmentError(requestError));

            if (replenishmentOutcomeUncertain(requestError)) {
                setLocked(true);
            }
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    };

    return (
        <Dialog
            open
            fullWidth
            maxWidth="md"
            onClose={() => {
                if (!busy) onClose();
            }}
        >
            <DialogTitle>Create Restocking Plan</DialogTitle>

            <DialogContent dividers>
                <Stack spacing={2}>
                    <Alert severity="info">
                        Review recent repair usage, enter target stock
                        levels, then calculate suggestions. Creating a
                        plan does not change stock or place orders.
                    </Alert>

                    {error && <Alert severity="error">{error}</Alert>}

                    {locked && (
                        <Alert severity="warning">
                            Close this dialog and refresh the plan list
                            before trying again. Check whether this plan
                            was already created.
                        </Alert>
                    )}

                    {loading && <CircularProgress size={24} />}

                    {!loading && !allowed && (
                        <Alert severity="warning">
                            Your account cannot prepare restocking plans.
                        </Alert>
                    )}

                    <TextField
                        label="Plan title"
                        required
                        value={title}
                        disabled={disabled}
                        onChange={(event) => setTitle(event.target.value)}
                        slotProps={{
                            htmlInput: { maxLength: 150 },
                        }}
                    />

                    <TextField
                        label="Plan notes"
                        multiline
                        minRows={2}
                        value={note}
                        disabled={disabled}
                        onChange={(event) => setNote(event.target.value)}
                        slotProps={{
                            htmlInput: { maxLength: 1000 },
                        }}
                    />

                    <Stack
                        direction={{ xs: "column", sm: "row" }}
                        spacing={1}
                    >
                        <TextField
                            select
                            fullWidth
                            label="Inventory part"
                            value={selectedPart}
                            disabled={disabled || targets.length >= 100}
                            onChange={(event) =>
                                setSelectedPart(event.target.value)
                            }
                        >
                            <MenuItem value="">Select a part</MenuItem>

                            {parts
                                .filter(
                                    (part) =>
                                        !targets.some(
                                            (item) =>
                                                item.partId === part._id
                                        )
                                )
                                .map((part) => (
                                    <MenuItem
                                        key={part._id}
                                        value={part._id}
                                    >
                                        {part.name} — {part.partCode}
                                    </MenuItem>
                                ))}
                        </TextField>

                        <Button
                            variant="outlined"
                            disabled={disabled || !selectedPart}
                            onClick={addPart}
                        >
                            Add
                        </Button>
                    </Stack>

                    {targets.map((item) => (
                        <Paper
                            key={item.partId}
                            variant="outlined"
                            sx={{ p: 2 }}
                        >
                            <Stack spacing={1}>
                                <Typography>
                                    {item.partName} ({item.partCode})
                                </Typography>

                                <Stack
                                    direction={{ xs: "column", sm: "row" }}
                                    spacing={1}
                                >
                                    <TextField
                                        label="Target stock level"
                                        value={item.targetLevel}
                                        disabled={disabled}
                                        error={
                                            parseReplenishmentQuantity(
                                                item.targetLevel
                                            ) === null
                                        }
                                        onChange={(event) =>
                                            changeTarget(
                                                item.partId,
                                                event.target.value
                                            )
                                        }
                                        slotProps={{
                                            htmlInput: {
                                                inputMode: "numeric",
                                            },
                                        }}
                                    />

                                    <Button
                                        disabled={disabled}
                                        onClick={() =>
                                            removePart(item.partId)
                                        }
                                    >
                                        Remove
                                    </Button>
                                </Stack>
                            </Stack>
                        </Paper>
                    ))}

                    <Button
                        variant="outlined"
                        disabled={disabled || !validTargets}
                        onClick={calculate}
                    >
                        Calculate Suggestions
                    </Button>

                    {snapshot && (
                        <>
                            <Typography variant="body2">
                                Repair usage period:{" "}
                                {formatReplenishmentDate(snapshot.usageFrom)}
                                {" to "}
                                {formatReplenishmentDate(snapshot.snapshotAt)}
                                . Times shown in Bangladesh time.
                            </Typography>

                            <Alert severity="info">
                                Suggested quantity = target − available
                                stock − already ordered. Pending purchase
                                orders are included to avoid duplicate
                                purchasing while approval is pending.
                            </Alert>

                            {snapshot.items.map((item) => {
                                const quantity =
                                    parseReplenishmentQuantity(
                                        quantities[item.partId] ?? ""
                                    );

                                const changed =
                                    quantity !== item.suggestedQuantity;

                                return (
                                    <Paper
                                        key={item.partId}
                                        variant="outlined"
                                        sx={{ p: 2 }}
                                    >
                                        <Stack spacing={1}>
                                            <Typography variant="h6">
                                                {item.partName}
                                            </Typography>

                                            <Typography variant="body2">
                                                Available: {item.availableQuantity}
                                                {" | Target: "}
                                                {item.targetLevel}
                                                {" | Repair usage (30 days): "}
                                                {item.recentConsumption}
                                            </Typography>

                                            <Typography variant="body2">
                                                Approved orders outstanding:{" "}
                                                {item.approvedOutstandingQuantity}
                                                {" | Pending approval: "}
                                                {item.pendingOutstandingQuantity}
                                            </Typography>

                                            <Typography>
                                                Suggested quantity:{" "}
                                                {item.suggestedQuantity}
                                            </Typography>

                                            <TextField
                                                label="Planned quantity"
                                                required
                                                value={
                                                    quantities[item.partId] ?? ""
                                                }
                                                disabled={disabled}
                                                error={quantity === null}
                                                onChange={(event) =>
                                                    setQuantities((current) => ({
                                                        ...current,
                                                        [item.partId]:
                                                            event.target.value,
                                                    }))
                                                }
                                                slotProps={{
                                                    htmlInput: {
                                                        inputMode: "numeric",
                                                    },
                                                }}
                                            />

                                            <TextField
                                                label="Reason for changing suggestion"
                                                required={changed}
                                                multiline
                                                minRows={2}
                                                value={
                                                    reasons[item.partId] || ""
                                                }
                                                disabled={disabled}
                                                onChange={(event) =>
                                                    setReasons((current) => ({
                                                        ...current,
                                                        [item.partId]:
                                                            event.target.value,
                                                    }))
                                                }
                                                slotProps={{
                                                    htmlInput: {
                                                        maxLength: 1000,
                                                    },
                                                }}
                                            />
                                        </Stack>
                                    </Paper>
                                );
                            })}
                        </>
                    )}

                    {busy && <CircularProgress size={24} />}
                </Stack>
            </DialogContent>

            <DialogActions>
                <Button disabled={busy} onClick={onClose}>
                    Close
                </Button>

                <Button
                    variant="contained"
                    sx={replenishmentButtonStyle}
                    disabled={
                        disabled ||
                        !title.trim() ||
                        !validItems
                    }
                    onClick={save}
                >
                    Create Plan
                </Button>
            </DialogActions>
        </Dialog>
    );
}