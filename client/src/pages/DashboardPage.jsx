import { Link } from "react-router-dom";
import { Box, Button, Paper, Stack, Typography } from "@mui/material";

import { getSession } from "../utils/authSession";

const DashboardPage = () => {
    const session = getSession();
    const role = session?.user?.role;

    const dashboardTitles = {
        Customer: "Customer Dashboard",
        Manager: "Manager Dashboard",
        Technician: "Technician Dashboard",
        "Inventory Officer": "Inventory Officer Dashboard",
        "Delivery Staff": "Delivery Staff Dashboard",
        Admin: "Admin Dashboard",
    };

    const canAccessInventory = [
        "Inventory Officer",
        "Manager",
        "Admin",
    ].includes(role);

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
                sx={{ maxWidth: 1200, mx: "auto" }}
            >
                <Typography variant="h4" component="h1">
                    Welcome to RepairLoop!
                </Typography>

                <Paper sx={{ p: 3 }}>
                    <Stack spacing={2}>
                        <Typography variant="h5" component="h2">
                            {dashboardTitles[role] || "Dashboard"}
                        </Typography>

                        <Typography>
                            You have successfully logged in.
                        </Typography>

                        {session?.user?.fullName && (
                            <Typography variant="body2">
                                Signed in as {session.user.fullName}
                                {" · "}
                                {role}
                            </Typography>
                        )}

                        {canAccessInventory && (
                            <Stack
                                direction={{ xs: "column", sm: "row" }}
                                spacing={2}
                            >
                                <Button
                                    component={Link}
                                    to="/inventory"
                                    variant="outlined"
                                >
                                    Inventory
                                </Button>

                                <Button
                                    component={Link}
                                    to="/purchase-orders"
                                    variant="outlined"
                                >
                                    Purchase Orders
                                </Button>

                                <Button
                                    component={Link}
                                    to="/supplier-claims"
                                    variant="contained"
                                    sx={{
                                        bgcolor: "#45142A",
                                        "&:hover": {
                                            bgcolor: "#321020",
                                        },
                                    }}
                                >
                                    Supplier Claims
                                </Button>
                            </Stack>
                        )}
                    </Stack>
                </Paper>
            </Stack>
        </Box>
    );
};

export default DashboardPage;