import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
    Alert,
    Box,
    Button,
    CircularProgress,
    MenuItem,
    Pagination,
    Paper,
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

import CreateReplenishmentPlanDialog from "../components/CreateReplenishmentPlanDialog";
import ReplenishmentPlanDetailsDialog from "../components/ReplenishmentPlanDetailsDialog";

import {
    createReplenishmentService,
} from "../services/replenishmentService";

import { getSession } from "../utils/authSession";

import {
    formatReplenishmentDate,
    replenishmentButtonStyle,
    replenishmentError,
} from "../utils/replenishmentUtils";

export default function ReplenishmentPlansPage() {
    const [session] = useState(() => getSession());

    const api = useMemo(
        () => createReplenishmentService(session?.token),
        [session?.token]
    );

    const [context, setContext] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [status, setStatus] = useState("");
    const [page, setPage] = useState(1);
    const [revision, setRevision] = useState(0);
    const [creating, setCreating] = useState(false);
    const [selectedPlanId, setSelectedPlanId] = useState(null);

    useEffect(() => {
        let active = true;

        Promise.all([
            api.getSession(),
            api.listPlans({
                page,
                limit: 10,
                ...(status ? { status } : {}),
            }),
        ])
            .then(([staffSession, plans]) => {
                if (!active) return;

                setContext({
                    session: staffSession,
                    plans,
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
    }, [api, status, page, revision]);

    const refresh = () => {
        setLoading(true);
        setError("");
        setRevision((current) => current + 1);
    };

    const created = (plan) => {
        setCreating(false);
        setSelectedPlanId(plan._id);
        setMessage("Restocking plan created. Manager review is required.");
        refresh();
    };

    const plans = context?.plans?.data || [];
    const pagination = context?.plans?.pagination;
    const staff = context?.session?.user;

    const canPrepare =
        context?.session?.permissions?.canPreparePlans === true;

    return (
        <Box
            sx={{
                minHeight: "100vh",
                bgcolor: "#FFF8F0",
                color: "#45142A",
                py: 4,
                px: { xs: 2, md: 4 },
            }}
        >
            <Stack
                spacing={3}
                sx={{ maxWidth: 1400, mx: "auto" }}
            >
                <Stack spacing={1}>
                    <Typography variant="h4" component="h1">
                        Stock Replenishment Planning
                    </Typography>

                    <Typography>
                        Review stock and repair usage, prepare restocking
                        plans, and track their approval and purchase orders.
                    </Typography>

                    {staff && (
                        <Typography variant="body2">
                            Signed in as {staff.fullName}
                            {" | "}
                            {staff.role}
                        </Typography>
                    )}
                </Stack>

                <Stack
                    direction="row"
                    spacing={1}
                    sx={{ flexWrap: "wrap", rowGap: 1 }}
                >
                    <Button component={Link} to="/dashboard">
                        Dashboard
                    </Button>
                    <Button component={Link} to="/inventory">
                        Inventory
                    </Button>
                    <Button component={Link} to="/purchase-orders">
                        Purchase Orders
                    </Button>
                    <Button component={Link} to="/supplier-claims">
                        Supplier Claims
                    </Button>
                </Stack>

                <Alert severity="info">
                    Plans do not change stock or place orders.
                    Approved plans can be used to prepare purchase
                    orders, which follow the existing F6 approval
                    and delivery process.
                </Alert>

                {message && (
                    <Alert
                        severity="success"
                        onClose={() => setMessage("")}
                    >
                        {message}
                    </Alert>
                )}

                {error && <Alert severity="error">{error}</Alert>}

                <Paper sx={{ p: 2 }}>
                    <Stack
                        direction={{ xs: "column", sm: "row" }}
                        spacing={2}
                    >
                        <TextField
                            select
                            label="Plan status"
                            value={status}
                            disabled={loading}
                            sx={{ minWidth: 220 }}
                            onChange={(event) => {
                                setStatus(event.target.value);
                                setPage(1);
                                setLoading(true);
                            }}
                        >
                            <MenuItem value="">All statuses</MenuItem>
                            <MenuItem value="PENDING">Pending</MenuItem>
                            <MenuItem value="APPROVED">Approved</MenuItem>
                            <MenuItem value="REJECTED">Rejected</MenuItem>
                        </TextField>

                        <Button disabled={loading} onClick={refresh}>
                            Refresh
                        </Button>

                        {canPrepare && (
                            <Button
                                variant="contained"
                                sx={replenishmentButtonStyle}
                                disabled={loading}
                                onClick={() => setCreating(true)}
                            >
                                Create Restocking Plan
                            </Button>
                        )}
                    </Stack>
                </Paper>

                {loading ? (
                    <CircularProgress size={28} />
                ) : context ? (
                    <>
                        <Typography>
                            {pagination.total} matching plans.
                            Times shown in Bangladesh time.
                        </Typography>

                        <TableContainer component={Paper}>
                            <Table sx={{ minWidth: 850 }}>
                                <TableHead>
                                    <TableRow>
                                        <TableCell>Plan / Date</TableCell>
                                        <TableCell>Title / Parts</TableCell>
                                        <TableCell>Created By</TableCell>
                                        <TableCell>Status</TableCell>
                                        <TableCell>Actions</TableCell>
                                    </TableRow>
                                </TableHead>

                                <TableBody>
                                    {plans.length === 0 && (
                                        <TableRow>
                                            <TableCell colSpan={5}>
                                                No plans match this filter.
                                            </TableCell>
                                        </TableRow>
                                    )}

                                    {plans.map((plan) => (
                                        <TableRow key={plan._id}>
                                            <TableCell
                                                sx={{
                                                    maxWidth: 300,
                                                    overflowWrap: "anywhere",
                                                }}
                                            >
                                                <Typography variant="body2">
                                                    {plan.planNumber}
                                                </Typography>

                                                <Typography
                                                    variant="caption"
                                                    component="div"
                                                >
                                                    {formatReplenishmentDate(
                                                        plan.createdAt
                                                    )}
                                                </Typography>
                                            </TableCell>

                                            <TableCell>
                                                <Typography>
                                                    {plan.title}
                                                </Typography>

                                                <Typography
                                                    variant="body2"
                                                    sx={{ maxWidth: 400 }}
                                                >
                                                    {plan.items
                                                        .map(
                                                            (item) =>
                                                                `${item.partName}: ${item.plannedQuantity}`
                                                        )
                                                        .join(", ")}
                                                </Typography>
                                            </TableCell>

                                            <TableCell>
                                                {plan.createdBy?.fullName || "-"}
                                            </TableCell>

                                            <TableCell>
                                                {plan.status}
                                            </TableCell>

                                            <TableCell>
                                                <Button
                                                    onClick={() =>
                                                        setSelectedPlanId(
                                                            plan._id
                                                        )
                                                    }
                                                >
                                                    Details
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                        </TableContainer>

                        {pagination.pages > 1 && (
                            <Pagination
                                count={pagination.pages}
                                page={page}
                                onChange={(_, nextPage) => {
                                    setPage(nextPage);
                                    setLoading(true);
                                }}
                            />
                        )}
                    </>
                ) : null}
            </Stack>

            {creating && (
                <CreateReplenishmentPlanDialog
                    api={api}
                    onClose={() => setCreating(false)}
                    onCreated={created}
                />
            )}

            {selectedPlanId && (
                <ReplenishmentPlanDetailsDialog
                    key={selectedPlanId}
                    api={api}
                    planId={selectedPlanId}
                    onClose={() => setSelectedPlanId(null)}
                    onChanged={refresh}
                />
            )}
        </Box>
    );
}