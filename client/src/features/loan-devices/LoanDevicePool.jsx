import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";

const API_URL = "http://localhost:1660/api/loan-devices";

function LoanDevicePool({ onRequest }) {
  const [devices, setDevices] = useState([]);
  const [category, setCategory] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function loadDevices() {
      setLoading(true);
      setError("");

      const params = new URLSearchParams({
        status: "Available",
      });

      if (category) params.set("category", category);
      if (search) params.set("search", search);

      try {
        const response = await fetch(`${API_URL}?${params}`, {
          signal: controller.signal,
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
          throw new Error(data.message || "Unable to load devices.");
        }

        if (!controller.signal.aborted) {
          setDevices(data.devices);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err.message || "Unable to connect to the server.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadDevices();

    return () => controller.abort();
  }, [category, search]);

  function handleSearch(event) {
    event.preventDefault();
    setSearch(searchInput.trim());
  }

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h5" component="h2">
          Available Loan Devices
        </Typography>

        <Typography color="text.secondary">
          Browse temporary replacement devices and their condition.
        </Typography>
      </Box>

      <Box component="form" onSubmit={handleSearch}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={2}
        >
          <TextField
            select
            label="Category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            sx={{ minWidth: 180 }}
          >
            <MenuItem value="">All categories</MenuItem>
            <MenuItem value="Smartphone">Smartphone</MenuItem>
            <MenuItem value="Laptop">Laptop</MenuItem>
            <MenuItem value="Tablet">Tablet</MenuItem>
            <MenuItem value="Other">Other</MenuItem>
          </TextField>

          <TextField
            label="Search devices"
            placeholder="Name, brand, model, or device code"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            inputProps={{ maxLength: 100 }}
            fullWidth
          />

          <Button type="submit" variant="contained">
            Search
          </Button>
        </Stack>
      </Box>

      {loading ? (
        <Stack direction="row" spacing={2} alignItems="center">
          <CircularProgress size={24} />
          <Typography>Loading devices…</Typography>
        </Stack>
      ) : error ? (
        <Alert severity="error">{error}</Alert>
      ) : devices.length === 0 ? (
        <Alert severity="info">
          No available devices match your search.
        </Alert>
      ) : (
        <>
          <Typography color="text.secondary">
            {devices.length} available device(s) found
          </Typography>

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "1fr",
                md: "repeat(3, minmax(0, 1fr))",
              },
              gap: 3,
            }}
          >
            {devices.map((device) => (
              <Card key={device._id} variant="outlined">
                <CardContent>
                  <Stack spacing={2}>
                    <Box>
                      <Typography variant="h6" component="h3">
                        {device.name}
                      </Typography>

                      <Typography
                        variant="body2"
                        color="text.secondary"
                      >
                        {device.deviceCode}
                      </Typography>
                    </Box>

                    <Stack
                      direction="row"
                      spacing={1}
                      useFlexGap
                      flexWrap="wrap"
                    >
                      <Chip label={device.category} size="small" />
                      <Chip
                        label={device.status}
                        color="success"
                        size="small"
                      />
                    </Stack>

                    <Typography variant="body2">
                      <strong>Condition:</strong> {device.condition}
                    </Typography>

                    <Typography variant="body2">
                      {device.conditionNotes || "No condition notes."}
                    </Typography>

                    <Typography variant="body2">
                      <strong>Accessories:</strong>{" "}
                      {device.accessories.length
                        ? device.accessories.join(", ")
                        : "None listed"}
                    </Typography>
                    <Button
  variant="contained"
  disabled={!onRequest}
  onClick={() => onRequest?.(device)}
>
  {onRequest ? "Request device" : "Sign in to request"}
</Button>
                  </Stack>
                </CardContent>
              </Card>
            ))}
          </Box>
        </>
      )}
    </Stack>
  );
}

export default LoanDevicePool;