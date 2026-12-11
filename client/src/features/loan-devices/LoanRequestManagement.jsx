import { useEffect, useState } from "react";
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions,
  DialogContent, DialogTitle, MenuItem, Paper, Stack, Table,
  TableBody, TableCell, TableContainer, TableHead, TableRow,
  TextField, Typography,
} from "@mui/material";
import API from "../../services/authService";

const PAGE_SIZE = 10;
const statusColors = {
  Pending: "warning",
  Approved: "success",
  Rejected: "error",
  Cancelled: "default",
};

function errorMessage(error) {
  return error.response?.data?.message || error.message || "Unable to complete the request.";
}

function LoanDecisionDialog({ request, mode, onConfirm, onClose }) {
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const approving = mode === "approve";
  const maximum = approving ? 4000 : 1000;

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    const value = text.trim();
    if (!value || value.length > maximum) {
      setError(`Enter 1 to ${maximum} characters.`);
      return;
    }
    setError("");
    setSaving(true);
    try {
      await onConfirm(value);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open fullWidth maxWidth="sm" onClose={() => { if (!saving) onClose(); }}>
      <Box component="form" onSubmit={handleSubmit}>
        <DialogTitle>{approving ? "Approve loan request" : "Reject loan request"}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            <Typography fontWeight={600}>
              {request.device?.name || "Device unavailable"}
            </Typography>
            <Typography variant="body2">
              Requested by {request.contactName} ({request.contactPhone})
            </Typography>
            {approving && (
              <Alert severity="info">
                Approval reserves this device. The issue date, due date and handover
                condition will be recorded when the device is issued.
              </Alert>
            )}
            {error && <Alert severity="error">{error}</Alert>}
            <TextField
              label={approving ? "Lending terms" : "Rejection reason"}
              value={text}
              onChange={(event) => setText(event.target.value)}
              multiline
              minRows={4}
              fullWidth
              required
              disabled={saving}
              helperText={`Required. Maximum ${maximum} characters.`}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button type="button" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button
            type="submit"
            variant="contained"
            color={approving ? "primary" : "error"}
            disabled={saving || !text.trim()}
          >
            {saving ? "Saving..." : approving ? "Approve and reserve" : "Reject request"}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

function LoanRequestManagement({ refreshKey = 0, onDecision, onAccessDenied }) {
  const [result, setResult] = useState({ key: "", requests: [], total: 0, error: "" });
  const [status, setStatus] = useState("Pending");
  const [page, setPage] = useState(1);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [notice, setNotice] = useState("");
  const [decision, setDecision] = useState(null);

  const requestKey = `${status}:${page}:${reloadVersion}:${refreshKey}`;
  const requests = result.requests;
  const total = result.total;
  const loading = result.key !== requestKey;
  const error = loading ? "" : result.error;

  useEffect(() => {
    const controller = new AbortController();

    async function loadRequests() {
      try {
        const { data } = await API.get("/loan-requests/manage", {
          params: { status, page, limit: PAGE_SIZE },
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (!data.success || !Array.isArray(data.requests)) {
          throw new Error("The server returned an invalid request list.");
        }
        const lastPage = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setResult({ key: requestKey, requests: data.requests, total: data.total, error: "" });
      } catch (requestError) {
        if (!controller.signal.aborted) {
          setResult({ key: requestKey, requests: [], total: 0, error: errorMessage(requestError) });
          onAccessDenied?.(requestError);
        }
      }
    }

    loadRequests();
    return () => controller.abort();
  }, [status, page, requestKey, onAccessDenied]);

  function openDecision(request, mode) {
    setNotice("");
    setDecision({ request, mode });
  }

  async function submitDecision(text) {
    const { request, mode } = decision;
    let message;
    try {
      const { data } = await API.post(
        `/loan-requests/${encodeURIComponent(request._id)}/${mode}`,
        mode === "approve" ? { lendingTerms: text } : { reason: text }
      );
      if (!data.success) throw new Error(data.message || "The decision was not confirmed.");
      message = data.message;
    } catch (requestError) {
      onAccessDenied?.(requestError);
      throw new Error(errorMessage(requestError), { cause: requestError });
    }
    setDecision(null);
    setNotice(message || "Loan request updated.");
    setReloadVersion((value) => value + 1);
    onDecision?.();
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <Stack spacing={3}>
      <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={2}>
        <Box>
          <Typography variant="h5" component="h2">Loan Request Review</Typography>
          <Typography color="text.secondary">
            Review pending requests and view previous decisions.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center">
          <TextField
            select
            label="Request status"
            size="small"
            value={status}
            onChange={(event) => { setStatus(event.target.value); setPage(1); }}
            disabled={loading}
            sx={{ minWidth: 160 }}
          >
            {["Pending", "Approved", "Rejected", "Cancelled", "All"].map((value) => (
              <MenuItem key={value} value={value}>{value}</MenuItem>
            ))}
          </TextField>
          <Button variant="outlined" disabled={loading} onClick={() => setReloadVersion((value) => value + 1)}>
            Refresh
          </Button>
        </Stack>
      </Stack>

      {notice && <Alert severity="success" onClose={() => setNotice("")}>{notice}</Alert>}

      {loading ? (
        <CircularProgress size={24} aria-label="Loading loan requests" />
      ) : error ? (
        <Alert severity="error">{error}</Alert>
      ) : requests.length === 0 ? (
        <Alert severity="info">No loan requests match this status.</Alert>
      ) : (
        <TableContainer component={Paper} variant="outlined">
          <Table sx={{ minWidth: 900 }} aria-label="Loan request review">
            <TableHead>
              <TableRow>
                <TableCell>Device</TableCell>
                <TableCell>Customer</TableCell>
                <TableCell>Requested</TableCell>
                <TableCell>Status / decision</TableCell>
                <TableCell>Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {requests.map((request) => {
                const pending = request.status === "Pending";
                const canReserve = request.device?.status === "Available" && !request.device.activeLoan;
                return (
                  <TableRow key={request._id}>
                    <TableCell>
                      <Typography variant="body2" fontWeight={600}>
                        {request.device?.name || "Device unavailable"}
                      </Typography>
                      <Typography variant="caption" display="block">{request.device?.deviceCode}</Typography>
                      {request.device && <Chip size="small" label={request.device.status} sx={{ mt: 1 }} />}
                    </TableCell>
                    <TableCell sx={{ maxWidth: 240, overflowWrap: "anywhere" }}>
                      <Typography variant="body2">{request.contactName}</Typography>
                      <Typography variant="body2">{request.contactPhone}</Typography>
                      <Typography variant="caption">{request.customer?.email}</Typography>
                      {request.notes && <Typography variant="body2" sx={{ mt: 1, whiteSpace: "pre-wrap" }}>{request.notes}</Typography>}
                    </TableCell>
                    <TableCell>{new Date(request.createdAt).toLocaleString()}</TableCell>
                    <TableCell sx={{ maxWidth: 260, overflowWrap: "anywhere" }}>
                      <Chip size="small" label={request.status} color={statusColors[request.status] || "default"} />
                      {request.decisionReason && (
                        <Typography variant="body2" sx={{ mt: 1, whiteSpace: "pre-wrap" }}>{request.decisionReason}</Typography>
                      )}
                      {request.reviewedAt && (
                        <Typography variant="caption" display="block" sx={{ mt: 1 }}>
                          Reviewed: {new Date(request.reviewedAt).toLocaleString()}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      {pending ? (
                        <Stack spacing={1} alignItems="flex-start">
                          <Button size="small" variant="contained" disabled={!canReserve} onClick={() => openDecision(request, "approve")}>
                            Approve
                          </Button>
                          <Button size="small" variant="outlined" color="error" onClick={() => openDecision(request, "reject")}>
                            Reject
                          </Button>
                          {!canReserve && <Typography variant="caption">Device unavailable for reservation.</Typography>}
                        </Stack>
                      ) : (
                        <Typography variant="body2" color="text.secondary">Decision recorded</Typography>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {!error && (
        <Stack direction="row" spacing={2} alignItems="center" justifyContent="flex-end">
          <Typography variant="body2">{total} request(s) - Page {page} of {pageCount}</Typography>
          <Button disabled={loading || page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
          <Button disabled={loading || page >= pageCount} onClick={() => setPage((value) => value + 1)}>Next</Button>
        </Stack>
      )}

      {decision && (
        <LoanDecisionDialog
          key={`${decision.request._id}-${decision.mode}`}
          request={decision.request}
          mode={decision.mode}
          onConfirm={submitDecision}
          onClose={() => setDecision(null)}
        />
      )}
    </Stack>
  );
}

export default LoanRequestManagement;
