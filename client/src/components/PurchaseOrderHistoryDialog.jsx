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
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [refresh, setRefresh] = useState(0);

    useEffect(() => {
        let active = true;

        api.getOrderHistory(order._id, {
            type,
            page,
            limit: 10,
        })
            .then((data) => {
                if (!active) return;

                setRecords(data.records);
                setPages(data.pagination.pages);
                setTotal(data.pagination.total);
                setError("");
            })
            .catch((requestError) => {
                if (!active) return;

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

    return (
        <Dialog open fullWidth maxWidth="md" onClose={onClose}>
            <DialogTitle>Purchase Order History</DialogTitle>

            <DialogContent dividers>
                <Stack spacing={2}>
                    <Typography
                        variant="body2"
                        sx={{ overflowWrap: "anywhere" }}
                    >
                        {order.orderNumber}
                        <br />
                        {order.part?.name || "Unavailable part"}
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

                        <Button
                            disabled={loading}
                            onClick={() => {
                                setLoading(true);
                                setRefresh((value) => value + 1);
                            }}
                        >
                            Refresh
                        </Button>
                    </Stack>

                    {error && (
                        <Alert severity="error">{error}</Alert>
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
                                                    Status:{" "}
                                                    {purchaseStatusLabel(record.status)}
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
                                                </Typography>

                                                <Typography variant="body2">
                                                    {record.message || "No result recorded yet."}
                                                </Typography>

                                                {record.resolvedAs && (
                                                    <Typography variant="body2">
                                                        Resolution:{" "}
                                                        {purchaseStatusLabel(
                                                            record.resolvedAs
                                                        )}
                                                        <br />
                                                        Resolved by:{" "}
                                                        {record.resolvedBy?.fullName ||
                                                            "Unavailable user"}
                                                        <br />
                                                        Note: {record.resolutionNote}
                                                    </Typography>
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
                                    }}
                                />
                            )}
                        </>
                    )}
                </Stack>
            </DialogContent>

            <DialogActions>
                <Button onClick={onClose}>Close</Button>
            </DialogActions>
        </Dialog>
    );
}