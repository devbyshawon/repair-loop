import { useState } from "react";
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent,
  DialogTitle, MenuItem, Stack, TextField, Typography,
} from "@mui/material";

function errorMessage(error) {
  return error.response?.data?.message || error.message || "Unable to complete the request.";
}
function accessorySignature(items) {
  return JSON.stringify(items.map((item) => item.trim().toLowerCase()).sort());
}

export function LoanReceiptDialog({ agreement, onConfirm, onClose }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function handleConfirm() {
    if (saving) return;
    setSaving(true);
    setError("");
    try { await onConfirm(); }
    catch (requestError) { setError(errorMessage(requestError)); }
    finally { setSaving(false); }
  }
  return (
    <Dialog open fullWidth maxWidth="sm" onClose={() => { if (!saving) onClose(); }}>
      <DialogTitle>Receive return at centre</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Typography fontWeight={600}>{agreement.device?.name || "Loan device"}</Typography>
          <Typography variant="body2">Borrower: {agreement.request?.contactName || agreement.customer?.fullName}</Typography>
          <Alert severity="info">
            Confirm only after the device has physically arrived at the centre.
            The receipt time will be recorded now. The device stays unavailable
            until its return inspection is accepted.
          </Alert>
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="contained" onClick={handleConfirm} disabled={saving}>
          {saving ? "Saving..." : "Confirm receipt"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function LoanInspectionDialog({ agreement, onConfirm, onClose }) {
  const previous = agreement.returnCondition || agreement.handoverCondition || agreement.device || {};
  const [accepted, setAccepted] = useState(false);
  const [condition, setCondition] = useState(previous.condition || "Good");
  const [notes, setNotes] = useState(previous.notes || "");
  const [accessories, setAccessories] = useState((previous.accessories || []).join("\n"));
  const [discrepancies, setDiscrepancies] = useState(agreement.discrepancies || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const handover = agreement.handoverCondition;
  const items = accessories.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
  const hasDifferences = Boolean(handover && (
    handover.condition !== condition ||
    accessorySignature(handover.accessories || []) !== accessorySignature(items)
  ));

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    if (notes.trim().length > 2000 || discrepancies.trim().length > 2000) {
      setError("Condition and discrepancy notes must each contain no more than 2000 characters.");
      return;
    }
    if (items.length > 50 || items.some((item) => item.length > 100)) {
      setError("Enter at most 50 accessories, with no more than 100 characters per item.");
      return;
    }
    if ((!accepted || hasDifferences) && !discrepancies.trim()) {
      setError("Record the discrepancies or explain why the return is not accepted.");
      return;
    }
    setError("");
    setSaving(true);
    try {
      await onConfirm({
        accepted,
        returnCondition: { condition, notes: notes.trim(), accessories: items },
        discrepancies: discrepancies.trim(),
      });
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally { setSaving(false); }
  }

  return (
    <Dialog open fullWidth maxWidth="sm" onClose={() => { if (!saving) onClose(); }}>
      <Box component="form" onSubmit={handleSubmit}>
        <DialogTitle>Inspect returned device</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2}>
            <Typography fontWeight={600}>{agreement.device?.name || "Loan device"}</Typography>
            {handover && (
              <Alert severity="info">
                At handover: {handover.condition}. Accessories: {handover.accessories?.join(", ") || "None recorded"}.
              </Alert>
            )}
            {error && <Alert severity="error">{error}</Alert>}
            <TextField select label="Inspection decision" value={accepted ? "accept" : "hold"}
              onChange={(event) => setAccepted(event.target.value === "accept")} fullWidth disabled={saving}>
              <MenuItem value="hold">Keep awaiting inspection</MenuItem>
              <MenuItem value="accept">Accept return and restore availability</MenuItem>
            </TextField>
            {accepted && <Alert severity="warning">Accepting closes this loan and makes the device available for another loan.</Alert>}
            <TextField select label="Returned condition" value={condition}
              onChange={(event) => setCondition(event.target.value)} fullWidth disabled={saving}>
              {["Excellent", "Good", "Fair"].map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}
            </TextField>
            <TextField label="Return condition notes" value={notes}
              onChange={(event) => setNotes(event.target.value)} multiline minRows={3}
              fullWidth disabled={saving} helperText="Maximum 2000 characters." />
            <TextField label="Accessories returned" value={accessories}
              onChange={(event) => setAccessories(event.target.value)} multiline minRows={3}
              fullWidth disabled={saving} helperText="Enter one returned accessory per line." />
            <TextField label="Discrepancies / reason for not accepting" value={discrepancies}
              onChange={(event) => setDiscrepancies(event.target.value)} multiline minRows={3}
              fullWidth disabled={saving} required={!accepted || hasDifferences}
              helperText="Required if not accepted or if condition/accessories differ from handover. Maximum 2000 characters." />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button type="button" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="contained" color={accepted ? "success" : "primary"} disabled={saving}>
            {saving ? "Saving..." : accepted ? "Accept return" : "Save inspection"}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
