import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from "@mui/material";

function LoanRequestDialog({
  device,
  session,
  onClose,
  onSubmitted,
}) {
  const [contactName, setContactName] = useState(
    session.user.fullName || ""
  );
  const [contactPhone, setContactPhone] = useState(
    session.user.phone || ""
  );
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const requestController = useRef(null);

  useEffect(() => {
    return () => requestController.current?.abort();
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();

    if (submitting) return;

    setError("");

    const name = contactName.trim();
    const phone = contactPhone.trim();

    if (name.length < 2 || name.length > 100) {
      setError("Contact name must contain 2 to 100 characters.");
      return;
    }

    if (!/^\+?[0-9]{7,15}$/.test(phone)) {
      setError("Please provide a valid phone number.");
      return;
    }

    if (notes.trim().length > 1000) {
      setError("Notes must contain no more than 1000 characters.");
      return;
    }

    const controller = new AbortController();
    requestController.current = controller;
    setSubmitting(true);

    try {
      const response = await fetch(
        "http://localhost:1660/api/loan-requests",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.token}`,
          },
          signal: controller.signal,
          body: JSON.stringify({
            deviceId: device._id,
            contactName: name,
            contactPhone: phone,
            notes: notes.trim(),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to submit your request.");
      }

      if (!controller.signal.aborted) {
        onSubmitted(data.request);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err.message || "Unable to connect to the server.");
      }
    } finally {
      if (!controller.signal.aborted) {
        setSubmitting(false);
      }
    }
  }

  return (
    <Dialog
      open
      onClose={() => {
        if (!submitting) onClose();
      }}
      fullWidth
      maxWidth="sm"
    >
      <DialogTitle>Request a loan device</DialogTitle>

      <form onSubmit={handleSubmit}>
        <DialogContent dividers>
          <Stack spacing={3}>
            <div>
              <Typography variant="h6">
                {device.name}
              </Typography>

              <Typography variant="body2" color="text.secondary">
                {device.deviceCode}
              </Typography>
            </div>

            <Alert severity="info">
              Submitting a request does not reserve the device.
              Approval is required before a loan can be issued.
            </Alert>

            {error && <Alert severity="error">{error}</Alert>}

            <TextField
              label="Contact name"
              value={contactName}
              onChange={(event) => setContactName(event.target.value)}
              autoComplete="name"
              required
              fullWidth
              disabled={submitting}
            />

            <TextField
              label="Contact phone"
              type="tel"
              value={contactPhone}
              onChange={(event) => setContactPhone(event.target.value)}
              autoComplete="tel"
              required
              fullWidth
              disabled={submitting}
            />

            <TextField
              label="Notes (optional)"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              multiline
              minRows={3}
              helperText="Maximum 1000 characters."
              fullWidth
              disabled={submitting}
            />
          </Stack>
        </DialogContent>

        <DialogActions>
          <Button onClick={onClose} disabled={submitting}>
            Cancel
          </Button>

          <Button
            type="submit"
            variant="contained"
            disabled={submitting}
          >
            {submitting ? "Submitting…" : "Submit request"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export default LoanRequestDialog;