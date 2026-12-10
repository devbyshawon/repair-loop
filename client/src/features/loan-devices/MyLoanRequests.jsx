import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Paper,
  Stack,
  Typography,
} from "@mui/material";

const statusColors = {
  Pending: "warning",
  Approved: "success",
  Rejected: "error",
  Cancelled: "default",
};

function MyLoanRequests({ token, refreshKey }) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadRequests() {
      setLoading(true);
      setError("");

      try {
        const response = await fetch(
          "http://localhost:1660/api/loan-requests/mine",
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            signal: controller.signal,
          }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.message || "Unable to load your requests.");
        }

        if (!controller.signal.aborted) {
          setRequests(data.requests);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err.message || "Unable to connect to the server.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadRequests();

    return () => controller.abort();
  }, [token, refreshKey, reload]);

  return (
    <Stack spacing={2}>
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="center"
        spacing={2}
      >
        <Typography variant="h5" component="h2">
          My Loan Requests
        </Typography>

        <Button
          variant="outlined"
          onClick={() => setReload((value) => value + 1)}
          disabled={loading}
        >
          Refresh
        </Button>
      </Stack>

      {loading ? (
        <Box>
          <CircularProgress size={24} aria-label="Loading requests" />
        </Box>
      ) : error ? (
        <Alert severity="error">{error}</Alert>
      ) : requests.length === 0 ? (
        <Alert severity="info">
          You have not submitted any loan requests yet.
        </Alert>
      ) : (
        requests.map((request) => (
          <Paper key={request._id} variant="outlined" sx={{ p: 3 }}>
            <Stack spacing={2}>
              <Stack
                direction={{ xs: "column", sm: "row" }}
                justifyContent="space-between"
                alignItems={{ xs: "flex-start", sm: "center" }}
                spacing={1}
              >
                <Typography variant="h6" component="h3">
                  {request.device?.name || "Device no longer listed"}
                </Typography>

                <Chip
                  label={request.status}
                  color={statusColors[request.status] || "default"}
                  size="small"
                />
              </Stack>

              <Typography variant="body2" color="text.secondary">
                {request.device?.deviceCode || "Device code unavailable"}
              </Typography>

              <Typography variant="body2">
                <strong>Contact:</strong> {request.contactName}
                {" — "}
                {request.contactPhone}
              </Typography>

              <Typography variant="body2">
                <strong>Submitted:</strong>{" "}
                {new Date(request.createdAt).toLocaleString()}
              </Typography>

              {request.notes && (
                <Typography
                  variant="body2"
                  sx={{ overflowWrap: "anywhere" }}
                >
                  <strong>Notes:</strong> {request.notes}
                </Typography>
              )}

              {request.decisionReason && (
                <Typography variant="body2">
                  <strong>Decision reason:</strong>{" "}
                  {request.decisionReason}
                </Typography>
              )}
            </Stack>
          </Paper>
        ))
      )}
    </Stack>
  );
}

export default MyLoanRequests;