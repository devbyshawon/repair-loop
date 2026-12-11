import { useEffect, useState } from "react";
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions,
  DialogContent, DialogTitle, MenuItem, Paper, Stack, TextField, Typography,
} from "@mui/material";
import API from "../../services/authService";
import { LoanReceiptDialog, LoanInspectionDialog } from "./LoanReturnDialogs";

const PAGE_SIZE = 10;
const statusLabels = {
  Reserved: "Reserved", Issued: "Issued", ReturnRequested: "Return requested",
  AwaitingInspection: "Awaiting inspection", Returned: "Returned",
  Cancelled: "Cancelled", Overdue: "Overdue", All: "All agreements",
};
const statusColors = {
  Reserved: "warning", Issued: "info", ReturnRequested: "warning",
  AwaitingInspection: "warning", Returned: "success", Cancelled: "default",
};
function errorMessage(error) {
  return error.response?.data?.message || error.message || "Unable to complete the request.";
}
function formatDate(value) {
  return value ? new Date(value).toLocaleString() : "Not recorded";
}
function defaultDueDate() {
  const date = new Date(Date.now() + 7 * 86400000);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function LoanIssueDialog({ agreement, onConfirm, onClose }) {
  const [dueDate, setDueDate] = useState(defaultDueDate);
  const [condition, setCondition] = useState(agreement.device?.condition || "Good");
  const [notes, setNotes] = useState(agreement.device?.conditionNotes || "");
  const [accessories, setAccessories] = useState((agreement.device?.accessories || []).join("\n"));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    const parsedDueDate = new Date(dueDate);
    const items = accessories.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
    if (!dueDate || Number.isNaN(parsedDueDate.getTime()) || parsedDueDate.getTime() <= Date.now()) {
      setError("Choose a due date and time after the current time.");
      return;
    }
    if (notes.trim().length > 2000) {
      setError("Condition notes must contain no more than 2000 characters.");
      return;
    }
    if (items.length > 50 || items.some((item) => item.length > 100)) {
      setError("Enter at most 50 accessories, with no more than 100 characters per item.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await onConfirm({
        dueDate: parsedDueDate.toISOString(),
        handoverCondition: { condition, notes: notes.trim(), accessories: items },
      });
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open fullWidth maxWidth="sm" onClose={() => { if (!saving) onClose(); }}>
      <Box component="form" onSubmit={handleSubmit}>
        <DialogTitle>Issue loan device</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            <Typography fontWeight={600}>{agreement.device?.name || "Loan device"}</Typography>
            <Typography variant="body2">
              Borrower: {agreement.request?.contactName || agreement.customer?.fullName}
            </Typography>
            <Alert severity="info">
              Confirm this when handing over the device. The actual issue time is
              recorded when you save. Record the condition and accessories handed over.
            </Alert>
            {error && <Alert severity="error">{error}</Alert>}
            <TextField
              label="Due date and time"
              type="datetime-local"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
              helperText="Use your local date and time. The due time must be in the future."
              fullWidth required disabled={saving}
            />
            <TextField select label="Condition at handover" value={condition}
              onChange={(event) => setCondition(event.target.value)} fullWidth disabled={saving}>
              {["Excellent", "Good", "Fair"].map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}
            </TextField>
            <TextField label="Handover condition notes" value={notes}
              onChange={(event) => setNotes(event.target.value)} multiline minRows={3}
              fullWidth disabled={saving} helperText="Maximum 2000 characters." />
            <TextField label="Accessories handed over" value={accessories}
              onChange={(event) => setAccessories(event.target.value)} multiline minRows={3}
              fullWidth disabled={saving} helperText="Enter one accessory per line." />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button type="button" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={saving || !dueDate}>
            {saving ? "Saving..." : "Confirm issue"}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

function LoanAgreementManagement({ refreshKey = 0, onChanged, onAccessDenied }) {
  const [result, setResult] = useState({ key: "", agreements: [], total: 0, error: "" });
  const [status, setStatus] = useState("Reserved");
  const [page, setPage] = useState(1);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [notice, setNotice] = useState("");
  const [issuing, setIssuing] = useState(null);
  const [returnAction, setReturnAction] = useState(null);

  const requestKey = `${status}:${page}:${reloadVersion}:${refreshKey}`;
  const agreements = result.agreements;
  const total = result.total;
  const loading = result.key !== requestKey;
  const error = loading ? "" : result.error;

  useEffect(() => {
    const controller = new AbortController();
    async function loadAgreements() {
      try {
        const { data } = await API.get("/loan-agreements/manage", {
          params: { status, page, limit: PAGE_SIZE }, signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (!data.success || !Array.isArray(data.agreements)) {
          throw new Error("The server returned an invalid agreement list.");
        }
        const lastPage = Math.max(1, Math.ceil(data.total / PAGE_SIZE));
        if (page > lastPage) { setPage(lastPage); return; }
        setResult({ key: requestKey, agreements: data.agreements, total: data.total, error: "" });
      } catch (requestError) {
        if (!controller.signal.aborted) {
          setResult({ key: requestKey, agreements: [], total: 0, error: errorMessage(requestError) });
          onAccessDenied?.(requestError);
        }
      }
    }
    loadAgreements();
    return () => controller.abort();
  }, [status, page, requestKey, onAccessDenied]);

  async function confirmIssue(details) {
    let message;
    try {
      const { data } = await API.post(`/loan-agreements/${encodeURIComponent(issuing._id)}/issue`, details);
      if (!data.success) throw new Error(data.message || "The device issue was not confirmed.");
      message = data.message;
    } catch (requestError) {
      onAccessDenied?.(requestError);
      throw new Error(errorMessage(requestError), { cause: requestError });
    }
    setIssuing(null);
    setNotice(message || "Loan device issued.");
    setReloadVersion((value) => value + 1);
    onChanged?.();
  }

  async function confirmReturn(details) {
    const { agreement, mode } = returnAction;
    let message;
    try {
      const url = `/loan-agreements/${encodeURIComponent(agreement._id)}/${mode}`;
      const { data } = mode === "receive"
        ? await API.post(url)
        : await API.post(url, details);
      if (!data.success) throw new Error(data.message || "The return update was not confirmed.");
      message = data.message;
    } catch (requestError) {
      onAccessDenied?.(requestError);
      throw new Error(errorMessage(requestError), { cause: requestError });
    }
    setReturnAction(null);
    setNotice(message || "Return record updated.");
    setReloadVersion((value) => value + 1);
    onChanged?.();
  }

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <Stack spacing={3}>
      <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={2}>
        <Box>
          <Typography variant="h5" component="h2">Loan Agreements and Returns</Typography>
          <Typography color="text.secondary">Issue reserved devices and monitor loan status and overdue returns.</Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center">
          <TextField select label="Agreement status" size="small" value={status}
            onChange={(event) => { setStatus(event.target.value); setPage(1); }}
            disabled={loading} sx={{ minWidth: 180 }}>
            {Object.entries(statusLabels).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
          </TextField>
          <Button variant="outlined" disabled={loading} onClick={() => setReloadVersion((value) => value + 1)}>Refresh</Button>
        </Stack>
      </Stack>
      {notice && <Alert severity="success" onClose={() => setNotice("")}>{notice}</Alert>}
      {loading ? (
        <CircularProgress size={24} aria-label="Loading managed loan agreements" />
      ) : error ? (
        <Alert severity="error">{error}</Alert>
      ) : agreements.length === 0 ? (
        <Alert severity="info">No loan agreements match this status.</Alert>
      ) : (
        agreements.map((agreement) => {
          const canIssue = agreement.status === "Reserved" && !agreement.closedAt &&
            agreement.device?.status === "Reserved" && String(agreement.device.activeLoan) === agreement._id;
          const canReceive = ["Issued", "ReturnRequested"].includes(agreement.status) &&
            !agreement.closedAt && !agreement.receivedAt && Boolean(agreement.issuedAt) &&
            agreement.device?.status === "Issued" && String(agreement.device.activeLoan) === agreement._id;
          const canInspect = agreement.status === "AwaitingInspection" && !agreement.closedAt &&
            Boolean(agreement.receivedAt) && Boolean(agreement.handoverCondition) &&
            agreement.device?.status === "AwaitingInspection" && String(agreement.device.activeLoan) === agreement._id;
          return (
            <Paper key={agreement._id} variant="outlined" sx={{ p: 3 }}>
              <Stack spacing={2}>
                <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={2}>
                  <Box>
                    <Typography variant="h6">{agreement.device?.name || "Device unavailable"}</Typography>
                    <Typography variant="body2" color="text.secondary">{agreement.device?.deviceCode}</Typography>
                  </Box>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                    <Chip label={statusLabels[agreement.status] || agreement.status} color={statusColors[agreement.status] || "default"} />
                    {agreement.isOverdue && <Chip label="Overdue" color="error" />}
                    {agreement.wasReturnedLate && <Chip label="Returned late" color="warning" />}
                  </Stack>
                </Stack>
                <Box>
                  <Typography variant="body2"><strong>Borrower:</strong> {agreement.request?.contactName || agreement.customer?.fullName || "Customer unavailable"}</Typography>
                  <Typography variant="body2"><strong>Contact:</strong> {agreement.request?.contactPhone || agreement.customer?.phone || "Not supplied"}</Typography>
                  {agreement.customer?.email && <Typography variant="body2">{agreement.customer.email}</Typography>}
                </Box>
                <Box>
                  <Typography variant="body2"><strong>Issued:</strong> {formatDate(agreement.issuedAt)}</Typography>
                  <Typography variant="body2"><strong>Due:</strong> {formatDate(agreement.dueDate)}</Typography>
                  <Typography variant="body2"><strong>Received at centre:</strong> {formatDate(agreement.receivedAt)}</Typography>
                </Box>
                {agreement.lendingTerms && <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}><strong>Lending terms:</strong> {agreement.lendingTerms}</Typography>}
                {agreement.handoverCondition && (
                  <Box>
                    <Typography variant="body2"><strong>Handover condition:</strong> {agreement.handoverCondition.condition}</Typography>
                    <Typography variant="body2"><strong>Accessories handed over:</strong> {agreement.handoverCondition.accessories?.join(", ") || "None recorded"}</Typography>
                    {agreement.handoverCondition.notes && <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>{agreement.handoverCondition.notes}</Typography>}
                  </Box>
                )}
                {agreement.returnCondition && (
                  <Box>
                    <Typography variant="body2"><strong>Recorded returned condition:</strong> {agreement.returnCondition.condition}</Typography>
                    <Typography variant="body2"><strong>Accessories returned:</strong> {agreement.returnCondition.accessories?.join(", ") || "None recorded"}</Typography>
                    {agreement.returnCondition.notes && <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>{agreement.returnCondition.notes}</Typography>}
                    {agreement.discrepancies && <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}><strong>Discrepancies:</strong> {agreement.discrepancies}</Typography>}
                  </Box>
                )}
                {agreement.closedAt && <Typography variant="body2"><strong>Closed:</strong> {formatDate(agreement.closedAt)}</Typography>}
                {agreement.inspectionHistory?.length > 0 && (
                  <details>
                    <summary style={{ cursor: "pointer" }}>Inspection history ({agreement.inspectionHistory.length})</summary>
                    <Stack spacing={2} sx={{ mt: 2 }}>
                      {agreement.inspectionHistory.map((entry, index) => (
                        <Box key={entry._id || index} sx={{ borderLeft: 3, borderColor: entry.accepted ? "success.main" : "warning.main", pl: 2 }}>
                          <Typography variant="body2" fontWeight={600}>Inspection {index + 1} - {entry.accepted ? "Accepted" : "Not accepted"}</Typography>
                          <Typography variant="caption">{formatDate(entry.inspectedAt)}</Typography>
                          <Typography variant="body2"><strong>Condition:</strong> {entry.condition?.condition}</Typography>
                          <Typography variant="body2"><strong>Accessories:</strong> {entry.condition?.accessories?.join(", ") || "None recorded"}</Typography>
                          {entry.condition?.notes && <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>{entry.condition.notes}</Typography>}
                          {entry.discrepancies && <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}><strong>Findings:</strong> {entry.discrepancies}</Typography>}
                        </Box>
                      ))}
                    </Stack>
                  </details>
                )}
                {["Issued", "ReturnRequested"].includes(agreement.status) && (
                  <Stack spacing={1} alignItems="flex-start">
                    <Button variant="contained" disabled={!canReceive}
                      onClick={() => { setNotice(""); setReturnAction({ mode: "receive", agreement }); }}>
                      Receive at centre
                    </Button>
                    {!canReceive && <Alert severity="warning">The device is not currently issued under this agreement. Refresh to check its latest status.</Alert>}
                  </Stack>
                )}
                {agreement.status === "AwaitingInspection" && (
                  <Stack spacing={1} alignItems="flex-start">
                    <Button variant="contained" disabled={!canInspect}
                      onClick={() => { setNotice(""); setReturnAction({ mode: "inspect", agreement }); }}>
                      Inspect return
                    </Button>
                    {!canInspect && <Alert severity="warning">The device must be received and linked to this agreement before inspection.</Alert>}
                  </Stack>
                )}
                {agreement.status === "Reserved" && (
                  <Stack spacing={1} alignItems="flex-start">
                    <Button variant="contained" disabled={!canIssue} onClick={() => { setNotice(""); setIssuing(agreement); }}>Issue device</Button>
                    {!canIssue && <Alert severity="warning">The device is not currently reserved under this agreement. Refresh to check its latest status.</Alert>}
                  </Stack>
                )}
              </Stack>
            </Paper>
          );
        })
      )}
      {!error && (
        <Stack direction="row" spacing={2} alignItems="center" justifyContent="flex-end">
          <Typography variant="body2">{total} agreement(s) - Page {page} of {pageCount}</Typography>
          <Button disabled={loading || page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
          <Button disabled={loading || page >= pageCount} onClick={() => setPage((value) => value + 1)}>Next</Button>
        </Stack>
      )}
      {issuing && <LoanIssueDialog key={issuing._id} agreement={issuing} onConfirm={confirmIssue} onClose={() => setIssuing(null)} />}
      {returnAction?.mode === "receive" && (
        <LoanReceiptDialog key={returnAction.agreement._id} agreement={returnAction.agreement}
          onConfirm={confirmReturn} onClose={() => setReturnAction(null)} />
      )}
      {returnAction?.mode === "inspect" && (
        <LoanInspectionDialog key={returnAction.agreement._id} agreement={returnAction.agreement}
          onConfirm={confirmReturn} onClose={() => setReturnAction(null)} />
      )}
    </Stack>
  );
}

export default LoanAgreementManagement;
