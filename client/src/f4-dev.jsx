import React from "react";
import ReactDOM from "react-dom/client";
import {
  Box,
  Container,
  CssBaseline,
  Stack,
  Typography,
} from "@mui/material";

import LoanDevicePool from "./features/loan-devices/LoanDevicePool";

function LoanDevelopmentPage() {
  return (
    <>
      <CssBaseline />

      <Box sx={{ minHeight: "100vh", bgcolor: "grey.100", py: 5 }}>
        <Container maxWidth="lg">
          <Stack spacing={4}>
            <Box>
              <Typography variant="h4" component="h1" gutterBottom>
                Temporary Device Lending
              </Typography>

              <Typography color="text.secondary">
                RepairLoop — Feature 4 development
              </Typography>
            </Box>

            <LoanDevicePool />
          </Stack>
        </Container>
      </Box>
    </>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <LoanDevelopmentPage />
  </React.StrictMode>
);