import { useEffect, useState } from "react";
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
    formatPurchaseDate,
    formatPurchaseMoney,
    purchaseButtonStyle,
    purchaseErrorMessage,
} from "../utils/purchaseOrderUtils";

export default function CreatePurchaseOrderDialog({
    api,
    onClose,
    onCreated,
}) {
    const [offers, setOffers] = useState([]);
    const [offerReference, setOfferReference] = useState("");
    const [quantity, setQuantity] = useState("1");
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [uncertain, setUncertain] = useState(false);

    const selectedOffer = offers.find(
        (offer) => offer.reference === offerReference
    );

    const orderedQuantity = Number(quantity);
    const validQuantity =
        quantity.trim() !== "" &&
        Number.isSafeInteger(orderedQuantity) &&
        orderedQuantity > 0 &&
        selectedOffer &&
        orderedQuantity <= selectedOffer.offeredQuantity;

    const totalMinor =
        selectedOffer && validQuantity
            ? orderedQuantity * selectedOffer.unitCostMinor +
              selectedOffer.deliveryChargeMinor
            : null;

    useEffect(() => {
        let active = true;

        api.getSelectedOffers()
            .then((data) => {
                if (!active) return;
                setOffers(data.offers || []);
            })
            .catch((requestError) => {
                if (!active) return;
                setError(purchaseErrorMessage(requestError));
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [api]);

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (saving || uncertain) return;

        if (!validQuantity || !Number.isSafeInteger(totalMinor)) {
            setError(
                "Select an offer and enter a valid quantity within its offered quantity."
            );
            return;
        }

        setSaving(true);
        setError("");

        let result;

        try {
            result = await api.createOrder({
                offerReference,
                orderedQuantity,
            });
        } catch (requestError) {
            const status = requestError.response?.status;

            if (!status || status >= 500) {
                setUncertain(true);
                setError(
                    "The creation result could not be confirmed. Close this dialog and refresh the order list before creating another order."
                );
            } else {
                setError(purchaseErrorMessage(requestError));
            }

            setSaving(false);
            return;
        }

        setSaving(false);
        onCreated(result);
    };

    const inputsDisabled = saving || uncertain;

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
                <DialogTitle>Create Purchase Order</DialogTitle>

                <DialogContent dividers>
                    <Stack spacing={2}>
                        <Alert severity="info">
                            Manager approval is required before this order
                            can be emailed. Creating an order does not
                            increase stock.
                        </Alert>

                        {error && (
                            <Alert severity="error">{error}</Alert>
                        )}

                        {loading ? (
                            <CircularProgress size={28} />
                        ) : offers.length === 0 ? (
                            <Alert severity="warning">
                                No selected supplier offers are available.
                            </Alert>
                        ) : (
                            <>
                                <TextField
                                    select
                                    fullWidth
                                    required
                                    label="Selected supplier offer"
                                    value={offerReference}
                                    disabled={inputsDisabled}
                                    onChange={(event) =>
                                        setOfferReference(event.target.value)
                                    }
                                >
                                    {offers.map((offer) => (
                                        <MenuItem
                                            key={offer.reference}
                                            value={offer.reference}
                                        >
                                            {offer.part.name}
                                            {" — "}
                                            {offer.supplierName}
                                        </MenuItem>
                                    ))}
                                </TextField>

                                {selectedOffer && (
                                    <>
                                        {selectedOffer.source === "DEMO" && (
                                            <Alert severity="warning">
                                                This is a development demo
                                                offer. Shared supplier-offer
                                                integration is pending.
                                            </Alert>
                                        )}

                                        <Typography variant="body2">
                                            {selectedOffer.specification}
                                        </Typography>

                                        <Typography variant="body2">
                                            Offered quantity:{" "}
                                            {selectedOffer.offeredQuantity}
                                            <br />
                                            Unit price:{" "}
                                            {formatPurchaseMoney(
                                                selectedOffer.unitCostMinor
                                            )}
                                            <br />
                                            Delivery charge:{" "}
                                            {formatPurchaseMoney(
                                                selectedOffer.deliveryChargeMinor
                                            )}
                                            <br />
                                            Expected delivery:{" "}
                                            {formatPurchaseDate(
                                                selectedOffer.expectedDeliveryDate
                                            )}
                                            <br />
                                            Warranty:{" "}
                                            {selectedOffer.warrantyTerms}
                                        </Typography>

                                        <TextField
                                            fullWidth
                                            required
                                            label="Order quantity"
                                            type="number"
                                            value={quantity}
                                            disabled={inputsDisabled}
                                            onChange={(event) =>
                                                setQuantity(event.target.value)
                                            }
                                            slotProps={{
                                                htmlInput: {
                                                    min: 1,
                                                    max: selectedOffer.offeredQuantity,
                                                    step: 1,
                                                },
                                            }}
                                        />

                                        <Typography fontWeight={600}>
                                            Total including delivery:{" "}
                                            {formatPurchaseMoney(totalMinor)}
                                        </Typography>
                                    </>
                                )}
                            </>
                        )}
                    </Stack>
                </DialogContent>

                <DialogActions>
                    <Button
                        disabled={saving}
                        onClick={onClose}
                    >
                        Close
                    </Button>

                    <Button
                        type="submit"
                        variant="contained"
                        sx={purchaseButtonStyle}
                        disabled={
                            loading ||
                            inputsDisabled ||
                            !validQuantity ||
                            !Number.isSafeInteger(totalMinor)
                        }
                    >
                        {saving ? "Creating..." : "Create Order"}
                    </Button>
                </DialogActions>
            </form>
        </Dialog>
    );
}