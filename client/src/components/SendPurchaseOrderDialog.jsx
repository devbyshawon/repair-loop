import { useState } from "react";
import {
    Alert,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Stack,
    Typography,
} from "@mui/material";

import {
    formatPurchaseMoney,
    purchaseButtonStyle,
    purchaseErrorMessage,
} from "../utils/purchaseOrderUtils";

export default function SendPurchaseOrderDialog({
    api,
    order,
    onClose,
    onSent,
}) {
    const [operationKey] = useState(() => crypto.randomUUID());
    const [sending, setSending] = useState(false);
    const [attempted, setAttempted] = useState(false);
    const [error, setError] = useState("");

    const handleSend = async () => {
        if (sending || attempted) return;

        setSending(true);
        setAttempted(true);
        setError("");

        let result;

        try {
            result = await api.sendOrderEmail(order._id, {
                operationKey,
            });
        } catch (requestError) {
            const data = requestError.response?.data;

            if (data?.attempt?.status === "UNKNOWN") {
                setError(
                    "The sending result is uncertain. Check email activity before attempting another send."
                );
            } else if (data?.attempt?.status === "FAILED") {
                setError(
                    `${data.message || "Email sending failed."} Close this dialog and refresh the order before retrying.`
                );
            } else if (!requestError.response) {
                setError(
                    "The sending result could not be confirmed. Close this dialog and refresh the order. Check email activity before retrying."
                );
            } else {
                setError(purchaseErrorMessage(requestError));
            }

            setSending(false);
            return;
        }

        setSending(false);
        onSent(result);
    };

    return (
        <Dialog
            open
            fullWidth
            maxWidth="sm"
            onClose={() => {
                if (!sending) onClose();
            }}
        >
            <DialogTitle>Send Purchase Order</DialogTitle>

            <DialogContent dividers>
                <Stack spacing={2}>
                    {error && (
                        <Alert severity="error">{error}</Alert>
                    )}

                    <Alert severity="info">
                        This demonstration order will be emailed through
                        SendGrid to the test inbox configured on the server.
                        It will not be sent to a real supplier.
                    </Alert>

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

                    <Typography variant="body2">
                        Sending an email does not change inventory.
                        SendGrid acceptance confirms submission to the
                        provider; it does not guarantee inbox delivery.
                    </Typography>
                </Stack>
            </DialogContent>

            <DialogActions>
                <Button disabled={sending} onClick={onClose}>
                    Close
                </Button>

                <Button
                    variant="contained"
                    sx={purchaseButtonStyle}
                    disabled={sending || attempted}
                    onClick={handleSend}
                >
                    {sending ? "Sending..." : "Send Email"}
                </Button>
            </DialogActions>
        </Dialog>
    );
}