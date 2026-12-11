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
    Pagination,
    Paper,
    Stack,
    TextField,
    Typography,
} from "@mui/material";

import ResolvePurchaseEmailDialog from "./ResolvePurchaseEmailDialog";
import {
    formatPurchaseDate,
    purchaseErrorMessage,
    purchaseStatusLabel,
} from "../utils/purchaseOrderUtils";

export default function PurchaseOrderHistoryDialog({
    api,
    order,
    onClose,
}) {
    const [type, setType] = useState("receipts");
    const [page, setPage] = useState(1);
    const [pages, setPages] = useState(0);
    const [total, setTotal] = useState(0);
    const [records, setRecords] = useState([]);
    const [currentOrder, setCurrentOrder] = useState(order);
    const [resolvableId, setResolvableId] = useState(null);
    const [resolvingAttempt, setResolvingAttempt] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [refresh, setRefresh] = useState(0);

    useEffect(() => {
        let active = true;

        Promise.all([
            api.getOrderHistory(order._id, {
                type,
                page,
                limit: 10,
            }),
            api.getOrder(order._id),
            api.getSession(),
        ])
            .then(([historyData, orderData, sessionData]) => {
                if (!active) return;

                const latest = historyData.records[0];
                const freshOrder = orderData.order;

                const unresolved =
                    latest &&
                    !latest.resolvedAs &&
                    ["SENDING", "UNKNOWN"].includes(latest.status) &&
                    freshOrder.emailStatus === latest.status &&
                    freshOrder.approvalStatus === "APPROVED";

                const oldEnough =
                    latest &&
                    (
                        latest.status === "UNKNOWN" ||
                        (
                            latest.status === "SENDING" &&
                            Date.now() -
                                new Date(latest.createdAt).getTime() >=
                                5 * 60 * 1000
                        )
                    );

                const canResolve =
                    sessionData.permissions?.canResolveEmail &&
                    type === "emails" &&
                    page === 1 &&
                    unresolved &&
                    oldEnough;

                setResolvableId(canResolve ? latest._id : null);
                setCurrentOrder(freshOrder);
                setRecords(historyData.records);
                setPages(historyData.pagination.pages);
                setTotal(historyData.pagination.total);
                setError("");
            })
            .catch((requestError) => {
                if (!active) return;

                setResolvableId(null);
                setRecords([]);
                setPages(0);
                setTotal(0);
                setError(purchaseErrorMessage(requestError));
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [api, order._id, type, page, refresh]);

    const reload = () => {
        setLoading(true);
        setResolvableId(null);
        setRefresh((value) => value + 1);
    };

    const closeResolution = () => {
        setResolvingAttempt(null);
        reload();
    };

    const handleResolved = (result) => {
        setSuccess(result.message);
        closeResolution();
    };

    return (
        <>
            <Dialog
                open
                fullWidth
                maxWidth="md"
                onClose={() => {
                    if (!resolvingAttempt) onClose();
                }}
            >
                <DialogTitle>Purchase Order History</DialogTitle>

                <DialogContent dividers>
                    <Stack spacing={2}>
                        <Typography
                            variant="body2"
                            sx={{ overflowWrap: "anywhere" }}
                        >
                            {order.orderNumber}
                            <br />
                            {currentOrder.part?.name || "Unavailable part"}
                        </Typography>

                        <Stack direction="row" spacing={2}>
                            <TextField
                                select
                                size="small"
                                label="History type"
                                value={type}
                                disabled={loading}
                                sx={{ minWidth: 200 }}
                                onChange={(event) => {
                                    setType(event.target.value);
                                    setPage(1);
                                    setLoading(true);
                                    setResolvableId(null);
                                    setSuccess("");
                                }}
                            >
                                <MenuItem value="receipts">
                                    Deliveries
                                </MenuItem>
                                <MenuItem value="cancellations">
                                    Cancellations
                                </MenuItem>
                                <MenuItem value="emails">
                                    Email attempts
                                </MenuItem>
                            </TextField>

                            <Button disabled={loading} onClick={reload}>
                                Refresh
                            </Button>
                        </Stack>

                        {error && (
                            <Alert severity="error">{error}</Alert>
                        )}

                        {success && (
                            <Alert
                                severity="success"
                                onClose={() => setSuccess("")}
                            >
                                {success}
                            </Alert>
                        )}

                        {loading ? (
                            <CircularProgress size={28} />
                        ) : (
                            <>
                                <Typography variant="body2">
                                    {total} matching records.
                                    {" "}Times shown in Bangladesh time.
                                </Typography>

                                {records.length === 0 && (
                                    <Alert severity="info">
                                        No records found for this history type.
                                    </Alert>
                                )}

                                {records.map((record) => (
                                    <Paper
                                        key={record._id}
                                        variant="outlined"
                                        sx={{
                                            p: 2,
                                            overflowWrap: "anywhere",
                                        }}
                                    >
                                        <Stack spacing={1}>
                                            <Typography variant="body2">
                                                Recorded:{" "}
                                                {formatPurchaseDate(
                                                    record.createdAt
                                                )}
                                            </Typography>

                                            {type === "receipts" && (
                                                <>
                                                    <Typography variant="body2">
                                                        Delivery time:{" "}
                                                        {formatPurchaseDate(
                                                            record.receivedAt
                                                        )}
                                                        <br />
                                                        Accepted: {record.acceptedQuantity}
                                                        <br />
                                                        Damaged: {record.damagedQuantity}
                                                        <br />
                                                        Incorrect: {record.incorrectQuantity}
                                                        <br />
                                                        Missing: {record.shortageQuantity}
                                                        <br />
                                                        Recorded by:{" "}
                                                        {record.recordedBy?.fullName ||
                                                            "Unavailable user"}
                                                    </Typography>

                                                    <Typography
                                                        variant="body2"
                                                        sx={{ whiteSpace: "pre-wrap" }}
                                                    >
                                                        {record.reason}
                                                    </Typography>
                                                </>
                                            )}

                                            {type === "cancellations" && (
                                                <>
                                                    <Typography variant="body2">
                                                        Cancelled quantity:{" "}
                                                        {record.quantity}
                                                        <br />
                                                        Cancelled by:{" "}
                                                        {record.cancelledBy?.fullName ||
                                                            "Unavailable user"}
                                                    </Typography>

                                                    <Typography
                                                        variant="body2"
                                                        sx={{ whiteSpace: "pre-wrap" }}
                                                    >
                                                        {record.reason}
                                                    </Typography>
                                                </>
                                            )}

                                            {type === "emails" && (
                                                <>
                                                    <Typography variant="body2">
                                                        Original status:{" "}
                                                        {purchaseStatusLabel(
                                                            record.status
                                                        )}
                                                        <br />
                                                        Recipient: {record.recipient}
                                                        <br />
                                                        Requested by:{" "}
                                                        {record.requestedBy?.fullName ||
                                                            "Unavailable user"}
                                                        <br />
                                                        Completed:{" "}
                                                        {formatPurchaseDate(
                                                            record.completedAt
                                                        )}
                                                        <br />
                                                        Provider HTTP status:{" "}
                                                        {record.httpStatus ?? "—"}
                                                        <br />
                                                        Provider message ID:{" "}
                                                        {record.providerMessageId || "—"}
                                                    </Typography>

                                                    <Typography variant="body2">
                                                        {record.message ||
                                                            "No result recorded yet."}
                                                    </Typography>

                                                    {record.resolvedAs && (
                                                        <Typography
                                                            variant="body2"
                                                            sx={{
                                                                whiteSpace: "pre-wrap",
                                                            }}
                                                        >
                                                            Resolution:{" "}
                                                            {purchaseStatusLabel(
                                                                record.resolvedAs
                                                            )}
                                                            <br />
                                                            Resolved by:{" "}
                                                            {record.resolvedBy?.fullName ||
                                                                "Unavailable user"}
                                                            <br />
                                                            Resolved at:{" "}
                                                            {formatPurchaseDate(
                                                                record.resolvedAt
                                                            )}
                                                            <br />
                                                            Note: {record.resolutionNote}
                                                        </Typography>
                                                    )}

                                                    {record.status === "SENDING" &&
                                                        !record.resolvedAs && (
                                                            <Typography variant="body2">
                                                                Allow at least five minutes
                                                                before manual resolution.
                                                                Refresh to check eligibility.
                                                            </Typography>
                                                        )}

                                                    {resolvableId === record._id && (
                                                        <Button
                                                            sx={{
                                                                alignSelf: "flex-start",
                                                            }}
                                                            onClick={() => {
                                                                setSuccess("");
                                                                setResolvingAttempt(record);
                                                            }}
                                                        >
                                                            Resolve Email
                                                        </Button>
                                                    )}
                                                </>
                                            )}
                                        </Stack>
                                    </Paper>
                                ))}

                                {pages > 1 && (
                                    <Pagination
                                        count={pages}
                                        page={page}
                                        onChange={(_, nextPage) => {
                                            setPage(nextPage);
                                            setLoading(true);
                                            setResolvableId(null);
                                        }}
                                    />
                                )}
                            </>
                        )}
                    </Stack>
                </DialogContent>

                <DialogActions>
                    <Button
                        disabled={Boolean(resolvingAttempt)}
                        onClick={onClose}
                    >
                        Close
                    </Button>
                </DialogActions>
            </Dialog>

            {resolvingAttempt && (
                <ResolvePurchaseEmailDialog
                    key={resolvingAttempt._id}
                    api={api}
                    order={currentOrder}
                    attempt={resolvingAttempt}
                    onClose={closeResolution}
                    onResolved={handleResolved}
                />
            )}
        </>
    );
}