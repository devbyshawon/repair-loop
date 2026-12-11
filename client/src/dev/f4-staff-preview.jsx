import React, { useCallback, useEffect, useState } from "react";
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

import API from "../services/authService";
import { getSession, clearSession } from "../utils/authSession";
import LoanDeviceManagement from "../features/loan-devices/LoanDeviceManagement";

if (!import.meta.env.DEV) {
  throw new Error("This development page is available during development only.");
}

function errorMessage(error) {
  return error.response?.data?.message || error.message || "Unable to complete the request.";
}

function LoanPoolPage() {
  const [session, setSession] = useState(getSession);
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [accessBlocked, setAccessBlocked] = useState(false);

  const hasStaffRole = ["Manager", "Admin"].includes(session?.user.role);
  const canManage = hasStaffRole && !accessBlocked;

  const handleAccessError = useCallback((requestError) => {
    if ([401, 403].includes(requestError.response?.status)) {
      setAccessBlocked(true);
      setDevices([]);
      setError(errorMessage(requestError));
    }
  }, []);

  const loadDevices = useCallback(async (signal) => {
    setLoading(true);
    setError("");

    try {
      const { data } = await API.get("/loan-devices/manage", { signal });
      if (signal?.aborted) return;
      if (!data.success || !Array.isArray(data.devices)) {
        throw new Error("The server returned an invalid loan-device list.");
      }
      setDevices(data.devices);
    } catch (requestError) {
      if (!signal?.aborted) {
        setError(errorMessage(requestError));
        handleAccessError(requestError);
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [handleAccessError]);

  useEffect(() => {
    if (!canManage) return undefined;
    const controller = new AbortController();
    loadDevices(controller.signal);
    return () => controller.abort();
  }, [canManage, loadDevices]);

  async function handleCreate(details) {
    setNotice("");
    try {
      const { data } = await API.post("/loan-devices", details);
      if (!data.success || !data.device?._id) {
        throw new Error("The server did not confirm the new device.");
      }
      setDevices((current) => [data.device, ...current]);
      setNotice("Loan device added.");
    } catch (requestError) {
      handleAccessError(requestError);
      throw new Error(errorMessage(requestError));
    }
  }

  async function handleUpdate(deviceId, details) {
    setNotice("");
    try {
      const { data } = await API.patch(
        `/loan-devices/${encodeURIComponent(deviceId)}`,
        details
      );
      if (!data.success || !data.device?._id) {
        throw new Error("The server did not confirm the updated device.");
      }
      setDevices((current) => current.map((device) =>
        device._id === deviceId ? data.device : device
      ));
      setNotice("Loan device updated.");
    } catch (requestError) {
      handleAccessError(requestError);
      throw new Error(errorMessage(requestError));
    }
  }

  function handleSignOut() {
    clearSession();
    setSession(null);
    setDevices([]);
    setLoading(false);
    setError("");
    setNotice("");
    setAccessBlocked(false);
  }

  return (
    <>
      <CssBaseline />
      <Box sx={{ minHeight: "100vh", bgcolor: "grey.100", py: 5 }}>
        <Container maxWidth="lg">
          <Stack spacing={3}>
            <Typography variant="h4" component="h1">
              Loan Device Administration
            </Typography>

            {session ? (
              <Stack spacing={2}>
                <Alert severity="info">
                  Signed in as {session.user.fullName} ({session.user.role})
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
              <Alert severity="info">
                Sign in to manage loan devices.
              </Alert>
            )}

            {!canManage && (
              <Stack spacing={2}>
                {session && (
                  <Alert severity="warning">
                    This page requires an active Manager or Admin account.
                    Sign in again with an authorized account to continue.
                  </Alert>
                )}
                {error && <Alert severity="error">{error}</Alert>}
                <Button
                  variant="contained"
                  href="/login"
                  sx={{ alignSelf: "flex-start" }}
                >
                  Go to shared login
                </Button>
              </Stack>
            )}

            {canManage && (
              <>
                {notice && (
                  <Alert severity="success" onClose={() => setNotice("")}>
                    {notice}
                  </Alert>
                )}
                <LoanDeviceManagement
                  devices={devices}
                  loading={loading}
                  error={error}
                  onRefresh={() => loadDevices()}
                  onCreate={handleCreate}
                  onUpdate={handleUpdate}
                />
              </>
            )}
          </Stack>
        </Container>
      </Box>
    </>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <LoanPoolPage />
  </React.StrictMode>
);
