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
    Stack,
    TextField,
    Typography,
} from "@mui/material";

import {
    claimButtonStyle,
    claimErrorMessage,
    claimOutcomeUncertain,
    formatClaimDate,
    loadAllClaimPages,
} from "../utils/supplierClaimUtils";

export default function CreateSupplierClaimDialog({
    api,
    onClose,
    onCreated,
}) {
    const [orders, setOrders] = useState([]);
    const [orderId, setOrderId] = useState("");
    const [receipts, setReceipts] = useState([]);
    const [receiptId, setReceiptId] = useState("");
    const [origin, setOrigin] = useState("ACCEPTED_STOCK");
    const [quantity, setQuantity] = useState("1");
    const [defectDescription, setDefectDescription] = useState("");
    const [evidenceNote, setEvidenceNote] = useState("");
    const [requestedResolution, setRequestedResolution] =
        useState("REPLACEMENT");

    const [loadingOrders, setLoadingOrders] = useState(true);
    const [loadingReceipts, setLoadingReceipts] = useState(false);
    const [saving, setSaving] = useState(false);
    const [locked, setLocked] = useState(false);
    const [error, setError] = useState("");
    const [operationKey] = useState(() => crypto.randomUUID());

    const submitting = useRef(false);

    useEffect(() => {
        let active = true;

        loadAllClaimPages(
            (page) =>
                api.listOrders({
                    approvalStatus: "APPROVED",
                    page,
                    limit: 50,
                }),
            "orders"
        )
            .then(({ records }) => {
                if (!active) return;

                setOrders(
                    records.filter(
                        (order) =>
                            order.emailStatus === "SENT" &&
                            order.part?._id
                    )
                );
            })
            .catch((requestError) => {
                if (active) {
                    setError(claimErrorMessage(requestError));
                }
            })
            .finally(() => {
                if (active) setLoadingOrders(false);
            });

        return () => {
            active = false;
        };
    }, [api]);

    useEffect(() => {
        if (!orderId) return;

        let active = true;

        loadAllClaimPages((page) =>
            api.listReceipts(orderId, { page, limit: 50 })
        )
            .then(({ records }) => {
                if (!active) return;

                setReceipts(
                    records.filter(
                        (receipt) =>
                            receipt.claimableAcceptedQuantity > 0 ||
                            receipt.claimableDamagedQuantity > 0
                    )
                );
            })
            .catch((requestError) => {
                if (active) {
                    setError(claimErrorMessage(requestError));
                }
            })
            .finally(() => {
                if (active) setLoadingReceipts(false);
            });

        return () => {
            active = false;
        };
    }, [api, orderId]);

    const selectedOrder = orders.find(
        (order) => order._id === orderId
    );

    const selectedReceipt = receipts.find(
        (receipt) => receipt._id === receiptId
    );

    const maximumQuantity = selectedReceipt
        ? origin === "ACCEPTED_STOCK"
            ? selectedReceipt.claimableAcceptedQuantity
            : selectedReceipt.claimableDamagedQuantity
        : 0;

    const numericQuantity = Number(quantity);

    const valid =
        Boolean(selectedOrder && selectedReceipt) &&
        /^[1-9]\d*$/.test(quantity) &&
        Number.isSafeInteger(numericQuantity) &&
        numericQuantity <= maximumQuantity &&
        defectDescription.trim().length > 0 &&
        defectDescription.trim().length <= 2000 &&
        evidenceNote.trim().length > 0 &&
        evidenceNote.trim().length <= 2000;

    const disabled = saving || locked;

    const handleOrderChange = (event) => {
        const nextOrderId = event.target.value;

        setOrderId(nextOrderId);
        setReceipts([]);
        setReceiptId("");
        setQuantity("1");
        setError("");
        setLoadingReceipts(Boolean(nextOrderId));
    };

    const handleReceiptChange = (event) => {
        const nextReceiptId = event.target.value;
        const receipt = receipts.find(
            (item) => item._id === nextReceiptId
        );

        setReceiptId(nextReceiptId);
        setOrigin(
            receipt?.claimableAcceptedQuantity > 0
                ? "ACCEPTED_STOCK"
                : "DAMAGED_ON_ARRIVAL"
        );
        setQuantity("1");
        setError("");
    };

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (!valid || disabled || submitting.current) return;

        submitting.current = true;
        setSaving(true);
        setError("");

        try {
            const result = await api.createClaim({
                receiptId,
                origin,
                quantity: numericQuantity,
                defectDescription: defectDescription.trim(),
                evidenceNote: evidenceNote.trim(),
                requestedResolution,
                operationKey,
            });

            onCreated(result);
        } catch (requestError) {
            setError(claimErrorMessage(requestError));

            if (claimOutcomeUncertain(requestError)) {
                setLocked(true);
            }
        } finally {
            submitting.current = false;
            setSaving(false);
        }
    };

    return (
        <Dialog
            open
            fullWidth
            maxWidth="sm"
            onClose={() => {
                if (!saving) onClose();
            }}
        >
            <form onSubmit={handleSubmit}>
                <DialogTitle>Create Supplier Claim</DialogTitle>

                <DialogContent dividers>
                    <Stack spacing={2}>
                        <Alert severity="info">
                            Record a demonstration claim linked to a purchase
                            receipt. Supplier responses are entered manually.
                        </Alert>

                        {error && (
                            <Alert severity="error">{error}</Alert>
                        )}

                        {locked && (
                            <Alert severity="warning">
                                Close this form and refresh the claims list
                                before trying again. Check whether the claim
                                was already recorded.
                            </Alert>
                        )}

                        {loadingOrders ? (
                            <Stack direction="row" spacing={2}>
                                <CircularProgress size={22} />
                                <Typography>
                                    Loading purchase orders...
                                </Typography>
                            </Stack>
                        ) : (
                            <TextField
                                select
                                required
                                fullWidth
                                label="Purchase order"
                                value={orderId}
                                disabled={disabled}
                                onChange={handleOrderChange}
                            >
                                {orders.map((order) => (
                                    <MenuItem
                                        key={order._id}
                                        value={order._id}
                                    >
                                        {order.part.name}
                                        {" — "}
                                        {order.selectedOffer.supplierName}
                                        {" — "}
                                        {order.orderNumber}
                                    </MenuItem>
                                ))}
                            </TextField>
                        )}

                        {!loadingOrders && orders.length === 0 && (
                            <Alert severity="warning">
                                No approved and sent purchase orders are
                                available. Record a purchase delivery first.
                            </Alert>
                        )}

                        {selectedOrder && (
                            <Typography variant="body2">
                                Supplier:{" "}
                                {selectedOrder.selectedOffer.supplierName}
                                <br />
                                Warranty:{" "}
                                {selectedOrder.selectedOffer.warrantyTerms}
                            </Typography>
                        )}

                        {loadingReceipts && (
                            <Typography>Loading receipts...</Typography>
                        )}

                        {orderId && !loadingReceipts && (
                            <TextField
                                select
                                required
                                fullWidth
                                label="Purchase receipt"
                                value={receiptId}
                                disabled={disabled}
                                onChange={handleReceiptChange}
                            >
                                {receipts.map((receipt) => (
                                    <MenuItem
                                        key={receipt._id}
                                        value={receipt._id}
                                    >
                                        {formatClaimDate(receipt.receivedAt)}
                                        {" — Accepted available: "}
                                        {receipt.claimableAcceptedQuantity}
                                        {"; damaged available: "}
                                        {receipt.claimableDamagedQuantity}
                                        {" — "}
                                        {receipt._id.slice(-6)}
                                    </MenuItem>
                                ))}
                            </TextField>
                        )}

                        {orderId &&
                            !loadingReceipts &&
                            receipts.length === 0 && (
                                <Alert severity="warning">
                                    No receipts with remaining claimable
                                    quantities were found for this order.
                                </Alert>
                            )}

                        {selectedReceipt && (
                            <>
                                <TextField
                                    select
                                    required
                                    label="Defective-part origin"
                                    value={origin}
                                    disabled={disabled}
                                    onChange={(event) => {
                                        setOrigin(event.target.value);
                                        setQuantity("1");
                                    }}
                                >
                                    <MenuItem
                                        value="ACCEPTED_STOCK"
                                        disabled={
                                            selectedReceipt
                                                .claimableAcceptedQuantity <= 0
                                        }
                                    >
                                        Found defective after acceptance
                                    </MenuItem>
                                    <MenuItem
                                        value="DAMAGED_ON_ARRIVAL"
                                        disabled={
                                            selectedReceipt
                                                .claimableDamagedQuantity <= 0
                                        }
                                    >
                                        Damaged on arrival
                                    </MenuItem>
                                </TextField>

                                <Alert
                                    severity={
                                        origin === "ACCEPTED_STOCK"
                                            ? "warning"
                                            : "info"
                                    }
                                >
                                    {origin === "ACCEPTED_STOCK"
                                        ? "Creating this claim removes the quantity from usable stock. Do not separately record damage for the same items."
                                        : "These items never entered usable stock. Creating this claim will not subtract stock again."}
                                </Alert>

                                <TextField
                                    required
                                    type="number"
                                    label="Claim quantity"
                                    value={quantity}
                                    disabled={disabled}
                                    onChange={(event) =>
                                        setQuantity(event.target.value)
                                    }
                                    slotProps={{
                                        htmlInput: {
                                            min: 1,
                                            max: maximumQuantity,
                                            step: 1,
                                        },
                                    }}
                                    helperText={
                                        `Enter 1 to ${maximumQuantity}. ` +
                                        "The server also checks available stock."
                                    }
                                />
                            </>
                        )}

                        <TextField
                            required
                            multiline
                            minRows={3}
                            label="Defect description"
                            value={defectDescription}
                            disabled={disabled}
                            onChange={(event) =>
                                setDefectDescription(event.target.value)
                            }
                            slotProps={{
                                htmlInput: { maxLength: 2000 },
                            }}
                        />

                        <TextField
                            required
                            multiline
                            minRows={3}
                            label="Supporting evidence notes"
                            helperText="Describe the inspection findings or evidence supporting this claim."
                            value={evidenceNote}
                            disabled={disabled}
                            onChange={(event) =>
                                setEvidenceNote(event.target.value)
                            }
                            slotProps={{
                                htmlInput: { maxLength: 2000 },
                            }}
                        />

                        <TextField
                            select
                            required
                            label="Requested resolution"
                            value={requestedResolution}
                            disabled={disabled}
                            onChange={(event) =>
                                setRequestedResolution(event.target.value)
                            }
                        >
                            <MenuItem value="REPLACEMENT">
                                Replacement
                            </MenuItem>
                            <MenuItem value="CREDIT">
                                Supplier credit
                            </MenuItem>
                        </TextField>
                    </Stack>
                </DialogContent>

                <DialogActions>
                    <Button disabled={saving} onClick={onClose}>
                        Close
                    </Button>
                    <Button
                        type="submit"
                        variant="contained"
                        sx={claimButtonStyle}
                        disabled={
                            !valid ||
                            disabled ||
                            loadingOrders ||
                            loadingReceipts
                        }
                    >
                        {saving ? "Saving..." : "Create Claim"}
                    </Button>
                </DialogActions>
            </form>
        </Dialog>
    );
}