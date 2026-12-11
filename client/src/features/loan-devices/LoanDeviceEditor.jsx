import { useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
} from "@mui/material";

function LoanDeviceEditor({ device = null, onSave, onClose }) {
  const [details, setDetails] = useState(() => ({
    deviceCode: device?.deviceCode || "",
    name: device?.name || "",
    category: device?.category || "Smartphone",
    brand: device?.brand || "",
    model: device?.model || "",
    condition: device?.condition || "Good",
    conditionNotes: device?.conditionNotes || "",
    status: device?.status || "Available",
  }));

  const [accessoriesText, setAccessoriesText] = useState(
    () => device?.accessories?.join("\n") || ""
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const locked = Boolean(
    device &&
      (
        !["Available", "Unavailable"].includes(device.status) ||
        device.activeLoan
      )
  );

  function updateField(field, value) {
    setDetails((current) => ({
      ...current,
      [field]: value,
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (saving || locked || typeof onSave !== "function") return;

    setError("");

    const requiredFields = [
      "deviceCode",
      "name",
      "brand",
      "model",
    ];

    if (requiredFields.some((field) => !details[field].trim())) {
      setError("Complete all required device details.");
      return;
    }

    const accessories = accessoriesText
      .split("\n")
      .map((item) => item.trim())
      .filter(Boolean);

    setSaving(true);

    try {
      await onSave({
        ...details,
        deviceCode: details.deviceCode.trim().toUpperCase(),
        name: details.name.trim(),
        brand: details.brand.trim(),
        model: details.model.trim(),
        conditionNotes: details.conditionNotes.trim(),
        accessories,
      });

      onClose();
    } catch (err) {
      setError(err.message || "Unable to save the device.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <DialogTitle>
        {device ? "Edit loan device" : "Add loan device"}
      </DialogTitle>

      <form onSubmit={handleSubmit}>
        <DialogContent dividers>
          {locked ? (
            <Alert severity="warning">
              This device is part of an active loan. Pool details can
              be edited after its return has been accepted.
            </Alert>
          ) : (
            <Stack spacing={2}>
              {error && <Alert severity="error">{error}</Alert>}

              {[
                ["deviceCode", "Device code"],
                ["name", "Device name"],
                ["brand", "Brand"],
                ["model", "Model"],
              ].map(([field, label]) => (
                <TextField
                  key={field}
                  label={label}
                  value={details[field]}
                  onChange={(event) =>
                    updateField(field, event.target.value)
                  }
                  required
                  fullWidth
                  disabled={saving}
                />
              ))}

              <TextField
                select
                label="Category"
                value={details.category}
                onChange={(event) =>
                  updateField("category", event.target.value)
                }
                fullWidth
                disabled={saving}
              >
                {["Smartphone", "Laptop", "Tablet", "Other"].map(
                  (category) => (
                    <MenuItem key={category} value={category}>
                      {category}
                    </MenuItem>
                  )
                )}
              </TextField>

              <TextField
                select
                label="Condition"
                value={details.condition}
                onChange={(event) =>
                  updateField("condition", event.target.value)
                }
                fullWidth
                disabled={saving}
              >
                {["Excellent", "Good", "Fair"].map((condition) => (
                  <MenuItem key={condition} value={condition}>
                    {condition}
                  </MenuItem>
                ))}
              </TextField>

              <TextField
                label="Condition notes"
                value={details.conditionNotes}
                onChange={(event) =>
                  updateField("conditionNotes", event.target.value)
                }
                multiline
                minRows={2}
                fullWidth
                disabled={saving}
              />

              <TextField
                label="Accessories"
                value={accessoriesText}
                onChange={(event) =>
                  setAccessoriesText(event.target.value)
                }
                helperText="Enter one accessory per line."
                multiline
                minRows={3}
                fullWidth
                disabled={saving}
              />

              <TextField
                select
                label="Availability"
                value={details.status}
                onChange={(event) =>
                  updateField("status", event.target.value)
                }
                fullWidth
                disabled={saving}
              >
                <MenuItem value="Available">Available</MenuItem>
                <MenuItem value="Unavailable">Unavailable</MenuItem>
              </TextField>
            </Stack>
          )}
        </DialogContent>

        <DialogActions>
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>

          <Button
            type="submit"
            variant="contained"
            disabled={
              saving ||
              locked ||
              typeof onSave !== "function"
            }
          >
            {saving ? "Saving…" : "Save device"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export default LoanDeviceEditor;