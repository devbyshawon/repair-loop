import { useEffect, useRef, useState } from "react";
import {
    Alert,
    Button,
    Checkbox,
    CircularProgress,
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
    claimButtonStyle,
    claimErrorMessage,
    claimOutcomeUncertain,
    formatClaimMoney,
} from "../utils/supplierClaimUtils";

const actionTitles = {
    submit: "Record Claim Submission",
    response: "Record Supplier Response",
    decision: "Review Supplier Claim",
    return: "Record Defective-Part Return",
    replacement: "Record Replacement Delivery",
    credit: "Record Supplier Credit",
    close: "Close Supplier Claim",
};

const settlementActions = ["return", "replacement", "credit"];

const moneyToMinor = (value) => {
    const text = value.trim();

    if (!/^\d+(\.\d{1,2})?$/.test(text)) {
        return null;
    }

    const [whole, fraction = ""] = text.split(".");
    const amount =
        Number(whole) * 100 + Number(fraction.padEnd(2, "0"));

    return Number.isSafeInteger(amount) ? amount : null;
};

export default function SupplierClaimActionDialog({
    api,
    claimId,
    action,
    onClose,
    onCompleted,
}) {
    const [claim, setClaim] = useState(null);
    const [permissions, setPermissions] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [locked, setLocked] = useState(false);
    const [error, setError] = useState("");

    const [note, setNote] = useState("");
    const [decision, setDecision] = useState("APPROVED");
    const [approvedResolution, setApprovedResolution] =
        useState("REPLACEMENT");
    const [returnRequired, setReturnRequired] = useState(false);
    const [quantity, setQuantity] = useState("1");
    const [externalReference, setExternalReference] = useState("");
    const [occurredAt, setOccurredAt] = useState("");
    const [creditAmount, setCreditAmount] = useState("");

    const [operationKey] = useState(() => crypto.randomUUID());
    const submitting = useRef(false);

    useEffect(() => {
        let active = true;

        Promise.all([api.getClaim(claimId), api.getSession()])
            .then(([claimResult, sessionResult]) => {
                if (!active) {
                    return;
                }

                setClaim(claimResult.data);
                setPermissions(sessionResult.permissions);
                setApprovedResolution(
                    claimResult.data.requestedResolution
                );
            })
            .catch((requestError) => {
                if (active) {
                    setError(claimErrorMessage(requestError));
                }
            })
            .finally(() => {
                if (active) {
                    setLoading(false);
                }
            });

        return () => {
            active = false;
        };
    }, [api, claimId]);

    const isSettlement = settlementActions.includes(action);
    const resolvedQuantity =
        (claim?.replacementQuantity || 0) +
        (claim?.creditedQuantity || 0);

    const remainingQuantity = claim
        ? Math.max(0, claim.quantity - resolvedQuantity)
        : 0;

    const returnAllowance = claim
        ? Math.max(
              0,
              claim.quantity - (claim.returnedQuantity || 0)
          )
        : 0;

    const settlementAllowance = claim?.returnRequired
        ? Math.max(
              0,
              (claim.returnedQuantity || 0) - resolvedQuantity
          )
        : remainingQuantity;

    const maximumQuantity =
        action === "return"
            ? returnAllowance
            : Math.min(remainingQuantity, settlementAllowance);

    const numericQuantity = Number(quantity);
    const validQuantity =
        /^[1-9]\d*$/.test(quantity) &&
        Number.isSafeInteger(numericQuantity) &&
        numericQuantity <= maximumQuantity;

    const occurredDate = occurredAt ? new Date(occurredAt) : null;
    const occurredTime = occurredDate?.getTime();
    const decisionTime = claim?.decidedAt
        ? new Date(claim.decidedAt).getTime()
        : null;

        const validDate =
        Number.isFinite(occurredTime) &&
        Number.isFinite(decisionTime) &&
        occurredTime >= decisionTime;

    const amountMinor = moneyToMinor(creditAmount);
    const maximumCredit =
        numericQuantity * (claim?.unitCostMinor || 0);

    const validCredit =
        amountMinor !== null &&
        Number.isSafeInteger(maximumCredit) &&
        amountMinor <= maximumCredit;

    const validNote =
        note.trim().length > 0 && note.trim().length <= 2000;

    const canManage = permissions?.canManageClaims === true;
    const canReview = permissions?.canReviewClaims === true;

    let permitted = false;

    if (claim) {
        if (action === "submit") {
            permitted = canManage && claim.status === "OPEN";
        } else if (action === "response") {
            permitted =
                canManage && claim.status === "SUBMITTED";
        } else if (action === "decision") {
            permitted =
                canReview &&
                claim.status === "SUBMITTED" &&
                Boolean(claim.supplierResponse?.trim());
        } else if (action === "return") {
            permitted =
                canManage &&
                claim.status === "APPROVED" &&
                returnAllowance > 0;
        } else if (action === "replacement") {
            permitted =
                canManage &&
                claim.status === "APPROVED" &&
                claim.approvedResolution === "REPLACEMENT" &&
                maximumQuantity > 0;
        } else if (action === "credit") {
            permitted =
                canReview &&
                claim.status === "APPROVED" &&
                claim.approvedResolution === "CREDIT" &&
                maximumQuantity > 0;
        } else if (action === "close") {
            const fullySettled =
                (claim.approvedResolution === "REPLACEMENT" &&
                    claim.replacementQuantity === claim.quantity &&
                    (claim.creditedQuantity || 0) === 0) ||
                (claim.approvedResolution === "CREDIT" &&
                    claim.creditedQuantity === claim.quantity &&
                    (claim.replacementQuantity || 0) === 0);

            const returnsComplete =
                !claim.returnRequired ||
                claim.returnedQuantity === claim.quantity;

            permitted =
                canReview &&
                (claim.status === "REJECTED" ||
                    (claim.status === "APPROVED" &&
                        fullySettled &&
                        returnsComplete));
        }
    }

    const validSettlement =
        !isSettlement ||
        (validQuantity &&
            validDate &&
            externalReference.trim().length > 0 &&
            externalReference.trim().length <= 100 &&
            (action !== "credit" || validCredit));

    const valid = permitted && validNote && validSettlement;
    const disabled = saving || locked;

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (!valid || disabled || submitting.current) {
            return;
        }

        if (isSettlement && occurredTime > Date.now()) {
            setError("The settlement date cannot be in the future.");
            return;
        }
        submitting.current = true;
        setSaving(true);
        setError("");

        const body = {
            note: note.trim(),
            operationKey,
        };

        if (action === "decision") {
            body.decision = decision;

            if (decision === "APPROVED") {
                body.approvedResolution = approvedResolution;
                body.returnRequired = returnRequired;
            }
        }

        if (isSettlement) {
            body.quantity = numericQuantity;
            body.externalReference = externalReference.trim();
            body.occurredAt = occurredDate.toISOString();

            if (action === "credit") {
                body.amountMinor = amountMinor;
            }
        }

        try {
            const methods = {
                submit: api.submitClaim,
                response: api.recordResponse,
                decision: api.decideClaim,
                return: api.recordReturn,
                replacement: api.recordReplacement,
                credit: api.recordCredit,
                close: api.closeClaim,
            };

            const result = await methods[action](claimId, body);
            onCompleted(result);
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
                if (!saving) {
                    onClose();
                }
            }}
        >
            <form onSubmit={handleSubmit}>
                <DialogTitle>
                    {actionTitles[action] || "Supplier Claim Action"}
                </DialogTitle>

                <DialogContent dividers>
                    <Stack spacing={2}>
                        {error && (
                            <Alert severity="error">{error}</Alert>
                        )}

                        {locked && (
                            <Alert severity="warning">
                                Close this dialog and refresh the claim
                                and its history before trying again.
                            </Alert>
                        )}

                        {loading ? (
                            <CircularProgress size={28} />
                        ) : (
                            <>
                                {claim && (
                                    <Typography variant="body2">
                                        {claim.claimNumber}
                                        <br />
                                        Supplier: {claim.supplierName}
                                    </Typography>
                                )}

                                {!permitted && (
                                    <Alert severity="warning">
                                        This action is unavailable for
                                        your role or the current claim
                                        state. Required settlements and
                                        returns must be completed before
                                        an approved claim can close.
                                    </Alert>
                                )}

                                {action === "submit" && (
                                    <Alert severity="info">
                                        This records a demonstration
                                        submission. No supplier email
                                        or external request is sent.
                                    </Alert>
                                )}

                                {action === "response" && (
                                    <Alert severity="info">
                                        Enter the sample supplier
                                        response. Earlier responses
                                        remain in the claim history.
                                    </Alert>
                                )}

                                {action === "decision" && (
                                    <>
                                        {claim?.supplierResponse && (
                                            <Typography
                                                variant="body2"
                                                sx={{
                                                    whiteSpace:
                                                        "pre-wrap",
                                                }}
                                            >
                                                Latest supplier response:
                                                {"\n"}
                                                {claim.supplierResponse}
                                            </Typography>
                                        )}

                                        <TextField
                                            select
                                            label="Decision"
                                            value={decision}
                                            disabled={disabled}
                                            onChange={(event) =>
                                                setDecision(
                                                    event.target.value
                                                )
                                            }
                                        >
                                            <MenuItem value="APPROVED">
                                                Approve
                                            </MenuItem>
                                            <MenuItem value="REJECTED">
                                                Reject
                                            </MenuItem>
                                        </TextField>

                                        {decision === "APPROVED" && (
                                            <>
                                                <TextField
                                                    select
                                                    label="Approved resolution"
                                                    value={
                                                        approvedResolution
                                                    }
                                                    disabled={disabled}
                                                    onChange={(event) =>
                                                        setApprovedResolution(
                                                            event.target
                                                                .value
                                                        )
                                                    }
                                                >
                                                    <MenuItem value="REPLACEMENT">
                                                        Replacement
                                                    </MenuItem>
                                                    <MenuItem value="CREDIT">
                                                        Supplier credit
                                                    </MenuItem>
                                                </TextField>

                                                <FormControlLabel
                                                    control={
                                                        <Checkbox
                                                            checked={
                                                                returnRequired
                                                            }
                                                            disabled={
                                                                disabled
                                                            }
                                                            onChange={(
                                                                event
                                                            ) =>
                                                                setReturnRequired(
                                                                    event
                                                                        .target
                                                                        .checked
                                                                )
                                                            }
                                                        />
                                                    }
                                                    label="Defective items must be returned before settlement"
                                                />
                                            </>
                                        )}
                                    </>
                                )}

                                {action === "return" && (
                                    <Alert severity="info">
                                        Recording the physical return
                                        does not subtract usable stock
                                        again.
                                    </Alert>
                                )}

                                {action === "replacement" && (
                                    <Alert severity="warning">
                                        Saving adds the replacement
                                        quantity to usable stock.
                                        {claim?.origin ===
                                        "DAMAGED_ON_ARRIVAL"
                                            ? " It also fulfils that quantity on the purchase order."
                                            : " It does not increase the purchase order's accepted quantity again."}
                                    </Alert>
                                )}

                                {action === "credit" && (
                                    <Alert severity="info">
                                        This records a supplier credit.
                                        It does not process a payment.
                                        {claim?.origin ===
                                            "DAMAGED_ON_ARRIVAL" &&
                                            " It also cancels the corresponding outstanding purchase quantity."}
                                    </Alert>
                                )}

                                {action === "close" && (
                                    <Alert severity="info">
                                        Closing records the final
                                        outcome and prevents further
                                        claim actions.
                                    </Alert>
                                )}

                                {isSettlement && (
                                    <>
                                        <TextField
                                            required
                                            type="number"
                                            label="Quantity"
                                            value={quantity}
                                            disabled={disabled}
                                            onChange={(event) =>
                                                setQuantity(
                                                    event.target.value
                                                )
                                            }
                                            slotProps={{
                                                htmlInput: {
                                                    min: 1,
                                                    max: maximumQuantity,
                                                    step: 1,
                                                },
                                            }}
                                            helperText={`Available for this action: ${maximumQuantity}.`}
                                        />

                                        <TextField
                                            required
                                            label="Return, delivery or credit reference"
                                            value={externalReference}
                                            disabled={disabled}
                                            onChange={(event) =>
                                                setExternalReference(
                                                    event.target.value
                                                )
                                            }
                                            slotProps={{
                                                htmlInput: {
                                                    maxLength: 100,
                                                },
                                            }}
                                        />

                                        <TextField
                                            required
                                            type="datetime-local"
                                            label="Occurred at"
                                            value={occurredAt}
                                            disabled={disabled}
                                            onChange={(event) =>
                                                setOccurredAt(
                                                    event.target.value
                                                )
                                            }
                                            slotProps={{
                                                inputLabel: {
                                                    shrink: true,
                                                },
                                            }}
                                            helperText="Use your computer's local time. The date must be after approval and cannot be in the future."
                                        />

                                        {action === "credit" && (
                                            <TextField
                                                required
                                                label="Total credit amount (BDT)"
                                                value={creditAmount}
                                                disabled={disabled}
                                                onChange={(event) =>
                                                    setCreditAmount(
                                                        event.target
                                                            .value
                                                    )
                                                }
                                                slotProps={{
                                                    htmlInput: {
                                                        inputMode:
                                                            "decimal",
                                                    },
                                                }}
                                                helperText={`Maximum for this quantity: ${formatClaimMoney(
                                                    Number.isSafeInteger(
                                                        maximumCredit
                                                    )
                                                        ? maximumCredit
                                                        : 0
                                                )}. Enter up to two decimal places.`}
                                            />
                                        )}
                                    </>
                                )}

                                <TextField
                                    required
                                    multiline
                                    minRows={3}
                                    label={
                                        action === "response"
                                            ? "Supplier response"
                                            : "Notes / reason"
                                    }
                                    value={note}
                                    disabled={disabled}
                                    onChange={(event) =>
                                        setNote(event.target.value)
                                    }
                                    slotProps={{
                                        htmlInput: {
                                            maxLength: 2000,
                                        },
                                    }}
                                />
                            </>
                        )}
                    </Stack>
                </DialogContent>

                <DialogActions>
                    <Button onClick={onClose} disabled={saving}>
                        Close
                    </Button>

                    <Button
                        type="submit"
                        variant="contained"
                        sx={claimButtonStyle}
                        disabled={
                            loading || disabled || !valid
                        }
                    >
                        {saving ? "Saving..." : "Save"}
                    </Button>
                </DialogActions>
            </form>
        </Dialog>
    );
}