import { useState } from 'react';
import { Alert, Box, Button, Card, CardContent, FormControl, InputLabel, MenuItem, Select, Stack, TextField, Typography } from '@mui/material';
const when = value => new Date(value).toLocaleString();
export default function WarrantyRequestForm({ options, optionsPage, optionsTotal, onOptionsPage, busy, onCreate }) {
  const available = options.filter(o => o.eligible);
  const [selected, setSelected] = useState(available[0]?._id || '');
  const [fault, setFault] = useState('');
  const [method, setMethod] = useState('Walk-in');
  const [files, setFiles] = useState([]);
  const [error, setError] = useState('');
  const option = available.find(o => o._id === selected);
  function choose(event) {
    const chosen = [...event.target.files]; event.target.value = '';
    const next = [...files, ...chosen];
    if (next.length > 3 || next.some(f => !['image/jpeg','image/png','image/webp'].includes(f.type) || f.size > 2 * 1024 * 1024) || next.reduce((n, f) => n + f.size, 0) > 4 * 1024 * 1024) {
      setError('Choose up to 3 JPG, PNG or WebP images: 2 MB each and 4 MB total.'); return;
    }
    setFiles(next); setError('');
  }
  async function submit(event) {
    event.preventDefault(); setError('');
    if (!option || !fault.trim() || !files.length) { setError('Choose a delivered repair, describe the recurring fault and attach evidence.'); return; }
    const form = new FormData();
    form.append('claim', JSON.stringify({ originalCase: selected, fault, followupMethod: method }));
    files.forEach(file => form.append('evidence', file));
    const result = await onCreate(form);
    if (!result.ok) setError(result.message);
  }
  return <Card variant="outlined"><CardContent><Stack component="form" spacing={2} onSubmit={submit}>
    <Typography variant="h5" component="h2">Request warranty support</Typography>
    <Typography>Choose your original repaired device after its completed return delivery. Staff will review the recurring fault against the agreed coverage.</Typography>
    {error && <Alert severity="error">{error}</Alert>}
    {!available.length ? <Alert severity="info">No eligible delivered repair is available on this page. Completed repair work and a recorded return delivery are required.</Alert> : <>
      <FormControl fullWidth><InputLabel id="warranty-source">Original delivered repair</InputLabel><Select labelId="warranty-source" label="Original delivered repair" value={option ? selected : ''} disabled={busy} onChange={e => setSelected(e.target.value)}>
        {available.map(o => <MenuItem key={o._id} value={o._id}>{o.caseNumber} — {o.device}</MenuItem>)}
      </Select></FormControl>
      {option && <Box><Typography><b>Delivered:</b> {when(option.source.deliveredAt)}</Typography><Typography sx={{ whiteSpace:'pre-wrap' }}><b>Original repair scope:</b> {option.source.originalScope}</Typography>
        <Typography sx={{ whiteSpace:'pre-wrap' }}><b>Agreed warranty terms:</b> {option.source.warrantyTerms}</Typography>
        <Typography><b>Duration:</b> {option.source.agreedDurationDays === null ? 'Staff will verify the duration recorded in the original text terms.' : `${option.source.agreedDurationDays} days from delivery`}</Typography></Box>}
      <TextField label="Recurring fault" multiline minRows={3} value={fault} required disabled={busy} slotProps={{htmlInput:{maxLength:4000}}} onChange={e => setFault(e.target.value)}/>
      <FormControl fullWidth><InputLabel id="warranty-arrival">Follow-up arrival method</InputLabel><Select labelId="warranty-arrival" label="Follow-up arrival method" value={method} disabled={busy} onChange={e => setMethod(e.target.value)}>
        <MenuItem value="Walk-in">Bring the device to the centre</MenuItem><MenuItem value="Pickup">Request pickup after staff creates the follow-up case</MenuItem>
      </Select></FormControl>
      <Typography>Attach 1–3 photos showing the recurring fault: JPG, PNG or WebP, at most 2 MB each and 4 MB total.</Typography>
      <Button component="label" variant="outlined" disabled={busy || files.length >= 3}>Add evidence images<input hidden type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={choose}/></Button>
      {files.map((f, i) => <Stack direction="row" alignItems="center" spacing={1} key={`${f.name}:${i}`}><Typography sx={{overflowWrap:'anywhere'}}>{f.name} ({Math.ceil(f.size/1024)} KB)</Typography><Button disabled={busy} onClick={() => setFiles(old => old.filter((_, n) => n !== i))}>Remove</Button></Stack>)}
      <Alert severity="info">Submitting a claim requests a coverage review. Repair work starts after physical receipt and your acceptance of its quotation. Covered items will be quoted at zero charge.</Alert>
      <Button type="submit" variant="contained" disabled={busy || !option || !fault.trim() || !files.length}>Submit warranty claim</Button>
    </>}
    <Stack direction="row" alignItems="center" spacing={1}><Button disabled={busy || optionsPage === 1} onClick={() => onOptionsPage(optionsPage - 1)}>Previous repairs</Button><Typography>Repair page {optionsPage} of {Math.max(1,Math.ceil(optionsTotal/10))}</Typography><Button disabled={busy || optionsPage * 10 >= optionsTotal} onClick={() => onOptionsPage(optionsPage + 1)}>Next repairs</Button></Stack>
    {options.some(o => !o.eligible) && <details><summary>Why other delivered devices are unavailable</summary>{options.filter(o => !o.eligible).map(o => <Typography key={o._id} sx={{mt:1}}>{o.caseNumber}: {o.reason}</Typography>)}</details>}
  </Stack></CardContent></Card>;
}
