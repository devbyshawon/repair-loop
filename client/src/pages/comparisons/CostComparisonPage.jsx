import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Alert, Box, Button, Card, CardContent, Chip, CircularProgress, Container,
  FormControl, InputLabel, MenuItem, Select, Stack, TextField, Typography } from "@mui/material";
import API from "../../services/authService";
import { clearSession } from "../../utils/authSession";

const currency = value => new Intl.NumberFormat("en-BD", { style: "currency", currency: "BDT" }).format(value);
const date = value => new Date(value).toLocaleString("en-GB");
const message = error => error.response?.data?.message || "Cannot reach the server. Check that the backend is running.";
const options = ["Undecided", "Repair", "Replacement"];

function Result({ comparison }) {
  const { repairFitsBudget, replacementFitsBudget, priceDifference, cheaperOption } = comparison;
  return <Stack spacing={1.5}>
    <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
      <Box sx={{ flex: 1 }}><Typography>Repair cost</Typography><Typography variant="h6">{currency(comparison.repairCost)}</Typography>
        <Chip size="small" color={repairFitsBudget ? "success" : "warning"} label={repairFitsBudget ? "Within budget" : "Over budget"} /></Box>
      <Box sx={{ flex: 1 }}><Typography>Replacement price</Typography><Typography variant="h6">{currency(comparison.replacementPrice)}</Typography>
        <Chip size="small" color={replacementFitsBudget ? "success" : "warning"} label={replacementFitsBudget ? "Within budget" : "Over budget"} /></Box>
      <Box sx={{ flex: 1 }}><Typography>Your budget</Typography><Typography variant="h6">{currency(comparison.budget)}</Typography></Box>
    </Stack>
    <Typography>{cheaperOption === "Equal" ? "Both options cost the same." :
      `${cheaperOption} costs ${currency(Math.abs(priceDifference))} less.`}</Typography>
    <Typography>Repair cost is <strong>{comparison.repairPercentage.toLocaleString("en-BD", { maximumFractionDigits: 2 })}%</strong> of the replacement price.</Typography>
    <Alert severity={repairFitsBudget || replacementFitsBudget ? "info" : "warning"}>
      {repairFitsBudget && replacementFitsBudget ? "Both options fit your budget." : repairFitsBudget ? "Only repair fits your budget." :
        replacementFitsBudget ? "Only replacement fits your budget." : "Neither option fits your budget."}
    </Alert>
  </Stack>;
}

export default function CostComparisonPage() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState({ key: "", quotations: [], comparisons: [], total: 0, error: "" });
  const [repairCaseId, setRepairCaseId] = useState("");
  const [replacementPrice, setReplacementPrice] = useState("");
  const [budget, setBudget] = useState("");
  const [scenarioName, setScenarioName] = useState("");
  const [preferredOption, setPreferredOption] = useState("Undecided");
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const key = `${page}:${reload}`;
  const loading = data.key !== key;
  const selected = data.quotations.find(item => item.repairCaseId === repairCaseId) || data.quotations[0];
  const input = { repairCaseId: selected?.repairCaseId, quotationVersion: selected?.version,
    replacementPrice: replacementPrice === "" ? null : Number(replacementPrice), budget: budget === "" ? null : Number(budget) };
  const inputKey = JSON.stringify(input);
  const shownPreview = preview?.key === inputKey ? preview.comparison : null;

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const [quotes, history] = await Promise.all([
          API.get("/cost-comparisons/quotations", { signal: controller.signal }),
          API.get("/cost-comparisons", { params: { page, limit: 10 }, signal: controller.signal }),
        ]);
        if (!controller.signal.aborted) {
          const lastPage = Math.max(1, Math.ceil(history.data.total / 10));
          if (page > lastPage) { setPage(lastPage); return; }
          setData({ key, quotations: quotes.data.quotations, comparisons: history.data.comparisons, total: history.data.total, error: "" });
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error.response?.status === 401) { clearSession(); navigate("/login", { replace: true }); return; }
        setData({ key, quotations: [], comparisons: [], total: 0, error: message(error) });
      }
    }
    load();
    return () => controller.abort();
  }, [key, page, navigate]);

  async function mutate(action, success) {
    setBusy(true); setNotice(null);
    try { await action(); if (success) setNotice({ severity: "success", text: success }); }
    catch (error) {
      if (error.response?.status === 401) { clearSession(); navigate("/login", { replace: true }); return; }
      setNotice({ severity: "error", text: message(error) });
      if (error.response?.status === 409) { setPreview(null); setReload(value => value + 1); }
    } finally { setBusy(false); }
  }

  function compare(event) {
    event.preventDefault();
    mutate(async () => {
      const response = await API.post("/cost-comparisons/preview", input);
      setPreview({ key: inputKey, comparison: response.data.comparison });
    });
  }

  function save(event) {
    event.preventDefault();
    mutate(async () => {
      await API.post("/cost-comparisons", { ...input, scenarioName, preferredOption });
      setScenarioName(""); setPage(1); setReload(value => value + 1);
    }, "Comparison saved. Your quotation approval has not changed.");
  }

  return <Box sx={{ minHeight: "100vh", bgcolor: "#fff8f0", py: { xs: 3, md: 5 } }}>
    <Container maxWidth="lg">
      <Stack spacing={3}>
        <Button component={Link} to="/dashboard" sx={{ alignSelf: "flex-start" }}>Back to dashboard</Button>
        <Box><Typography variant="h4" component="h1" sx={{ color: "#45142a", fontWeight: 700 }}>Repair or replace?</Typography>
          <Typography sx={{ mt: 1 }}>Compare a valid repair quotation with the price of a replacement device.</Typography></Box>
        <Alert severity="info">Your preference helps you compare costs. Approve or reject repair work through the original quotation page.</Alert>
        {notice && <Alert severity={notice.severity} onClose={() => setNotice(null)}>{notice.text}</Alert>}
        <Button variant="outlined" disabled={loading || busy} sx={{ alignSelf: "flex-start" }} onClick={() => { setNotice(null); setReload(value => value + 1); }}>Refresh quotations and history</Button>
        {loading && <Box role="status"><CircularProgress size={24} /> Loading comparisons...</Box>}
        {!loading && data.error && <Alert severity="error">{data.error}</Alert>}
        {!loading && !data.error && <>
          {selected ? <Card variant="outlined"><CardContent>
            <Stack component="form" spacing={2} onSubmit={compare}>
              <Typography variant="h5" component="h2">Create a comparison</Typography>
              <FormControl fullWidth><InputLabel id="comparison-case">Repair quotation</InputLabel>
                <Select labelId="comparison-case" label="Repair quotation" value={selected.repairCaseId} disabled={busy}
                  onChange={event => { setRepairCaseId(event.target.value); setPreview(null); }}>
                  {data.quotations.map(quote => <MenuItem key={quote.repairCaseId} value={quote.repairCaseId}>
                    {quote.caseNumber} — {quote.device.brand} {quote.device.model} — v{quote.version}
                  </MenuItem>)}
                </Select></FormControl>
              <Box><Typography><strong>Quoted repair cost:</strong> {currency(selected.total)}</Typography>
                <Typography variant="body2">Quotation v{selected.version} · {selected.status} · Valid until {date(selected.validUntil)}</Typography>
                <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>{selected.scope}</Typography></Box>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <TextField fullWidth required label="Replacement price (BDT)" type="number" value={replacementPrice} disabled={busy}
                  slotProps={{ htmlInput: { min: 0.01, max: 1000000000000, step: 0.01 } }} onChange={event => setReplacementPrice(event.target.value)} />
                <TextField fullWidth required label="Available budget (BDT)" type="number" value={budget} disabled={busy}
                  slotProps={{ htmlInput: { min: 0, max: 1000000000000, step: 0.01 } }} onChange={event => setBudget(event.target.value)} />
              </Stack>
              <Button type="submit" variant="contained" disabled={busy}>{busy ? "Please wait..." : "Compare costs"}</Button>
            </Stack>
            {shownPreview && <Stack spacing={2} sx={{ mt: 3 }}>
              <Result comparison={shownPreview} />
              <Stack component="form" spacing={2} onSubmit={save}>
                <TextField required label="Scenario name" value={scenarioName} disabled={busy}
                  slotProps={{ htmlInput: { maxLength: 100 } }} onChange={event => setScenarioName(event.target.value)} />
                <FormControl fullWidth><InputLabel id="new-preference">My preferred option</InputLabel>
                  <Select labelId="new-preference" label="My preferred option" value={preferredOption} disabled={busy} onChange={event => setPreferredOption(event.target.value)}>
                    {options.map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
                  </Select></FormControl>
                <Button type="submit" variant="outlined" disabled={busy}>Save this scenario</Button>
              </Stack>
            </Stack>}
          </CardContent></Card> : <Alert severity="info">No current valid quotation is available for your account. A quotation must be issued by the repair centre before you can compare costs.</Alert>}
          <Typography variant="h5" component="h2">My saved comparisons</Typography>
          {!data.comparisons.length && <Alert severity="info">You have no saved comparisons on this page.</Alert>}
          {data.comparisons.map(item => <Card key={item._id} variant="outlined"><CardContent>
            <Stack spacing={2}>
              <Box><Typography variant="h6" component="h3">{item.scenarioName}</Typography>
                <Typography variant="body2">{item.quotation.caseNumber} · {item.quotation.device?.brand} {item.quotation.device?.model} · Quotation v{item.quotation.version}</Typography>
                <Typography variant="body2">Saved {date(item.createdAt)}</Typography></Box>
              {item.sourceState !== "Current" && <Alert severity="warning">Quotation status: {item.sourceState}. These are the prices saved in this scenario. Refresh and create a new comparison using a current valid quotation.</Alert>}
              <Result comparison={item} />
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <FormControl fullWidth><InputLabel id={`preference-${item._id}`}>My preferred option</InputLabel>
                  <Select labelId={`preference-${item._id}`} label="My preferred option" value={item.preferredOption} disabled={busy}
                    onChange={event => { const value = event.target.value; mutate(async () => {
                      await API.patch(`/cost-comparisons/${item._id}/preference`, { preferredOption: value });
                      setReload(count => count + 1);
                    }, "Preference saved. Repair approval remains separate."); }}>
                    {options.map(option => <MenuItem key={option} value={option}>{option}</MenuItem>)}
                  </Select></FormControl>
                <Button color="error" disabled={busy} onClick={() => {
                  if (!window.confirm(`Delete saved scenario "${item.scenarioName}"?`)) return;
                  mutate(async () => { await API.delete(`/cost-comparisons/${item._id}`); setReload(count => count + 1); }, "Saved scenario deleted.");
                }}>Delete</Button>
              </Stack>
            </Stack>
          </CardContent></Card>)}
          <Stack direction="row" spacing={2} alignItems="center">
            <Button disabled={busy || page === 1} onClick={() => setPage(value => value - 1)}>Previous</Button>
            <Typography>Page {page} of {Math.max(1, Math.ceil(data.total / 10))} · {data.total} saved</Typography>
            <Button disabled={busy || page * 10 >= data.total} onClick={() => setPage(value => value + 1)}>Next</Button>
          </Stack>
        </>}
      </Stack>
    </Container>
  </Box>;
}
