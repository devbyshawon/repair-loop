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

    const maximumQuantity = selectedOffer
        ? selectedOffer.source === "F3"
            ? Math.min(
                  selectedOffer.offeredQuantity,
                  selectedOffer.requiredQuantity
              )
            : selectedOffer.offeredQuantity
        : 0;

    const orderedQuantity = Number(quantity);

    const validQuantity =
        Boolean(selectedOffer) &&
        quantity.trim() !== "" &&
        Number.isSafeInteger(maximumQuantity) &&
        maximumQuantity > 0 &&
        Number.isSafeInteger(orderedQuantity) &&
        orderedQuantity > 0 &&
        orderedQuantity <= maximumQuantity;

    const totalMinor =
        selectedOffer && validQuantity
            ? orderedQuantity * selectedOffer.unitCostMinor +
              selectedOffer.deliveryChargeMinor
            : null;

    const validTotal =
        Number.isSafeInteger(totalMinor) && totalMinor >= 0;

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

        if (!validQuantity || !validTotal) {
            setError(
                "Select an offer and enter a quantity within the allowed limit."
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
                                No usable selected supplier offers are
                                available. F3 selections must be linked
                                to an inventory part.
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
                                    onChange={(event) => {
                                        setOfferReference(event.target.value);
                                        setQuantity("1");
                                        setError("");
                                    }}
                                >
                                    {offers.map((offer) => (
                                        <MenuItem
                                            key={offer.reference}
                                            value={offer.reference}
                                        >
                                            {offer.part.name}
                                            {" - "}
                                            {offer.supplierName}
                                            {offer.source === "F3"
                                                ? " (F3 selection)"
                                                : " (Demo)"}
                                        </MenuItem>
                                    ))}
                                </TextField>

                                {selectedOffer && (
                                    <>
                                        <Alert
                                            severity={
                                                selectedOffer.source === "F3"
                                                    ? "info"
                                                    : "warning"
                                            }
                                        >
                                            {selectedOffer.source === "F3"
                                                ? "This offer was selected through F3. The purchase order still requires its own Manager approval."
                                                : "This is a development demonstration offer."}
                                        </Alert>

                                        <Typography variant="body2">
                                            {selectedOffer.specification}
                                        </Typography>

                                        <Typography variant="body2">
                                            Inventory part code:{" "}
                                            {selectedOffer.part.partCode}
                                            <br />
                                            Offer reference:{" "}
                                            {selectedOffer.reference}
                                            <br />
                                            Offered quantity:{" "}
                                            {selectedOffer.offeredQuantity}

                                            {selectedOffer.source === "F3" && (
                                                <>
                                                    <br />
                                                    Required quantity:{" "}
                                                    {selectedOffer.requiredQuantity}
                                                </>
                                            )}

                                            <br />
                                            Maximum for this order:{" "}
                                            {maximumQuantity}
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
                                            helperText={
                                                `Enter 1 to ${maximumQuantity}.`
                                            }
                                            slotProps={{
                                                htmlInput: {
                                                    min: 1,
                                                    max: maximumQuantity,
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
                    <Button disabled={saving} onClick={onClose}>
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
                            !validTotal
                        }
                    >
                        {saving ? "Creating..." : "Create Order"}
                    </Button>
                </DialogActions>
            </form>
        </Dialog>
    );
}