import React, { useState } from "react";
import ReactDOM from "react-dom/client";
import {
  Alert,
  Box,
  Button,
  Container,
  CssBaseline,
  Stack,
  Typography,
} from "@mui/material";

import LoanDeviceManagement from "../features/loan-devices/LoanDeviceManagement";

if (!import.meta.env.DEV) {
  throw new Error("This preview is available during development only.");
}

const initialDevices = [
  {
    _id: "preview-laptop",
    deviceCode: "PREVIEW-LAPTOP-001",
    name: "Acer Aspire 5",
    category: "Laptop",
    brand: "Acer",
    model: "Aspire 5",
    condition: "Good",
    conditionNotes: "Keyboard and charging checked.",
    accessories: ["Charger"],
    status: "Available",
    activeLoan: null,
  },
  {
    _id: "preview-phone",
    deviceCode: "PREVIEW-PHONE-001",
    name: "Motorola Moto G54",
    category: "Smartphone",
    brand: "Motorola",
    model: "Moto G54",
    condition: "Fair",
    conditionNotes: "Waiting for a battery check.",
    accessories: ["USB-C cable"],
    status: "Unavailable",
    activeLoan: null,
  },
  {
    _id: "preview-tablet",
    deviceCode: "PREVIEW-TABLET-001",
    name: "Lenovo Tab M10",
    category: "Tablet",
    brand: "Lenovo",
    model: "Tab M10",
    condition: "Good",
    conditionNotes: "Reserved for a loan.",
    accessories: ["Charger"],
    status: "Reserved",
    activeLoan: "preview-agreement",
  },
];

function StaffPreview() {
  const [devices, setDevices] = useState(
    () => structuredClone(initialDevices)
  );
  const [notice, setNotice] = useState("");

  async function handleCreate(details) {
    if (
      devices.some(
        (device) =>
          device.deviceCode.toUpperCase() ===
          details.deviceCode.toUpperCase()
      )
    ) {
      throw new Error("This device code already exists.");
    }

    const device = {
      ...details,
      _id: crypto.randomUUID(),
      activeLoan: null,
    };

    setDevices((current) => [...current, device]);
    setNotice("Device added to the interface preview.");
  }

  async function handleUpdate(deviceId, details) {
    const existing = devices.find(
      (device) => device._id === deviceId
    );

    if (!existing) {
      throw new Error("Device not found.");
    }

    if (
      !["Available", "Unavailable"].includes(existing.status) ||
      existing.activeLoan
    ) {
      throw new Error("This device is part of an active loan.");
    }

    if (
      devices.some(
        (device) =>
          device._id !== deviceId &&
          device.deviceCode.toUpperCase() ===
            details.deviceCode.toUpperCase()
      )
    ) {
      throw new Error("This device code already exists.");
    }

    setDevices((current) =>
      current.map((device) =>
        device._id === deviceId
          ? { ...device, ...details }
          : device
      )
    );

    setNotice("Device updated in the interface preview.");
  }

  function resetPreview() {
    setDevices(structuredClone(initialDevices));
    setNotice("");
  }

  return (
    <>
      <CssBaseline />

      <Box sx={{ minHeight: "100vh", bgcolor: "grey.100", py: 5 }}>
        <Container maxWidth="lg">
          <Stack spacing={3}>
            <Typography variant="h4" component="h1">
              F4 Staff Interface Preview
            </Typography>

            <Alert severity="info">
              Preview data is stored in memory. Reloading or resetting
              restores the original examples. Staff permissions and
              database connections will be added during integration.
            </Alert>

            <Button
              variant="outlined"
              onClick={resetPreview}
              sx={{ alignSelf: "flex-start" }}
            >
              Reset preview
            </Button>

            {notice && (
              <Alert severity="success" onClose={() => setNotice("")}>
                {notice}
              </Alert>
            )}

            <LoanDeviceManagement
              devices={devices}
              onCreate={handleCreate}
              onUpdate={handleUpdate}
            />
          </Stack>
        </Container>
      </Box>
    </>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <StaffPreview />
  </React.StrictMode>
);