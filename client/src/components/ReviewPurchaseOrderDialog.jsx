import { useState } from "react";
import {
    Alert,
    Button,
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
    formatPurchaseMoney,
    purchaseButtonStyle,
    purchaseErrorMessage,
} from "../utils/purchaseOrderUtils";

export default function ReviewPurchaseOrderDialog({
    api,
    order,
    onClose,
    onReviewed,
}) {
    const [decision, setDecision] = useState("APPROVED");
    const [reason, setReason] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [uncertain, setUncertain] = useState(false);

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (saving || uncertain) return;

        const reviewReason = reason.trim();

        if (!reviewReason || reviewReason.length > 1000) {
            setError("Enter a review reason of up to 1,000 characters.");
            return;
        }

        setSaving(true);
        setError("");

        let result;

        try {
            result = await api.reviewOrder(order._id, {
                decision,
                reviewReason,
            });
        } catch (requestError) {
            const status = requestError.response?.status;

            if (!status || status >= 500 || status === 409) {
                setUncertain(true);
                setError(
                    "The order may have changed. Close this dialog and refresh the order list to check its current status."
                );
            } else {
                setError(purchaseErrorMessage(requestError));
            }

            setSaving(false);
            return;
        }

        setSaving(false);
        onReviewed(result);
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
                <DialogTitle>Review Purchase Order</DialogTitle>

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
                            Supplier: {order.selectedOffer.supplierName}
                            <br />
                            Quantity: {order.orderedQuantity}
                            <br />
                            Total: {formatPurchaseMoney(order.totalMinor)}
                        </Typography>

                        <Alert severity="info">
                            Approval allows the order to be emailed.
                            Stock changes only when accepted deliveries
                            are recorded.
                        </Alert>

                        <TextField
                            select
                            fullWidth
                            label="Decision"
                            value={decision}
                            disabled={saving || uncertain}
                            onChange={(event) =>
                                setDecision(event.target.value)
                            }
                        >
                            <MenuItem value="APPROVED">Approve</MenuItem>
                            <MenuItem value="REJECTED">Reject</MenuItem>
                        </TextField>

                        <TextField
                            required
                            fullWidth
                            multiline
                            minRows={3}
                            label="Review reason"
                            value={reason}
                            disabled={saving || uncertain}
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
                        disabled={saving || uncertain || !reason.trim()}
                    >
                        {saving ? "Saving..." : "Save Decision"}
                    </Button>
                </DialogActions>
            </form>
        </Dialog>
    );
}