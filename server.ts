import express from 'express';
import http from 'http';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import dotenv from 'dotenv';
import { MediTempStore } from './server/store.js';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const app = express();
const server = http.createServer(app);

app.use(express.json({ limit: '256kb' }));

// WebSocket server attached to the HTTP server on port 3000
const wss = new WebSocketServer({ server, path: '/ws' });
const clients = new Set<WebSocket>();

function broadcast(event: string, payload: unknown) {
  const frame = JSON.stringify({ event, payload, timestamp: new Date().toISOString() });
  for (const ws of clients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(frame);
    }
  }
}

const store = new MediTempStore(broadcast);

wss.on('connection', (ws) => {
  clients.add(ws);
  ws.send(
    JSON.stringify({
      event: 'state:sync',
      payload: store.getPublicState(),
      timestamp: new Date().toISOString(),
    })
  );

  ws.on('close', () => {
    clients.delete(ws);
  });

  ws.on('error', () => {
    clients.delete(ws);
  });
});

// Server-side telemetry cadence (Demo Mode) & stale-data watchdog (Live IoT Mode)
const demoTicker = setInterval(() => {
  store.runDemoTick();
}, 2500);

const staleWatchdog = setInterval(() => {
  store.checkStaleDevices();
}, 3000);

process.on('SIGTERM', () => {
  clearInterval(demoTicker);
  clearInterval(staleWatchdog);
  server.close();
});

// Helper: Extract ESP32 device token from headers
function extractDeviceToken(req: express.Request): string | null {
  const headerToken = req.header('x-device-token');
  if (headerToken && headerToken.trim()) return headerToken.trim();
  const auth = req.header('authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return null;
}

// ============================================================================
// ESP32 IoT HTTP API Endpoints (Mode B: Live IoT Mode)
// ============================================================================

app.post('/api/esp32/telemetry', (req, res) => {
  const {
    device_id,
    temperature,
    sensor_connected,
    timestamp,
    ip_address,
    wifi_status,
    wifi_rssi,
    firmware_version,
  } = req.body ?? {};

  if (typeof device_id !== 'string' || !device_id.trim()) {
    return res.status(400).json({ error: 'Invalid or missing device_id' });
  }

  const device = store.getDevice(device_id.trim());
  if (!device) {
    return res.status(404).json({ error: 'Unknown device_id' });
  }

  // Require valid device token if configured on the device
  const rawToken = extractDeviceToken(req);
  if (device.device_token_hash) {
    if (!rawToken || !store.verifyDeviceToken(device.id, rawToken)) {
      return res.status(401).json({ error: 'Invalid or missing device authentication token' });
    }
  } else {
    return res.status(403).json({
      error: 'Device token not provisioned yet. Generate a device token in Device Management or set ESP32_DEFAULT_DEVICE_TOKEN.',
    });
  }

  const parsedSensorConnected = typeof sensor_connected === 'boolean' ? sensor_connected : true;
  let parsedTemp: number | null = null;

  if (parsedSensorConnected && temperature !== null && temperature !== undefined) {
    const num = Number(temperature);
    if (!Number.isFinite(num) || num < -80 || num > 125) {
      return res.status(400).json({ error: 'Temperature must be a valid finite number between -80 and 125 °C' });
    }
    parsedTemp = Number(num.toFixed(2));
  }

  try {
    // Switch out of Demo simulation automatically when real hardware reports
    if (store.getPublicState().settings.operation_mode === 'DEMO') {
      store.updateSettings({ operation_mode: 'LIVE_IOT', demo_auto_drift: false });
    }

    const result = store.ingestTelemetry({
      deviceId: device.id,
      temperature: parsedTemp,
      sensorConnected: parsedSensorConnected,
      isSimulated: false,
      ipAddress: typeof ip_address === 'string' ? ip_address.slice(0, 64) : req.ip,
      wifiStatus: typeof wifi_status === 'string' ? wifi_status.slice(0, 64) : 'Connected (Wi-Fi)',
      wifiRssi: typeof wifi_rssi === 'number' && Number.isFinite(wifi_rssi) ? wifi_rssi : undefined,
      firmwareVersion: typeof firmware_version === 'string' ? firmware_version.slice(0, 32) : undefined,
      timestamp: typeof timestamp === 'string' ? timestamp : undefined,
    });

    return res.json({
      ok: true,
      evaluated_status: result.evaluation.status,
      thresholds: result.thresholds,
      alarm: result.alarm,
      pending_commands: result.pending_commands,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Telemetry ingestion failed';
    return res.status(500).json({ error: message });
  }
});

app.post('/api/esp32/heartbeat', (req, res) => {
  const { device_id, ip_address, wifi_status, wifi_rssi, firmware_version, sensor_connected } = req.body ?? {};
  if (typeof device_id !== 'string' || !device_id.trim()) {
    return res.status(400).json({ error: 'Missing device_id' });
  }
  const dev = store.getDevice(device_id.trim());
  if (!dev) return res.status(404).json({ error: 'Unknown device_id' });

  const rawToken = extractDeviceToken(req);
  if (!dev.device_token_hash || !rawToken || !store.verifyDeviceToken(dev.id, rawToken)) {
    return res.status(401).json({ error: 'Unauthorized device token' });
  }

  const updated = store.updateDevice(dev.id, {
    last_seen: new Date().toISOString(),
    connection_status: sensor_connected === false ? 'SENSOR_DISCONNECTED' : 'ONLINE',
    ip_address: typeof ip_address === 'string' ? ip_address.slice(0, 64) : dev.ip_address,
    wifi_status: typeof wifi_status === 'string' ? wifi_status.slice(0, 64) : 'Connected (Wi-Fi)',
    wifi_rssi: typeof wifi_rssi === 'number' && Number.isFinite(wifi_rssi) ? wifi_rssi : dev.wifi_rssi,
    firmware_version: typeof firmware_version === 'string' ? firmware_version.slice(0, 32) : dev.firmware_version,
  });

  return res.json({
    ok: true,
    device_id: updated?.id,
    buzzer_active: updated?.buzzer_active ?? false,
    red_led_active: updated?.red_led_active ?? false,
    green_led_active: updated?.green_led_active ?? false,
  });
});

app.get('/api/esp32/config', (req, res) => {
  const deviceId = typeof req.query.device_id === 'string' ? req.query.device_id.trim() : '';
  if (!deviceId) return res.status(400).json({ error: 'Missing device_id query parameter' });
  const dev = store.getDevice(deviceId);
  if (!dev) return res.status(404).json({ error: 'Unknown device_id' });

  const rawToken = extractDeviceToken(req);
  if (!dev.device_token_hash || !rawToken || !store.verifyDeviceToken(dev.id, rawToken)) {
    return res.status(401).json({ error: 'Unauthorized device token' });
  }

  const shipment = store.getActiveShipment();
  const medicine = shipment ? store.getMedicine(shipment.medicine_id) : undefined;
  const state = store.getPublicState();

  return res.json({
    ok: true,
    device_id: dev.id,
    shipment_code: shipment?.shipment_code ?? null,
    medicine: medicine
      ? {
          id: medicine.id,
          name: medicine.medicine_name,
          min_temperature: medicine.min_temperature,
          max_temperature: medicine.max_temperature,
          warning_margin: medicine.warning_margin,
        }
      : null,
    stale_timeout_seconds: state.settings.stale_timeout_seconds,
    alarm: {
      buzzer: dev.buzzer_active,
      red_led: dev.red_led_active,
      green_led: dev.green_led_active,
    },
  });
});

app.post('/api/esp32/alert', (req, res) => {
  const { device_id, temperature, sensor_connected } = req.body ?? {};
  if (typeof device_id !== 'string' || !device_id.trim()) {
    return res.status(400).json({ error: 'Missing device_id' });
  }
  const dev = store.getDevice(device_id.trim());
  if (!dev) return res.status(404).json({ error: 'Unknown device_id' });

  const rawToken = extractDeviceToken(req);
  if (!dev.device_token_hash || !rawToken || !store.verifyDeviceToken(dev.id, rawToken)) {
    return res.status(401).json({ error: 'Unauthorized device token' });
  }

  const numTemp = temperature === null || temperature === undefined ? null : Number(temperature);
  const result = store.ingestTelemetry({
    deviceId: dev.id,
    temperature: numTemp !== null && Number.isFinite(numTemp) ? numTemp : null,
    sensorConnected: sensor_connected !== false,
    isSimulated: false,
  });

  return res.json({ ok: true, evaluated_status: result.evaluation.status });
});

app.post('/api/esp32/ack', (req, res) => {
  const { device_id, alert_id, acknowledged_by } = req.body ?? {};
  if (typeof device_id !== 'string' || !device_id.trim()) {
    return res.status(400).json({ error: 'Missing device_id' });
  }
  const dev = store.getDevice(device_id.trim());
  if (!dev) return res.status(404).json({ error: 'Unknown device_id' });

  const rawToken = extractDeviceToken(req);
  if (!dev.device_token_hash || !rawToken || !store.verifyDeviceToken(dev.id, rawToken)) {
    return res.status(401).json({ error: 'Unauthorized device token' });
  }

  if (typeof alert_id === 'string' && alert_id.trim()) {
    store.acknowledgeAlert(alert_id.trim(), typeof acknowledged_by === 'string' ? acknowledged_by : `Device ${dev.id}`);
  } else {
    store.updateDevice(dev.id, { buzzer_active: false });
  }

  return res.json({ ok: true });
});

// ============================================================================
// Dashboard REST API Endpoints (/api/*)
// ============================================================================

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, status: 'operational', timestamp: new Date().toISOString() });
});

app.get('/api/state', (_req, res) => {
  res.json(store.getPublicState());
});

// Demo mode controls
app.post('/api/demo/scenario', (req, res) => {
  const { scenario } = req.body ?? {};
  if (typeof scenario !== 'string') {
    return res.status(400).json({ error: 'Missing scenario name' });
  }
  store.triggerDemoScenario(scenario);
  return res.json({ ok: true });
});

app.post('/api/demo/slider', (req, res) => {
  const temp = Number(req.body?.temperature);
  if (!Number.isFinite(temp) || temp < -80 || temp > 100) {
    return res.status(400).json({ error: 'Invalid temperature value' });
  }
  store.setDemoTemperature(temp);
  return res.json({ ok: true });
});

// Medicine CRUD
app.post('/api/medicines', (req, res) => {
  const { medicine_name, category, min_temperature, max_temperature, warning_margin, storage_notes, reference_info } =
    req.body ?? {};

  const minT = Number(min_temperature);
  const maxT = Number(max_temperature);
  const margin = Number(warning_margin ?? 0.5);

  if (typeof medicine_name !== 'string' || !medicine_name.trim()) {
    return res.status(400).json({ error: 'Medicine name is required' });
  }
  if (!Number.isFinite(minT) || !Number.isFinite(maxT) || minT >= maxT) {
    return res.status(400).json({ error: 'Minimum temperature must be strictly less than maximum temperature' });
  }
  if (!Number.isFinite(margin) || margin < 0 || margin >= (maxT - minT) / 2) {
    return res.status(400).json({ error: 'Warning margin must be non-negative and smaller than half the temperature span' });
  }

  const created = store.addMedicine({
    medicine_name: medicine_name.trim().slice(0, 120),
    category: typeof category === 'string' && category.trim() ? category.trim().slice(0, 80) : 'Custom Pharmaceutical',
    min_temperature: Number(minT.toFixed(1)),
    max_temperature: Number(maxT.toFixed(1)),
    warning_margin: Number(margin.toFixed(1)),
    storage_notes: typeof storage_notes === 'string' ? storage_notes.slice(0, 500) : '',
    reference_info:
      typeof reference_info === 'string' && reference_info.trim()
        ? reference_info.slice(0, 500)
        : 'User-defined profile. Verify exact limits with product manufacturer documentation.',
    is_demo_profile: false,
  });
  return res.status(201).json(created);
});

app.put('/api/medicines/:id', (req, res) => {
  const { id } = req.params;
  const body = req.body ?? {};
  const existing = store.getMedicine(id);
  if (!existing) return res.status(404).json({ error: 'Medicine profile not found' });

  const minT = body.min_temperature !== undefined ? Number(body.min_temperature) : existing.min_temperature;
  const maxT = body.max_temperature !== undefined ? Number(body.max_temperature) : existing.max_temperature;
  const margin = body.warning_margin !== undefined ? Number(body.warning_margin) : existing.warning_margin;

  if (!Number.isFinite(minT) || !Number.isFinite(maxT) || minT >= maxT) {
    return res.status(400).json({ error: 'Minimum temperature must be less than maximum temperature' });
  }
  if (!Number.isFinite(margin) || margin < 0) {
    return res.status(400).json({ error: 'Warning margin must be >= 0' });
  }

  const updated = store.updateMedicine(id, {
    medicine_name: typeof body.medicine_name === 'string' ? body.medicine_name.trim().slice(0, 120) : existing.medicine_name,
    category: typeof body.category === 'string' ? body.category.trim().slice(0, 80) : existing.category,
    min_temperature: Number(minT.toFixed(1)),
    max_temperature: Number(maxT.toFixed(1)),
    warning_margin: Number(margin.toFixed(1)),
    storage_notes: typeof body.storage_notes === 'string' ? body.storage_notes.slice(0, 500) : existing.storage_notes,
    reference_info: typeof body.reference_info === 'string' ? body.reference_info.slice(0, 500) : existing.reference_info,
  });
  return res.json(updated);
});

app.delete('/api/medicines/:id', (req, res) => {
  const result = store.deleteMedicine(req.params.id);
  if (!result.ok) return res.status(400).json({ error: result.error });
  return res.json({ ok: true });
});

// Shipment management
app.post('/api/shipments', (req, res) => {
  const { shipment_code, medicine_id, device_id, driver_name, vehicle_id, origin, destination, estimated_delivery, start_immediately } =
    req.body ?? {};

  if (
    typeof shipment_code !== 'string' ||
    !shipment_code.trim() ||
    typeof driver_name !== 'string' ||
    !driver_name.trim() ||
    typeof origin !== 'string' ||
    !origin.trim() ||
    typeof destination !== 'string' ||
    !destination.trim()
  ) {
    return res.status(400).json({ error: 'Shipment ID, driver name, origin, and destination are required' });
  }

  if (!store.getMedicine(medicine_id)) {
    return res.status(400).json({ error: 'Selected medicine profile does not exist' });
  }

  const created = store.createShipment({
    shipment_code: shipment_code.trim().slice(0, 48),
    medicine_id,
    device_id: store.getDevice(device_id) ? device_id : 'MTG-ESP32-001',
    driver_name: driver_name.trim().slice(0, 80),
    vehicle_id: typeof vehicle_id === 'string' && vehicle_id.trim() ? vehicle_id.trim().slice(0, 48) : 'VAN-01',
    origin: origin.trim().slice(0, 120),
    destination: destination.trim().slice(0, 120),
    status: start_immediately ? 'In Transit' : 'Scheduled',
    start_time: start_immediately ? new Date().toISOString() : null,
    estimated_delivery:
      typeof estimated_delivery === 'string' && Number.isFinite(Date.parse(estimated_delivery))
        ? new Date(estimated_delivery).toISOString()
        : new Date(Date.now() + 4 * 3600_000).toISOString(),
    end_time: null,
  });

  return res.status(201).json(created);
});

app.put('/api/shipments/:id', (req, res) => {
  const updated = store.updateShipment(req.params.id, req.body ?? {});
  if (!updated) return res.status(404).json({ error: 'Shipment not found' });
  return res.json(updated);
});

app.post('/api/shipments/:id/activate', (req, res) => {
  const shp = store.setActiveShipment(req.params.id);
  if (!shp) return res.status(404).json({ error: 'Shipment not found' });
  return res.json(shp);
});

app.post('/api/shipments/:id/start', (req, res) => {
  const shp = store.startShipment(req.params.id);
  if (!shp) return res.status(404).json({ error: 'Shipment not found' });
  return res.json(shp);
});

app.post('/api/shipments/:id/end', (req, res) => {
  const finalStatus = req.body?.status === 'Delivered' ? 'Delivered' : 'Completed';
  const shp = store.endShipment(req.params.id, finalStatus);
  if (!shp) return res.status(404).json({ error: 'Shipment not found' });
  return res.json(shp);
});

// Alerts
app.post('/api/alerts/:id/acknowledge', (req, res) => {
  const by = typeof req.body?.acknowledged_by === 'string' ? req.body.acknowledged_by : 'Driver / Operator';
  const alert = store.acknowledgeAlert(req.params.id, by);
  if (!alert) return res.status(404).json({ error: 'Alert not found' });
  return res.json(alert);
});

app.post('/api/alerts/clear-resolved', (_req, res) => {
  const removed = store.clearResolvedAlerts();
  return res.json({ ok: true, removed });
});

// Devices
app.post('/api/devices/:id/command', (req, res) => {
  const { command } = req.body ?? {};
  if (typeof command !== 'string' || !command.trim()) {
    return res.status(400).json({ error: 'Missing command' });
  }
  const updated = store.sendDeviceCommand(req.params.id, command.trim().toUpperCase());
  if (!updated) return res.status(404).json({ error: 'Device not found' });
  return res.json({ ok: true });
});

app.post('/api/devices/:id/rotate-token', (req, res) => {
  const result = store.rotateDeviceToken(req.params.id);
  if (!result) return res.status(404).json({ error: 'Device not found' });
  return res.json({ ok: true, token: result.rawToken });
});

app.put('/api/devices/:id', (req, res) => {
  const { device_name, firmware_version } = req.body ?? {};
  const updated = store.updateDevice(req.params.id, {
    ...(typeof device_name === 'string' && device_name.trim() ? { device_name: device_name.trim().slice(0, 80) } : {}),
    ...(typeof firmware_version === 'string' && firmware_version.trim()
      ? { firmware_version: firmware_version.trim().slice(0, 32) }
      : {}),
  });
  if (!updated) return res.status(404).json({ error: 'Device not found' });
  return res.json({ ok: true });
});

// Settings
app.put('/api/settings', (req, res) => {
  const body = req.body ?? {};
  const patch: Record<string, unknown> = {};
  if (body.operation_mode === 'DEMO' || body.operation_mode === 'LIVE_IOT') {
    patch.operation_mode = body.operation_mode;
  }
  if (body.stale_timeout_seconds !== undefined) {
    const val = Number(body.stale_timeout_seconds);
    if (Number.isFinite(val) && val >= 5 && val <= 600) {
      patch.stale_timeout_seconds = Math.round(val);
    }
  }
  if (typeof body.auto_alarm_on_critical === 'boolean') {
    patch.auto_alarm_on_critical = body.auto_alarm_on_critical;
  }
  if (typeof body.sound_alerts_enabled === 'boolean') {
    patch.sound_alerts_enabled = body.sound_alerts_enabled;
  }
  if (typeof body.demo_auto_drift === 'boolean') {
    patch.demo_auto_drift = body.demo_auto_drift;
  }
  if (typeof body.local_network_url === 'string' && body.local_network_url.trim()) {
    patch.local_network_url = body.local_network_url.trim().slice(0, 160);
  }
  const updated = store.updateSettings(patch);
  return res.json(updated);
});

// Mount Vite dev middleware in development or serve built dist/ in production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MediTemp Guardian server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
