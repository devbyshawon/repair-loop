import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Container,
  CssBaseline,
  Stack,
  Typography,
} from "@mui/material";

import { getSession, clearSession } from "../../utils/authSession";
import MyLoanAgreements from "../../features/loan-devices/MyLoanAgreements";
import LoanDevicePool from "../../features/loan-devices/LoanDevicePool";
import LoanRequestDialog from "../../features/loan-devices/LoanRequestDialog";
import MyLoanRequests from "../../features/loan-devices/MyLoanRequests";

function LoanDevicesPage() {
  const [session, setSession] = useState(getSession);
  const [selectedDevice, setSelectedDevice] = useState(null);
  const [notice, setNotice] = useState("");
  const [requestRefresh, setRequestRefresh] = useState(0);

  const isCustomer = session?.user.role === "Customer";

  function handleSignOut() {
    clearSession();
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
                Browse temporary replacement devices and manage your loans.
              </Typography>
              <Button href="/dashboard" variant="outlined" sx={{ mt: 2 }}>
                Back to dashboard
              </Button>
            </Box>

            {session ? (
              <Stack spacing={2}>
                <Alert severity="success">
                  Signed in as {session.user.fullName}
                  {" "}({session.user.role})
                </Alert>

                {!isCustomer && (
                  <Alert severity="info">
                    Loan requests and personal agreements are available
                    to Customer accounts.
                  </Alert>
                )}

                <Button
                  variant="outlined"
                  onClick={handleSignOut}
                  sx={{ alignSelf: "flex-start" }}
                >
                  Sign out
                </Button>
              </Stack>
            ) : (
              <Stack spacing={2}>
                <Alert severity="info">
                  Sign in to request a device and view your loans.
                </Alert>

                <Button
                  variant="contained"
                  href="/login"
                  sx={{ alignSelf: "flex-start" }}
                >
                  Sign in
                </Button>
              </Stack>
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
              onRequest={isCustomer ? handleSelectDevice : undefined}
            />

            {isCustomer && (
              <MyLoanRequests
                key={session.user.id}
                token={session.token}
                refreshKey={requestRefresh}
              />
            )}

            {isCustomer && (
              <MyLoanAgreements
                key={session.user.id}
                token={session.token}
              />
            )}

            {isCustomer && selectedDevice && (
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

export default LoanDevicesPage;
