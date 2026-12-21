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
    parseReplenishmentQuantity,
    replenishmentButtonStyle,
    replenishmentError,
    replenishmentOutcomeUncertain,
} from "../utils/replenishmentUtils";

export default function ReplenishmentActionDialog({
    api,
    planId,
    action,
    onClose,
    onCompleted,
}) {
    const isReview = action === "review";

    const [loading, setLoading] = useState(true);
    const [context, setContext] = useState(null);
    const [offers, setOffers] = useState([]);
    const [itemId, setItemId] = useState("");
    const [offerReference, setOfferReference] = useState("");
    const [quantityText, setQuantityText] = useState("1");
    const [decision, setDecision] = useState("APPROVED");
    const [reviewReason, setReviewReason] = useState("");
    const [saving, setSaving] = useState(false);
    const [locked, setLocked] = useState(false);
    const [error, setError] = useState("");
    const [operationKey] = useState(() => crypto.randomUUID());

    const inFlight = useRef(false);

    useEffect(() => {
        let active = true;

        Promise.all([
            api.getPlan(planId),
            api.getSession(),
            api.getPurchasing(planId),
        ])
            .then(async ([planResult, session, purchasing]) => {
                let loadedOffers = [];

                if (
                    !isReview &&
                    session.permissions?.canPreparePlans
                ) {
                    const result = await api.getOffers();
                    loadedOffers = result.data;
                }

                if (!active) return;

                setContext({
                    plan: planResult.data,
                    session,
                    purchasing,
                });
                setOffers(loadedOffers);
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
    }, [api, planId, isReview]);

    const plan = context?.plan;
    const permissions = context?.session?.permissions;
    const creatorId = plan?.createdBy?._id || plan?.createdBy;
    const currentUserId = context?.session?.user?.id;

    const canReview =
        permissions?.canReviewPlans &&
        plan?.status === "PENDING" &&
        String(creatorId) !== String(currentUserId);

    const canOrder =
        permissions?.canPreparePlans &&
        plan?.status === "APPROVED";

    const availableItems =
        context?.purchasing?.items?.filter(
            (item) => item.remainingQuantity > 0
        ) || [];

    const selectedItem = availableItems.find(
        (item) => item.itemId === itemId
    );

    const matchingOffers = offers.filter(
        (offer) =>
            String(offer.part?._id) ===
            String(selectedItem?.partId)
    );

    const selectedOffer = matchingOffers.find(
        (offer) => offer.reference === offerReference
    );

    const quantity = parseReplenishmentQuantity(quantityText);

    const totalMinor =
        selectedOffer && quantity !== null
            ? quantity * selectedOffer.unitCostMinor +
              selectedOffer.deliveryChargeMinor
            : null;

    const validOrder =
        canOrder &&
        selectedItem &&
        selectedOffer &&
        quantity !== null &&
        quantity > 0 &&
        quantity <= selectedItem.remainingQuantity &&
        quantity <= selectedOffer.offeredQuantity &&
        Number.isSafeInteger(totalMinor) &&
        totalMinor >= 0;

    const validReview = canReview && Boolean(reviewReason.trim());
    const disabled = loading || saving || locked;

    const submit = async () => {
        if (
            inFlight.current ||
            disabled ||
            !(isReview ? validReview : validOrder)
        ) {
            return;
        }

        inFlight.current = true;
        setSaving(true);
        setError("");

        try {
            if (isReview) {
                await api.reviewPlan(planId, {
                    decision,
                    reviewReason: reviewReason.trim(),
                });

                onCompleted(
                    decision === "APPROVED"
                        ? "Restocking plan approved."
                        : "Restocking plan rejected."
                );
            } else {
                const result = await api.createOrder(
                    planId,
                    itemId,
                    {
                        offerReference,
                        orderedQuantity: quantity,
                        operationKey,
                    }
                );

                onCompleted(
                    `Purchase order ${result.data.orderNumber} prepared. Continue its approval in Purchase Orders.`
                );
            }
        } catch (requestError) {
            setError(replenishmentError(requestError));

            if (replenishmentOutcomeUncertain(requestError)) {
                setLocked(true);
            }
        } finally {
            inFlight.current = false;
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
            <DialogTitle>
                {isReview
                    ? "Review Restocking Plan"
                    : "Prepare Purchase Order"}
            </DialogTitle>

            <DialogContent dividers>
                <Stack spacing={2}>
                    {loading && <CircularProgress size={24} />}

                    {error && <Alert severity="error">{error}</Alert>}

                    {locked && (
                        <Alert severity="warning">
                            Close this form and refresh the plan details.
                            Check the recorded decision or linked orders
                            before trying again.
                        </Alert>
                    )}

                    {plan && (
                        <>
                            <Typography sx={{ overflowWrap: "anywhere" }}>
                                {plan.planNumber}
                            </Typography>

                            <Typography>{plan.title}</Typography>

                            {isReview ? (
                                <>
                                    <Alert
                                        severity={
                                            canReview ? "info" : "warning"
                                        }
                                    >
                                        {canReview
                                            ? "Review the plan quantities before recording your decision. Approval does not place an order or change stock."
                                            : "You cannot review this plan. It must be pending and created by another user."}
                                    </Alert>

                                    <TextField
                                        select
                                        label="Decision"
                                        value={decision}
                                        disabled={disabled || !canReview}
                                        onChange={(event) =>
                                            setDecision(event.target.value)
                                        }
                                    >
                                        <MenuItem value="APPROVED">
                                            Approve
                                        </MenuItem>
                                        <MenuItem value="REJECTED">
                                            Reject
                                        </MenuItem>
                                    </TextField>

                                    <TextField
                                        label="Review reason"
                                        required
                                        multiline
                                        minRows={3}
                                        value={reviewReason}
                                        disabled={disabled || !canReview}
                                        onChange={(event) =>
                                            setReviewReason(
                                                event.target.value
                                            )
                                        }
                                        slotProps={{
                                            htmlInput: { maxLength: 1000 },
                                        }}
                                    />
                                </>
                            ) : (
                                <>
                                    <Alert
                                        severity={
                                            canOrder ? "info" : "warning"
                                        }
                                    >
                                        {canOrder
                                            ? "Prepare one order using a selected supplier offer. The order will still require F6 Manager approval. No email is sent here."
                                            : "Only an approved plan can be used to prepare orders by authorised staff."}
                                    </Alert>

                                    {canOrder &&
                                        availableItems.length === 0 && (
                                            <Alert severity="info">
                                                All planned quantities are
                                                already allocated to orders.
                                            </Alert>
                                        )}

                                    <TextField
                                        select
                                        label="Plan item"
                                        value={itemId}
                                        disabled={disabled || !canOrder}
                                        onChange={(event) => {
                                            setItemId(event.target.value);
                                            setOfferReference("");
                                            setQuantityText("1");
                                        }}
                                    >
                                        <MenuItem value="">
                                            Select a part
                                        </MenuItem>

                                        {availableItems.map((item) => (
                                            <MenuItem
                                                key={item.itemId}
                                                value={item.itemId}
                                            >
                                                {item.partName}
                                                {" — remaining: "}
                                                {item.remainingQuantity}
                                            </MenuItem>
                                        ))}
                                    </TextField>

                                    <TextField
                                        select
                                        label="Selected supplier offer"
                                        value={offerReference}
                                        disabled={
                                            disabled ||
                                            !canOrder ||
                                            !selectedItem
                                        }
                                        onChange={(event) =>
                                            setOfferReference(
                                                event.target.value
                                            )
                                        }
                                    >
                                        <MenuItem value="">
                                            Select an offer
                                        </MenuItem>

                                        {matchingOffers.map((offer) => (
                                            <MenuItem
                                                key={offer.reference}
                                                value={offer.reference}
                                            >
                                                {offer.supplierName}
                                                {" — "}
                                                {offer.reference}
                                            </MenuItem>
                                        ))}
                                    </TextField>

                                    {selectedItem &&
                                        matchingOffers.length === 0 && (
                                            <Alert severity="warning">
                                                No selected supplier offer
                                                is available for this part.
                                                Complete supplier comparison
                                                and selection first.
                                            </Alert>
                                        )}

                                    <TextField
                                        label="Order quantity"
                                        required
                                        value={quantityText}
                                        disabled={
                                            disabled ||
                                            !canOrder ||
                                            !selectedOffer
                                        }
                                        onChange={(event) =>
                                            setQuantityText(
                                                event.target.value
                                            )
                                        }
                                        slotProps={{
                                            htmlInput: {
                                                inputMode: "numeric",
                                            },
                                        }}
                                        helperText={
                                            selectedItem
                                                ? `Plan allowance: ${selectedItem.remainingQuantity}`
                                                : "Select a plan item."
                                        }
                                    />

                                    {selectedOffer && (
                                        <>
                                            <Typography variant="body2">
                                                Supplier warranty:{" "}
                                                {selectedOffer.warrantyTerms}
                                            </Typography>

                                            {Number.isSafeInteger(
                                                totalMinor
                                            ) && totalMinor >= 0 && (
                                                <Typography>
                                                    Order total:{" "}
                                                    {new Intl.NumberFormat(
                                                        "en-BD",
                                                        {
                                                            style: "currency",
                                                            currency: "BDT",
                                                        }
                                                    ).format(
                                                        totalMinor / 100
                                                    )}
                                                </Typography>
                                            )}

                                            <Typography variant="body2">
                                                Supplier requirement and
                                                offer limits are checked
                                                again when saving.
                                            </Typography>
                                        </>
                                    )}
                                </>
                            )}
                        </>
                    )}

                    {saving && <CircularProgress size={24} />}
                </Stack>
            </DialogContent>

            <DialogActions>
                <Button disabled={saving} onClick={onClose}>
                    Close
                </Button>

                <Button
                    variant="contained"
                    sx={replenishmentButtonStyle}
                    disabled={
                        disabled ||
                        !(isReview ? validReview : validOrder)
                    }
                    onClick={submit}
                >
                    {isReview ? "Save Decision" : "Prepare Order"}
                </Button>
            </DialogActions>
        </Dialog>
    );
}