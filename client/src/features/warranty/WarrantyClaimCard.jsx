import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Box, Button, Card, CardContent, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, FormControlLabel, InputLabel, MenuItem, Select, Stack, TextField, Typography } from '@mui/material';
import API from '../../services/authService';
const when = value => value ? new Date(value).toLocaleString() : '—';
const money = value => new Intl.NumberFormat('en-BD',{style:'currency',currency:'BDT'}).format(value);
function EvidenceImage({ claimId, ordinal, photo, onAuthError }) {
  const [state, setState] = useState({ url:'', error:'' });
  useEffect(() => {
    const controller = new AbortController(); let url;
    API.get(`/warranty-claims/${claimId}/evidence/${ordinal}`,{signal:controller.signal,responseType:'blob'}).then(res => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(res.data); setState({url,error:''});
    }).catch(error => { if (!controller.signal.aborted) { onAuthError(error); setState({url:'',error:'Could not load evidence with your current access.'}); } });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  },[claimId,ordinal,onAuthError]);
  return <Box sx={{maxWidth:200}}>{state.url && <a href={state.url} target="_blank" rel="noreferrer"><img src={state.url} alt={photo.filename} style={{width:180,height:130,objectFit:'contain'}}/></a>}{state.error && <Alert severity="error">{state.error}</Alert>}<Typography variant="caption" sx={{display:'block',overflowWrap:'anywhere'}}>{photo.filename}</Typography></Box>;
}
function ReviewForm({ claim, busy, onSubmit, onCancel }) {
  const [decision, setDecision] = useState('Covered');
  const [reason, setReason] = useState('');
  const [scopeAssessment, setScopeAssessment] = useState('');
  const [scope, setScope] = useState(claim.source.originalScope);
  const [withinScope, setWithinScope] = useState(false);
  const [duration, setDuration] = useState(claim.source.agreedDurationDays ?? '');
  const [basis, setBasis] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [indices, setIndices] = useState(claim.source.items.map((_,i) => i));
  const [error, setError] = useState('');
  const covered = decision === 'Covered', legacy = claim.source.agreedDurationDays === null;
  async function submit(event) {
    event.preventDefault(); setError('');
    const body = { decision, reason, scopeAssessment, durationBasis:basis,
      ...(duration === '' ? {} : {agreedDurationDays:Number(duration)}), existingTermsConfirmed:confirmed,
      withinOriginalScope:covered && withinScope, coveredScope:covered ? scope : '', coveredItemIndices:covered ? indices : [] };
    const result = await onSubmit(body); if (!result.ok) setError(result.message);
  }
  return <Box component="form" onSubmit={submit}><DialogTitle>Review warranty coverage</DialogTitle><DialogContent><Stack spacing={2} sx={{pt:1}}>
    {error && <Alert severity="error">{error}</Alert>}
    <Typography><b>Original delivery:</b> {when(claim.source.deliveredAt)}<br/><b>Claim submitted:</b> {when(claim.submittedAt)}</Typography>
    <Typography sx={{whiteSpace:'pre-wrap'}}><b>Original scope:</b> {claim.source.originalScope}<br/><b>Agreed terms:</b> {claim.source.warrantyTerms}</Typography>
    <FormControl><InputLabel id={`decision-${claim._id}`}>Coverage decision</InputLabel><Select labelId={`decision-${claim._id}`} label="Coverage decision" value={decision} disabled={busy} onChange={e => setDecision(e.target.value)}><MenuItem value="Covered">Covered</MenuItem><MenuItem value="NotCovered">Not covered — new quotation required</MenuItem></Select></FormControl>
    <TextField label="Originally agreed duration (days)" type="number" required={covered} disabled={busy || !legacy} value={duration} slotProps={{htmlInput:{min:0,max:1095,step:1}}} onChange={e => setDuration(e.target.value)}/>
    {legacy && <><Alert severity="info">This older quotation stores duration in text. Record only the duration actually agreed in those terms; do not choose a new warranty period.</Alert>
      <TextField label="Where the originally agreed duration is documented" multiline minRows={2} required={covered || duration !== ''} disabled={busy} value={basis} slotProps={{htmlInput:{maxLength:2000}}} onChange={e => setBasis(e.target.value)}/>
      <FormControlLabel control={<Checkbox required={covered || duration !== ''} checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)}/>} label="I confirm this duration matches the original agreed terms"/></>}
    <TextField label="How this fault relates to the original repair scope" multiline minRows={2} required disabled={busy} value={scopeAssessment} slotProps={{htmlInput:{maxLength:4000}}} onChange={e => setScopeAssessment(e.target.value)}/>
    <TextField label="Decision explanation for the customer" multiline minRows={2} required disabled={busy} value={reason} slotProps={{htmlInput:{maxLength:4000}}} onChange={e => setReason(e.target.value)}/>
    {covered && <><FormControlLabel control={<Checkbox required checked={withinScope} disabled={busy} onChange={e => setWithinScope(e.target.checked)}/>} label="The covered work falls within the original repair's agreed coverage"/>
      <TextField label="Covered follow-up scope" multiline minRows={2} required disabled={busy} value={scope} slotProps={{htmlInput:{maxLength:4000}}} onChange={e => setScope(e.target.value)}/>
      <Typography>Select the original work items covered at zero charge:</Typography>
      {claim.source.items.map((item,i) => <FormControlLabel key={i} control={<Checkbox checked={indices.includes(i)} disabled={busy} onChange={e => setIndices(old => e.target.checked ? [...old,i] : old.filter(n => n !== i))}/>} label={`${item.description} (${item.type}, quantity ${item.quantity}; originally ${money(item.unitPrice)} each)`}/>)}
      <Alert severity="info">Coverage is assessed at submission time. Covered items remain at zero charge; additional work needs a separately approved quotation.</Alert></>}
    <Typography>A linked follow-up request will be created. Staff must record receipt and assessment, then issue a quotation for the customer to accept.</Typography>
  </Stack></DialogContent><DialogActions><Button disabled={busy} onClick={onCancel}>Cancel</Button><Button type="submit" variant="contained" disabled={busy || (covered && (!withinScope || !indices.length))}>Save coverage decision</Button></DialogActions></Box>;
}
export default function WarrantyClaimCard({ claim, role, busy, onAction, onAuthError }) {
  const [showEvidence, setShowEvidence] = useState(false);
  const [dialog, setDialog] = useState('');
  const [explanation, setExplanation] = useState('');
  const [notProceeding, setNotProceeding] = useState(false);
  const [error, setError] = useState('');
  const f = claim.followup, source = claim.source;
  const earlyClosure = f && !f.workStarted && ['Submitted','Received','Assessing','Awaiting approval','Quotation rejected'].includes(f.status);
  function open(mode) { setError(''); setExplanation(''); setNotProceeding(false); setDialog(mode); }
  async function act(mode, extra) {
    const result = await onAction(claim,mode,extra);
    if (result.ok) setDialog(''); else setError(result.message);
    return result;
  }
  async function save(event) {
    event.preventDefault();
    await act(dialog,dialog === 'withdraw' ? {reason:explanation} : {explanation,expectedFollowUpVersion:f.__v,notProceedingConfirmed:notProceeding});
  }
  return <Card variant="outlined"><CardContent><Stack spacing={2}>
    <Stack direction="row" spacing={2} flexWrap="wrap" alignItems="center"><Typography variant="h6" component="h3">{claim.claimNumber}</Typography><Chip label={claim.status === 'FollowUp' ? 'Follow-up' : claim.status} color={claim.status === 'Resolved' ? 'success' : claim.status === 'Submitted' ? 'warning' : 'default'}/>
      {claim.assessment && <Chip label={claim.assessment.decision === 'Covered' ? 'Covered' : 'Not covered'} variant="outlined"/>}</Stack>
    <Typography>{source.caseNumber} · {source.device.brand} {source.device.model}</Typography>
    <Typography sx={{whiteSpace:'pre-wrap'}}><b>Recurring fault:</b> {claim.fault}</Typography>
    <Typography><b>Original return delivered:</b> {when(source.deliveredAt)}<br/><b>Claim submitted:</b> {when(claim.submittedAt)}</Typography>
    <details><summary>Original repair scope and agreed warranty</summary><Typography sx={{whiteSpace:'pre-wrap',mt:1}}>{source.originalScope}<br/>{source.warrantyTerms}</Typography><Typography>{source.agreedDurationDays === null ? 'Duration recorded in original text terms; staff verification required.' : `${source.agreedDurationDays} days from delivery.`}</Typography></details>
    <Button variant="outlined" onClick={() => setShowEvidence(value => !value)}>{showEvidence ? 'Hide evidence' : `View evidence (${claim.evidence.length})`}</Button>
    {showEvidence && <Stack direction="row" flexWrap="wrap" gap={2}>{claim.evidence.map((photo,i) => <EvidenceImage key={i} claimId={claim._id} ordinal={i} photo={photo} onAuthError={onAuthError}/>)}</Stack>}
    {claim.assessment && <Box><Typography sx={{whiteSpace:'pre-wrap'}}><b>Coverage decision:</b> {claim.assessment.reason}<br/><b>Scope assessment:</b> {claim.assessment.scopeAssessment}</Typography>
      {claim.assessment.expiresAt && <Typography><b>Original warranty end:</b> {when(claim.assessment.expiresAt)} · {claim.assessment.withinWarranty ? 'Submitted within period' : 'Submitted outside period'}</Typography>}
      {claim.assessment.decision === 'Covered' && <Typography><b>Covered at zero charge:</b> {claim.assessment.coveredItems.map(i => i.description).join(', ')}</Typography>}</Box>}
    {f && <Box sx={{p:2,bgcolor:'#fff8f0',borderRadius:1}}><Typography><b>Follow-up:</b> {f.caseNumber} · {f.status}</Typography><Typography>Progress: {f.progress}% · Outcome: {f.outcome}</Typography>
      <Typography>{f.quotation ? `Quotation v${f.quotation.version}: ${f.quotation.status} · ${money(f.quotation.total)}` : 'A new quotation has not been issued yet.'}</Typography>
      {f.outcomeReason && <Typography sx={{whiteSpace:'pre-wrap'}}>{f.outcomeReason}</Typography>}
      <Stack direction="row" flexWrap="wrap" gap={1} sx={{mt:1}}><Button component={Link} to={`/repairs/intake#case/${f._id}`}>Receipt, assessment and quotation</Button><Button component={Link} to={`/repairs/execution#case/${f._id}`}>Repair progress and quality</Button>{role !== 'Technician' && <Button component={Link} to="/device-transport">Pickup or return delivery</Button>}</Stack>
      {!f.receivedAt && <Typography variant="body2">Physical arrival at the centre must be recorded before repair work starts.</Typography>}
    </Box>}
    {claim.finalOutcome && <Alert severity={claim.finalOutcome === 'Repaired' ? 'success' : 'info'}><b>Final outcome: {claim.finalOutcome === 'NotProceeding' ? 'Not proceeding' : claim.finalOutcome}</b><br/>{claim.finalExplanation}<br/>Recorded: {when(claim.closedAt)}</Alert>}
    <Stack direction="row" flexWrap="wrap" gap={1}>
      {claim.permissions.canReview && <Button variant="contained" disabled={busy} onClick={() => open('review')}>Review coverage</Button>}
      {claim.permissions.canWithdraw && <Button color="error" disabled={busy} onClick={() => open('withdraw')}>Withdraw claim</Button>}
      {claim.permissions.canClose && <Button variant="contained" disabled={busy} onClick={() => open('close')}>Record final claim outcome</Button>}
    </Stack>
    <details><summary>Claim history ({claim.history.length})</summary>{claim.history.map((event,i) => <Box key={i} sx={{mt:1,pl:2,borderLeft:'2px solid #d8c9d0'}}><Typography><b>{event.action}</b> · {when(event.at)}</Typography><Typography sx={{whiteSpace:'pre-wrap'}}>{event.notes}</Typography></Box>)}</details>
  </Stack></CardContent>
  <Dialog open={dialog === 'review'} fullWidth maxWidth="sm" onClose={() => {if(!busy)setDialog('');}}><ReviewForm claim={claim} busy={busy} onCancel={() => setDialog('')} onSubmit={body => act('review',body)}/></Dialog>
  <Dialog open={['close','withdraw'].includes(dialog)} fullWidth maxWidth="sm" onClose={() => {if(!busy)setDialog('');}}><Box component="form" onSubmit={save}><DialogTitle>{dialog === 'withdraw' ? 'Withdraw unreviewed claim' : 'Record final claim outcome'}</DialogTitle><DialogContent><Stack spacing={2} sx={{pt:1}}>
    {error && <Alert severity="error">{error}</Alert>}
    {dialog === 'close' && <Alert severity="info">The outcome will come from the saved follow-up repair. Repaired requires all current quality checks to pass. Unsuccessful and unrepairable work retain their true outcomes.</Alert>}
    {dialog === 'close' && earlyClosure && <FormControlLabel control={<Checkbox required checked={notProceeding} disabled={busy} onChange={e => setNotProceeding(e.target.checked)}/>} label="The customer is not proceeding with this unstarted follow-up; close it without recording a successful repair"/>}
    <TextField label={dialog === 'withdraw' ? 'Withdrawal reason' : 'Final explanation for the customer'} multiline minRows={3} required disabled={busy} value={explanation} slotProps={{htmlInput:{maxLength:dialog === 'withdraw' ? 1000 : 4000}}} onChange={e => setExplanation(e.target.value)}/>
  </Stack></DialogContent><DialogActions><Button disabled={busy} onClick={() => setDialog('')}>Cancel</Button><Button type="submit" variant="contained" disabled={busy || !explanation.trim() || (dialog === 'close' && earlyClosure && !notProceeding)}>{dialog === 'withdraw' ? 'Withdraw claim' : 'Save final outcome'}</Button></DialogActions></Box></Dialog>
  </Card>;
}
