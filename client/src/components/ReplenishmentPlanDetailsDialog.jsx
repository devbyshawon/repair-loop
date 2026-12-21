import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    Alert,
    Button,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    Divider,
    Paper,
    Stack,
    Typography,
} from "@mui/material";

import ReplenishmentActionDialog from "./ReplenishmentActionDialog";

import {
    formatReplenishmentDate,
    replenishmentButtonStyle,
    replenishmentError,
} from "../utils/replenishmentUtils";

export default function ReplenishmentPlanDetailsDialog({
    api,
    planId,
    onClose,
    onChanged,
}) {
    const [context, setContext] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [revision, setRevision] = useState(0);
    const [action, setAction] = useState(null);

    useEffect(() => {
        let active = true;

        Promise.all([
            api.getPlan(planId),
            api.getPurchasing(planId),
            api.getSession(),
        ])
            .then(([planResult, purchasing, session]) => {
                if (!active) return;

                setContext({
                    plan: planResult.data,
                    purchasing,
                    session,
                });
                setError("");
            })
            .catch((requestError) => {
                if (active) {
                    setContext(null);
                    setError(replenishmentError(requestError));
                }
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [api, planId, revision]);

    const refresh = () => {
        setLoading(true);
        setError("");
        setRevision((current) => current + 1);
    };

    const completed = (successMessage) => {
        setAction(null);
        setMessage(successMessage);
        refresh();
        onChanged();
    };

    const plan = context?.plan;
    const permissions = context?.session?.permissions;
    const creatorId = plan?.createdBy?._id || plan?.createdBy;
    const userId = context?.session?.user?.id;

    const canReview =
        permissions?.canReviewPlans &&
        plan?.status === "PENDING" &&
        String(creatorId) !== String(userId);

    const canPrepareOrder =
        permissions?.canPreparePlans &&
        plan?.status === "APPROVED" &&
        context?.purchasing?.items?.some(
            (item) => item.remainingQuantity > 0
        );

    return (
        <>
            <Dialog open fullWidth maxWidth="md" onClose={onClose}>
                <DialogTitle>Restocking Plan Details</DialogTitle>

                <DialogContent dividers>
                    <Stack spacing={2}>
                        {message && (
                            <Alert
                                severity="success"
                                onClose={() => setMessage("")}
                            >
                                {message}
                            </Alert>
                        )}

                        {error && (
                            <Alert severity="error">{error}</Alert>
                        )}

                        {loading ? (
                            <CircularProgress size={24} />
                        ) : plan ? (
                            <>
                                <Typography
                                    variant="h6"
                                    sx={{ overflowWrap: "anywhere" }}
                                >
                                    {plan.planNumber}
                                </Typography>

                                <Typography variant="h6">
                                    {plan.title}
                                </Typography>

                                <Typography>
                                    Status: {plan.status}
                                </Typography>

                                <Typography variant="body2">
                                    Created by:{" "}
                                    {plan.createdBy?.fullName || "-"}
                                    {" | "}
                                    {formatReplenishmentDate(
                                        plan.createdAt
                                    )}
                                </Typography>

                                {plan.note && (
                                    <Typography sx={{ whiteSpace: "pre-wrap" }}>
                                        Notes: {plan.note}
                                    </Typography>
                                )}

                                <Alert severity="info">
                                    These are the stock and purchasing
                                    figures saved when the plan was
                                    created. Repair usage covers the
                                    preceding 30 days. Times are shown
                                    in Bangladesh time.
                                </Alert>

                                <Typography variant="body2">
                                    Usage period:{" "}
                                    {formatReplenishmentDate(plan.usageFrom)}
                                    {" to "}
                                    {formatReplenishmentDate(plan.snapshotAt)}
                                </Typography>

                                {plan.items.map((item) => (
                                    <Paper
                                        key={item._id}
                                        variant="outlined"
                                        sx={{ p: 2 }}
                                    >
                                        <Stack spacing={1}>
                                            <Typography variant="h6">
                                                {item.partName}
                                            </Typography>

                                            <Typography variant="body2">
                                                Part code: {item.partCode}
                                            </Typography>

                                            <Typography>
                                                Target: {item.targetLevel}
                                                {" | Available: "}
                                                {item.availableQuantity}
                                                {" | Already ordered: "}
                                                {item.alreadyOrderedQuantity}
                                            </Typography>

                                            <Typography>
                                                Repair usage:{" "}
                                                {item.recentConsumption}
                                                {" | Suggested: "}
                                                {item.suggestedQuantity}
                                                {" | Planned: "}
                                                {item.plannedQuantity}
                                            </Typography>

                                            {item.adjustmentReason && (
                                                <Typography
                                                    sx={{
                                                        whiteSpace: "pre-wrap",
                                                    }}
                                                >
                                                    Adjustment reason:{" "}
                                                    {item.adjustmentReason}
                                                </Typography>
                                            )}
                                        </Stack>
                                    </Paper>
                                ))}

                                {plan.status !== "PENDING" && (
                                    <Paper
                                        variant="outlined"
                                        sx={{ p: 2 }}
                                    >
                                        <Stack spacing={1}>
                                            <Typography variant="h6">
                                                Manager Decision
                                            </Typography>

                                            <Typography>
                                                {plan.status}
                                                {" by "}
                                                {plan.reviewedBy?.fullName || "-"}
                                            </Typography>

                                            <Typography variant="body2">
                                                {formatReplenishmentDate(
                                                    plan.reviewedAt
                                                )}
                                            </Typography>

                                            <Typography
                                                sx={{ whiteSpace: "pre-wrap" }}
                                            >
                                                {plan.reviewReason}
                                            </Typography>
                                        </Stack>
                                    </Paper>
                                )}

                                <Stack
                                    direction={{ xs: "column", sm: "row" }}
                                    spacing={1}
                                >
                                    {canReview && (
                                        <Button
                                            variant="contained"
                                            sx={replenishmentButtonStyle}
                                            onClick={() => setAction("review")}
                                        >
                                            Review Plan
                                        </Button>
                                    )}

                                    {canPrepareOrder && (
                                        <Button
                                            variant="contained"
                                            sx={replenishmentButtonStyle}
                                            onClick={() => setAction("order")}
                                        >
                                            Prepare Purchase Order
                                        </Button>
                                    )}
                                </Stack>

                                <Divider />

                                <Typography variant="h6">
                                    Purchase Order Allocation
                                </Typography>

                                {context.purchasing.items.map((item) => (
                                    <Typography key={item.itemId}>
                                        {item.partName}
                                        {": planned "}
                                        {item.plannedQuantity}
                                        {", allocated "}
                                        {item.allocatedQuantity}
                                        {", remaining "}
                                        {item.remainingQuantity}
                                    </Typography>
                                ))}

                                <Typography variant="body2">
                                    Pending and approved orders use the
                                    plan allowance. Rejected orders and
                                    cancelled quantities release it.
                                    Received units remain allocated to
                                    this plan.
                                </Typography>

                                <Typography variant="h6">
                                    Linked Purchase Orders
                                </Typography>

                                {context.purchasing.orders.length === 0 && (
                                    <Typography>
                                        No purchase orders have been
                                        prepared from this plan.
                                    </Typography>
                                )}

                                {context.purchasing.orders.map((order) => (
                                    <Paper
                                        key={order._id}
                                        variant="outlined"
                                        sx={{ p: 2 }}
                                    >
                                        <Stack spacing={1}>
                                            <Typography
                                                sx={{
                                                    overflowWrap: "anywhere",
                                                }}
                                            >
                                                {order.orderNumber}
                                            </Typography>

                                            <Typography>
                                                Quantity: {order.orderedQuantity}
                                                {" | Approval: "}
                                                {order.approvalStatus}
                                                {" | Email: "}
                                                {order.emailStatus}
                                            </Typography>

                                            <Typography>
                                                Accepted: {order.acceptedQuantity}
                                                {" | Cancelled: "}
                                                {order.cancelledQuantity}
                                            </Typography>

                                            <Typography variant="body2">
                                                Created by:{" "}
                                                {order.createdBy?.fullName || "-"}
                                                {" | "}
                                                {formatReplenishmentDate(
                                                    order.createdAt
                                                )}
                                            </Typography>
                                        </Stack>
                                    </Paper>
                                ))}

                                <Button
                                    component={Link}
                                    to="/purchase-orders"
                                    variant="outlined"
                                >
                                    Open Purchase Orders
                                </Button>
                            </>
                        ) : null}
                    </Stack>
                </DialogContent>

                <DialogActions>
                    <Button disabled={loading} onClick={refresh}>
                        Refresh
                    </Button>
                    <Button onClick={onClose}>Close</Button>
                </DialogActions>
            </Dialog>

            {action && (
                <ReplenishmentActionDialog
                    api={api}
                    planId={planId}
                    action={action}
                    onClose={() => setAction(null)}
                    onCompleted={completed}
                />
            )}
        </>
    );
}