import { useState } from "react";
import {
    Alert,
    Box,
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

export default function RequestAdjustmentDialog({
    part,
    api,
    onClose,
    onRequested,
}) {
    const [direction, setDirection] = useState("IN");
    const [quantity, setQuantity] = useState("");
    const [reason, setReason] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [needsCheck, setNeedsCheck] = useState(false);

    const closeDialog = () => {
        if (!saving) onClose();
    };

    const submitRequest = async (event) => {
        event.preventDefault();

        if (saving || needsCheck) return;

        setError("");

        const numericQuantity = Number(quantity);
        const trimmedReason = reason.trim();

        if (
            !Number.isSafeInteger(numericQuantity) ||
            numericQuantity <= 0
        ) {
            setError("Enter a positive whole number for quantity.");
            return;
        }

        if (!trimmedReason || trimmedReason.length > 1000) {
            setError("Enter a reason between 1 and 1000 characters.");
            return;
        }

        setSaving(true);

        try {
            await api.requestAdjustment(part._id, {
                direction,
                quantity: numericQuantity,
                reason: trimmedReason,
            });
        } catch (requestError) {
            const status = requestError.response?.status;

            if (!status || status >= 500) {
                setNeedsCheck(true);
                setError(
                    "Could not confirm whether the request was saved. " +
                    "Close this form and check the adjustment list " +
                    "before submitting another request."
                );
            } else {
                setError(
                    requestError.response?.data?.message ||
                    "Could not request the stock adjustment."
                );
            }

            setSaving(false);
            return;
        }

        setSaving(false);
        onRequested();
    };

    return (
        <Dialog
            open
            onClose={closeDialog}
            fullWidth
            maxWidth="sm"
            disableEscapeKeyDown={saving}
            aria-labelledby="request-adjustment-title"
        >
            <Box component="form" onSubmit={submitRequest}>
                <DialogTitle
                    id="request-adjustment-title"
                    sx={{ color: "#45142A" }}
                >
                    Request Stock Adjustment
                </DialogTitle>

                <DialogContent dividers>
                    <Stack spacing={2}>
                        <Box>
                            <Typography fontWeight={700}>
                                {part.name}
                            </Typography>

                            <Typography
                                variant="body2"
                                color="text.secondary"
                            >
                                {part.partCode}
                            </Typography>
                        </Box>

                        <Alert severity="info">
                            Available when opened: {part.availableQuantity}.
                            This request will remain pending until a manager
                            reviews it. Submitting it does not change stock.
                        </Alert>

                        {error && (
                            <Alert severity="error">
                                {error}
                            </Alert>
                        )}

                        <TextField
                            select
                            required
                            fullWidth
                            label="Adjustment direction"
                            value={direction}
                            disabled={saving || needsCheck}
                            onChange={(event) =>
                                setDirection(event.target.value)
                            }
                        >
                            <MenuItem value="IN">
                                Increase stock
                            </MenuItem>

                            <MenuItem value="OUT">
                                Decrease stock
                            </MenuItem>
                        </TextField>

                        <TextField
                            required
                            fullWidth
                            type="number"
                            label="Adjustment quantity"
                            value={quantity}
                            disabled={saving || needsCheck}
                            onChange={(event) =>
                                setQuantity(event.target.value)
                            }
                            helperText="Enter the amount to add or subtract."
                            slotProps={{
                                htmlInput: {
                                    min: 1,
                                    step: 1,
                                },
                            }}
                        />

                        <TextField
                            required
                            fullWidth
                            multiline
                            minRows={3}
                            label="Reason for adjustment"
                            value={reason}
                            disabled={saving || needsCheck}
                            onChange={(event) =>
                                setReason(event.target.value)
                            }
                            helperText="Explain why the recorded stock needs correction."
                            slotProps={{
                                htmlInput: {
                                    maxLength: 1000,
                                },
                            }}
                        />
                    </Stack>
                </DialogContent>

                <DialogActions sx={{ p: 2 }}>
                    <Button
                        onClick={closeDialog}
                        disabled={saving}
                    >
                        {needsCheck ? "Close" : "Cancel"}
                    </Button>

                    <Button
                        type="submit"
                        variant="contained"
                        disabled={saving || needsCheck}
                        sx={{
                            backgroundColor: "#45142A",
                            "&:hover": {
                                backgroundColor: "#62203D",
                            },
                        }}
                    >
                        {saving ? "Submitting..." : "Submit Request"}
                    </Button>
                </DialogActions>
            </Box>
        </Dialog>
    );
}