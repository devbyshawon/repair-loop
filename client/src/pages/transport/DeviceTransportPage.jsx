import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Alert, Box, Button, CircularProgress, Container, FormControl, InputLabel, MenuItem, Select, Stack, Typography } from "@mui/material";
import API from "../../services/authService";
import { clearSession, getSession } from "../../utils/authSession";
import TransportRequestForm from "../../features/transport/TransportRequestForm";
import TransportTaskCard from "../../features/transport/TransportTaskCard";

const errorText = error => error.response?.data?.message || "Cannot reach the server. Check the backend connection and retry.";
const emptyData = { tasks: [], options: [], staff: [], total: 0 };
export default function DeviceTransportPage() {
  const navigate = useNavigate(), session = getSession();
  const role = session?.user?.role, userId = session?.user?.id;
  const manager = ["Manager", "Admin"].includes(role);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("All");
  const [reload, setReload] = useState(0);
  const [data, setData] = useState({ ...emptyData, key: "", error: "" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const key = `${userId}:${role}:${page}:${status}:${reload}`;
  const loading = data.key !== key;
  const onAuthError = useCallback(error => {
    if (error.response?.status === 401) { clearSession(); navigate("/login", { replace: true }); }
    else if (error.response?.status === 403) {
      setData({ ...emptyData, key, error: errorText(error) });
      setNotice({ severity: "error", text: errorText(error) });
    }
  }, [key, navigate]);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const config = { signal: controller.signal };
        const [history, options, directory] = await Promise.all([
          API.get("/transport", { ...config, params: { page, limit: 10, status } }),
          role === "Customer" ? API.get("/transport/options", config) : Promise.resolve({ data: { options: [] } }),
          ["Manager", "Admin"].includes(role) ? API.get("/transport/staff", config) : Promise.resolve({ data: { staff: [] } }),
        ]);
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, Math.ceil(history.data.total / 10));
        if (page > lastPage) { setPage(lastPage); return; }
        setData({ key, tasks: history.data.tasks, total: history.data.total, options: options.data.options, staff: directory.data.staff, error: "" });
      } catch (error) {
        if (controller.signal.aborted) return;
        onAuthError(error); setData({ ...emptyData, key, error: errorText(error) });
      }
    }
    load(); return () => controller.abort();
  }, [key, page, status, role, onAuthError]);
  async function mutate(run, success, onSuccess) {
    setBusy(true); setNotice(null);
    try {
      await run(); onSuccess?.(); setNotice({ severity: "success", text: success });
      setReload(value => value + 1); return { ok: true };
    } catch (error) {
      onAuthError(error); const message = errorText(error); setNotice({ severity: "error", text: message });
      // Leave dialogs visible on errors so their eligibility/validation messages can be read.
      return { ok: false, message };
    } finally { setBusy(false); }
  }
  function requestTask(body, onSuccess) {
    return mutate(() => API.post("/transport", body), "Transport request submitted. The manager will assign Delivery Staff.", () => { setPage(1); onSuccess(); });
  }
  function actOnTask(task, action, details) {
    const body = { expectedVersion: task.__v, ...details };
    const url = `/transport/${task._id}/${action}`;
    return mutate(() => action === "assignment" ? API.patch(url, body) : API.post(url, body),
      action === "assignment" ? "Delivery Staff assignment saved." : action === "cancel" ? "Pending task cancelled; history retained." :
        task.type === "LoanCollection" ? "Loan collection completed. The device is awaiting F4 inspection." : "Physical handover recorded and task completed.");
  }
  return <Box sx={{ minHeight: "100vh", bgcolor: "#fff8f0", py: { xs: 3, md: 5 } }}><Container maxWidth="lg"><Stack spacing={3}>
    <Stack direction="row" spacing={2} flexWrap="wrap"><Button component={Link} to="/dashboard">Back to dashboard</Button>
      <Button onClick={() => { clearSession(); navigate("/login", { replace: true }); }}>Sign out</Button></Stack>
    <Box><Typography variant="h4" component="h1" sx={{ color: "#45142a", fontWeight: 700 }}>{role === "Customer" ? "Device pickup, delivery and collection" : manager ? "Transport management" : "My assigned transport tasks"}</Typography>
      <Typography sx={{ mt: 1 }}>Signed in as {session?.user?.fullName || "RepairLoop user"} ({role})</Typography></Box>
    {notice && <Alert severity={notice.severity} onClose={() => setNotice(null)}>{notice.text}</Alert>}
    <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems={{ sm: "center" }}>
      <Button variant="outlined" disabled={busy || loading} onClick={() => { setNotice(null); setReload(value => value + 1); }}>Refresh tasks</Button>
      <FormControl sx={{ minWidth: 200 }}><InputLabel id="transport-status">Task status</InputLabel><Select labelId="transport-status" label="Task status" value={status} disabled={busy} onChange={event => { setStatus(event.target.value); setPage(1); }}>
        {["All", "Pending", "Completed", "Cancelled"].map(value => <MenuItem key={value} value={value}>{value}</MenuItem>)}
      </Select></FormControl>
      {manager && <Button component={Link} to="/loan-administration">Loan issue and inspection</Button>}
    </Stack>
    {loading && <Box role="status"><CircularProgress size={24} /> Loading transport tasks...</Box>}
    {!loading && data.error && <Alert severity="error">{data.error}</Alert>}
    {!loading && !data.error && <>
      {role === "Customer" && <TransportRequestForm options={data.options} user={session.user} busy={busy} onRequest={requestTask} onAuthError={onAuthError} />}
      {manager && !data.staff.length && <Alert severity="info">No active Delivery Staff accounts are available. Create or activate one through shared account administration before assigning tasks.</Alert>}
      <Typography variant="h5" component="h2">{manager ? "Transport task history" : "My transport tasks"}</Typography>
      {!data.tasks.length && <Alert severity="info">{role === "Delivery Staff" ? "No tasks assigned to your account match this status." : "No transport tasks match this status."}</Alert>}
      {data.tasks.map(task => <TransportTaskCard key={`${task._id}:${task.__v}`} task={task} role={role} staff={data.staff} busy={busy} onAction={actOnTask} />)}
      <Stack direction="row" spacing={2} flexWrap="wrap" alignItems="center"><Button disabled={busy || page === 1} onClick={() => setPage(value => value - 1)}>Previous</Button>
        <Typography>Page {page} of {Math.max(1, Math.ceil(data.total / 10))} · {data.total} task(s)</Typography>
        <Button disabled={busy || page * 10 >= data.total} onClick={() => setPage(value => value + 1)}>Next</Button></Stack>
    </>}
  </Stack></Container></Box>;
}
