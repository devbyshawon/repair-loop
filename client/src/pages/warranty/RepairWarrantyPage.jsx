import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Box, Button, CircularProgress, Container, FormControl, InputLabel, MenuItem, Select, Stack, Typography } from '@mui/material';
import API from '../../services/authService';
import { clearSession, getSession } from '../../utils/authSession';
import WarrantyRequestForm from '../../features/warranty/WarrantyRequestForm';
import WarrantyClaimCard from '../../features/warranty/WarrantyClaimCard';
const empty = {claims:[],total:0,options:[],optionsTotal:0};
const errorText = error => error.response?.data?.message || 'Could not reach the server. Check the backend connection and retry.';
export default function RepairWarrantyPage() {
  const navigate = useNavigate(), session = getSession();
  const role = session?.user?.role, userId = session?.user?.id;
  const [page, setPage] = useState(1);
  const [optionsPage, setOptionsPage] = useState(1);
  const [status, setStatus] = useState('All');
  const [reload, setReload] = useState(0);
  const [data, setData] = useState({...empty,key:'',error:''});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const key = `${userId}:${role}:${page}:${optionsPage}:${status}:${reload}`;
  const loading = data.key !== key;
  const onAuthError = useCallback(error => {
    if (error.response?.status === 401) { clearSession(); navigate('/login',{replace:true}); }
    if (error.response?.status === 403) setNotice({severity:'error',text:errorText(error)});
  },[navigate]);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const config = {signal:controller.signal};
        const [history, options] = await Promise.all([
          API.get('/warranty-claims',{...config,params:{page,limit:10,status}}),
          role === 'Customer' ? API.get('/warranty-claims/options',{...config,params:{page:optionsPage,limit:10}}) : Promise.resolve({data:{options:[],total:0}}),
        ]);
        if (controller.signal.aborted) return;
        const last = Math.max(1,Math.ceil(history.data.total/10)), optionsLast = Math.max(1,Math.ceil(options.data.total/10));
        if (page > last) { setPage(last); return; }
        if (optionsPage > optionsLast) { setOptionsPage(optionsLast); return; }
        setData({key,claims:history.data.claims,total:history.data.total,options:options.data.options,optionsTotal:options.data.total,error:''});
      } catch (error) {
        if (controller.signal.aborted) return;
        onAuthError(error); setData({...empty,key,error:errorText(error)});
      }
    }
    load(); return () => controller.abort();
  },[key,page,optionsPage,status,role,onAuthError]);
  async function mutate(run, message) {
    setBusy(true); setNotice(null);
    try { await run(); setNotice({severity:'success',text:message}); setReload(n => n+1); return {ok:true}; }
    catch (error) { onAuthError(error); const message=errorText(error); setNotice({severity:'error',text:message}); return {ok:false,message}; }
    finally { setBusy(false); }
  }
  const create = form => mutate(() => API.post('/warranty-claims',form,{headers:{'Content-Type':undefined}}),'Warranty claim submitted with evidence. Staff will review coverage.');
  const action = (claim, type, fields) => mutate(() => API.post(`/warranty-claims/${claim._id}/${type}`,{expectedVersion:claim.__v,...fields}),
    type === 'review' ? 'Coverage decision saved and linked follow-up request created.' : type === 'withdraw' ? 'Claim withdrawn; its history is retained.' : 'Final claim outcome recorded from the saved follow-up repair.');
  return <Box sx={{minHeight:'100vh',bgcolor:'#fff8f0',py:{xs:3,md:5}}}><Container maxWidth="lg"><Stack spacing={3}>
    <Stack direction="row" flexWrap="wrap" gap={1}><Button component={Link} to="/dashboard">Back to dashboard</Button><Button component={Link} to="/repairs/intake">Repair cases and quotations</Button><Button component={Link} to="/repairs/execution">Repair progress and quality</Button><Button onClick={() => {clearSession();navigate('/login',{replace:true});}}>Sign out</Button></Stack>
    <Box><Typography variant="h4" component="h1" sx={{fontWeight:700,color:'#45142a'}}>Repair warranty claims and follow-up</Typography><Typography sx={{mt:1}}>Signed in as {session?.user?.fullName} ({role})</Typography></Box>
    <Alert severity="info">Warranty support relates to completed repair work after return delivery. Coverage depends on the original agreed duration and terms. An unrepaired return does not create a repair warranty.</Alert>
    {notice && <Alert severity={notice.severity} onClose={() => setNotice(null)}>{notice.text}</Alert>}
    <Stack direction={{xs:'column',sm:'row'}} spacing={2}><Button variant="outlined" disabled={busy || loading} onClick={() => {setNotice(null);setReload(n => n+1);}}>Refresh claims and progress</Button>
      <FormControl sx={{minWidth:200}}><InputLabel id="warranty-status">Claim status</InputLabel><Select labelId="warranty-status" label="Claim status" value={status} disabled={busy} onChange={e => {setStatus(e.target.value);setPage(1);}}>
        {['All','Submitted','FollowUp','Resolved','Closed','Withdrawn'].map(v => <MenuItem key={v} value={v}>{v === 'FollowUp' ? 'Follow-up' : v}</MenuItem>)}
      </Select></FormControl></Stack>
    {loading && <Box role="status"><CircularProgress size={24}/> Loading warranty records…</Box>}
    {!loading && data.error && <Alert severity="error">{data.error}</Alert>}
    {!loading && !data.error && <>
      {role === 'Customer' && <WarrantyRequestForm options={data.options} optionsPage={optionsPage} optionsTotal={data.optionsTotal} onOptionsPage={setOptionsPage} busy={busy} onCreate={create}/>}
      <Typography variant="h5" component="h2">{role === 'Customer' ? 'My warranty claims' : role === 'Technician' ? 'Claims linked to my assigned repairs' : 'Warranty claim history'}</Typography>
      {!data.claims.length && <Alert severity="info">No warranty claims match this status.</Alert>}
      {data.claims.map(claim => <WarrantyClaimCard key={`${claim._id}:${claim.__v}`} claim={claim} role={role} busy={busy} onAction={action} onAuthError={onAuthError}/>)}
      <Stack direction="row" flexWrap="wrap" alignItems="center" spacing={2}><Button disabled={busy || page === 1} onClick={() => setPage(n => n-1)}>Previous</Button><Typography>Page {page} of {Math.max(1,Math.ceil(data.total/10))} · {data.total} claim(s)</Typography><Button disabled={busy || page*10 >= data.total} onClick={() => setPage(n => n+1)}>Next</Button></Stack>
    </>}
  </Stack></Container></Box>;
}
