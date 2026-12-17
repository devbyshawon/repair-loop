import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Box, Button, Card, CardContent, Checkbox, FormControl, FormControlLabel, InputLabel,
  MenuItem, Select, Stack, TextField, Typography } from "@mui/material";
import API from "../../services/authService";
import TransportMap from "./TransportMap";

const labels = { RepairPickup: "Repair-device pickup", RepairReturn: "Repair-device return", LoanDelivery: "Loan-device delivery", LoanCollection: "Loan-device collection" };
const optionKey = option => `${option.type}:${option.sourceId}`;
export default function TransportRequestForm({ options, user, busy, onRequest, onAuthError }) {
  const [selection, setSelection] = useState("");
  const [name, setName] = useState(user.fullName || "");
  const [phone, setPhone] = useState(user.phone || "");
  const [point, setPoint] = useState({ latitude: "", longitude: "" });
  const [address, setAddress] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [lookup, setLookup] = useState({ pending: false, suggestion: "", error: "" });
  const requestRef = useRef(null);
  const eligible = options.filter(option => option.eligible);
  const selected = eligible.find(option => optionKey(option) === selection) || eligible[0];
  const latitude = point.latitude === "" ? null : Number(point.latitude);
  const longitude = point.longitude === "" ? null : Number(point.longitude);
  const validPin = Number.isFinite(latitude) && Number.isFinite(longitude) && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
  useEffect(() => () => requestRef.current?.abort(), []);
  const selectPoint = useCallback(pin => {
    requestRef.current?.abort();
    setPoint({ latitude: Number(pin.latitude).toFixed(6), longitude: Number(pin.longitude).toFixed(6) });
    setConfirmed(false); setLookup({ pending: false, suggestion: "", error: "" });
  }, []);
  function changeCoordinate(field, value) {
    requestRef.current?.abort(); setPoint(current => ({ ...current, [field]: value }));
    setConfirmed(false); setLookup({ pending: false, suggestion: "", error: "" });
  }
  async function suggestAddress() {
    requestRef.current?.abort(); const controller = new AbortController(); requestRef.current = controller;
    setConfirmed(false); setLookup({ pending: true, suggestion: "", error: "" });
    try {
      const response = await API.post("/transport/reverse-geocode", { latitude, longitude }, { signal: controller.signal });
      if (!controller.signal.aborted) {
        setAddress(response.data.address);
        setLookup({ pending: false, suggestion: response.data.address, error: "" });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      if ([401, 403].includes(error.response?.status)) onAuthError(error);
      setLookup({ pending: false, suggestion: "", error: error.response?.data?.message || "Address lookup failed. Retry or confirm the address manually." });
    }
  }
  function submit(event) {
    event.preventDefault();
    if (!selected || !validPin || !confirmed) return;
    onRequest({ type: selected.type, sourceId: selected.sourceId, contact: { name, phone },
      location: { latitude, longitude, address, confirmed: true } }, () => setConfirmed(false));
  }
  return <Card variant="outlined"><CardContent><Stack spacing={2}>
    <Typography variant="h5" component="h2">Request pickup, delivery or collection</Typography>
    {!selected ? <Alert severity="info">No eligible device is available for a new transport request. You need your own repair case or an approved loan first.</Alert> :
      <Stack component="form" spacing={2} onSubmit={submit}>
        <FormControl fullWidth><InputLabel id="transport-source">Device and transport task</InputLabel>
          <Select labelId="transport-source" label="Device and transport task" value={optionKey(selected)} disabled={busy} onChange={event => setSelection(event.target.value)}>
            {eligible.map(option => <MenuItem key={optionKey(option)} value={optionKey(option)}>{labels[option.type]} · {option.deviceLabel} · {option.sourceLabel}</MenuItem>)}
          </Select></FormControl>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          <TextField fullWidth required label="Contact name" value={name} disabled={busy} slotProps={{ htmlInput: { minLength: 2, maxLength: 100 } }} onChange={event => setName(event.target.value)} />
          <TextField fullWidth required label="Contact phone" value={phone} disabled={busy} slotProps={{ htmlInput: { pattern: "\\+?[0-9]{7,15}", maxLength: 16, inputMode: "tel" } }} onChange={event => setPhone(event.target.value)} />
        </Stack>
        <TransportMap latitude={latitude} longitude={longitude} onSelect={selectPoint} />
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          <TextField fullWidth required type="number" label="Pin latitude" value={point.latitude} disabled={busy} slotProps={{ htmlInput: { min: -90, max: 90, step: "any" } }} onChange={event => changeCoordinate("latitude", event.target.value)} />
          <TextField fullWidth required type="number" label="Pin longitude" value={point.longitude} disabled={busy} slotProps={{ htmlInput: { min: -180, max: 180, step: "any" } }} onChange={event => changeCoordinate("longitude", event.target.value)} />
        </Stack>
        <Button variant="outlined" disabled={busy || lookup.pending || !validPin} onClick={suggestAddress}>{lookup.pending ? "Looking up address..." : "Suggest address from selected pin"}</Button>
        {lookup.error && <Alert severity="warning">{lookup.error}</Alert>}
        {lookup.suggestion && <Alert severity="info">Suggested address: {lookup.suggestion}. Confirm or correct it below.</Alert>}
        <TextField fullWidth required multiline minRows={2} label="Confirmed address" value={address} disabled={busy || lookup.pending}
          slotProps={{ htmlInput: { maxLength: 1000 } }} onChange={event => { setAddress(event.target.value); setConfirmed(false); }} />
        <FormControlLabel control={<Checkbox required checked={confirmed} disabled={busy || !validPin || !address.trim() || lookup.pending} onChange={event => setConfirmed(event.target.checked)} />}
          label="I confirm this address matches the selected map pin." />
        <Button type="submit" variant="contained" disabled={busy || !confirmed || !validPin || lookup.pending}>Submit transport request</Button>
      </Stack>}
    {options.some(option => !option.eligible) && <Box component="details"><Box component="summary" sx={{ cursor: "pointer" }}>Why other devices or tasks are unavailable</Box>
      <Stack spacing={1} sx={{ mt: 1 }}>{options.filter(option => !option.eligible).map(option => <Typography key={optionKey(option)} variant="body2">
        <strong>{labels[option.type]} · {option.deviceLabel}:</strong> {option.reason}
      </Typography>)}</Stack></Box>}
  </Stack></CardContent></Card>;
}
