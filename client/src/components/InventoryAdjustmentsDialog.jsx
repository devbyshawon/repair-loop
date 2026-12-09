import { useEffect, useState } from "react";
import {
    Alert,
    Box,
    Button,
    Chip,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    MenuItem,
    Pagination,
    Stack,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    TextField,
    Typography,
} from "@mui/material";

function formatDate(value) {
    if (!value) return "—";

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleString("en-GB", {
        timeZone: "Asia/Dhaka",
        dateStyle: "medium",
        timeStyle: "short",
    });
}

export default function InventoryAdjustmentsDialog({ api, onClose }) {
    const [status, setStatus] = useState("PENDING");
    const [page, setPage] = useState(1);
    const [pages, setPages] = useState(0);
    const [total, setTotal] = useState(0);
    const [adjustments, setAdjustments] = useState([]);
    const [session, setSession] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [refresh, setRefresh] = useState(0);

    const [review, setReview] = useState(null);
    const [reviewReason, setReviewReason] = useState("");
    const [reviewError, setReviewError] = useState("");
    const [reviewSaving, setReviewSaving] = useState(false);
    const [reviewNeedsCheck, setReviewNeedsCheck] = useState(false);

    const canReview = Boolean(
        session?.permissions?.canReviewAdjustments
    );

    useEffect(() => {
        let active = true;

        Promise.all([
            api.listAdjustments({
                ...(status ? { status } : {}),
                page,
                limit: 10,
            }),
            api.getSession(),
        ])
            .then(([data, sessionData]) => {
                if (!active) return;

                setAdjustments(data.adjustments);
                setPages(data.pagination.pages);
                setTotal(data.pagination.total);
                setSession(sessionData);
                setError("");
            })
            .catch((requestError) => {
                if (!active) return;

                setAdjustments([]);
                setPages(0);
                setTotal(0);
                setSession(null);
                setError(
                    requestError.response?.data?.message ||
                    "Could not load adjustment requests."
                );
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [api, status, page, refresh]);

    const refreshRequests = () => {
        setLoading(true);
        setRefresh((current) => current + 1);
    };

    const closeList = () => {
        if (!reviewSaving && !review) onClose();
    };

    const openReview = (adjustment, decision) => {
        setReview({ adjustment, decision });
        setReviewReason("");
        setReviewError("");
        setReviewNeedsCheck(false);
        setSuccess("");
    };

    const closeReview = () => {
        if (reviewSaving) return;

        const shouldRefresh = reviewNeedsCheck;
        setReview(null);

        if (shouldRefresh) refreshRequests();
    };

    const submitReview = async (event) => {
        event.preventDefault();

        if (!review || reviewSaving || reviewNeedsCheck || !canReview) {
            return;
        }

        const reason = reviewReason.trim();

        if (!reason || reason.length > 1000) {
            setReviewError(
                "Enter a review reason between 1 and 1000 characters."
            );
            return;
        }

        setReviewError("");
        setReviewSaving(true);

        try {
            await api.reviewAdjustment(review.adjustment._id, {
                decision: review.decision,
                reviewReason: reason,
            });
        } catch (requestError) {
            const requestStatus = requestError.response?.status;

            if (
                !requestStatus ||
                requestStatus >= 500 ||
                requestStatus === 409
            ) {
                setReviewNeedsCheck(true);
                setReviewError(
                    (requestError.response?.data?.message ||
                        "Could not confirm the review result.") +
                    " Close this form to refresh the request list and check its status."
                );
            } else {
                setReviewError(
                    requestError.response?.data?.message ||
                    "Could not review this request."
                );
            }

            setReviewSaving(false);
            return;
        }

        const approved = review.decision === "APPROVED";

        setReviewSaving(false);
        setReview(null);
        setSuccess(
            approved
                ? "Adjustment approved and stock updated."
                : "Adjustment rejected. Stock was unchanged."
        );
        refreshRequests();
    };

    return (
        <>
            <Dialog
                open
                onClose={closeList}
                fullWidth
                maxWidth="lg"
                aria-labelledby="adjustments-title"
            >
                <DialogTitle
                    id="adjustments-title"
                    sx={{ color: "#45142A" }}
                >
                    Stock Adjustment Requests
                </DialogTitle>

                <DialogContent dividers>
                    <Stack
                        direction="row"
                        spacing={2}
                        alignItems="center"
                        sx={{ mb: 3 }}
                    >
                        <TextField
                            select
                            label="Status"
                            size="small"
                            value={status}
                            disabled={loading}
                            sx={{ minWidth: 180 }}
                            onChange={(event) => {
                                setLoading(true);
                                setStatus(event.target.value);
                                setPage(1);
                            }}
                        >
                            <MenuItem value="PENDING">Pending</MenuItem>
                            <MenuItem value="APPROVED">Approved</MenuItem>
                            <MenuItem value="REJECTED">Rejected</MenuItem>
                            <MenuItem value="">All statuses</MenuItem>
                        </TextField>

                        <Button
                            disabled={loading}
                            onClick={refreshRequests}
                        >
                            Refresh
                        </Button>
                    </Stack>

                    {success && (
                        <Alert
                            severity="success"
                            sx={{ mb: 2 }}
                            onClose={() => setSuccess("")}
                        >
                            {success}
                        </Alert>
                    )}

                    {loading ? (
                        <Box sx={{ py: 5, textAlign: "center" }}>
                            <CircularProgress
                                aria-label="Loading adjustments"
                            />
                        </Box>
                    ) : error ? (
                        <Alert severity="error">{error}</Alert>
                    ) : (
                        <>
                            <Typography sx={{ mb: 2 }}>
                                {total} matching requests.
                                Times shown in Bangladesh time.
                            </Typography>

                            <Typography
                                variant="body2"
                                color="text.secondary"
                                sx={{ mb: 2 }}
                            >
                                Signed in as {session.user.fullName}
                                {" · "}
                                {session.user.staffRole || session.user.role}
                            </Typography>

                            <TableContainer>
                                <Table
                                    size="small"
                                    sx={{ minWidth: canReview ? 1200 : 1000 }}
                                    aria-label="Stock adjustment requests"
                                >
                                    <TableHead>
                                        <TableRow>
                                            <TableCell>Date</TableCell>
                                            <TableCell>Part</TableCell>
                                            <TableCell>Direction</TableCell>
                                            <TableCell align="right">
                                                Quantity
                                            </TableCell>
                                            <TableCell>Reason</TableCell>
                                            <TableCell>Requested By</TableCell>
                                            <TableCell>Status</TableCell>
                                            <TableCell>Review</TableCell>
                                            {canReview && (
                                                <TableCell>Actions</TableCell>
                                            )}
                                        </TableRow>
                                    </TableHead>

                                    <TableBody>
                                        {adjustments.map((adjustment) => {
                                            const requesterId =
                                                adjustment.requestedBy?._id ||
                                                adjustment.requestedBy;

                                            const isOwnRequest =
                                                String(requesterId) ===
                                                String(session.user._id);

                                            return (
                                                <TableRow key={adjustment._id}>
                                                    <TableCell
                                                        sx={{ whiteSpace: "nowrap" }}
                                                    >
                                                        {formatDate(adjustment.createdAt)}
                                                    </TableCell>

                                                    <TableCell sx={{ minWidth: 180 }}>
                                                        {adjustment.part?.name ||
                                                            "Unavailable part"}
                                                        <Typography
                                                            variant="caption"
                                                            display="block"
                                                            color="text.secondary"
                                                        >
                                                            {adjustment.part?.partCode || "—"}
                                                        </Typography>
                                                    </TableCell>

                                                    <TableCell>
                                                        {adjustment.direction === "IN"
                                                            ? "Increase"
                                                            : "Decrease"}
                                                    </TableCell>

                                                    <TableCell align="right">
                                                        {adjustment.quantity}
                                                    </TableCell>

                                                    <TableCell sx={{ minWidth: 200 }}>
                                                        {adjustment.reason}
                                                    </TableCell>

                                                    <TableCell>
                                                        {adjustment.requestedBy?.fullName ||
                                                            "—"}
                                                    </TableCell>

                                                    <TableCell>
                                                        <Chip
                                                            size="small"
                                                            label={adjustment.status}
                                                            color={
                                                                adjustment.status === "APPROVED"
                                                                    ? "success"
                                                                    : adjustment.status === "REJECTED"
                                                                      ? "error"
                                                                      : "warning"
                                                            }
                                                        />
                                                    </TableCell>

                                                    <TableCell sx={{ minWidth: 180 }}>
                                                        {adjustment.status === "PENDING" ? (
                                                            "Awaiting manager review"
                                                        ) : (
                                                            <>
                                                                <Typography variant="body2">
                                                                    {adjustment.reviewedBy?.fullName ||
                                                                        "—"}
                                                                </Typography>
                                                                <Typography
                                                                    variant="caption"
                                                                    display="block"
                                                                >
                                                                    {formatDate(adjustment.reviewedAt)}
                                                                </Typography>
                                                                <Typography variant="body2">
                                                                    {adjustment.reviewReason}
                                                                </Typography>
                                                            </>
                                                        )}
                                                    </TableCell>

                                                    {canReview && (
                                                        <TableCell>
                                                            {adjustment.status !== "PENDING" ? (
                                                                "Reviewed"
                                                            ) : isOwnRequest ? (
                                                                "Cannot review own request"
                                                            ) : (
                                                                <Stack spacing={1}>
                                                                    <Button
                                                                        size="small"
                                                                        variant="outlined"
                                                                        color="success"
                                                                        onClick={() =>
                                                                            openReview(
                                                                                adjustment,
                                                                                "APPROVED"
                                                                            )
                                                                        }
                                                                    >
                                                                        Approve
                                                                    </Button>
                                                                    <Button
                                                                        size="small"
                                                                        variant="outlined"
                                                                        color="error"
                                                                        onClick={() =>
                                                                            openReview(
                                                                                adjustment,
                                                                                "REJECTED"
                                                                            )
                                                                        }
                                                                    >
                                                                        Reject
                                                                    </Button>
                                                                </Stack>
                                                            )}
                                                        </TableCell>
                                                    )}
                                                </TableRow>
                                            );
                                        })}

                                        {adjustments.length === 0 && (
                                            <TableRow>
                                                <TableCell
                                                    colSpan={canReview ? 9 : 8}
                                                    align="center"
                                                    sx={{ py: 3 }}
                                                >
                                                    No adjustment requests match this status.
                                                </TableCell>
                                            </TableRow>
                                        )}
                                    </TableBody>
                                </Table>
                            </TableContainer>

                            {pages > 1 && (
                                <Pagination
                                    sx={{ mt: 3 }}
                                    count={pages}
                                    page={page}
                                    onChange={(_, nextPage) => {
                                        setLoading(true);
                                        setPage(nextPage);
                                    }}
                                />
                            )}
                        </>
                    )}
                </DialogContent>

                <DialogActions sx={{ p: 2 }}>
                    <Button
                        onClick={closeList}
                        disabled={reviewSaving || Boolean(review)}
                    >
                        Close
                    </Button>
                </DialogActions>
            </Dialog>

            <Dialog
                open={Boolean(review)}
                onClose={closeReview}
                fullWidth
                maxWidth="sm"
                disableEscapeKeyDown={reviewSaving}
                aria-labelledby="review-adjustment-title"
            >
                <Box component="form" onSubmit={submitReview}>
                    <DialogTitle id="review-adjustment-title">
                        {review?.decision === "APPROVED"
                            ? "Approve Adjustment"
                            : "Reject Adjustment"}
                    </DialogTitle>

                    <DialogContent dividers>
                        <Stack spacing={2}>
                            <Typography fontWeight={700}>
                                {review?.adjustment.part?.name ||
                                    "Unavailable part"}
                            </Typography>

                            <Typography>
                                {review?.adjustment.direction === "IN"
                                    ? "Increase stock by "
                                    : "Decrease stock by "}
                                {review?.adjustment.quantity}.
                            </Typography>

                            <Typography variant="body2">
                                Request reason: {review?.adjustment.reason}
                            </Typography>

                            <Alert
                                severity={
                                    review?.decision === "APPROVED"
                                        ? "warning"
                                        : "info"
                                }
                            >
                                {review?.decision === "APPROVED"
                                    ? "Approval immediately changes stock and records a stock movement. This request cannot be reviewed again."
                                    : "Rejection leaves stock unchanged. This request cannot be reviewed again."}
                            </Alert>

                            {reviewError && (
                                <Alert severity="error">
                                    {reviewError}
                                </Alert>
                            )}

                            <TextField
                                autoFocus
                                required
                                fullWidth
                                multiline
                                minRows={3}
                                label="Review reason"
                                value={reviewReason}
                                disabled={reviewSaving || reviewNeedsCheck}
                                onChange={(event) =>
                                    setReviewReason(event.target.value)
                                }
                                slotProps={{
                                    htmlInput: { maxLength: 1000 },
                                }}
                            />
                        </Stack>
                    </DialogContent>

                    <DialogActions sx={{ p: 2 }}>
                        <Button
                            onClick={closeReview}
                            disabled={reviewSaving}
                        >
                            {reviewNeedsCheck ? "Close" : "Cancel"}
                        </Button>

                        <Button
                            type="submit"
                            variant="contained"
                            color={
                                review?.decision === "APPROVED"
                                    ? "success"
                                    : "error"
                            }
                            disabled={reviewSaving || reviewNeedsCheck}
                        >
                            {reviewSaving
                                ? "Saving..."
                                : review?.decision === "APPROVED"
                                  ? "Confirm Approval"
                                  : "Confirm Rejection"}
                        </Button>
                    </DialogActions>
                </Box>
            </Dialog>
        </>
    );
}