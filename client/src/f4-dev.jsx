import React, { useState } from "react";
import ReactDOM from "react-dom/client";
import {
  Alert,
  Box,
  Button,
  Container,
  CssBaseline,
  Stack,
  Typography,
} from "@mui/material";
import MyLoanAgreements from "./features/loan-devices/MyLoanAgreements";
import LoanDevelopmentLogin from "./dev/LoanDevelopmentLogin";
import LoanDevicePool from "./features/loan-devices/LoanDevicePool";
import LoanRequestDialog from "./features/loan-devices/LoanRequestDialog";
import MyLoanRequests from "./features/loan-devices/MyLoanRequests";

function LoanDevelopmentPage() {
  const [session, setSession] = useState(null);
  const [selectedDevice, setSelectedDevice] = useState(null);
  const [notice, setNotice] = useState("");
  const [requestRefresh, setRequestRefresh] = useState(0);

  function handleSignOut() {
    setSelectedDevice(null);
    setNotice("");
    setSession(null);
  }

  function handleSelectDevice(device) {
    setNotice("");
    setSelectedDevice(device);
  }

  function handleRequestSubmitted() {
    setSelectedDevice(null);
    setNotice("Loan request submitted. Approval is pending.");
    setRequestRefresh((value) => value + 1);
  }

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

            {session ? (
              <Stack spacing={2}>
                <Alert severity="success">
                  Signed in as {session.user.fullName}
                </Alert>

                <Button
                  variant="outlined"
                  onClick={handleSignOut}
                  sx={{ alignSelf: "flex-start" }}
                >
                  Sign out
                </Button>
              </Stack>
            ) : (
              <LoanDevelopmentLogin onSignedIn={setSession} />
            )}

            {notice && (
              <Alert
                severity="success"
                onClose={() => setNotice("")}
              >
                {notice}
              </Alert>
            )}

            <LoanDevicePool
              onRequest={session ? handleSelectDevice : undefined}
            />

            {session && (
  <MyLoanRequests
    key={session.user.id}
    token={session.token}
    refreshKey={requestRefresh}
  />
)}

{session && (
  <MyLoanAgreements
    key={session.user.id}
    token={session.token}
  />
)}

            {session && selectedDevice && (
              <LoanRequestDialog
                key={selectedDevice._id}
                device={selectedDevice}
                session={session}
                onClose={() => setSelectedDevice(null)}
                onSubmitted={handleRequestSubmitted}
              />
            )}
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