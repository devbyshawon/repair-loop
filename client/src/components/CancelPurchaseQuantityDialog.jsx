import { useState } from "react";
import {
    Alert,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Stack,
    TextField,
    Typography,
} from "@mui/material";

import {
    purchaseButtonStyle,
    purchaseErrorMessage,
} from "../utils/purchaseOrderUtils";

export default function CancelPurchaseQuantityDialog({
    api,
    order,
    onClose,
    onCancelled,
}) {
    const [quantity, setQuantity] = useState("");
    const [reason, setReason] = useState("");
    const [operationKey] = useState(() => crypto.randomUUID());
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [needsCheck, setNeedsCheck] = useState(false);

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (saving || needsCheck) return;

        const cancelledQuantity = Number(quantity);
        const cleanReason = reason.trim();

        if (
            quantity.trim() === "" ||
            !Number.isSafeInteger(cancelledQuantity) ||
            cancelledQuantity <= 0 ||
            cancelledQuantity > order.outstandingQuantity
        ) {
            setError(
                `Enter a whole-number quantity between 1 and ${order.outstandingQuantity}.`
            );
            return;
        }

        if (!cleanReason || cleanReason.length > 1000) {
            setError(
                "Enter a cancellation reason of up to 1,000 characters."
            );
            return;
        }

        setSaving(true);
        setError("");

        let result;

        try {
            result = await api.cancelQuantity(order._id, {
                quantity: cancelledQuantity,
                reason: cleanReason,
                operationKey,
            });
        } catch (requestError) {
            const status = requestError.response?.status;

            if (!status || status >= 500 || status === 409) {
                setNeedsCheck(true);
                setError(
                    `${purchaseErrorMessage(requestError)} Close this dialog and refresh the order and cancellation history before another submission.`
                );
            } else {
                setError(purchaseErrorMessage(requestError));
            }

            setSaving(false);
            return;
        }

        setSaving(false);
        onCancelled(result);
    };

    const disabled = saving || needsCheck;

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
                <DialogTitle>Cancel Outstanding Quantity</DialogTitle>

                <DialogContent dividers>
                    <Stack spacing={2}>
                        {error && (
                            <Alert severity="error">{error}</Alert>
                        )}

                        <Typography
                            variant="body2"
                            sx={{ overflowWrap: "anywhere" }}
                        >
                            Order: {order.orderNumber}
                            <br />
                            Part: {order.part?.name || "Unavailable"}
                            <br />
                            Ordered: {order.orderedQuantity}
                            <br />
                            Accepted: {order.acceptedQuantity}
                            <br />
                            Already cancelled: {order.cancelledQuantity}
                            <br />
                            Outstanding: {order.outstandingQuantity}
                        </Typography>

                        <Alert severity="warning">
                            The cancelled quantity will no longer be
                            expected for this order. Existing inventory
                            and previously accepted deliveries remain
                            unchanged.
                        </Alert>

                        {order.emailStatus !== "SENT" && (
                            <Alert severity="info">
                                This order has not been confirmed as sent.
                                Cancelling any quantity prevents emailing
                                its original terms. Cancel the entire
                                outstanding quantity if you are abandoning
                                this order.
                            </Alert>
                        )}

                        <TextField
                            required
                            fullWidth
                            type="number"
                            label="Quantity to cancel"
                            value={quantity}
                            disabled={disabled}
                            onChange={(event) =>
                                setQuantity(event.target.value)
                            }
                            slotProps={{
                                htmlInput: {
                                    min: 1,
                                    max: order.outstandingQuantity,
                                    step: 1,
                                },
                            }}
                        />

                        <TextField
                            required
                            fullWidth
                            multiline
                            minRows={3}
                            label="Cancellation reason"
                            value={reason}
                            disabled={disabled}
                            onChange={(event) =>
                                setReason(event.target.value)
                            }
                            slotProps={{
                                htmlInput: { maxLength: 1000 },
                            }}
                        />
                    </Stack>
                </DialogContent>

                <DialogActions>
                    <Button disabled={saving} onClick={onClose}>
                        Close
                    </Button>

                    <Button
                        type="submit"
                        variant="contained"
                        sx={purchaseButtonStyle}
                        disabled={
                            disabled ||
                            !quantity.trim() ||
                            !reason.trim()
                        }
                    >
                        {saving ? "Cancelling..." : "Confirm Cancellation"}
                    </Button>
                </DialogActions>
            </form>
        </Dialog>
    );
}