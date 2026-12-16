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

import CreateSupplierClaimDialog from "../components/CreateSupplierClaimDialog";
import SupplierClaimDetailsDialog from "../components/SupplierClaimDetailsDialog";

import { getSession } from "../utils/authSession";
import { createSupplierClaimService } from "../services/supplierClaimService";

import {
    claimButtonStyle,
    claimErrorMessage,
    claimLabel,
    formatClaimDate,
} from "../utils/supplierClaimUtils";

export default function SupplierClaimsPage() {
    const [token] = useState(() => getSession()?.token);

    const api = useMemo(
        () => createSupplierClaimService(token),
        [token]
    );

    const [session, setSession] = useState(null);
    const [claims, setClaims] = useState([]);
    const [status, setStatus] = useState("");
    const [page, setPage] = useState(1);
    const [pagination, setPagination] = useState({
        total: 0,
        pages: 0,
    });

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [refresh, setRefresh] = useState(0);

    const [creating, setCreating] = useState(false);
    const [selectedClaimId, setSelectedClaimId] = useState(null);

    useEffect(() => {
        let active = true;

        const params = {
            page,
            limit: 10,
        };

        if (status) {
            params.status = status;
        }

        Promise.all([
            api.getSession(),
            api.listClaims(params),
        ])
            .then(([sessionResult, claimsResult]) => {
                if (!active) {
                    return;
                }

                setSession(sessionResult);
                setClaims(claimsResult.data);
                setPagination(claimsResult.pagination);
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
    }, [api, page, status, refresh]);

    const reload = () => {
        setLoading(true);
        setError("");
        setRefresh((value) => value + 1);
    };

    const handleCreated = (result) => {
        setCreating(false);
        setMessage(result.message || "Supplier claim created.");
        setSelectedClaimId(result.data._id);
        setPage(1);
        reload();
    };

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
                <Box>
                    <Typography variant="h4" component="h1">
                        Supplier Claims
                    </Typography>

                    <Typography sx={{ mt: 1 }}>
                        Track defective parts, supplier decisions,
                        returns, replacements and credits.
                    </Typography>

                    {session?.user && (
                        <Typography
                            variant="body2"
                            sx={{ mt: 1 }}
                        >
                            Signed in as {session.user.fullName}
                            {" · "}
                            {session.user.role}
                        </Typography>
                    )}
                </Box>

                <Stack
                    direction="row"
                    spacing={1}
                    useFlexGap
                    flexWrap="wrap"
                >
                    <Button component={Link} to="/dashboard">
                        Dashboard
                    </Button>
                    <Button component={Link} to="/inventory">
                        Inventory
                    </Button>
                    <Button
                        component={Link}
                        to="/purchase-orders"
                    >
                        Purchase Orders
                    </Button>
                </Stack>

                <Alert severity="info">
                    Supplier submissions and responses are recorded
                    manually for demonstration. This workflow does
                    not contact suppliers or process payments.
                </Alert>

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

                <Paper sx={{ p: 2 }}>
                    <Stack
                        direction={{ xs: "column", sm: "row" }}
                        spacing={2}
                        alignItems={{ sm: "center" }}
                    >
                        <TextField
                            select
                            label="Claim status"
                            value={status}
                            disabled={loading}
                            onChange={(event) => {
                                setStatus(event.target.value);
                                setPage(1);
                                setLoading(true);
                                setError("");
                            }}
                            sx={{ minWidth: 220 }}
                        >
                            <MenuItem value="">All statuses</MenuItem>

                            {[
                                "OPEN",
                                "SUBMITTED",
                                "APPROVED",
                                "REJECTED",
                                "CLOSED",
                            ].map((value) => (
                                <MenuItem
                                    key={value}
                                    value={value}
                                >
                                    {claimLabel(value)}
                                </MenuItem>
                            ))}
                        </TextField>

                        <Button
                            onClick={reload}
                            disabled={loading}
                        >
                            Refresh
                        </Button>

                        {session?.permissions?.canManageClaims && (
                            <Button
                                variant="contained"
                                sx={claimButtonStyle}
                                disabled={loading || Boolean(error)}
                                onClick={() => setCreating(true)}
                            >
                                Create Claim
                            </Button>
                        )}
                    </Stack>
                </Paper>

                {loading ? (
                    <Box sx={{ py: 4, textAlign: "center" }}>
                        <CircularProgress />
                    </Box>
                ) : (
                    !error && (
                        <>
                            <Typography>
                                {pagination.total} matching claims.
                                Times shown in Bangladesh time.
                            </Typography>

                            <TableContainer component={Paper}>
                                <Table sx={{ minWidth: 1000 }}>
                                    <TableHead>
                                        <TableRow>
                                            <TableCell>
                                                Claim / Date
                                            </TableCell>
                                            <TableCell>
                                                Part / Supplier
                                            </TableCell>
                                            <TableCell>Origin</TableCell>
                                            <TableCell>
                                                Quantities
                                            </TableCell>
                                            <TableCell>
                                                Resolution
                                            </TableCell>
                                            <TableCell>Status</TableCell>
                                            <TableCell>Actions</TableCell>
                                        </TableRow>
                                    </TableHead>

                                    <TableBody>
                                        {claims.length === 0 && (
                                            <TableRow>
                                                <TableCell colSpan={7}>
                                                    No claims match this
                                                    filter.
                                                </TableCell>
                                            </TableRow>
                                        )}

                                        {claims.map((claim) => (
                                            <TableRow key={claim._id}>
                                                <TableCell
                                                    sx={{
                                                        maxWidth: 260,
                                                        overflowWrap:
                                                            "anywhere",
                                                    }}
                                                >
                                                    {claim.claimNumber}

                                                    <Typography
                                                        variant="caption"
                                                        display="block"
                                                    >
                                                        {formatClaimDate(
                                                            claim.createdAt
                                                        )}
                                                    </Typography>
                                                </TableCell>

                                                <TableCell>
                                                    {claim.part?.name ||
                                                        "Part unavailable"}

                                                    <Typography
                                                        variant="body2"
                                                    >
                                                        {claim.supplierName}
                                                    </Typography>

                                                    <Typography
                                                        variant="caption"
                                                        display="block"
                                                        sx={{
                                                            overflowWrap:
                                                                "anywhere",
                                                        }}
                                                    >
                                                        {
                                                            claim
                                                                .purchaseOrder
                                                                ?.orderNumber
                                                        }
                                                    </Typography>
                                                </TableCell>

                                                <TableCell>
                                                    {claimLabel(
                                                        claim.origin
                                                    )}
                                                </TableCell>

                                                <TableCell>
                                                    <Typography
                                                        variant="body2"
                                                        sx={{
                                                            whiteSpace:
                                                                "nowrap",
                                                        }}
                                                    >
                                                        Claimed:{" "}
                                                        {claim.quantity}
                                                        <br />
                                                        Returned:{" "}
                                                        {claim.returnedQuantity ||
                                                            0}
                                                        <br />
                                                        Replaced:{" "}
                                                        {claim.replacementQuantity ||
                                                            0}
                                                        <br />
                                                        Credited:{" "}
                                                        {claim.creditedQuantity ||
                                                            0}
                                                    </Typography>
                                                </TableCell>

                                                <TableCell>
                                                    <Typography
                                                        variant="body2"
                                                    >
                                                        Requested:{" "}
                                                        {claimLabel(
                                                            claim.requestedResolution
                                                        )}
                                                        <br />
                                                        Approved:{" "}
                                                        {claimLabel(
                                                            claim.approvedResolution
                                                        )}
                                                    </Typography>
                                                </TableCell>

                                                <TableCell>
                                                    {claimLabel(
                                                        claim.status
                                                    )}
                                                </TableCell>

                                                <TableCell>
                                                    <Button
                                                        onClick={() =>
                                                            setSelectedClaimId(
                                                                claim._id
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

            {creating && (
                <CreateSupplierClaimDialog
                    api={api}
                    onClose={() => {
                        setCreating(false);
                        reload();
                    }}
                    onCreated={handleCreated}
                />
            )}

            {selectedClaimId && (
                <SupplierClaimDetailsDialog
                    api={api}
                    claimId={selectedClaimId}
                    permissions={session?.permissions}
                    onClose={() => setSelectedClaimId(null)}
                    onChanged={reload}
                />
            )}
        </Box>
    );
}