import { useState } from "react";
import { Alert, Box, Button, Card, CardContent, Checkbox, Chip, Dialog, DialogActions, DialogContent,
  DialogTitle, FormControl, FormControlLabel, InputLabel, MenuItem, Select, Stack, TextField, Typography } from "@mui/material";
import TransportMap from "./TransportMap";

const labels = { RepairPickup: "Repair-device pickup", RepairReturn: "Repair-device return", LoanDelivery: "Loan-device delivery", LoanCollection: "Loan-device collection" };
const date = value => value ? new Date(value).toLocaleString("en-GB") : "Not recorded";
const arrivalText = task => ["RepairPickup", "LoanCollection"].includes(task.type)
  ? "The device has physically arrived at the repair centre."
  : "The device has been physically handed over to the customer at the confirmed address.";

export default function TransportTaskCard({ task, role, staff, busy, onAction }) {
  const manager = ["Manager", "Admin"].includes(role);
  const [assignedId, setAssignedId] = useState(task.assignedTo?._id || "");
  const [dialog, setDialog] = useState("");
  const [notes, setNotes] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [dialogError, setDialogError] = useState("");
  const pending = task.status === "Pending";
  function open(kind) { setNotes(""); setConfirmed(false); setDialogError(""); setDialog(kind); }
  async function submit(event) {
    event.preventDefault();
    const kind = dialog;
    const result = await onAction(task, kind, kind === "cancel" ? { reason: notes } : { notes });
    if (result.ok) setDialog(""); else setDialogError(result.message);
  }
  return <Card variant="outlined"><CardContent><Stack spacing={2}>
    <Stack direction="row" spacing={1.5} flexWrap="wrap" alignItems="center">
      <Typography variant="h6" component="h3">{labels[task.type]}</Typography>
      <Chip size="small" label={task.status} color={task.status === "Completed" ? "success" : task.status === "Cancelled" ? "default" : "warning"} />
    </Stack>
    <Box><Typography>{task.deviceLabel}</Typography><Typography variant="body2">{task.sourceLabel}</Typography></Box>
    <Box><Typography><strong>Contact:</strong> {task.contact.name} · {task.contact.phone}</Typography>
      <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}><strong>Confirmed address:</strong> {task.location.address}</Typography>
      <Typography variant="body2">Pin: {task.location.latitude.toFixed(6)}, {task.location.longitude.toFixed(6)}</Typography>
      <Button size="small" onClick={() => setDialog("map")}>View saved pin</Button></Box>
    <Box><Typography><strong>Assigned to:</strong> {task.assignedTo?.fullName || "Awaiting manager assignment"}</Typography>
      <Typography variant="body2">Requested: {date(task.createdAt)}</Typography>
      {task.completedAt && <Typography variant="body2">Completed: {date(task.completedAt)}</Typography>}
      {task.cancelledAt && <Typography variant="body2">Cancelled: {date(task.cancelledAt)} · {task.cancellationReason}</Typography>}</Box>
    {pending && task.type === "LoanDelivery" && <Alert severity="info">F4 staff must record the loan issue, handover condition and due date before this delivery can be completed.</Alert>}
    {task.type === "LoanCollection" && <Alert severity="info">Collection completion records arrival at the centre. F4 inspection and acceptance control when the device becomes available again.</Alert>}
    {pending && manager && <Stack component="form" direction={{ xs: "column", sm: "row" }} spacing={1} onSubmit={event => {
      event.preventDefault(); onAction(task, "assignment", { deliveryStaffId: assignedId });
    }}>
      <FormControl fullWidth required><InputLabel id={`staff-${task._id}`}>Assign Delivery Staff</InputLabel>
        <Select labelId={`staff-${task._id}`} label="Assign Delivery Staff" value={assignedId} disabled={busy} onChange={event => setAssignedId(event.target.value)}>
          {task.assignedTo && !staff.some(person => person._id === task.assignedTo._id) && <MenuItem value={task.assignedTo._id} disabled>{task.assignedTo.fullName} · no longer eligible</MenuItem>}
          {staff.map(person => <MenuItem key={person._id} value={person._id}>{person.fullName}</MenuItem>)}
        </Select></FormControl>
      <Button variant="contained" type="submit" disabled={busy || !assignedId}>Assign</Button>
      <Button color="error" disabled={busy} onClick={() => open("cancel")}>Cancel task</Button>
    </Stack>}
    {pending && role === "Delivery Staff" && <Button variant="contained" disabled={busy} onClick={() => open("complete")}>Record completed handover</Button>}
    <Box component="details"><Box component="summary" sx={{ cursor: "pointer" }}>Task history ({task.history.length})</Box>
      <Stack spacing={1} sx={{ mt: 1 }}>{task.history.map((item, index) => <Box key={index} sx={{ borderLeft: "3px solid", borderColor: "divider", pl: 1.5 }}>
        <Typography variant="body2"><strong>{item.action}</strong> · {date(item.at)}</Typography>
        {item.notes && <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{item.notes}</Typography>}
      </Box>)}</Stack></Box>
  </Stack></CardContent>
    <Dialog open={dialog === "map"} onClose={() => setDialog("")} fullWidth maxWidth="md">
      <DialogTitle>Saved location · {labels[task.type]}</DialogTitle><DialogContent>
        {dialog === "map" && <TransportMap latitude={task.location.latitude} longitude={task.location.longitude} readOnly />}
        <Typography sx={{ mt: 2, whiteSpace: "pre-wrap" }}>{task.location.address}</Typography>
      </DialogContent><DialogActions><Button onClick={() => setDialog("")}>Close</Button></DialogActions>
    </Dialog>
    <Dialog open={["complete", "cancel"].includes(dialog)} onClose={() => !busy && setDialog("")} fullWidth maxWidth="sm">
      <Box component="form" onSubmit={submit}>
        <DialogTitle>{dialog === "cancel" ? "Cancel pending task" : "Confirm physical handover"}</DialogTitle>
        <DialogContent><Stack spacing={2} sx={{ mt: 1 }}>
          {dialogError && <Alert severity="error">{dialogError}</Alert>}
          {dialog === "complete" && <><Alert severity="info">{arrivalText(task)}</Alert>
            <FormControlLabel control={<Checkbox required checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} />} label="I confirm this physical handover is complete." /></>}
          <TextField fullWidth multiline minRows={2} required={dialog === "cancel"} label={dialog === "cancel" ? "Cancellation reason" : "Completion notes (optional)"}
            value={notes} disabled={busy} slotProps={{ htmlInput: { maxLength: 1000 } }} onChange={event => setNotes(event.target.value)} />
        </Stack></DialogContent>
        <DialogActions><Button disabled={busy} onClick={() => setDialog("")}>Back</Button><Button variant="contained" type="submit" disabled={busy || (dialog === "complete" && !confirmed)}>{busy ? "Saving..." : "Confirm"}</Button></DialogActions>
      </Box>
    </Dialog>
  </Card>;
}
