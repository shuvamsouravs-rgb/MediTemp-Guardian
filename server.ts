import express from 'express';
import http from 'http';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import dotenv from 'dotenv';
import { MediTempStore } from './server/store.js';
import {
  AuthSession,
  requireAdmin,
  requireAuth,
  requireAuthority,
  signSessionToken,
  verifySessionToken,
} from './server/auth.js';
import { isAuthorityRole, UserRole } from './shared/safety.js';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const app = express();
const server = http.createServer(app);

app.use(express.json({ limit: '512kb' }));

// WebSocket server attached to the HTTP server on port 3000
const wss = new WebSocketServer({ server, path: '/ws' });
const clientSessions = new Map<WebSocket, AuthSession | null>();

let store: MediTempStore;

function canSessionSeeShipment(session: AuthSession, shipmentId: string | undefined): boolean {
  if (isAuthorityRole(session.role)) return true;
  if (!shipmentId) return false;
  return store.isShipmentAssignedToDriver(shipmentId, session);
}

function broadcast(event: string, payload?: unknown) {
  const nowIso = new Date().toISOString();
  for (const [ws, session] of clientSessions.entries()) {
    if (ws.readyState !== WebSocket.OPEN || !session) continue;

    if (event === 'state:sync') {
      ws.send(
        JSON.stringify({
          event: 'state:sync',
          payload: store.getPublicStateForSession(session),
          timestamp: nowIso,
        })
      );
      continue;
    }

    // Scope shipment-specific events by role/assignment
    const record = payload as { shipment_id?: string } | undefined;
    if (record?.shipment_id && !canSessionSeeShipment(session, record.shipment_id)) {
      continue;
    }

    ws.send(JSON.stringify({ event, payload, timestamp: nowIso }));
  }
}

store = new MediTempStore(broadcast);

wss.on('connection', (ws) => {
  clientSessions.set(ws, null);
  ws.send(JSON.stringify({ event: 'auth:required', timestamp: new Date().toISOString() }));

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as { event?: string; token?: string };
      if (msg.event === 'auth' && typeof msg.token === 'string') {
        const session = verifySessionToken(msg.token);
        if (session) {
          clientSessions.set(ws, session);
          ws.send(
            JSON.stringify({
              event: 'state:sync',
              payload: store.getPublicStateForSession(session),
              timestamp: new Date().toISOString(),
            })
          );
        } else {
          clientSessions.set(ws, null);
          ws.send(JSON.stringify({ event: 'auth:invalid', timestamp: new Date().toISOString() }));
        }
      }
    } catch {
      // Ignore malformed client frames
    }
  });

  ws.on('close', () => {
    clientSessions.delete(ws);
  });

  ws.on('error', () => {
    clientSessions.delete(ws);
  });
});

// Server-side telemetry cadence (Demo Mode), 20s repeating alarm engine, & stale-data watchdog
const demoTicker = setInterval(() => {
  store.runDemoTick();
}, 2500);

const alarmTicker = setInterval(() => {
  store.processRepeatingAlarms();
}, 2000);

const staleWatchdog = setInterval(() => {
  store.checkStaleDevices();
}, 3000);

process.on('SIGTERM', () => {
  clearInterval(demoTicker);
  clearInterval(alarmTicker);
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
// Authentication & Role-Based Access Endpoints (/api/auth/*)
// ============================================================================

app.get('/api/auth/catalog', (_req, res) => {
  res.json(store.getLoginCatalog());
});

app.get('/api/auth/me', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  const user = store.getUserById(session.userId);
  if (!user) return res.status(401).json({ error: 'Account no longer active' });
  return res.json({
    session: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      assigned_state: user.assigned_state,
      organization_id: user.organization_id,
    },
  });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }
  const user = store.authenticateUser(email, password);
  if (!user) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  const token = signSessionToken({
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    organizationId: user.organization_id,
  });
  return res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      assigned_state: user.assigned_state,
      organization_id: user.organization_id,
    },
  });
});

app.post('/api/auth/demo-login', (_req, res) => {
  return res.status(403).json({
    error: 'Authentication required. Please sign in with your registered email and password.',
  });
});

app.post('/api/auth/claim-admin', (req, res) => {
  const { password } = req.body ?? {};
  if (typeof password !== 'string' || password.length < 6) {
    return res.status(400).json({ error: 'Admin password must be at least 6 characters' });
  }
  const adminUser = store.claimAdminPassword(password);
  if (!adminUser) {
    return res.status(409).json({ error: 'Organization Admin passcode is already configured' });
  }
  const token = signSessionToken({
    userId: adminUser.id,
    email: adminUser.email,
    name: adminUser.name,
    role: adminUser.role,
    organizationId: adminUser.organization_id,
  });
  return res.json({
    token,
    user: {
      id: adminUser.id,
      name: adminUser.name,
      email: adminUser.email,
      role: adminUser.role,
      phone: adminUser.phone,
      assigned_state: adminUser.assigned_state,
      organization_id: adminUser.organization_id,
    },
  });
});

// ============================================================================
// ESP32 IoT HTTP API Endpoints (Mode B: Live IoT Mode)
// ============================================================================

app.post('/api/esp32/telemetry', (req, res) => {
  const {
    device_id,
    shipment_id,
    temperature,
    sensor_connected,
    timestamp,
    ip_address,
    wifi_status,
    wifi_rssi,
    firmware_version,
    gps,
    alarm,
  } = req.body ?? {};

  if (typeof device_id !== 'string' || !device_id.trim()) {
    return res.status(400).json({ error: 'Invalid or missing device_id' });
  }

  const device = store.getDevice(device_id.trim());
  if (!device) {
    return res.status(404).json({ error: 'Unknown device_id' });
  }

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

  const parsedGps =
    gps && typeof gps === 'object'
      ? {
          latitude: typeof gps.latitude === 'number' ? gps.latitude : undefined,
          longitude: typeof gps.longitude === 'number' ? gps.longitude : undefined,
          accuracy_m: typeof gps.accuracy_m === 'number' ? gps.accuracy_m : undefined,
          speed_kmh: typeof gps.speed_kmh === 'number' ? gps.speed_kmh : undefined,
          heading: typeof gps.heading === 'number' ? gps.heading : null,
          gps_fix: typeof gps.gps_fix === 'boolean' ? gps.gps_fix : undefined,
          is_simulated: false,
        }
      : undefined;

  try {
    if (store.getPublicState().settings.operation_mode === 'DEMO') {
      store.updateSettings({ operation_mode: 'LIVE_IOT', demo_auto_drift: false });
    }

    const result = store.ingestTelemetry({
      deviceId: device.id,
      shipmentId: typeof shipment_id === 'string' ? shipment_id.trim() : undefined,
      temperature: parsedTemp,
      sensorConnected: parsedSensorConnected,
      isSimulated: false,
      ipAddress: typeof ip_address === 'string' ? ip_address.slice(0, 64) : req.ip,
      wifiStatus: typeof wifi_status === 'string' ? wifi_status.slice(0, 64) : 'Connected (4G/Wi-Fi)',
      wifiRssi: typeof wifi_rssi === 'number' && Number.isFinite(wifi_rssi) ? wifi_rssi : undefined,
      firmwareVersion: typeof firmware_version === 'string' ? firmware_version.slice(0, 32) : undefined,
      timestamp: typeof timestamp === 'string' ? timestamp : undefined,
      gps: parsedGps,
      alarmAckFromDevice: Boolean(alarm && typeof alarm === 'object' && alarm.acknowledged === true),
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

app.post('/api/esp32/sync-batch', (req, res) => {
  const { device_id, shipment_id, readings, acknowledgments } = req.body ?? {};
  if (typeof device_id !== 'string' || !device_id.trim()) {
    return res.status(400).json({ error: 'Missing device_id' });
  }
  const dev = store.getDevice(device_id.trim());
  if (!dev) return res.status(404).json({ error: 'Unknown device_id' });

  const rawToken = extractDeviceToken(req);
  if (!dev.device_token_hash || !rawToken || !store.verifyDeviceToken(dev.id, rawToken)) {
    return res.status(401).json({ error: 'Unauthorized device token' });
  }

  try {
    const summary = store.syncOfflineBatch({
      deviceId: dev.id,
      shipmentId: typeof shipment_id === 'string' ? shipment_id : undefined,
      readings: Array.isArray(readings) ? readings : [],
      acknowledgments: Array.isArray(acknowledgments) ? acknowledgments : [],
    });
    return res.json({ ok: true, ...summary });
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : 'Batch sync failed' });
  }
});

app.post('/api/esp32/heartbeat', (req, res) => {
  const { device_id, ip_address, wifi_status, wifi_rssi, firmware_version, sensor_connected, offline_queue_count } = req.body ?? {};
  if (typeof device_id !== 'string' || !device_id.trim()) {
    return res.status(400).json({ error: 'Missing device_id' });
  }
  const dev = store.getDevice(device_id.trim());
  if (!dev) return res.status(404).json({ error: 'Unknown device_id' });

  const rawToken = extractDeviceToken(req);
  if (!dev.device_token_hash || !rawToken || !store.verifyDeviceToken(dev.id, rawToken)) {
    return res.status(401).json({ error: 'Unauthorized device token' });
  }

  const nowIso = new Date().toISOString();
  const updated = store.updateDevice(dev.id, {
    last_seen: nowIso,
    last_heartbeat_at: nowIso,
    connection_status: sensor_connected === false ? 'SENSOR_DISCONNECTED' : 'ONLINE',
    ip_address: typeof ip_address === 'string' ? ip_address.slice(0, 64) : dev.ip_address,
    wifi_status: typeof wifi_status === 'string' ? wifi_status.slice(0, 64) : 'Connected (4G/Wi-Fi)',
    wifi_rssi: typeof wifi_rssi === 'number' && Number.isFinite(wifi_rssi) ? wifi_rssi : dev.wifi_rssi,
    firmware_version: typeof firmware_version === 'string' ? firmware_version.slice(0, 32) : dev.firmware_version,
    offline_queue_count: typeof offline_queue_count === 'number' ? offline_queue_count : dev.offline_queue_count,
  });

  return res.json({
    ok: true,
    device_id: updated?.id,
    buzzer_active: updated?.buzzer_active ?? false,
    red_led_active: updated?.red_led_active ?? false,
    green_led_active: updated?.green_led_active ?? false,
    alarm_repeat_interval_seconds: updated?.alarm_repeat_interval_seconds ?? 20,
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

  const allShipments = store.getPublicState().shipments;
  const shipment =
    allShipments.find(
      (s) => s.device_id === dev.id && (s.status === 'In Transit' || s.status === 'Alert')
    ) ||
    allShipments.find((s) => s.device_id === dev.id) ||
    store.getActiveShipment();
  const medicine = shipment ? store.getMedicine(shipment.medicine_id) : undefined;
  const state = store.getPublicState();

  return res.json({
    ok: true,
    device_id: dev.id,
    shipment_id: shipment?.id ?? null,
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
    gps_update_interval_seconds: state.settings.gps_update_interval_seconds ?? 10,
    alarm_repeat_interval_seconds: state.settings.alarm_repeat_interval_seconds ?? 20,
    alarm: {
      buzzer: dev.buzzer_active,
      red_led: dev.red_led_active,
      green_led: dev.green_led_active,
    },
  });
});

app.post('/api/esp32/alert', (req, res) => {
  const { device_id, temperature, sensor_connected, gps } = req.body ?? {};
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
    gps: gps && typeof gps === 'object' ? gps : undefined,
  });

  return res.json({ ok: true, evaluated_status: result.evaluation.status });
});

app.post('/api/esp32/ack', (req, res) => {
  const { device_id, alert_id, acknowledged_by, temperature_at_ack } = req.body ?? {};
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
    store.acknowledgeAlert(
      alert_id.trim(),
      typeof acknowledged_by === 'string' ? acknowledged_by : `Device ${dev.id}`,
      null,
      undefined,
      typeof temperature_at_ack === 'number' ? temperature_at_ack : undefined
    );
  } else {
    // Find latest unacknowledged critical alert for this device
    const active = store
      .getPublicState()
      .alerts.find((a) => a.device_id === dev.id && !a.acknowledged);
    if (active) {
      store.acknowledgeAlert(
        active.id,
        typeof acknowledged_by === 'string' ? acknowledged_by : `Hardware Button (${dev.id})`
      );
    } else {
      store.updateDevice(dev.id, { buzzer_active: false });
    }
  }

  return res.json({ ok: true });
});

// ============================================================================
// Role-Protected Dashboard & Portal REST API Endpoints (/api/*)
// ============================================================================

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, status: 'operational', timestamp: new Date().toISOString() });
});

app.get('/api/state', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  return res.json(store.getPublicStateForSession(session));
});

// Demo mode controls (scoped: drivers can only simulate on their assigned shipment)
app.post('/api/demo/scenario', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  const { scenario, shipment_id } = req.body ?? {};
  if (typeof scenario !== 'string') {
    return res.status(400).json({ error: 'Missing scenario name' });
  }
  let targetShipmentId = typeof shipment_id === 'string' ? shipment_id : undefined;
  if (!isAuthorityRole(session.role)) {
    const driverState = store.getPublicStateForSession(session);
    const assigned = driverState.shipments.find((s) => s.id === targetShipmentId) || driverState.shipments[0];
    if (!assigned) {
      return res.status(403).json({ error: 'No assigned shipment available for simulation' });
    }
    targetShipmentId = assigned.id;
  }
  store.triggerDemoScenario(scenario, targetShipmentId);
  return res.json({ ok: true });
});

app.post('/api/demo/slider', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  const temp = Number(req.body?.temperature);
  if (!Number.isFinite(temp) || temp < -80 || temp > 100) {
    return res.status(400).json({ error: 'Invalid temperature value' });
  }
  let targetShipmentId = typeof req.body?.shipment_id === 'string' ? req.body.shipment_id : undefined;
  if (!isAuthorityRole(session.role)) {
    const driverState = store.getPublicStateForSession(session);
    targetShipmentId = driverState.shipments[0]?.id;
  }
  store.setDemoTemperature(temp, targetShipmentId);
  return res.json({ ok: true });
});

// Offline sync for Driver Portal weak-network queue
app.post('/api/offline/sync', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  const { shipment_id, acknowledgments, issues } = req.body ?? {};

  let syncedAcks = 0;
  let syncedIssues = 0;

  if (Array.isArray(acknowledgments)) {
    for (const ack of acknowledgments) {
      if (ack && typeof ack.alert_id === 'string') {
        const alert = store.getAlert(ack.alert_id);
        if (alert && store.isShipmentAssignedToDriver(alert.shipment_id, session)) {
          store.acknowledgeAlert(
            alert.id,
            session.name,
            session.userId,
            typeof ack.acknowledged_at === 'string' ? ack.acknowledged_at : undefined,
            typeof ack.temperature_at_ack === 'number' ? ack.temperature_at_ack : undefined
          );
          syncedAcks += 1;
        }
      }
    }
  }

  if (Array.isArray(issues)) {
    for (const iss of issues) {
      const shpId = typeof iss?.shipment_id === 'string' ? iss.shipment_id : shipment_id;
      if (shpId && store.isShipmentAssignedToDriver(shpId, session) && typeof iss?.message === 'string') {
        store.reportDriverIssue({
          shipmentId: shpId,
          driverId: session.userId,
          driverName: session.name,
          category: iss.category || 'OTHER',
          message: iss.message,
          latitude: typeof iss.latitude === 'number' ? iss.latitude : null,
          longitude: typeof iss.longitude === 'number' ? iss.longitude : null,
        });
        syncedIssues += 1;
      }
    }
  }

  return res.json({ ok: true, syncedAcks, syncedIssues });
});

// Medicine CRUD (Organization Admin only — drivers and authority cannot modify medicine profile thresholds)
app.post('/api/medicines', (req, res) => {
  const session = requireAdmin(req, res);
  if (!session) return;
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
  const session = requireAdmin(req, res);
  if (!session) return;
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
  const session = requireAdmin(req, res);
  if (!session) return;
  const result = store.deleteMedicine(req.params.id);
  if (!result.ok) return res.status(400).json({ error: result.error });
  return res.json({ ok: true });
});

// Shipment management (Creation & reassignment restricted to Authority / Admin)
app.post('/api/shipments', (req, res) => {
  const session = requireAuthority(req, res);
  if (!session) return;
  const {
    shipment_code,
    medicine_id,
    device_id,
    driver_id,
    driver_name,
    driver_phone,
    vehicle_id,
    origin,
    destination,
    origin_state,
    origin_district,
    origin_city,
    destination_state,
    destination_district,
    destination_city,
    origin_lat,
    origin_lng,
    destination_lat,
    destination_lng,
    route_corridor,
    terrain_type,
    units_count,
    estimated_delivery,
    start_immediately,
  } = req.body ?? {};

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

  const created = store.createShipment(
    {
      shipment_code: shipment_code.trim().slice(0, 48),
      medicine_id,
      device_id: store.getDevice(device_id) ? device_id : 'MTG-ESP32-001',
      driver_id: typeof driver_id === 'string' ? driver_id : undefined,
      driver_name: driver_name.trim().slice(0, 80),
      driver_phone: typeof driver_phone === 'string' ? driver_phone.trim().slice(0, 24) : undefined,
      vehicle_id: typeof vehicle_id === 'string' && vehicle_id.trim() ? vehicle_id.trim().slice(0, 48) : 'AS-01-RC-0001',
      origin: origin.trim().slice(0, 140),
      destination: destination.trim().slice(0, 140),
      origin_state,
      origin_district,
      origin_city,
      destination_state,
      destination_district,
      destination_city,
      origin_lat: typeof origin_lat === 'number' ? origin_lat : undefined,
      origin_lng: typeof origin_lng === 'number' ? origin_lng : undefined,
      destination_lat: typeof destination_lat === 'number' ? destination_lat : undefined,
      destination_lng: typeof destination_lng === 'number' ? destination_lng : undefined,
      route_corridor: typeof route_corridor === 'string' ? route_corridor.slice(0, 160) : undefined,
      terrain_type,
      units_count: typeof units_count === 'number' ? units_count : undefined,
      status: start_immediately ? 'In Transit' : 'Scheduled',
      start_time: start_immediately ? new Date().toISOString() : null,
      estimated_delivery:
        typeof estimated_delivery === 'string' && Number.isFinite(Date.parse(estimated_delivery))
          ? new Date(estimated_delivery).toISOString()
          : new Date(Date.now() + 4 * 3600_000).toISOString(),
      end_time: null,
      start_immediately: Boolean(start_immediately),
    },
    session.name
  );

  return res.status(201).json(created);
});

app.put('/api/shipments/:id', (req, res) => {
  const session = requireAuthority(req, res);
  if (!session) return;
  const updated = store.updateShipment(req.params.id, req.body ?? {});
  if (!updated) return res.status(404).json({ error: 'Shipment not found' });
  return res.json(updated);
});

app.post('/api/shipments/:id/activate', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  if (!store.isShipmentAssignedToDriver(req.params.id, session)) {
    return res.status(403).json({ error: 'You are not assigned to this shipment' });
  }
  const shp = store.setActiveShipment(req.params.id);
  if (!shp) return res.status(404).json({ error: 'Shipment not found' });
  return res.json(shp);
});

app.post('/api/shipments/:id/start', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  if (!store.isShipmentAssignedToDriver(req.params.id, session)) {
    return res.status(403).json({ error: 'You are not assigned to this shipment' });
  }
  const shp = store.startShipment(req.params.id, session.name);
  if (!shp) return res.status(404).json({ error: 'Shipment not found' });
  return res.json(shp);
});

app.post('/api/shipments/:id/end', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  if (!store.isShipmentAssignedToDriver(req.params.id, session)) {
    return res.status(403).json({ error: 'You are not assigned to this shipment' });
  }
  const finalStatus = req.body?.status === 'Completed' ? 'Completed' : 'Delivered';
  const shp = store.endShipment(req.params.id, finalStatus, session.name);
  if (!shp) return res.status(404).json({ error: 'Shipment not found' });
  return res.json(shp);
});

// Driver Issue Reports
app.post('/api/issues', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  const { shipment_id, category, message, latitude, longitude } = req.body ?? {};
  if (typeof shipment_id !== 'string' || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'Shipment and issue description are required' });
  }
  if (!store.isShipmentAssignedToDriver(shipment_id, session)) {
    return res.status(403).json({ error: 'Access denied for this shipment' });
  }
  const issue = store.reportDriverIssue({
    shipmentId: shipment_id,
    driverId: session.userId,
    driverName: session.name,
    category: category || 'OTHER',
    message,
    latitude: typeof latitude === 'number' ? latitude : null,
    longitude: typeof longitude === 'number' ? longitude : null,
  });
  return res.status(201).json(issue);
});

app.post('/api/issues/:id/resolve', (req, res) => {
  const session = requireAuthority(req, res);
  if (!session) return;
  const issue = store.resolveDriverIssue(req.params.id);
  if (!issue) return res.status(404).json({ error: 'Issue not found' });
  return res.json(issue);
});

// Alerts
app.post('/api/alerts/:id/acknowledge', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  const existing = store.getAlert(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Alert not found' });
  if (!store.isShipmentAssignedToDriver(existing.shipment_id, session)) {
    return res.status(403).json({ error: 'You cannot acknowledge alerts for another driver shipment' });
  }
  const alert = store.acknowledgeAlert(req.params.id, session.name, session.userId);
  return res.json(alert);
});

app.post('/api/alerts/clear-resolved', (req, res) => {
  const session = requireAuthority(req, res);
  if (!session) return;
  const removed = store.clearResolvedAlerts();
  return res.json({ ok: true, removed });
});

// Devices (Authority can send test commands; Admin can rotate tokens & edit device metadata)
app.post('/api/devices/:id/command', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  const { command } = req.body ?? {};
  if (typeof command !== 'string' || !command.trim()) {
    return res.status(400).json({ error: 'Missing command' });
  }
  const cmd = command.trim().toUpperCase();
  if (!isAuthorityRole(session.role)) {
    // Drivers may only silence buzzer or toggle GPS on their own assigned device in Demo mode
    if (!store.isDeviceAssignedToDriver(req.params.id, session) || !['SILENCE_BUZZER', 'TOGGLE_GPS', 'REFRESH'].includes(cmd)) {
      return res.status(403).json({ error: 'Authority privileges required for device hardware commands' });
    }
  }
  const updated = store.sendDeviceCommand(req.params.id, cmd);
  if (!updated) return res.status(404).json({ error: 'Device not found' });
  return res.json({ ok: true });
});

app.post('/api/devices/:id/rotate-token', (req, res) => {
  const session = requireAdmin(req, res);
  if (!session) return;
  const result = store.rotateDeviceToken(req.params.id);
  if (!result) return res.status(404).json({ error: 'Device not found' });
  return res.json({ ok: true, token: result.rawToken });
});

app.put('/api/devices/:id', (req, res) => {
  const session = requireAdmin(req, res);
  if (!session) return;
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

// User management (Organization Admin only)
app.post('/api/users', (req, res) => {
  const session = requireAdmin(req, res);
  if (!session) return;
  const { name, email, role, phone, assigned_state, password } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' || !email.trim()) {
    return res.status(400).json({ error: 'Name and email are required' });
  }
  if (store.getUserByEmail(email)) {
    return res.status(409).json({ error: 'A user with this email already exists' });
  }
  const validRoles: UserRole[] = ['driver', 'authority', 'admin'];
  const assignedRole: UserRole = validRoles.includes(role) ? role : 'driver';
  const created = store.createUser({
    name,
    email,
    role: assignedRole,
    phone: typeof phone === 'string' ? phone : '+91 98640 00000',
    assigned_state: typeof assigned_state === 'string' ? assigned_state : 'Assam',
    password: typeof password === 'string' && password.length >= 6 ? password : undefined,
  });
  return res.status(201).json({
    id: created.id,
    name: created.name,
    email: created.email,
    role: created.role,
    phone: created.phone,
    assigned_state: created.assigned_state,
  });
});

app.put('/api/users/:id/password', (req, res) => {
  const session = requireAdmin(req, res);
  if (!session) return;
  const { password } = req.body ?? {};
  if (typeof password !== 'string' || password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }
  const updated = store.setUserPassword(req.params.id, password);
  if (!updated) return res.status(404).json({ error: 'User not found' });
  return res.json({ ok: true, id: updated.id, email: updated.email });
});

// Settings (Admin & Authority for operational settings; Admin for system security)
app.put('/api/settings', (req, res) => {
  const session = requireAuthority(req, res);
  if (!session) return;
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
  if (body.gps_update_interval_seconds !== undefined) {
    const val = Number(body.gps_update_interval_seconds);
    if (Number.isFinite(val) && val >= 5 && val <= 300) {
      patch.gps_update_interval_seconds = Math.round(val);
    }
  }
  if (body.alarm_repeat_interval_seconds !== undefined) {
    const val = Number(body.alarm_repeat_interval_seconds);
    if (Number.isFinite(val) && val >= 10 && val <= 120) {
      patch.alarm_repeat_interval_seconds = Math.round(val);
    }
  }
  if (typeof body.gps_simulation_enabled === 'boolean') {
    patch.gps_simulation_enabled = body.gps_simulation_enabled;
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

// Serve system documentation Markdown files in both dev and production
app.get('/DOCUMENTATION.md', (_req, res) => {
  res.type('text/markdown; charset=utf-8');
  res.sendFile(path.resolve(process.cwd(), 'DOCUMENTATION.md'));
});

app.get('/PROJECT_DOCUMENTATION.md', (req, res) => {
  const filePath = path.resolve(process.cwd(), 'PROJECT_DOCUMENTATION.md');
  if (req.query.download === '1') {
    return res.download(filePath, 'PROJECT_DOCUMENTATION.md');
  }
  res.type('text/markdown; charset=utf-8');
  return res.sendFile(filePath);
});

// Prevent unmatched /api/* requests from falling through to the SPA HTML shell
app.use('/api', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  return res.status(404).json({ error: 'API endpoint not found' });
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
