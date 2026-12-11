import { useState } from "react";
import {
    Alert,
    Button,
    Checkbox,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControlLabel,
    MenuItem,
    Stack,
    TextField,
    Typography,
} from "@mui/material";

import {
    formatPurchaseDate,
    purchaseButtonStyle,
    purchaseErrorMessage,
    purchaseStatusLabel,
} from "../utils/purchaseOrderUtils";

export default function ResolvePurchaseEmailDialog({
    api,
    order,
    attempt,
    onClose,
    onResolved,
}) {
    const [outcome, setOutcome] = useState("");
    const [note, setNote] = useState("");
    const [checkedEvidence, setCheckedEvidence] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [needsCheck, setNeedsCheck] = useState(false);

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (saving || needsCheck) return;

        if (
            !["SENT", "FAILED"].includes(outcome) ||
            !checkedEvidence
        ) {
            setError(
                "Choose a verified outcome and confirm that you checked the evidence."
            );
            return;
        }

        const resolutionNote = note.trim();

        if (!resolutionNote || resolutionNote.length > 1000) {
            setError(
                "Describe the evidence checked in up to 1,000 characters."
            );
            return;
        }

        setSaving(true);
        setError("");

        let result;

        try {
            result = await api.resolveOrderEmail(
                order._id,
                attempt._id,
                {
                    outcome,
                    resolutionNote,
                }
            );
        } catch (requestError) {
            const status = requestError.response?.status;

            if (!status || status >= 500 || status === 409) {
                setNeedsCheck(true);
                setError(
                    `${purchaseErrorMessage(requestError)} Close this dialog and refresh the order and email history before continuing.`
                );
            } else {
                setError(purchaseErrorMessage(requestError));
            }

            setSaving(false);
            return;
        }

        setSaving(false);
        onResolved(result);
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
                <DialogTitle>Resolve Uncertain Email</DialogTitle>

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
                            Attempt ID: {attempt._id}
                            <br />
                            Started:{" "}
                            {formatPurchaseDate(attempt.createdAt)}
                            <br />
                            Original status:{" "}
                            {purchaseStatusLabel(attempt.status)}
                            <br />
                            Recipient: {attempt.recipient}
                            <br />
                            Provider message ID:{" "}
                            {attempt.providerMessageId || "Unavailable"}
                        </Typography>

                        <Alert severity="warning">
                            Check SendGrid activity, the matching received
                            message, or provider support evidence before
                            resolving this attempt. An empty inbox alone
                            does not prove that SendGrid rejected it.
                        </Alert>

                        {attempt.status === "SENDING" && (
                            <Alert severity="info">
                                An interrupted sending attempt can be
                                resolved only after at least five minutes.
                            </Alert>
                        )}

                        <TextField
                            required
                            select
                            fullWidth
                            label="Verified outcome"
                            value={outcome}
                            disabled={disabled}
                            onChange={(event) =>
                                setOutcome(event.target.value)
                            }
                        >
                            <MenuItem value="SENT">
                                Confirmed accepted by SendGrid
                            </MenuItem>
                            <MenuItem value="FAILED">
                                Confirmed not accepted; retry allowed
                            </MenuItem>
                        </TextField>

                        <TextField
                            required
                            fullWidth
                            multiline
                            minRows={3}
                            label="Evidence and resolution notes"
                            value={note}
                            disabled={disabled}
                            onChange={(event) =>
                                setNote(event.target.value)
                            }
                            slotProps={{
                                htmlInput: { maxLength: 1000 },
                            }}
                        />

                        <FormControlLabel
                            control={
                                <Checkbox
                                    checked={checkedEvidence}
                                    disabled={disabled}
                                    onChange={(event) =>
                                        setCheckedEvidence(
                                            event.target.checked
                                        )
                                    }
                                />
                            }
                            label="I checked evidence matching this order and email attempt."
                        />

                        <Typography variant="body2">
                            Saving records your name and explanation.
                            It does not send another email or change stock.
                        </Typography>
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
                            !outcome ||
                            !note.trim() ||
                            !checkedEvidence
                        }
                    >
                        {saving ? "Saving..." : "Save Resolution"}
                    </Button>
                </DialogActions>
            </form>
        </Dialog>
    );
}