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

const quantityFields = [
    ["acceptedQuantity", "Accepted quantity"],
    ["damagedQuantity", "Damaged quantity"],
    ["incorrectQuantity", "Incorrect-item quantity"],
    ["shortageQuantity", "Missing quantity"],
];

const initialDateTime = () => {
    const now = new Date();

    return new Date(
        now.getTime() - now.getTimezoneOffset() * 60000
    )
        .toISOString()
        .slice(0, 16);
};

export default function RecordPurchaseDeliveryDialog({
    api,
    order,
    onClose,
    onRecorded,
}) {
    const [quantities, setQuantities] = useState({
        acceptedQuantity: "0",
        damagedQuantity: "0",
        incorrectQuantity: "0",
        shortageQuantity: "0",
    });

    const [receivedAt, setReceivedAt] = useState(initialDateTime);
    const [reason, setReason] = useState("");
    const [operationKey] = useState(() => crypto.randomUUID());
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [needsCheck, setNeedsCheck] = useState(false);

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (saving || needsCheck) return;

        const values = {};

        for (const [field] of quantityFields) {
            const value = Number(quantities[field]);

            if (
                quantities[field].trim() === "" ||
                !Number.isSafeInteger(value) ||
                value < 0
            ) {
                setError(
                    "Every quantity must be a whole number of zero or more."
                );
                return;
            }

            values[field] = value;
        }

        const reportedTotal = Object.values(values).reduce(
            (sum, value) => sum + value,
            0
        );

        if (
            !Number.isSafeInteger(reportedTotal) ||
            reportedTotal <= 0 ||
            reportedTotal > order.outstandingQuantity
        ) {
            setError(
                `The combined quantity must be between 1 and ${order.outstandingQuantity}.`
            );
            return;
        }

        const cleanReason = reason.trim();

        if (!cleanReason || cleanReason.length > 1000) {
            setError("Enter delivery notes of up to 1,000 characters.");
            return;
        }

        const deliveryDate = new Date(receivedAt);

        if (
            !receivedAt ||
            Number.isNaN(deliveryDate.getTime()) ||
            deliveryDate.getTime() > Date.now() ||
            deliveryDate.getTime() < new Date(order.createdAt).getTime()
        ) {
            setError(
                "Choose a delivery time after order creation and no later than now."
            );
            return;
        }

        setSaving(true);
        setError("");

        let result;

        try {
            result = await api.recordDelivery(order._id, {
                ...values,
                reason: cleanReason,
                receivedAt: deliveryDate.toISOString(),
                operationKey,
            });
        } catch (requestError) {
            const status = requestError.response?.status;

            if (!status || status >= 500 || status === 409) {
                setNeedsCheck(true);
                setError(
                    `${purchaseErrorMessage(requestError)} Close this dialog and refresh the order and delivery history before another submission.`
                );
            } else {
                setError(purchaseErrorMessage(requestError));
            }

            setSaving(false);
            return;
        }

        setSaving(false);
        onRecorded(result);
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
                <DialogTitle>Record Purchase Delivery</DialogTitle>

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
                            Outstanding quantity: {order.outstandingQuantity}
                        </Typography>

                        <Alert severity="info">
                            Only accepted quantity increases inventory.
                            Damaged, incorrect, and missing quantities
                            remain outstanding until replacements are
                            accepted or a Manager cancels them.
                        </Alert>

                        <Typography variant="body2">
                            Record each unit in one category for this
                            delivery. For a partial delivery, report only
                            the quantities being checked now.
                        </Typography>

                        {quantityFields.map(([field, label]) => (
                            <TextField
                                key={field}
                                required
                                fullWidth
                                type="number"
                                label={label}
                                value={quantities[field]}
                                disabled={disabled}
                                onChange={(event) =>
                                    setQuantities((current) => ({
                                        ...current,
                                        [field]: event.target.value,
                                    }))
                                }
                                slotProps={{
                                    htmlInput: {
                                        min: 0,
                                        max: order.outstandingQuantity,
                                        step: 1,
                                    },
                                }}
                            />
                        ))}

                        <TextField
                            required
                            fullWidth
                            type="datetime-local"
                            label="Delivery time (your local time)"
                            value={receivedAt}
                            disabled={disabled}
                            onChange={(event) =>
                                setReceivedAt(event.target.value)
                            }
                            slotProps={{
                                inputLabel: { shrink: true },
                            }}
                        />

                        <TextField
                            required
                            fullWidth
                            multiline
                            minRows={3}
                            label="Delivery notes"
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
                        disabled={disabled || !reason.trim()}
                    >
                        {saving ? "Recording..." : "Record Delivery"}
                    </Button>
                </DialogActions>
            </form>
        </Dialog>
    );
}