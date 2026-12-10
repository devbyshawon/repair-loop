import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Chip,
  CircularProgress,
  Paper,
  Stack,
  Typography,
} from "@mui/material";

const PAGE_SIZE = 10;

const statusColors = {
  Reserved: "info",
  Issued: "primary",
  ReturnRequested: "warning",
  AwaitingInspection: "warning",
  Returned: "success",
  Cancelled: "default",
};

function formatDate(value) {
  return value ? new Date(value).toLocaleString() : "Not recorded";
}

function MyLoanAgreements({ token }) {
  const [agreements, setAgreements] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");

  const actionController = useRef(null);

  useEffect(() => {
    return () => actionController.current?.abort();
  }, [token]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadAgreements() {
      setLoading(true);
      setError("");

      try {
        const response = await fetch(
          `http://localhost:1660/api/loan-agreements/mine?page=${page}&limit=${PAGE_SIZE}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
            signal: controller.signal,
          }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.message || "Unable to load your agreements.");
        }

        if (!controller.signal.aborted) {
          setAgreements(data.agreements);
          setTotal(data.total);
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

    loadAgreements();

    return () => controller.abort();
  }, [token, page, reload]);

  async function handleReturnRequest(agreementId) {
    if (actionController.current) return;

    const controller = new AbortController();
    actionController.current = controller;

    setBusyId(agreementId);
    setActionError("");
    setNotice("");

    try {
      const response = await fetch(
        `http://localhost:1660/api/loan-agreements/${agreementId}/return-request`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to request a return.");
      }

      if (!controller.signal.aborted) {
        setNotice(data.message);
        setReload((value) => value + 1);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setActionError(err.message || "Unable to connect to the server.");
      }
    } finally {
      if (!controller.signal.aborted) {
        setBusyId("");
      }

      if (actionController.current === controller) {
        actionController.current = null;
      }
    }
  }

  return (
    <Stack spacing={2}>
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="center"
        spacing={2}
      >
        <Typography variant="h5" component="h2">
          My Loan Agreements
        </Typography>

        <Button
          variant="outlined"
          onClick={() => setReload((value) => value + 1)}
          disabled={loading || Boolean(busyId)}
        >
          Refresh
        </Button>
      </Stack>

      {notice && <Alert severity="success">{notice}</Alert>}
      {actionError && <Alert severity="error">{actionError}</Alert>}

      {loading ? (
        <CircularProgress size={24} aria-label="Loading agreements" />
      ) : error ? (
        <Alert severity="error">{error}</Alert>
      ) : agreements.length === 0 ? (
        <Alert severity="info">
          You have no loan agreements on this page.
          Loan agreements are created when requests are approved.
        </Alert>
      ) : (
        agreements.map((agreement) => (
          <Paper key={agreement._id} variant="outlined" sx={{ p: 3 }}>
            <Stack spacing={2}>
              <Typography variant="h6" component="h3">
                {agreement.device?.name || "Device no longer listed"}
              </Typography>

              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                <Chip
                  label={agreement.status}
                  color={statusColors[agreement.status] || "default"}
                  size="small"
                />

                {agreement.isOverdue && (
                  <Chip label="Overdue" color="error" size="small" />
                )}

                {agreement.wasReturnedLate && (
                  <Chip label="Returned late" color="warning" size="small" />
                )}
              </Stack>

              <Typography variant="body2">
                <strong>Issued:</strong> {formatDate(agreement.issuedAt)}
              </Typography>

              <Typography variant="body2">
                <strong>Due:</strong> {formatDate(agreement.dueDate)}
              </Typography>

              <Typography variant="body2">
                <strong>Received at centre:</strong>{" "}
                {formatDate(agreement.receivedAt)}
              </Typography>

              <Typography
                variant="body2"
                sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
              >
                <strong>Lending terms:</strong> {agreement.lendingTerms}
              </Typography>

              {agreement.handoverCondition && (
                <Typography variant="body2">
                  <strong>Condition at handover:</strong>{" "}
                  {agreement.handoverCondition.condition}
                  <br />
                  <strong>Accessories at handover:</strong>{" "}
                  {agreement.handoverCondition.accessories.join(", ") ||
                    "None listed"}
                </Typography>
              )}

              {agreement.discrepancies && (
                <Typography variant="body2">
                  <strong>Inspection notes:</strong>{" "}
                  {agreement.discrepancies}
                </Typography>
              )}

              {agreement.status === "Issued" && !agreement.closedAt && (
                <Button
                  variant="contained"
                  onClick={() => handleReturnRequest(agreement._id)}
                  disabled={Boolean(busyId)}
                  sx={{ alignSelf: "flex-start" }}
                >
                  {busyId === agreement._id
                    ? "Requesting…"
                    : "Request return"}
                </Button>
              )}
            </Stack>
          </Paper>
        ))
      )}

      {!loading && !error && total > 0 && (
        <Stack direction="row" spacing={2} alignItems="center">
          <Button
            onClick={() => setPage((value) => value - 1)}
            disabled={page === 1 || Boolean(busyId)}
          >
            Previous
          </Button>

          <Typography variant="body2">
            Page {page} of {Math.ceil(total / PAGE_SIZE)}
          </Typography>

          <Button
            onClick={() => setPage((value) => value + 1)}
            disabled={page * PAGE_SIZE >= total || Boolean(busyId)}
          >
            Next
          </Button>
        </Stack>
      )}
    </Stack>
  );
}

export default MyLoanAgreements;