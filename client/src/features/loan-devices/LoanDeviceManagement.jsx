import { useState } from "react";
import {
  Alert,
  Button,
  Chip,
  CircularProgress,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";

import LoanDeviceEditor from "./LoanDeviceEditor";

const statusColors = {
  Available: "success",
  Reserved: "warning",
  Issued: "info",
  AwaitingInspection: "warning",
  Unavailable: "default",
};

function LoanDeviceManagement({
  devices = [],
  loading = false,
  error = "",
  onRefresh,
  onCreate,
  onUpdate,
}) {
  const [editor, setEditor] = useState(null);

  function canEdit(device) {
    return (
      ["Available", "Unavailable"].includes(device.status) &&
      !device.activeLoan
    );
  }

  async function handleSave(details) {
    if (editor.mode === "create") {
      await onCreate(details);
    } else {
      await onUpdate(editor.device._id, details);
    }
  }

  return (
    <Stack spacing={3}>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        justifyContent="space-between"
        spacing={2}
      >
        <div>
          <Typography variant="h5" component="h2">
            Loan Device Pool Management
          </Typography>

          <Typography color="text.secondary">
            Maintain device details, accessories and availability.
          </Typography>
        </div>

        <Stack direction="row" spacing={1} alignItems="center">
          <Button
            variant="outlined"
            onClick={onRefresh}
            disabled={loading || typeof onRefresh !== "function"}
          >
            Refresh
          </Button>

          <Button
            variant="contained"
            onClick={() =>
              setEditor({
                mode: "create",
                device: null,
              })
            }
            disabled={loading || typeof onCreate !== "function"}
          >
            Add device
          </Button>
        </Stack>
      </Stack>

      {loading ? (
        <CircularProgress size={24} aria-label="Loading devices" />
      ) : error ? (
        <Alert severity="error">{error}</Alert>
      ) : devices.length === 0 ? (
        <Alert severity="info">
          No loan devices have been added yet.
        </Alert>
      ) : (
        <TableContainer component={Paper} variant="outlined">
          <Table sx={{ minWidth: 750 }} aria-label="Loan device pool">
            <TableHead>
              <TableRow>
                <TableCell>Device</TableCell>
                <TableCell>Category</TableCell>
                <TableCell>Condition</TableCell>
                <TableCell>Accessories</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Action</TableCell>
              </TableRow>
            </TableHead>

            <TableBody>
              {devices.map((device) => (
                <TableRow key={device._id}>
                  <TableCell>
                    <Typography variant="body2" fontWeight={600}>
                      {device.name}
                    </Typography>

                    <Typography
                      variant="caption"
                      color="text.secondary"
                    >
                      {device.deviceCode}
                    </Typography>
                  </TableCell>

                  <TableCell>{device.category}</TableCell>

                  <TableCell>{device.condition}</TableCell>

                  <TableCell>
                    {device.accessories?.join(", ") || "None listed"}
                  </TableCell>

                  <TableCell>
                    <Chip
                      label={device.status}
                      color={statusColors[device.status] || "default"}
                      size="small"
                    />
                  </TableCell>

                  <TableCell>
                    <Stack spacing={1} alignItems="flex-start">
                      <Button
                        size="small"
                        variant="outlined"
                        aria-label={`Edit ${device.name}`}
                        onClick={() =>
                          setEditor({
                            mode: "edit",
                            device,
                          })
                        }
                        disabled={
                          !canEdit(device) ||
                          typeof onUpdate !== "function"
                        }
                      >
                        Edit
                      </Button>

                      {!canEdit(device) && (
                        <Typography
                          variant="caption"
                          color="text.secondary"
                        >
                          Loan in progress
                        </Typography>
                      )}
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {editor && (
        <LoanDeviceEditor
          key={editor.device?._id || "new-device"}
          device={editor.device}
          onSave={handleSave}
          onClose={() => setEditor(null)}
        />
      )}
    </Stack>
  );
}

export default LoanDeviceManagement;