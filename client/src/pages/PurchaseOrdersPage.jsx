import { useEffect, useMemo, useState } from "react";
import {
    Alert, Box, Button, Chip, CircularProgress,
    MenuItem, Pagination, Paper, Stack,
    Table, TableBody, TableCell, TableContainer,
    TableHead, TableRow, TextField, Typography,
} from "@mui/material";

import { getSession } from "../utils/authSession";
import { createPurchaseOrderService } from "../services/purchaseOrderService";
import CreatePurchaseOrderDialog from "../components/CreatePurchaseOrderDialog";
import ReviewPurchaseOrderDialog from "../components/ReviewPurchaseOrderDialog";
import SendPurchaseOrderDialog from "../components/SendPurchaseOrderDialog";
import RecordPurchaseDeliveryDialog from "../components/RecordPurchaseDeliveryDialog";
import CancelPurchaseQuantityDialog from "../components/CancelPurchaseQuantityDialog";
import PurchaseOrderHistoryDialog from "../components/PurchaseOrderHistoryDialog";
import {
    formatPurchaseDate,
    formatPurchaseMoney,
    purchaseButtonStyle,
    purchaseErrorMessage,
    purchaseStatusLabel,
} from "../utils/purchaseOrderUtils";

export default function PurchaseOrdersPage() {
    const [token] = useState(() => getSession()?.token || null);
    const api = useMemo(
        () => createPurchaseOrderService(token),
        [token]
    );

    const [session, setSession] = useState(null);
    const [orders, setOrders] = useState([]);
    const [approvalStatus, setApprovalStatus] = useState("");
    const [page, setPage] = useState(1);
    const [pages, setPages] = useState(0);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(Boolean(token));
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [refresh, setRefresh] = useState(0);
    const [dialog, setDialog] = useState(null);

    useEffect(() => {
        if (!token) return;

        let active = true;

        Promise.all([
            api.getSession(),
            api.listOrders({
                page,
                limit: 10,
                ...(approvalStatus ? { approvalStatus } : {}),
            }),
        ])
            .then(([sessionData, orderData]) => {
                if (!active) return;

                setSession(sessionData);
                setOrders(orderData.orders);
                setPages(orderData.pagination.pages);
                setTotal(orderData.pagination.total);
                setError("");
            })
            .catch((requestError) => {
                if (!active) return;

                setSession(null);
                setOrders([]);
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
    }, [api, token, page, approvalStatus, refresh]);

    const refreshOrders = () => {
        setLoading(true);
        setError("");
        setRefresh((value) => value + 1);
    };

    const openDialog = (type, order = null) => {
        setSuccess("");
        setDialog({ type, order });
    };

    const closeDialog = () => {
        setDialog(null);
        refreshOrders();
    };

    const handleCompleted = (result) => {
        setSuccess(result.message);
        closeDialog();
    };

    const permissions = session?.permissions || {};

    if (!token) {
        return (
            <Box sx={{ p: 3 }}>
                <Alert severity="warning">
                    Please log in to view purchase orders.
                </Alert>
            </Box>
        );
    }

    return (
        <Box
            sx={{
                minHeight: "100vh",
                backgroundColor: "#FFF8F0",
                color: "#45142A",
                py: 4,
                px: { xs: 2, md: 4 },
            }}
        >
            <Box sx={{ maxWidth: 1400, mx: "auto" }}>
                <Stack spacing={3}>
                    <Box>
                        <Typography variant="h4" gutterBottom>
                            Purchase Orders
                        </Typography>

                        <Typography>
                            Create and review orders, track email sending,
                            and reconcile deliveries.
                        </Typography>

                        {session && (
                            <Typography variant="body2" sx={{ mt: 1 }}>
                                Signed in as {session.user.fullName}
                                {" · "}
                                {session.user.role}
                            </Typography>
                        )}
                    </Box>

                    {success && (
                        <Alert
                            severity="success"
                            onClose={() => setSuccess("")}
                        >
                            {success}
                        </Alert>
                    )}

                    {error && (
                        <Alert severity="error">{error}</Alert>
                    )}

                    <Paper sx={{ p: 2 }}>
                        <Stack
                            direction={{ xs: "column", sm: "row" }}
                            spacing={2}
                            sx={{
                                alignItems: { sm: "center" },
                                flexWrap: "wrap",
                            }}
                        >
                            <TextField
                                select
                                size="small"
                                label="Approval status"
                                value={approvalStatus}
                                disabled={loading}
                                sx={{ minWidth: 200 }}
                                onChange={(event) => {
                                    setApprovalStatus(event.target.value);
                                    setPage(1);
                                    setLoading(true);
                                }}
                            >
                                <MenuItem value="">All</MenuItem>
                                <MenuItem value="PENDING">Pending</MenuItem>
                                <MenuItem value="APPROVED">Approved</MenuItem>
                                <MenuItem value="REJECTED">Rejected</MenuItem>
                            </TextField>

                            <Button
                                onClick={refreshOrders}
                                disabled={loading}
                            >
                                Refresh
                            </Button>

                            {permissions.canManageOrders && (
                                <Button
                                    variant="contained"
                                    sx={purchaseButtonStyle}
                                    disabled={loading}
                                    onClick={() => openDialog("create")}
                                >
                                    Create Order
                                </Button>
                            )}
                        </Stack>
                    </Paper>

                    {loading ? (
                        <Box sx={{ textAlign: "center", py: 4 }}>
                            <CircularProgress />
                        </Box>
                    ) : (
                        <>
                            <Typography>
                                {total} matching orders.
                                {" "}Times shown in Bangladesh time.
                            </Typography>

                            <TableContainer component={Paper}>
                                <Table sx={{ minWidth: 1100 }}>
                                    <TableHead>
                                        <TableRow>
                                            <TableCell>Order / Date</TableCell>
                                            <TableCell>Part / Supplier</TableCell>
                                            <TableCell>Quantity</TableCell>
                                            <TableCell>Total</TableCell>
                                            <TableCell>Approval</TableCell>
                                            <TableCell>Email</TableCell>
                                            <TableCell>Fulfillment</TableCell>
                                            <TableCell>Actions</TableCell>
                                        </TableRow>
                                    </TableHead>

                                    <TableBody>
                                        {orders.length === 0 && (
                                            <TableRow>
                                                <TableCell
                                                    colSpan={8}
                                                    align="center"
                                                >
                                                    No purchase orders match
                                                    this filter.
                                                </TableCell>
                                            </TableRow>
                                        )}

                                        {orders.map((order) => {
                                            const creatorId =
                                                order.createdBy?._id ||
                                                order.createdBy;

                                            const isOwnOrder =
                                                String(creatorId) ===
                                                String(session?.user?.id);

                                            const approved =
                                                order.approvalStatus === "APPROVED";

                                            const outstanding =
                                                order.outstandingQuantity > 0;

                                            const emailUnresolved =
                                                ["SENDING", "UNKNOWN"].includes(
                                                    order.emailStatus
                                                );

                                            const canReview =
                                                permissions.canReviewOrders &&
                                                order.approvalStatus === "PENDING";

                                            const canSend =
                                                permissions.canManageOrders &&
                                                approved &&
                                                outstanding &&
                                                order.cancelledQuantity === 0 &&
                                                ["NOT_SENT", "FAILED"].includes(
                                                    order.emailStatus
                                                );

                                            const canReceive =
                                                permissions.canManageOrders &&
                                                approved &&
                                                outstanding &&
                                                order.emailStatus === "SENT";

                                            const canCancel =
                                                permissions.canCancelQuantities &&
                                                approved &&
                                                outstanding &&
                                                !emailUnresolved;

                                            return (
                                                <TableRow key={order._id}>
                                                    <TableCell
                                                        sx={{
                                                            maxWidth: 240,
                                                            overflowWrap: "anywhere",
                                                        }}
                                                    >
                                                        <Box>{order.orderNumber}</Box>
                                                        <Typography
                                                            component="div"
                                                            variant="caption"
                                                        >
                                                            {formatPurchaseDate(
                                                                order.createdAt
                                                            )}
                                                        </Typography>
                                                    </TableCell>

                                                    <TableCell>
                                                        {order.part?.name ||
                                                            "Unavailable part"}

                                                        <Typography variant="body2">
                                                            {order.selectedOffer.supplierName}
                                                        </Typography>

                                                        {order.selectedOffer.source ===
                                                            "DEMO" && (
                                                            <Chip
                                                                size="small"
                                                                label="Demo offer"
                                                                sx={{ mt: 1 }}
                                                            />
                                                        )}
                                                    </TableCell>

                                                    <TableCell>
                                                        Ordered: {order.orderedQuantity}
                                                        <br />
                                                        Accepted: {order.acceptedQuantity}
                                                        <br />
                                                        Cancelled: {order.cancelledQuantity}
                                                        <br />
                                                        Outstanding: {order.outstandingQuantity}
                                                    </TableCell>

                                                    <TableCell>
                                                        {formatPurchaseMoney(
                                                            order.totalMinor
                                                        )}
                                                    </TableCell>

                                                    <TableCell>
                                                        {purchaseStatusLabel(
                                                            order.approvalStatus
                                                        )}
                                                    </TableCell>

                                                    <TableCell>
                                                        {purchaseStatusLabel(
                                                            order.emailStatus
                                                        )}

                                                        {emailUnresolved && (
                                                            <Typography
                                                                variant="caption"
                                                                component="div"
                                                            >
                                                                Check email activity
                                                                before retrying.
                                                            </Typography>
                                                        )}
                                                    </TableCell>

                                                    <TableCell>
                                                        {purchaseStatusLabel(
                                                            order.fulfillmentStatus
                                                        )}
                                                    </TableCell>

                                                    <TableCell>
                                                        <Stack
                                                            spacing={1}
                                                            sx={{
                                                                alignItems: "flex-start",
                                                            }}
                                                        >
                                                            <Button
                                                                onClick={() =>
                                                                    openDialog(
                                                                        "history",
                                                                        order
                                                                    )
                                                                }
                                                            >
                                                                History
                                                            </Button>

                                                            {canReview && (
                                                                <>
                                                                    <Button
                                                                        disabled={isOwnOrder}
                                                                        onClick={() =>
                                                                            openDialog(
                                                                                "review",
                                                                                order
                                                                            )
                                                                        }
                                                                    >
                                                                        Review
                                                                    </Button>

                                                                    {isOwnOrder && (
                                                                        <Typography
                                                                            variant="caption"
                                                                        >
                                                                            Another reviewer
                                                                            is required.
                                                                        </Typography>
                                                                    )}
                                                                </>
                                                            )}

                                                            {canSend && (
                                                                <Button
                                                                    onClick={() =>
                                                                        openDialog(
                                                                            "send",
                                                                            order
                                                                        )
                                                                    }
                                                                >
                                                                    {order.emailStatus ===
                                                                    "FAILED"
                                                                        ? "Retry Email"
                                                                        : "Send Email"}
                                                                </Button>
                                                            )}

                                                            {canReceive && (
                                                                <Button
                                                                    onClick={() =>
                                                                        openDialog(
                                                                            "delivery",
                                                                            order
                                                                        )
                                                                    }
                                                                >
                                                                    Record Delivery
                                                                </Button>
                                                            )}

                                                            {canCancel && (
                                                                <Button
                                                                    color="error"
                                                                    onClick={() =>
                                                                        openDialog(
                                                                            "cancel",
                                                                            order
                                                                        )
                                                                    }
                                                                >
                                                                    Cancel Quantity
                                                                </Button>
                                                            )}
                                                        </Stack>
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            </TableContainer>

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
            </Box>

            {dialog?.type === "create" && (
                <CreatePurchaseOrderDialog
                    api={api}
                    onClose={closeDialog}
                    onCreated={handleCompleted}
                />
            )}

            {dialog?.type === "review" && (
                <ReviewPurchaseOrderDialog
                    api={api}
                    order={dialog.order}
                    onClose={closeDialog}
                    onReviewed={handleCompleted}
                />
            )}

            {dialog?.type === "send" && (
                <SendPurchaseOrderDialog
                    api={api}
                    order={dialog.order}
                    onClose={closeDialog}
                    onSent={handleCompleted}
                />
            )}

            {dialog?.type === "delivery" && (
                <RecordPurchaseDeliveryDialog
                    api={api}
                    order={dialog.order}
                    onClose={closeDialog}
                    onRecorded={handleCompleted}
                />
            )}

            {dialog?.type === "cancel" && (
                <CancelPurchaseQuantityDialog
                    api={api}
                    order={dialog.order}
                    onClose={closeDialog}
                    onCancelled={handleCompleted}
                />
            )}

            {dialog?.type === "history" && (
                <PurchaseOrderHistoryDialog
                    api={api}
                    order={dialog.order}
                    onClose={closeDialog}
                />
            )}
        </Box>
    );
}