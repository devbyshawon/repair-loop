import { useEffect, useState } from "react";
import {
    Alert,
    Box,
    Button,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Divider,
    MenuItem,
    Pagination,
    Paper,
    Stack,
    TextField,
    Typography,
} from "@mui/material";

import SupplierClaimActionDialog from "./SupplierClaimActionDialog";

import {
    claimErrorMessage,
    claimLabel,
    formatClaimDate,
    formatClaimMoney,
} from "../utils/supplierClaimUtils";

const actionLabels = {
    submit: "Record Submission",
    response: "Supplier Response",
    decision: "Review Claim",
    return: "Record Return",
    replacement: "Record Replacement",
    credit: "Record Credit",
    close: "Close Claim",
};

export default function SupplierClaimDetailsDialog({
    api,
    claimId,
    permissions,
    onClose,
    onChanged,
}) {
    const [claim, setClaim] = useState(null);
    const [records, setRecords] = useState([]);
    const [historyType, setHistoryType] = useState("events");
    const [page, setPage] = useState(1);
    const [pages, setPages] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [refresh, setRefresh] = useState(0);
    const [action, setAction] = useState(null);

    useEffect(() => {
        let active = true;

        Promise.all([
            api.getClaim(claimId),
            api.getHistory(claimId, {
                type: historyType,
                page,
                limit: 10,
            }),
        ])
            .then(([claimResult, historyResult]) => {
                if (!active) {
                    return;
                }

                setClaim(claimResult.data);
                setRecords(historyResult.data);
                setPages(historyResult.pagination.pages);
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
    }, [api, claimId, historyType, page, refresh]);

    const reload = () => {
        setError("");
        setLoading(true);
        setRefresh((value) => value + 1);
    };

    const handleCompleted = (result) => {
        setAction(null);
        setMessage(result.message || "Claim updated.");
        reload();
        onChanged();
    };

    const actions = [];

    if (claim) {
        const canManage = permissions?.canManageClaims;
        const canReview = permissions?.canReviewClaims;

        const resolved =
            (claim.replacementQuantity || 0) +
            (claim.creditedQuantity || 0);

        const returned = claim.returnedQuantity || 0;

        const settlementAvailable =
            resolved < claim.quantity &&
            (!claim.returnRequired || returned > resolved);

        if (canManage && claim.status === "OPEN") {
            actions.push("submit");
        }

        if (canManage && claim.status === "SUBMITTED") {
            actions.push("response");
        }

        if (
            canReview &&
            claim.status === "SUBMITTED" &&
            claim.supplierResponse?.trim()
        ) {
            actions.push("decision");
        }

        if (claim.status === "APPROVED") {
            if (canManage && returned < claim.quantity) {
                actions.push("return");
            }

            if (
                canManage &&
                settlementAvailable &&
                claim.approvedResolution === "REPLACEMENT"
            ) {
                actions.push("replacement");
            }

            if (
                canReview &&
                settlementAvailable &&
                claim.approvedResolution === "CREDIT"
            ) {
                actions.push("credit");
            }

            const fullySettled =
                (claim.approvedResolution === "REPLACEMENT" &&
                    claim.replacementQuantity === claim.quantity &&
                    (claim.creditedQuantity || 0) === 0) ||
                (claim.approvedResolution === "CREDIT" &&
                    claim.creditedQuantity === claim.quantity &&
                    (claim.replacementQuantity || 0) === 0);

            const returnsComplete =
                !claim.returnRequired ||
                returned === claim.quantity;

            if (canReview && fullySettled && returnsComplete) {
                actions.push("close");
            }
        }

        if (canReview && claim.status === "REJECTED") {
            actions.push("close");
        }
    }

    return (
        <>
            <Dialog
                open
                fullWidth
                maxWidth="md"
                onClose={() => {
                    if (!action) {
                        onClose();
                    }
                }}
            >
                <DialogTitle>Supplier Claim Details</DialogTitle>

                <DialogContent dividers>
                    <Stack spacing={2}>
                        {error && (
                            <Alert severity="error">{error}</Alert>
                        )}

                        {message && (
                            <Alert
                                severity="success"
                                onClose={() => setMessage("")}
                            >
                                {message}
                            </Alert>
                        )}

                        {loading ? (
                            <CircularProgress size={28} />
                        ) : (
                            claim &&
                            !error && (
                                <>
                                    <Typography
                                        variant="h6"
                                        sx={{ overflowWrap: "anywhere" }}
                                    >
                                        {claim.claimNumber}
                                    </Typography>

                                    <Typography variant="body2">
                                        Status: {claimLabel(claim.status)}
                                        <br />
                                        Part: {claim.part?.name || "-"}
                                        <br />
                                        Part code:{" "}
                                        {claim.part?.partCode || "-"}
                                        <br />
                                        Purchase order:{" "}
                                        {claim.purchaseOrder?.orderNumber ||
                                            "-"}
                                        <br />
                                        Supplier: {claim.supplierName}
                                        <br />
                                        Offer reference:{" "}
                                        {claim.offerReference}
                                        <br />
                                        Origin: {claimLabel(claim.origin)}
                                        <br />
                                        Created:{" "}
                                        {formatClaimDate(claim.createdAt)}
                                        <br />
                                        Created by:{" "}
                                        {claim.createdBy?.fullName || "-"}
                                    </Typography>

                                    <Typography
                                        variant="body2"
                                        sx={{ whiteSpace: "pre-wrap" }}
                                    >
                                        Warranty: {claim.warrantyTerms}
                                        {"\n\n"}
                                        Defect: {claim.defectDescription}
                                        {"\n\n"}
                                        Evidence notes: {claim.evidenceNote}
                                    </Typography>

                                    <Divider />

                                    <Typography variant="body2">
                                        Claim quantity: {claim.quantity}
                                        <br />
                                        Returned:{" "}
                                        {claim.returnedQuantity || 0}
                                        <br />
                                        Replaced:{" "}
                                        {claim.replacementQuantity || 0}
                                        <br />
                                        Credited quantity:{" "}
                                        {claim.creditedQuantity || 0}
                                        <br />
                                        Recorded credit:{" "}
                                        {formatClaimMoney(
                                            claim.creditAmountMinor
                                        )}
                                        <br />
                                        Requested resolution:{" "}
                                        {claimLabel(
                                            claim.requestedResolution
                                        )}
                                        <br />
                                        Approved resolution:{" "}
                                        {claimLabel(
                                            claim.approvedResolution
                                        )}
                                        <br />
                                        Return required:{" "}
                                        {claim.returnRequired ? "Yes" : "No"}
                                    </Typography>

                                    {claim.supplierResponse && (
                                        <Typography
                                            variant="body2"
                                            sx={{ whiteSpace: "pre-wrap" }}
                                        >
                                            Latest supplier response:
                                            {"\n"}
                                            {claim.supplierResponse}
                                        </Typography>
                                    )}

                                    {claim.decisionNote && (
                                        <Typography
                                            variant="body2"
                                            sx={{ whiteSpace: "pre-wrap" }}
                                        >
                                            Decision notes:{" "}
                                            {claim.decisionNote}
                                            {"\n"}
                                            Reviewed by:{" "}
                                            {claim.decidedBy?.fullName ||
                                                "-"}
                                            {"\n"}
                                            Reviewed at:{" "}
                                            {formatClaimDate(
                                                claim.decidedAt
                                            )}
                                        </Typography>
                                    )}

                                    {claim.status === "CLOSED" && (
                                        <Typography
                                            variant="body2"
                                            sx={{ whiteSpace: "pre-wrap" }}
                                        >
                                            Closure notes:{" "}
                                            {claim.closureNote}
                                            {"\n"}
                                            Closed by:{" "}
                                            {claim.closedBy?.fullName ||
                                                "-"}
                                            {"\n"}
                                            Closed at:{" "}
                                            {formatClaimDate(
                                                claim.closedAt
                                            )}
                                        </Typography>
                                    )}

                                    <Box
                                        sx={{
                                            display: "flex",
                                            flexWrap: "wrap",
                                            gap: 1,
                                        }}
                                    >
                                        {actions.map((item) => (
                                            <Button
                                                key={item}
                                                variant="outlined"
                                                onClick={() =>
                                                    setAction(item)
                                                }
                                            >
                                                {actionLabels[item]}
                                            </Button>
                                        ))}
                                    </Box>

                                    <Divider />

                                    <Typography variant="h6">
                                        Claim History
                                    </Typography>

                                    <TextField
                                        select
                                        label="History type"
                                        value={historyType}
                                        onChange={(event) => {
                                            setHistoryType(
                                                event.target.value
                                            );
                                            setPage(1);
                                            setLoading(true);
                                            setError("");
                                        }}
                                        sx={{ maxWidth: 260 }}
                                    >
                                        <MenuItem value="events">
                                            Workflow events
                                        </MenuItem>
                                        <MenuItem value="settlements">
                                            Returns and settlements
                                        </MenuItem>
                                    </TextField>

                                    <Typography variant="body2">
                                        Times shown in Bangladesh time.
                                    </Typography>

                                    {records.length === 0 && (
                                        <Typography variant="body2">
                                            No records for this history
                                            type.
                                        </Typography>
                                    )}

                                    {records.map((record) => (
                                        <Paper
                                            key={record._id}
                                            variant="outlined"
                                            sx={{ p: 2 }}
                                        >
                                            <Typography variant="subtitle2">
                                                {claimLabel(record.type)}
                                            </Typography>

                                            <Typography variant="body2">
                                                Recorded:{" "}
                                                {formatClaimDate(
                                                    record.createdAt
                                                )}
                                                <br />
                                                Recorded by:{" "}
                                                {record.recordedBy
                                                    ?.fullName || "-"}
                                            </Typography>

                                            {historyType === "events" ? (
                                                <Typography variant="body2">
                                                    {claimLabel(
                                                        record.previousStatus
                                                    )}
                                                    {" → "}
                                                    {claimLabel(
                                                        record.nextStatus
                                                    )}
                                                    {record.type ===
                                                        "DECISION" &&
                                                        record.approvedResolution && (
                                                            <>
                                                                <br />
                                                                Resolution:{" "}
                                                                {claimLabel(
                                                                    record.approvedResolution
                                                                )}
                                                                <br />
                                                                Return
                                                                required:{" "}
                                                                {record.returnRequired
                                                                    ? "Yes"
                                                                    : "No"}
                                                            </>
                                                        )}
                                                </Typography>
                                            ) : (
                                                <Typography variant="body2">
                                                    Quantity:{" "}
                                                    {record.quantity}
                                                    <br />
                                                    Reference:{" "}
                                                    {
                                                        record.externalReference
                                                    }
                                                    <br />
                                                    Occurred:{" "}
                                                    {formatClaimDate(
                                                        record.occurredAt
                                                    )}
                                                    {record.type ===
                                                        "CREDIT" && (
                                                        <>
                                                            <br />
                                                            Credit:{" "}
                                                            {formatClaimMoney(
                                                                record.amountMinor
                                                            )}
                                                        </>
                                                    )}
                                                </Typography>
                                            )}

                                            <Typography
                                                variant="body2"
                                                sx={{
                                                    mt: 1,
                                                    whiteSpace: "pre-wrap",
                                                    overflowWrap:
                                                        "anywhere",
                                                }}
                                            >
                                                {record.note}
                                            </Typography>
                                        </Paper>
                                    ))}

                                    {pages > 1 && (
                                        <Pagination
                                            count={pages}
                                            page={page}
                                            onChange={(_, value) => {
                                                setPage(value);
                                                setLoading(true);
                                                setError("");
                                            }}
                                        />
                                    )}
                                </>
                            )
                        )}
                    </Stack>
                </DialogContent>

                <DialogActions>
                    <Button onClick={reload} disabled={loading}>
                        Refresh
                    </Button>
                    <Button onClick={onClose}>Close</Button>
                </DialogActions>
            </Dialog>

            {action && (
                <SupplierClaimActionDialog
                    api={api}
                    claimId={claimId}
                    action={action}
                    onClose={() => {
                        setAction(null);
                        reload();
                    }}
                    onCompleted={handleCompleted}
                />
            )}
        </>
    );
}