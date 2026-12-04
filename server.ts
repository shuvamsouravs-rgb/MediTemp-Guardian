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
import {
  isAuthorityRole,
  PassportDocumentType,
  PassportVerificationStatus,
  UserRole,
} from './shared/safety.js';
import { NORTHEAST_HUBS, NORTHEAST_STATE_CENTERS } from './shared/northeast.js';
import { AiServiceUnavailableError, generatePassportAiRiskSummary } from './server/aiRisk.js';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);

// Allow larger JSON payload solely for validated base64 Passport evidence uploads (max 5MB raw -> ~7MB base64)
app.use('/api/passports/:id/documents', express.json({ limit: '8mb' }));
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

const SESSION_COOKIE_NAME = 'mtg_session';
const SESSION_MAX_AGE_SECONDS = 12 * 3600;

function isHttpsRequest(req: express.Request): boolean {
  if (req.secure) return true;
  const fwdProto = req.header('x-forwarded-proto');
  return Boolean(fwdProto && fwdProto.split(',')[0].trim().toLowerCase() === 'https');
}

function parseCookies(req: express.Request): Record<string, string> {
  const header = req.header('cookie');
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isSameOriginOrSpaRequest(req: express.Request): boolean {
  if (req.header('x-requested-with') === 'MediTemp-SPA') return true;
  const origin = req.header('origin');
  const expectedHost = (req.header('x-forwarded-host') || req.header('host') || '').split(',')[0].trim();
  if (!origin) return !req.header('cookie');
  if (!expectedHost) return false;
  try {
    return new URL(origin).host.toLowerCase() === expectedHost.toLowerCase();
  } catch {
    return false;
  }
}

function setSessionCookie(req: express.Request, res: express.Response, token: string): void {
  const encoded = encodeURIComponent(token);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encoded}`,
    'Path=/',
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
    'HttpOnly',
  ];
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: express.Request, res: express.Response): void {
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'Max-Age=0', 'HttpOnly'];
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

app.get('/api/auth/catalog', (_req, res) => {
  res.json(store.getLoginCatalog());
});

function serializeUserSession(user: NonNullable<ReturnType<MediTempStore['getUserById']>>) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone,
    assigned_state: user.assigned_state,
    organization_id: user.organization_id,
    must_change_password: Boolean(user.must_change_password),
    theme_preference: user.theme_preference || 'system',
  };
}

app.get('/api/auth/me', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  const user = store.getUserById(session.userId);
  if (!user) return res.status(401).json({ error: 'Account no longer active' });
  return res.json({
    session: serializeUserSession(user),
  });
});

app.get('/api/auth/session', (req, res) => {
  if (!isSameOriginOrSpaRequest(req)) {
    return res.status(401).json({ error: 'Invalid session origin' });
  }
  const cookies = parseCookies(req);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  const authHeader = req.header('authorization');
  const bearer = authHeader && authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : null;
  const rawToken = bearer || cookieToken;
  const session = verifySessionToken(rawToken);
  if (!session || !rawToken) {
    return res.status(401).json({ error: 'No active session' });
  }
  const user = store.getUserById(session.userId);
  if (!user) {
    clearSessionCookie(req, res);
    return res.status(401).json({ error: 'Account no longer active' });
  }
  return res.json({
    token: rawToken,
    user: serializeUserSession(user),
  });
});

app.post('/api/auth/logout', (req, res) => {
  if (!isSameOriginOrSpaRequest(req)) {
    return res.status(403).json({ error: 'Cross-origin logout rejected' });
  }
  clearSessionCookie(req, res);
  return res.json({ ok: true });
});

function handlePortalLogin(
  req: express.Request,
  res: express.Response,
  forcedPortal?: 'admin' | 'driver'
) {
  const { identifier, email, password, portal } = req.body ?? {};
  const rawLoginId = typeof identifier === 'string' && identifier.trim() ? identifier : email;
  if (typeof rawLoginId !== 'string' || typeof password !== 'string' || !rawLoginId.trim() || !password) {
    return res.status(400).json({ error: 'Email or User ID and password are required' });
  }
  const targetPortal =
    forcedPortal ?? (portal === 'admin' || portal === 'driver' ? portal : undefined);
  const result = store.authenticateForPortal(rawLoginId, password, targetPortal);
  if (result.ok === false) {
    return res.status(result.status).json({ error: result.error });
  }
  const token = signSessionToken({
    userId: result.user.id,
    email: result.user.email,
    name: result.user.name,
    role: result.user.role,
    organizationId: result.user.organization_id,
  });
  setSessionCookie(req, res, token);
  return res.json({
    token,
    user: serializeUserSession(result.user),
  });
}

app.post('/api/auth/admin/login', (req, res) => {
  return handlePortalLogin(req, res, 'admin');
});

app.post('/api/auth/driver/login', (req, res) => {
  return handlePortalLogin(req, res, 'driver');
});

app.post('/api/auth/login', (req, res) => {
  return handlePortalLogin(req, res);
});

app.post('/api/auth/change-password', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  const { current_password, new_password } = req.body ?? {};
  if (typeof new_password !== 'string' || new_password.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters' });
  }
  const result = store.changeUserPassword(
    session.userId,
    typeof current_password === 'string' ? current_password : null,
    new_password
  );
  if (!result.ok || !result.user) {
    return res.status(400).json({ error: result.error || 'Unable to update password' });
  }
  return res.json({
    ok: true,
    user: serializeUserSession(result.user),
  });
});

app.post('/api/auth/setup-with-token', (req, res) => {
  const { token, new_password } = req.body ?? {};
  if (typeof token !== 'string' || !token.trim()) {
    return res.status(400).json({ error: 'Setup token is required' });
  }
  if (typeof new_password !== 'string' || new_password.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters' });
  }
  const result = store.completeSetupWithToken(token, new_password);
  if (!result.ok || !result.user) {
    return res.status(400).json({ error: result.error || 'Invalid or expired setup link' });
  }
  const sessionToken = signSessionToken({
    userId: result.user.id,
    email: result.user.email,
    name: result.user.name,
    role: result.user.role,
    organizationId: result.user.organization_id,
  });
  setSessionCookie(req, res, sessionToken);
  return res.json({
    ok: true,
    token: sessionToken,
    user: serializeUserSession(result.user),
  });
});

app.post('/api/auth/preferences', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  const { theme_preference } = req.body ?? {};
  if (theme_preference !== 'light' && theme_preference !== 'dark' && theme_preference !== 'system') {
    return res.status(400).json({ error: 'Invalid theme_preference value' });
  }
  const user = store.setUserThemePreference(session.userId, theme_preference);
  if (!user) return res.status(404).json({ error: 'User not found' });
  return res.json({ ok: true, theme_preference: user.theme_preference });
});

app.post('/api/auth/demo-login', (_req, res) => {
  return res.status(403).json({
    error: 'Authentication required. Please sign in with your registered email and password.',
  });
});

app.post('/api/auth/claim-admin', (req, res) => {
  const { password } = req.body ?? {};
  if (typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'Admin password must be at least 8 characters' });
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
  setSessionCookie(req, res, token);
  return res.json({
    token,
    user: serializeUserSession(adminUser),
  });
});

// ============================================================================
// ESP32 IoT HTTP API Endpoints (Mode B: Live IoT Mode)
// ============================================================================

app.post('/api/esp32/telemetry', (req, res) => {
  const {
    device_id,
    shipment_id,
    selected_shipment_code,
    medicine_id,
    temperature,
    sensor_connected,
    timestamp,
    ip_address,
    wifi_status,
    wifi_rssi,
    firmware_version,
    oled_status,
    network_status,
    gps_timestamp,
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

  const resolvedShipmentKey =
    typeof shipment_id === 'string' && shipment_id.trim()
      ? shipment_id.trim()
      : typeof selected_shipment_code === 'string' && selected_shipment_code.trim()
      ? selected_shipment_code.trim()
      : undefined;

  try {
    if (store.getPublicState().settings.operation_mode === 'DEMO') {
      store.updateSettings({ operation_mode: 'LIVE_IOT', demo_auto_drift: false });
    }

    const result = store.ingestTelemetry({
      deviceId: device.id,
      shipmentId: resolvedShipmentKey,
      medicineId: typeof medicine_id === 'string' && medicine_id.trim() ? medicine_id.trim() : undefined,
      temperature: parsedTemp,
      sensorConnected: parsedSensorConnected,
      isSimulated: false,
      ipAddress: typeof ip_address === 'string' ? ip_address.slice(0, 64) : req.ip,
      wifiStatus: typeof wifi_status === 'string' ? wifi_status.slice(0, 64) : 'Connected (4G/Wi-Fi)',
      wifiRssi: typeof wifi_rssi === 'number' && Number.isFinite(wifi_rssi) ? wifi_rssi : undefined,
      firmwareVersion: typeof firmware_version === 'string' ? firmware_version.slice(0, 32) : undefined,
      oledStatus: typeof oled_status === 'string' ? oled_status.slice(0, 80) : undefined,
      networkStatus: typeof network_status === 'string' ? network_status.slice(0, 80) : undefined,
      gpsTimestamp: typeof gps_timestamp === 'string' ? gps_timestamp : undefined,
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
    alarm_repeat_interval_seconds: Math.max(20, Math.min(120, updated?.alarm_repeat_interval_seconds ?? 20)),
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

  const state = store.getPublicState();
  const allShipments = state.shipments;
  const shipment =
    allShipments.find(
      (s) => s.device_id === dev.id && (s.status === 'In Transit' || s.status === 'Alert')
    ) ||
    allShipments.find((s) => s.device_id === dev.id) ||
    store.getActiveShipment();
  const medicine = shipment ? store.getMedicine(shipment.medicine_id) : undefined;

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
    shipments: allShipments
      .filter((s) => s.status === 'In Transit' || s.status === 'Alert' || s.status === 'Scheduled')
      .slice(0, 12)
      .map((s) => ({
        id: s.id,
        shipment_code: s.shipment_code,
        medicine_id: s.medicine_id,
        status: s.status,
      })),
    medicines: state.medicines.map((m) => ({
      id: m.id,
      name: m.medicine_name,
      min_temperature: m.min_temperature,
      max_temperature: m.max_temperature,
      warning_margin: m.warning_margin,
    })),
    stale_timeout_seconds: state.settings.stale_timeout_seconds,
    gps_update_interval_seconds: state.settings.gps_update_interval_seconds ?? 10,
    alarm_repeat_interval_seconds: Math.max(20, Math.min(120, state.settings.alarm_repeat_interval_seconds ?? 20)),
    alarm: {
      buzzer: dev.buzzer_active,
      red_led: dev.red_led_active,
      green_led: dev.green_led_active,
    },
  });
});

app.post('/api/esp32/alert', (req, res) => {
  const { device_id, shipment_id, medicine_id, oled_status, network_status, gps_timestamp, temperature, sensor_connected, gps } = req.body ?? {};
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
    shipmentId: typeof shipment_id === 'string' ? shipment_id.trim() : undefined,
    medicineId: typeof medicine_id === 'string' ? medicine_id.trim() : undefined,
    temperature: numTemp !== null && Number.isFinite(numTemp) ? numTemp : null,
    sensorConnected: sensor_connected !== false,
    isSimulated: false,
    oledStatus: typeof oled_status === 'string' ? oled_status.slice(0, 80) : undefined,
    networkStatus: typeof network_status === 'string' ? network_status.slice(0, 80) : undefined,
    gpsTimestamp: typeof gps_timestamp === 'string' ? gps_timestamp : undefined,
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

app.post('/api/esp32/usb-bridge', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;

  const {
    device_id,
    event,
    port_label,
    temperature,
    sensor_connected,
    gps_connected,
    firmware_version,
    buzzer_active,
  } = req.body ?? {};

  if (typeof device_id !== 'string' || !device_id.trim()) {
    return res.status(400).json({ error: 'Missing device_id' });
  }
  const dev = store.getDevice(device_id.trim());
  if (!dev) return res.status(404).json({ error: 'Unknown device_id' });

  if (!store.isDeviceAssignedToDriver(dev.id, session)) {
    return res.status(403).json({ error: 'You are not authorized to bridge this device.' });
  }

  const normalizedEvent = typeof event === 'string' ? event.trim().toUpperCase() : 'HEARTBEAT';
  const nowIso = new Date().toISOString();
  const safePortLabel = typeof port_label === 'string' && port_label.trim() ? port_label.trim().slice(0, 64) : 'USB Serial (115200 baud)';

  if (normalizedEvent === 'DISCONNECTED') {
    store.updateDevice(dev.id, {
      connection_status: 'OFFLINE',
      sensor_connected: false,
      buzzer_active: false,
      red_led_active: false,
      green_led_active: false,
      wifi_status: 'USB Serial Disconnected',
      network_status: 'USB_DISCONNECTED',
    });
    return res.json({ ok: true, connection_status: 'OFFLINE', pending_commands: [] });
  }

  if (store.getPublicState().settings.operation_mode === 'DEMO') {
    store.updateSettings({ operation_mode: 'LIVE_IOT', demo_auto_drift: false });
  }

  if (normalizedEvent === 'TELEMETRY') {
    const parsedSensorConnected = typeof sensor_connected === 'boolean' ? sensor_connected : true;
    let parsedTemp: number | null = null;
    if (parsedSensorConnected && temperature !== null && temperature !== undefined) {
      const num = Number(temperature);
      if (!Number.isFinite(num) || num < -80 || num > 125) {
        return res.status(400).json({ error: 'Temperature must be a valid finite number between -80 and 125 °C' });
      }
      parsedTemp = Number(num.toFixed(2));
    }

    const result = store.ingestTelemetry({
      deviceId: dev.id,
      temperature: parsedTemp,
      sensorConnected: parsedSensorConnected,
      isSimulated: false,
      ipAddress: 'USB-COM3',
      wifiStatus: `ESP32 DevKit (${safePortLabel})`,
      networkStatus: 'USB_SERIAL_115200',
      firmwareVersion: typeof firmware_version === 'string' && firmware_version.trim() ? firmware_version.trim().slice(0, 32) : undefined,
      gpsConnected: typeof gps_connected === 'boolean' ? gps_connected : false,
    });

    return res.json({
      ok: true,
      connection_status: parsedSensorConnected ? 'ONLINE' : 'SENSOR_DISCONNECTED',
      evaluated_status: result.evaluation.status,
      thresholds: result.thresholds,
      alarm: result.alarm,
      pending_commands: result.pending_commands,
    });
  }

  // CONNECTED or HEARTBEAT
  const updated = store.updateDevice(dev.id, {
    last_seen: nowIso,
    last_heartbeat_at: nowIso,
    connection_status: sensor_connected === false ? 'SENSOR_DISCONNECTED' : 'ONLINE',
    ip_address: dev.ip_address || 'USB-COM3',
    wifi_status: `ESP32 DevKit (${safePortLabel})`,
    network_status: 'USB_SERIAL_115200',
    firmware_version: typeof firmware_version === 'string' && firmware_version.trim() ? firmware_version.trim().slice(0, 32) : dev.firmware_version,
    buzzer_active: typeof buzzer_active === 'boolean' ? buzzer_active : dev.buzzer_active,
  });
  const pendingCommands = store.consumePendingCommands(dev.id);

  return res.json({
    ok: true,
    connection_status: updated?.connection_status ?? 'ONLINE',
    pending_commands: pendingCommands,
  });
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

// Medicine CRUD (Authority and Organization Admin can manage medicine profiles; drivers are read-only)
app.post('/api/medicines', (req, res) => {
  const session = requireAuthority(req, res);
  if (!session) return;
  const {
    medicine_name,
    category,
    recommended_range,
    min_temperature,
    max_temperature,
    warning_margin,
    freeze_sensitivity,
    heat_sensitivity,
    light_sensitivity,
    storage_notes,
    transportation_instructions,
    precautions,
    excursion_allowance_notes,
    bulk_storage_notes,
    reference_info,
    needs_verification_warning,
  } = req.body ?? {};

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
    recommended_range:
      typeof recommended_range === 'string' && recommended_range.trim()
        ? recommended_range.trim().slice(0, 80)
        : `${minT.toFixed(1)}°C to ${maxT.toFixed(1)}°C`,
    min_temperature: Number(minT.toFixed(1)),
    max_temperature: Number(maxT.toFixed(1)),
    warning_margin: Number(margin.toFixed(1)),
    freeze_sensitivity: typeof freeze_sensitivity === 'boolean' ? freeze_sensitivity : minT >= 0,
    heat_sensitivity: typeof heat_sensitivity === 'boolean' ? heat_sensitivity : true,
    light_sensitivity: typeof light_sensitivity === 'boolean' ? light_sensitivity : false,
    storage_notes: typeof storage_notes === 'string' ? storage_notes.slice(0, 800) : '',
    transportation_instructions:
      typeof transportation_instructions === 'string' ? transportation_instructions.slice(0, 800) : '',
    precautions: typeof precautions === 'string' ? precautions.slice(0, 800) : '',
    excursion_allowance_notes:
      typeof excursion_allowance_notes === 'string' ? excursion_allowance_notes.slice(0, 800) : '',
    bulk_storage_notes: typeof bulk_storage_notes === 'string' ? bulk_storage_notes.slice(0, 600) : '',
    reference_info:
      typeof reference_info === 'string' && reference_info.trim()
        ? reference_info.slice(0, 600)
        : 'User-defined profile. Verify exact limits with product manufacturer documentation.',
    needs_verification_warning:
      typeof needs_verification_warning === 'boolean' ? needs_verification_warning : true,
    is_demo_profile: false,
  });
  return res.status(201).json(created);
});

app.put('/api/medicines/:id', (req, res) => {
  const session = requireAuthority(req, res);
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
    recommended_range:
      typeof body.recommended_range === 'string' ? body.recommended_range.trim().slice(0, 80) : existing.recommended_range,
    min_temperature: Number(minT.toFixed(1)),
    max_temperature: Number(maxT.toFixed(1)),
    warning_margin: Number(margin.toFixed(1)),
    freeze_sensitivity:
      typeof body.freeze_sensitivity === 'boolean' ? body.freeze_sensitivity : existing.freeze_sensitivity,
    heat_sensitivity:
      typeof body.heat_sensitivity === 'boolean' ? body.heat_sensitivity : existing.heat_sensitivity,
    light_sensitivity:
      typeof body.light_sensitivity === 'boolean' ? body.light_sensitivity : existing.light_sensitivity,
    storage_notes: typeof body.storage_notes === 'string' ? body.storage_notes.slice(0, 800) : existing.storage_notes,
    transportation_instructions:
      typeof body.transportation_instructions === 'string'
        ? body.transportation_instructions.slice(0, 800)
        : existing.transportation_instructions,
    precautions: typeof body.precautions === 'string' ? body.precautions.slice(0, 800) : existing.precautions,
    excursion_allowance_notes:
      typeof body.excursion_allowance_notes === 'string'
        ? body.excursion_allowance_notes.slice(0, 800)
        : existing.excursion_allowance_notes,
    bulk_storage_notes:
      typeof body.bulk_storage_notes === 'string' ? body.bulk_storage_notes.slice(0, 600) : existing.bulk_storage_notes,
    reference_info: typeof body.reference_info === 'string' ? body.reference_info.slice(0, 600) : existing.reference_info,
    needs_verification_warning:
      typeof body.needs_verification_warning === 'boolean'
        ? body.needs_verification_warning
        : existing.needs_verification_warning,
  });
  return res.json(updated);
});

app.delete('/api/medicines/:id', (req, res) => {
  const session = requireAuthority(req, res);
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
    batch_number,
    dispatch_date,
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
      batch_number: typeof batch_number === 'string' && batch_number.trim() ? batch_number.trim().slice(0, 64) : undefined,
      dispatch_date:
        typeof dispatch_date === 'string' && Number.isFinite(Date.parse(dispatch_date))
          ? new Date(dispatch_date).toISOString()
          : undefined,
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
  const { name, email, role, phone, assigned_state, password, require_change } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' || !email.trim()) {
    return res.status(400).json({ error: 'Name and email are required' });
  }
  if (password !== undefined && password !== null && password !== '') {
    if (typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'Initial password must be at least 8 characters' });
    }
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
    assigned_state: typeof assigned_state === 'string' ? assigned_state : 'Odisha',
    password: typeof password === 'string' && password.length >= 8 ? password : undefined,
    require_change: typeof require_change === 'boolean' ? require_change : true,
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
  const { password, require_change } = req.body ?? {};
  if (typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters' });
  }
  const updated = store.setUserPassword(req.params.id, password, require_change !== false);
  if (!updated) return res.status(404).json({ error: 'User not found' });
  return res.json({
    ok: true,
    id: updated.id,
    email: updated.email,
    must_change_password: Boolean(updated.must_change_password),
  });
});

app.post('/api/users/:id/setup-token', (req, res) => {
  const session = requireAdmin(req, res);
  if (!session) return;
  const issued = store.issueSetupToken(req.params.id, session.name);
  if (!issued) return res.status(404).json({ error: 'User not found' });
  return res.json({
    ok: true,
    token: issued.rawToken,
    expires_at: issued.expiresAt,
    email: issued.user.email,
  });
});

// Free, License-Free Mapping Stack: OpenStreetMap Nominatim Geocoding + OSRM Public Road Routing
// with built-in Eastern India Medical Hub Gazetteer fallback (Zero Paid/Licensed API Keys Required)
const geocodeCache = new Map<
  string,
  { formatted_address: string; latitude: number; longitude: number; source: string }
>();
const routeCache = new Map<
  string,
  { path: Array<{ lat: number; lng: number }>; distanceKm: number; durationMinutes: number; source: string }
>();

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function matchLocalRegionalPlace(rawAddress: string): {
  formatted_address: string;
  latitude: number;
  longitude: number;
  source: string;
} | null {
  const q = rawAddress.toLowerCase();
  const hubMatch = NORTHEAST_HUBS.find(
    (h) =>
      q.includes(h.city.toLowerCase()) ||
      q.includes(h.district.toLowerCase()) ||
      q.includes(h.name.toLowerCase())
  );
  if (hubMatch) {
    return {
      formatted_address: `${hubMatch.name}, ${hubMatch.city}, ${hubMatch.district}, ${hubMatch.state}, India`,
      latitude: hubMatch.lat,
      longitude: hubMatch.lng,
      source: 'local_hub_gazetteer',
    };
  }
  for (const [stateName, center] of Object.entries(NORTHEAST_STATE_CENTERS)) {
    if (q.includes(stateName.toLowerCase())) {
      return {
        formatted_address: `${stateName}, India`,
        latitude: center.lat,
        longitude: center.lng,
        source: 'local_state_gazetteer',
      };
    }
  }
  return null;
}

app.get('/api/maps/config-status', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  return res.json({
    provider: 'openstreetmap_leaflet',
    geocoder: 'nominatim_osm',
    router: 'osrm_public',
    requires_license_key: false,
    ready: true,
  });
});

app.post('/api/maps/geocode', async (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  const { address } = req.body ?? {};
  if (typeof address !== 'string' || address.trim().length < 2 || address.trim().length > 300) {
    return res.status(400).json({ error: 'Valid address (2-300 chars) is required for geocoding' });
  }

  const normalized = address.trim();
  const cacheKey = normalized.toLowerCase();
  const cached = geocodeCache.get(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  try {
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('q', normalized);
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('countrycodes', 'in');
    url.searchParams.set('limit', '1');

    const resp = await fetch(url.toString(), {
      headers: {
        'User-Agent': 'MediTempGuardian/1.0 (University Cold-Chain Telemetry Project)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (resp.ok) {
      const results = (await resp.json()) as Array<{
        display_name?: string;
        lat?: string;
        lon?: string;
      }>;
      const top = results?.[0];
      const lat = top?.lat ? Number(top.lat) : NaN;
      const lng = top?.lon ? Number(top.lon) : NaN;
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        const resolved = {
          formatted_address: top.display_name || normalized,
          latitude: lat,
          longitude: lng,
          source: 'nominatim_osm',
        };
        if (geocodeCache.size >= 200) geocodeCache.clear();
        geocodeCache.set(cacheKey, resolved);
        return res.json(resolved);
      }
    }
  } catch {
    // Fall back gracefully to local Eastern India gazetteer when offline/rate-limited
  }

  const localFallback = matchLocalRegionalPlace(normalized);
  if (localFallback) {
    if (geocodeCache.size >= 200) geocodeCache.clear();
    geocodeCache.set(cacheKey, localFallback);
    return res.json(localFallback);
  }

  return res.status(404).json({
    error: 'No matching Indian location found via OpenStreetMap Nominatim or regional hub directory',
  });
});

app.post('/api/maps/route', async (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  const { originLat, originLng, destLat, destLng } = req.body ?? {};
  const oLat = Number(originLat);
  const oLng = Number(originLng);
  const dLat = Number(destLat);
  const dLng = Number(destLng);

  const validIndiaLat = (v: number) => Number.isFinite(v) && v >= 5 && v <= 38;
  const validIndiaLng = (v: number) => Number.isFinite(v) && v >= 67 && v <= 98;
  if (!validIndiaLat(oLat) || !validIndiaLng(oLng) || !validIndiaLat(dLat) || !validIndiaLng(dLng)) {
    return res.status(400).json({ error: 'Valid Indian origin and destination coordinates are required' });
  }

  const cacheKey = `${oLat.toFixed(4)},${oLng.toFixed(4)}->${dLat.toFixed(4)},${dLng.toFixed(4)}`;
  const cached = routeCache.get(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  try {
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${oLng},${oLat};${dLng},${dLat}?overview=simplified&geometries=geojson`;
    const resp = await fetch(osrmUrl, {
      headers: {
        'User-Agent': 'MediTempGuardian/1.0 (University Cold-Chain Telemetry Project)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(5000),
    });

    if (resp.ok) {
      const data = (await resp.json()) as {
        code?: string;
        routes?: Array<{
          distance?: number;
          duration?: number;
          geometry?: { coordinates?: Array<[number, number]> };
        }>;
      };
      const top = data.routes?.[0];
      const coords = top?.geometry?.coordinates;
      if (data.code === 'Ok' && Array.isArray(coords) && coords.length > 1) {
        const pathPoints = coords
          .filter((pair) => Array.isArray(pair) && Number.isFinite(pair[0]) && Number.isFinite(pair[1]))
          .map(([lng, lat]) => ({ lat, lng }));
        if (pathPoints.length > 1) {
          const result = {
            path: pathPoints,
            distanceKm: Math.max(1, Math.round((top?.distance ?? 0) / 1000)),
            durationMinutes: Math.max(5, Math.round((top?.duration ?? 0) / 60)),
            source: 'osrm_public',
          };
          if (routeCache.size >= 200) routeCache.clear();
          routeCache.set(cacheKey, result);
          return res.json(result);
        }
      }
    }
  } catch {
    // Graceful straight-corridor fallback if OSRM public server is unreachable offline
  }

  const distKm = Math.max(1, Math.round(haversineKm(oLat, oLng, dLat, dLng) * 1.25));
  const fallback = {
    path: [
      { lat: oLat, lng: oLng },
      { lat: dLat, lng: dLng },
    ],
    distanceKm: distKm,
    durationMinutes: Math.max(10, Math.round((distKm / 36) * 60)),
    source: 'corridor_fallback',
  };
  if (routeCache.size >= 200) routeCache.clear();
  routeCache.set(cacheKey, fallback);
  return res.json(fallback);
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
    if (!Number.isFinite(val) || val < 20 || val > 120) {
      return res.status(400).json({
        error: 'Warning / alarm time must be between 20 and 120 seconds (20s to 2 minutes)',
      });
    }
    patch.alarm_repeat_interval_seconds = Math.round(val);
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
  if (body.theme_preference === 'light' || body.theme_preference === 'dark' || body.theme_preference === 'system') {
    patch.theme_preference = body.theme_preference;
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

// ============================================================================
// Digital Evidence Passport API Routes (/api/passports/* & /api/public/passports/*)
// ============================================================================

function getRequestOrigin(req: express.Request): string {
  const proto = isHttpsRequest(req) ? 'https' : 'http';
  const host = (req.header('x-forwarded-host') || req.header('host') || `localhost:${PORT}`).split(',')[0].trim();
  return `${proto}://${host}`;
}

function validateEvidenceUploadBuffer(params: {
  fileName: string;
  mimeType: string;
  base64Content: string;
}): { ok: true; mimeType: string; buffer: Buffer } | { ok: false; error: string } {
  const allowedMimes = new Set([
    'application/pdf',
    'image/png',
    'image/jpeg',
    'text/plain',
    'text/csv',
    'application/json',
  ]);
  const mime = params.mimeType.trim().toLowerCase();
  if (!allowedMimes.has(mime)) {
    return {
      ok: false,
      error: 'Unsupported file type. Allowed formats: PDF, PNG, JPEG, CSV, TXT, JSON.',
    };
  }

  const cleanedB64 = params.base64Content.includes(',')
    ? params.base64Content.split(',').pop() || ''
    : params.base64Content;
  if (!cleanedB64 || !/^[A-Za-z0-9+/=\s]+$/.test(cleanedB64)) {
    return { ok: false, error: 'Invalid base64 file content' };
  }

  const buffer = Buffer.from(cleanedB64.replace(/\s+/g, ''), 'base64');
  if (buffer.length === 0) {
    return { ok: false, error: 'Uploaded file is empty' };
  }
  if (buffer.length > 5 * 1024 * 1024) {
    return { ok: false, error: 'File exceeds maximum 5 MB upload limit' };
  }

  // Magic-byte verification for binary types
  if (mime === 'application/pdf') {
    if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
      return { ok: false, error: 'File header does not match valid PDF signature' };
    }
  } else if (mime === 'image/png') {
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (!buffer.subarray(0, 8).equals(pngSig)) {
      return { ok: false, error: 'File header does not match valid PNG signature' };
    }
  } else if (mime === 'image/jpeg') {
    if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
      return { ok: false, error: 'File header does not match valid JPEG signature' };
    }
  } else if (mime === 'application/json') {
    try {
      JSON.parse(buffer.toString('utf-8'));
    } catch {
      return { ok: false, error: 'Invalid JSON document' };
    }
  }

  return { ok: true, mimeType: mime, buffer };
}

// Public-safe QR verification endpoint (strictly omits confidential business/product/batch/operator/document data)
app.get('/api/public/passports/:id', (req, res) => {
  const token = typeof req.query.t === 'string' ? req.query.t : '';
  const result = store.getPublicPassportProjection(req.params.id, token);
  if (!result.ok) {
    return res.status(result.status).json({ error: result.error });
  }
  return res.json(result.view);
});

// List passports visible to the authenticated user (drivers see ONLY their assigned shipments)
app.get('/api/passports', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  return res.json({ passports: store.listPassportSummariesForSession(session) });
});

// Ensure a passport exists for a shipment (idempotent — prevents duplicates)
app.post('/api/passports/ensure', (req, res) => {
  const session = requireAuthority(req, res);
  if (!session) return;
  const shipmentId = typeof req.body?.shipment_id === 'string' ? req.body.shipment_id.trim() : '';
  if (!shipmentId) {
    return res.status(400).json({ error: 'shipment_id is required' });
  }
  const result = store.ensurePassportForShipment(shipmentId, session.userId, session.name, session.role);
  if (!result) return res.status(404).json({ error: 'Shipment not found' });
  return res.status(result.created ? 201 : 200).json(result);
});

// Full authenticated passport detail (by Passport ID, Shipment ID, or Shipment Code)
app.get('/api/passports/:id', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  const resDetail = store.getPassportDetailForSession(req.params.id, session, getRequestOrigin(req));
  if (!resDetail.ok) {
    return res.status(resDetail.status).json({ error: resDetail.error });
  }
  return res.json(resDetail.detail);
});

// Record verified supply-chain journey milestone
app.post('/api/passports/:id/milestones', (req, res) => {
  const session = requireAuthority(req, res);
  if (!session) return;
  const { event_type, title, detail } = req.body ?? {};
  const allowedEvents = new Set(['PACKED', 'DISPATCH_CONFIRMED', 'ROUTE_CHANGE', 'DELAY_EVENT']);
  if (!allowedEvents.has(event_type) || typeof title !== 'string' || !title.trim()) {
    return res.status(400).json({ error: 'Valid milestone event_type and title are required' });
  }
  const result = store.recordPassportMilestone({
    passportId: req.params.id,
    eventType: event_type,
    title,
    detail: typeof detail === 'string' ? detail : '',
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
  });
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  return res.status(201).json(result.passport);
});

// Record manual temperature observation (distinct from sensor readings)
app.post('/api/passports/:id/manual-reading', (req, res) => {
  const session = requireAuthority(req, res);
  if (!session) return;
  const temp = Number(req.body?.temperature);
  if (!Number.isFinite(temp) || temp < -80 || temp > 60) {
    return res.status(400).json({ error: 'Valid temperature between -80°C and 60°C is required' });
  }
  const result = store.recordManualTemperatureEvidence({
    passportId: req.params.id,
    temperature: temp,
    recordedAt: typeof req.body?.recorded_at === 'string' ? req.body.recorded_at : undefined,
    notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
  });
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  return res.status(201).json(result.reading);
});

// Upload supporting cold-chain evidence document (validated + quarantined path)
app.post('/api/passports/:id/documents', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  const detail = store.getPassportDetailForSession(req.params.id, session, getRequestOrigin(req));
  if (!detail.ok) return res.status(detail.status).json({ error: detail.error });

  const { document_type, file_name, mime_type, content_base64, notes } = req.body ?? {};
  const allowedDocTypes = new Set<PassportDocumentType>([
    'TEMPERATURE_REPORT',
    'PACKAGING_VERIFICATION',
    'DISPATCH_RECORD',
    'DELIVERY_CONFIRMATION',
    'INSPECTION_REPORT',
  ]);
  if (!allowedDocTypes.has(document_type)) {
    return res.status(400).json({ error: 'Invalid document_type' });
  }
  if (!isAuthorityRole(session.role) && document_type !== 'DELIVERY_CONFIRMATION') {
    return res.status(403).json({
      error: 'Drivers may only upload Delivery Confirmation records for their assigned shipments',
    });
  }
  if (typeof file_name !== 'string' || typeof mime_type !== 'string' || typeof content_base64 !== 'string') {
    return res.status(400).json({ error: 'file_name, mime_type, and content_base64 are required' });
  }

  const validated = validateEvidenceUploadBuffer({
    fileName: file_name,
    mimeType: mime_type,
    base64Content: content_base64,
  });
  if (!validated.ok) {
    return res.status(400).json({ error: validated.error });
  }

  const saved = store.attachPassportDocument({
    passportId: detail.detail.passport.id,
    documentType: document_type,
    originalFileName: file_name,
    mimeType: validated.mimeType,
    buffer: validated.buffer,
    notes: typeof notes === 'string' ? notes : undefined,
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
  });
  if (!saved.ok) return res.status(saved.status).json({ error: saved.error });
  return res.status(201).json(saved.document);
});

// Download attached evidence document (server-side authorization + path confinement)
app.get('/api/passports/:id/documents/:docId/download', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  const docRes = store.getPassportDocumentForDownload(req.params.id, req.params.docId, session);
  if (!docRes.ok) return res.status(docRes.status).json({ error: docRes.error });

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', docRes.document.mime_type);
  return res.download(docRes.filePath, docRes.document.file_name);
});

// Authorized human verification & review decision
app.post('/api/passports/:id/verify', (req, res) => {
  const session = requireAuthority(req, res);
  if (!session) return;
  const { status, notes } = req.body ?? {};
  const allowedStatuses = new Set<PassportVerificationStatus>([
    'VERIFIED',
    'PARTIALLY_VERIFIED',
    'PENDING_REVIEW',
    'INCOMPLETE_DATA',
  ]);
  if (!allowedStatuses.has(status)) {
    return res.status(400).json({ error: 'Invalid verification status' });
  }
  if (typeof notes !== 'string' || notes.trim().length < 5) {
    return res.status(400).json({ error: 'Review notes (at least 5 characters) are required for audit accountability' });
  }
  const result = store.submitPassportVerification({
    passportId: req.params.id,
    status,
    notes,
    actorId: session.userId,
    actorName: session.name,
    actorRole: session.role,
  });
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  return res.json(result.passport);
});

// Generate advisory AI Risk Summary via server-side Gemini API
app.post('/api/passports/:id/ai-risk', async (req, res) => {
  const session = requireAuthority(req, res);
  if (!session) return;
  const detailRes = store.getPassportDetailForSession(req.params.id, session, getRequestOrigin(req));
  if (!detailRes.ok) {
    return res.status(detailRes.status).json({ error: detailRes.error });
  }

  try {
    const summary = await generatePassportAiRiskSummary({
      passportId: detailRes.detail.passport.id,
      shipment: detailRes.detail.shipment,
      medicine: detailRes.detail.medicine,
      evidence: detailRes.detail.evidence,
      journey: detailRes.detail.journey,
      documentsCount: detailRes.detail.documents.length,
      actorName: session.name,
    });
    const updated = store.savePassportAiSummary({
      passportId: detailRes.detail.passport.id,
      summary,
      actorId: session.userId,
      actorName: session.name,
      actorRole: session.role,
    });
    return res.json(updated?.ai_summary ?? summary);
  } catch (err) {
    if (err instanceof AiServiceUnavailableError) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    const msg = err instanceof Error ? err.message : 'Unable to generate AI risk summary';
    return res.status(502).json({ error: msg });
  }
});

// Protect append-only audit logs from modification or deletion
app.all('/api/passports/:id/audit*', (req, res) => {
  const session = requireAuth(req, res);
  if (!session) return;
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Passport audit records are append-only and cannot be modified or deleted' });
  }
  const detail = store.getPassportDetailForSession(req.params.id, session, getRequestOrigin(req));
  if (!detail.ok) return res.status(detail.status).json({ error: detail.error });
  return res.json({ audit_logs: detail.detail.audit_logs });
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
