import { Link } from "react-router-dom";
import { Box, Button, Paper, Stack, Typography } from "@mui/material";

import { getSession } from "../utils/authSession";

const dashboardTitles = {
    Customer: "Customer Dashboard",
    Manager: "Manager Dashboard",
    Technician: "Technician Dashboard",
    "Inventory Officer": "Inventory Officer Dashboard",
    "Delivery Staff": "Delivery Staff Dashboard",
    Admin: "Admin Dashboard",
};

const staffLinks = [
    { label: "Inventory", path: "/inventory" },
    { label: "Purchase Orders", path: "/purchase-orders" },
    { label: "Supplier Claims", path: "/supplier-claims" },
    { label: "Stock Replenishment", path: "/replenishment-plans" },
];

const DashboardPage = () => {
    const session = getSession();
    const role = session?.user?.role;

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
            <Stack spacing={3} sx={{ maxWidth: 1200, mx: "auto" }}>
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
                                {" | "}
                                {role}
                            </Typography>
                        )}

                        {canAccessInventory && (
                            <Stack
                                direction="row"
                                spacing={2}
                                sx={{ flexWrap: "wrap", rowGap: 2 }}
                            >
                                {staffLinks.map((link) => (
                                    <Button
                                        key={link.path}
                                        component={Link}
                                        to={link.path}
                                        variant="outlined"
                                    >
                                        {link.label}
                                    </Button>
                                ))}
                            </Stack>
                        )}
                    </Stack>
                </Paper>
            </Stack>
        </Box>
    );
};

export default DashboardPage;