import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  AlertRecord,
  ConnectionStatus,
  DeviceRecord,
  ExcursionRecord,
  MedicineProfile,
  SafetyStatus,
  ShipmentRecord,
  SystemSettings,
  TemperatureReading,
  evaluateTemperatureSafety,
  isTimestampStale,
} from '../shared/safety.js';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: 'driver' | 'dispatcher' | 'admin' | 'qa_auditor';
  created_at: string;
}

export interface PersistedDatabase {
  users: UserProfile[];
  medicines: MedicineProfile[];
  devices: (DeviceRecord & { device_token_hash: string | null })[];
  shipments: ShipmentRecord[];
  readings: TemperatureReading[];
  alerts: AlertRecord[];
  excursions: ExcursionRecord[];
  settings: SystemSettings;
  active_shipment_id: string;
  pending_commands: Record<string, string[]>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'meditemp-db.json');

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function safeCompareHex(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

function createInitialSeed(): PersistedDatabase {
  const now = Date.now();
  const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString();

  const insulinId = 'med-insulin-demo';
  const vaccineId = 'med-vaccine-demo';
  const biologicId = 'med-biologic-demo';
  const cryoId = 'med-cryo-demo';

  const device1Id = 'MTG-ESP32-001';
  const device2Id = 'MTG-ESP32-002';

  const activeShipmentId = 'shp-408';
  const scheduledShipmentId = 'shp-409';
  const completedShipmentId = 'shp-401';

  const envToken = process.env.ESP32_DEFAULT_DEVICE_TOKEN?.trim();
  const initialTokenHash = envToken ? hashToken(envToken) : null;

  // Generate 40 realistic historical readings over the past 2 hours for active shipment
  const activeReadings: TemperatureReading[] = [];
  for (let i = 39; i >= 0; i--) {
    const offset = -i * 180_000; // every 3 mins for 2 hours
    const wave = Math.sin(i * 0.45) * 0.35 + Math.cos(i * 0.2) * 0.15;
    const temp = Number((5.0 + wave).toFixed(1));
    activeReadings.push({
      id: `rd-init-${i}`,
      device_id: device1Id,
      shipment_id: activeShipmentId,
      temperature: temp,
      status: 'SAFE',
      sensor_connected: true,
      is_simulated: true,
      recorded_at: iso(offset),
    });
  }

  // Historical readings for completed shipment SHP-2026-401 (includes a brief excursion)
  const completedReadings: TemperatureReading[] = [
    { id: 'rd-401-1', device_id: device2Id, shipment_id: completedShipmentId, temperature: 3.8, status: 'SAFE', sensor_connected: true, is_simulated: false, recorded_at: iso(-86_400_000) },
    { id: 'rd-401-2', device_id: device2Id, shipment_id: completedShipmentId, temperature: 4.5, status: 'SAFE', sensor_connected: true, is_simulated: false, recorded_at: iso(-84_600_000) },
    { id: 'rd-401-3', device_id: device2Id, shipment_id: completedShipmentId, temperature: 5.7, status: 'WARNING', sensor_connected: true, is_simulated: false, recorded_at: iso(-82_800_000) },
    { id: 'rd-401-4', device_id: device2Id, shipment_id: completedShipmentId, temperature: 6.9, status: 'CRITICAL', sensor_connected: true, is_simulated: false, recorded_at: iso(-82_200_000) },
    { id: 'rd-401-5', device_id: device2Id, shipment_id: completedShipmentId, temperature: 6.4, status: 'CRITICAL', sensor_connected: true, is_simulated: false, recorded_at: iso(-81_900_000) },
    { id: 'rd-401-6', device_id: device2Id, shipment_id: completedShipmentId, temperature: 4.9, status: 'SAFE', sensor_connected: true, is_simulated: false, recorded_at: iso(-80_400_000) },
    { id: 'rd-401-7', device_id: device2Id, shipment_id: completedShipmentId, temperature: 4.2, status: 'SAFE', sensor_connected: true, is_simulated: false, recorded_at: iso(-78_000_000) },
  ];

  return {
    users: [
      {
        id: 'usr-driver-01',
        name: 'Marcus Vance',
        email: 'm.vance@meditemp.local',
        role: 'driver',
        created_at: iso(-604_800_000),
      },
      {
        id: 'usr-admin-01',
        name: 'Dr. Elena Lin',
        email: 'e.lin@meditemp.local',
        role: 'admin',
        created_at: iso(-1_209_600_000),
      },
    ],
    medicines: [
      {
        id: insulinId,
        medicine_name: 'Insulin (Demo Profile)',
        category: 'Endocrinology / Biologic',
        min_temperature: 2.0,
        max_temperature: 8.0,
        warning_margin: 0.5,
        storage_notes: 'Keep refrigerated between 2.0°C and 8.0°C during transit. Do not freeze; avoid direct ice-pack contact.',
        reference_info: 'Demonstration profile only. Actual storage limits must be verified from the product label or manufacturer.',
        is_demo_profile: true,
        created_at: iso(-1_000_000_000),
      },
      {
        id: vaccineId,
        medicine_name: 'Vaccine (Editable Demo Profile)',
        category: 'Immunization / Cold Chain',
        min_temperature: 2.0,
        max_temperature: 8.0,
        warning_margin: 0.6,
        storage_notes: 'Standard cold-chain vaccine demonstration profile. Adjust thresholds for ultra-cold or frozen formulations.',
        reference_info: 'Editable demonstration profile. Verify product-specific temperature ranges with manufacturer documentation.',
        is_demo_profile: true,
        created_at: iso(-950_000_000),
      },
      {
        id: biologicId,
        medicine_name: 'Temperature-Sensitive Biologic',
        category: 'Monoclonal Antibody / Specialty',
        min_temperature: 2.0,
        max_temperature: 6.0,
        warning_margin: 0.4,
        storage_notes: 'Tight thermal tolerance profile. Minimize cargo door openings and confirm active PCM liner cooling.',
        reference_info: 'Custom biologic demonstration profile. Confirm exact tolerance window against QA batch sheet.',
        is_demo_profile: true,
        created_at: iso(-900_000_000),
      },
      {
        id: cryoId,
        medicine_name: 'Frozen Cryo Formulation (Custom)',
        category: 'Cryogenic / Frozen',
        min_temperature: -25.0,
        max_temperature: -15.0,
        warning_margin: 1.5,
        storage_notes: 'Maintain deep-freeze compartment below -15.0°C. Monitor compressor defrost cycles closely.',
        reference_info: 'User-configurable deep-freeze demonstration profile. Always validate against official product insert.',
        is_demo_profile: false,
        created_at: iso(-850_000_000),
      },
    ],
    devices: [
      {
        id: device1Id,
        device_name: 'Cargo Bay Probe Alpha',
        device_token_hash: initialTokenHash,
        firmware_version: 'v2.1.4-ESP32',
        connection_status: 'ONLINE',
        ip_address: '192.168.1.142',
        wifi_status: 'Simulated Link (Demo Mode)',
        wifi_rssi: -54,
        sensor_connected: true,
        buzzer_active: false,
        red_led_active: false,
        green_led_active: true,
        current_temperature: 5.0,
        last_seen: iso(0),
        last_command: null,
        last_command_at: null,
        created_at: iso(-1_200_000_000),
      },
      {
        id: device2Id,
        device_name: 'Auxiliary Reefer Sensor',
        device_token_hash: initialTokenHash,
        firmware_version: 'v2.1.2-ESP32',
        connection_status: 'OFFLINE',
        ip_address: null,
        wifi_status: 'Disconnected',
        wifi_rssi: null,
        sensor_connected: false,
        buzzer_active: false,
        red_led_active: false,
        green_led_active: false,
        current_temperature: null,
        last_seen: iso(-78_000_000),
        last_command: null,
        last_command_at: null,
        created_at: iso(-1_100_000_000),
      },
    ],
    shipments: [
      {
        id: activeShipmentId,
        shipment_code: 'SHP-2026-408',
        medicine_id: insulinId,
        device_id: device1Id,
        driver_name: 'Marcus Vance',
        vehicle_id: 'REEFER-TX-14',
        origin: 'Boston Central Cold Hub',
        destination: 'Metro General Hospital',
        status: 'In Transit',
        start_time: iso(-7_200_000),
        estimated_delivery: iso(5_400_000),
        end_time: null,
        created_at: iso(-10_800_000),
      },
      {
        id: scheduledShipmentId,
        shipment_code: 'SHP-2026-409',
        medicine_id: vaccineId,
        device_id: device1Id,
        driver_name: 'Elena Rostova',
        vehicle_id: 'COLD-VAN-07',
        origin: 'Regional Pharma Depot',
        destination: 'Northside Community Clinic',
        status: 'Scheduled',
        start_time: null,
        estimated_delivery: iso(21_600_000),
        end_time: null,
        created_at: iso(-3_600_000),
      },
      {
        id: completedShipmentId,
        shipment_code: 'SHP-2026-401',
        medicine_id: biologicId,
        device_id: device2Id,
        driver_name: 'David Chen',
        vehicle_id: 'REEFER-TX-09',
        origin: 'BioLogistics Terminal B',
        destination: 'St. Jude Oncology Center',
        status: 'Completed',
        start_time: iso(-86_400_000),
        estimated_delivery: iso(-79_200_000),
        end_time: iso(-78_000_000),
        created_at: iso(-90_000_000),
      },
    ],
    readings: [...completedReadings, ...activeReadings],
    alerts: [
      {
        id: 'alt-hist-401',
        device_id: device2Id,
        shipment_id: completedShipmentId,
        medicine_id: biologicId,
        alert_type: 'HIGH_TEMP_EXCURSION',
        severity: 'CRITICAL',
        temperature: 6.9,
        message: 'Measured 6.9°C exceeded configured maximum of 6.0°C during loading bay transfer.',
        driver_guidance: 'Inspect cargo seal and restore active cooling immediately.',
        acknowledged: true,
        acknowledged_by: 'David Chen',
        acknowledged_at: iso(-81_800_000),
        created_at: iso(-82_200_000),
      },
    ],
    excursions: [
      {
        id: 'exc-hist-401',
        shipment_id: completedShipmentId,
        device_id: device2Id,
        medicine_id: biologicId,
        direction: 'ABOVE_MAX',
        start_time: iso(-82_200_000),
        end_time: iso(-81_600_000),
        duration_seconds: 600,
        max_temperature: 6.9,
        min_temperature: 6.2,
      },
    ],
    settings: {
      operation_mode: 'DEMO',
      stale_timeout_seconds: 20,
      auto_alarm_on_critical: true,
      sound_alerts_enabled: true,
      esp32_endpoint_path: '/api/esp32/telemetry',
      local_network_url: 'http://192.168.1.100:3000',
      demo_scenario: 'SCENARIO_1_NORMAL',
      demo_auto_drift: false,
    },
    active_shipment_id: activeShipmentId,
    pending_commands: {},
  };
}

export class MediTempStore {
  private db: PersistedDatabase;
  private onBroadcast: (event: string, payload: unknown) => void;
  private lastAlertStateByDevice: Record<string, SafetyStatus> = {};

  constructor(onBroadcast: (event: string, payload: unknown) => void) {
    this.onBroadcast = onBroadcast;
    this.db = this.loadOrSeed();
  }

  private loadOrSeed(): PersistedDatabase {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as PersistedDatabase;
        if (parsed && Array.isArray(parsed.medicines) && Array.isArray(parsed.shipments)) {
          // Ensure env token hash stays synced if env var provided
          const envToken = process.env.ESP32_DEFAULT_DEVICE_TOKEN?.trim();
          if (envToken) {
            const hash = hashToken(envToken);
            for (const dev of parsed.devices) {
              if (!dev.device_token_hash) {
                dev.device_token_hash = hash;
              }
            }
          }
          return parsed;
        }
      }
    } catch {
      // Fallback to fresh seed if corrupted
    }
    const seed = createInitialSeed();
    this.persistSync(seed);
    return seed;
  }

  private persistSync(target: PersistedDatabase = this.db): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmp = `${DB_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(target, null, 2), 'utf-8');
      fs.renameSync(tmp, DB_FILE);
    } catch (err) {
      console.error('Failed to persist database:', err);
    }
  }

  public getPublicState() {
    // Strip device_token_hash before sending to client!
    const sanitizedDevices = this.db.devices.map(({ device_token_hash, ...rest }) => ({
      ...rest,
      has_token_configured: Boolean(device_token_hash),
    }));

    return {
      users: this.db.users,
      medicines: this.db.medicines,
      devices: sanitizedDevices,
      shipments: this.db.shipments,
      readings: this.db.readings.slice(-1500),
      alerts: this.db.alerts.slice(0, 300),
      excursions: this.db.excursions,
      settings: this.db.settings,
      active_shipment_id: this.db.active_shipment_id,
    };
  }

  public getActiveShipment(): ShipmentRecord | undefined {
    return (
      this.db.shipments.find((s) => s.id === this.db.active_shipment_id) ||
      this.db.shipments.find((s) => s.status === 'In Transit' || s.status === 'Alert') ||
      this.db.shipments[0]
    );
  }

  public getMedicine(id: string): MedicineProfile | undefined {
    return this.db.medicines.find((m) => m.id === id);
  }

  public getDevice(id: string) {
    return this.db.devices.find((d) => d.id === id);
  }

  public verifyDeviceToken(deviceId: string, token: string): boolean {
    const dev = this.getDevice(deviceId);
    if (!dev || !dev.device_token_hash) return false;
    const candidateHash = hashToken(token);
    return safeCompareHex(dev.device_token_hash, candidateHash);
  }

  public rotateDeviceToken(deviceId: string): { rawToken: string } | null {
    const dev = this.getDevice(deviceId);
    if (!dev) return null;
    const rawToken = `mtg_${crypto.randomBytes(20).toString('hex')}`;
    dev.device_token_hash = hashToken(rawToken);
    this.persistSync();
    this.broadcastFullSync();
    return { rawToken };
  }

  public ingestTelemetry(params: {
    deviceId: string;
    temperature: number | null;
    sensorConnected: boolean;
    isSimulated: boolean;
    ipAddress?: string | null;
    wifiStatus?: string;
    wifiRssi?: number | null;
    firmwareVersion?: string;
    timestamp?: string;
  }) {
    const nowIso = params.timestamp && Number.isFinite(Date.parse(params.timestamp))
      ? new Date(params.timestamp).toISOString()
      : new Date().toISOString();

    const dev = this.getDevice(params.deviceId);
    if (!dev) {
      throw new Error(`Unknown device_id: ${params.deviceId}`);
    }

    // Find active shipment bound to this device or global active shipment
    const shipment =
      this.db.shipments.find(
        (s) => s.device_id === dev.id && (s.status === 'In Transit' || s.status === 'Alert')
      ) || this.getActiveShipment();

    const medicine = shipment ? this.getMedicine(shipment.medicine_id) : this.db.medicines[0];

    dev.last_seen = nowIso;
    dev.sensor_connected = params.sensorConnected;
    dev.current_temperature = params.sensorConnected ? params.temperature : null;
    if (params.ipAddress !== undefined) dev.ip_address = params.ipAddress;
    if (params.wifiStatus) dev.wifi_status = params.wifiStatus;
    if (params.wifiRssi !== undefined) dev.wifi_rssi = params.wifiRssi;
    if (params.firmwareVersion) dev.firmware_version = params.firmwareVersion;
    dev.connection_status = params.sensorConnected ? 'ONLINE' : 'SENSOR_DISCONNECTED';

    const evaluation = evaluateTemperatureSafety({
      temperature: params.temperature,
      sensorConnected: params.sensorConnected,
      lastTimestamp: nowIso,
      staleTimeoutSeconds: this.db.settings.stale_timeout_seconds,
      profile: medicine,
      deviceConnectionStatus: dev.connection_status,
      nowMs: Date.now(),
    });

    // Update hardware LED & Buzzer state based on safety status
    if (evaluation.status === 'SAFE') {
      dev.green_led_active = true;
      dev.red_led_active = false;
      dev.buzzer_active = false;
    } else if (evaluation.status === 'WARNING') {
      dev.green_led_active = true;
      dev.red_led_active = false;
      dev.buzzer_active = false;
    } else if (evaluation.status === 'CRITICAL') {
      dev.green_led_active = false;
      dev.red_led_active = true;
      if (this.db.settings.auto_alarm_on_critical) {
        dev.buzzer_active = true;
      }
    } else {
      dev.green_led_active = false;
      dev.red_led_active = true;
      dev.buzzer_active = this.db.settings.auto_alarm_on_critical;
    }

    const reading: TemperatureReading = {
      id: `rd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      device_id: dev.id,
      shipment_id: shipment?.id ?? 'unassigned',
      temperature: params.sensorConnected ? params.temperature : null,
      status: evaluation.status,
      sensor_connected: params.sensorConnected,
      is_simulated: params.isSimulated,
      recorded_at: nowIso,
    };

    this.db.readings.push(reading);
    if (this.db.readings.length > 2500) {
      this.db.readings = this.db.readings.slice(-2000);
    }

    // Excursion Tracking (Server-side continuous exposure log)
    if (shipment && medicine) {
      this.updateExcursions(shipment, medicine, dev.id, params.temperature, evaluation.status, nowIso);
      this.maybeCreateAlert(shipment, medicine, dev.id, params.temperature, evaluation, nowIso);
    }

    const pendingCommands = this.db.pending_commands[dev.id] || [];
    this.db.pending_commands[dev.id] = [];

    this.persistSync();
    this.broadcastFullSync();

    return {
      reading,
      evaluation,
      thresholds: medicine
        ? {
            medicine_name: medicine.medicine_name,
            min_temperature: medicine.min_temperature,
            max_temperature: medicine.max_temperature,
            warning_margin: medicine.warning_margin,
          }
        : null,
      alarm: {
        buzzer: dev.buzzer_active,
        red_led: dev.red_led_active,
        green_led: dev.green_led_active,
      },
      pending_commands: pendingCommands,
    };
  }

  private updateExcursions(
    shipment: ShipmentRecord,
    medicine: MedicineProfile,
    deviceId: string,
    temperature: number | null,
    status: SafetyStatus,
    nowIso: string
  ) {
    const openExcursion = this.db.excursions.find(
      (e) => e.shipment_id === shipment.id && e.end_time === null
    );

    if (status === 'CRITICAL' && temperature !== null && Number.isFinite(temperature)) {
      const direction: 'ABOVE_MAX' | 'BELOW_MIN' =
        temperature > medicine.max_temperature ? 'ABOVE_MAX' : 'BELOW_MIN';

      if (shipment.status === 'In Transit') {
        shipment.status = 'Alert';
      }

      if (openExcursion) {
        if (openExcursion.direction === direction) {
          openExcursion.max_temperature = Math.max(openExcursion.max_temperature, temperature);
          openExcursion.min_temperature = Math.min(openExcursion.min_temperature, temperature);
          openExcursion.duration_seconds = Math.max(
            0,
            Math.floor((Date.parse(nowIso) - Date.parse(openExcursion.start_time)) / 1000)
          );
        } else {
          // Close opposite excursion and start new one
          openExcursion.end_time = nowIso;
          openExcursion.duration_seconds = Math.max(
            1,
            Math.floor((Date.parse(nowIso) - Date.parse(openExcursion.start_time)) / 1000)
          );
          this.db.excursions.unshift({
            id: `exc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            shipment_id: shipment.id,
            device_id: deviceId,
            medicine_id: medicine.id,
            direction,
            start_time: nowIso,
            end_time: null,
            duration_seconds: 0,
            max_temperature: temperature,
            min_temperature: temperature,
          });
        }
      } else {
        this.db.excursions.unshift({
          id: `exc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          shipment_id: shipment.id,
          device_id: deviceId,
          medicine_id: medicine.id,
          direction,
          start_time: nowIso,
          end_time: null,
          duration_seconds: 0,
          max_temperature: temperature,
          min_temperature: temperature,
        });
      }
    } else if (openExcursion && (status === 'SAFE' || status === 'WARNING')) {
      // Close active excursion when temperature returns within limits, preserving record!
      openExcursion.end_time = nowIso;
      openExcursion.duration_seconds = Math.max(
        1,
        Math.floor((Date.parse(nowIso) - Date.parse(openExcursion.start_time)) / 1000)
      );
    }
  }

  private maybeCreateAlert(
    shipment: ShipmentRecord,
    medicine: MedicineProfile,
    deviceId: string,
    temperature: number | null,
    evaluation: ReturnType<typeof evaluateTemperatureSafety>,
    nowIso: string
  ) {
    const prevStatus = this.lastAlertStateByDevice[deviceId] || 'SAFE';
    this.lastAlertStateByDevice[deviceId] = evaluation.status;

    if (evaluation.status === 'SAFE') return;

    // Trigger alert on status escalation or if no unacknowledged alert of same severity exists in last 45s
    const recentSame = this.db.alerts.find(
      (a) =>
        a.shipment_id === shipment.id &&
        a.severity === (evaluation.status === 'SENSOR_ERROR' ? 'ERROR' : evaluation.status) &&
        !a.acknowledged &&
        Date.now() - Date.parse(a.created_at) < 45_000
    );

    if (prevStatus === evaluation.status && recentSame) return;

    let alertType: AlertRecord['alert_type'] = 'SENSOR_FAILURE';
    let severity: AlertRecord['severity'] = 'ERROR';

    if (evaluation.status === 'CRITICAL' && temperature !== null) {
      alertType = temperature > medicine.max_temperature ? 'HIGH_TEMP_EXCURSION' : 'LOW_TEMP_EXCURSION';
      severity = 'CRITICAL';
    } else if (evaluation.status === 'WARNING' && temperature !== null) {
      alertType = temperature >= evaluation.highWarningThreshold ? 'HIGH_TEMP_WARNING' : 'LOW_TEMP_WARNING';
      severity = 'WARNING';
    }

    const alert: AlertRecord = {
      id: `alt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      device_id: deviceId,
      shipment_id: shipment.id,
      medicine_id: medicine.id,
      alert_type: alertType,
      severity,
      temperature,
      message: evaluation.detail,
      driver_guidance: evaluation.driverAction,
      acknowledged: false,
      acknowledged_by: null,
      acknowledged_at: null,
      created_at: nowIso,
    };

    this.db.alerts.unshift(alert);
    if (this.db.alerts.length > 500) {
      this.db.alerts = this.db.alerts.slice(0, 500);
    }

    this.onBroadcast('alert:created', alert);
  }

  public checkStaleDevices() {
    const nowMs = Date.now();
    let changed = false;

    for (const dev of this.db.devices) {
      if (dev.connection_status === 'OFFLINE') continue;

      if (isTimestampStale(dev.last_seen, this.db.settings.stale_timeout_seconds, nowMs)) {
        if (dev.connection_status !== 'DATA_STALE') {
          dev.connection_status = 'DATA_STALE';
          dev.red_led_active = true;
          dev.green_led_active = false;
          changed = true;

          const shipment = this.getActiveShipment();
          const medicine = shipment ? this.getMedicine(shipment.medicine_id) : this.db.medicines[0];
          if (shipment && medicine) {
            const evalRes = evaluateTemperatureSafety({
              temperature: dev.current_temperature,
              sensorConnected: dev.sensor_connected,
              lastTimestamp: dev.last_seen,
              staleTimeoutSeconds: this.db.settings.stale_timeout_seconds,
              profile: medicine,
              deviceConnectionStatus: 'DATA_STALE',
              nowMs,
            });
            this.maybeCreateAlert(shipment, medicine, dev.id, null, evalRes, new Date(nowMs).toISOString());
          }
        }
      }
    }

    if (changed) {
      this.persistSync();
      this.broadcastFullSync();
    }
  }

  public runDemoTick() {
    if (this.db.settings.operation_mode !== 'DEMO') return;
    const shipment = this.getActiveShipment();
    if (!shipment) return;
    const dev = this.getDevice(shipment.device_id) || this.db.devices[0];
    if (!dev || dev.connection_status === 'OFFLINE') return;

    const scenario = this.db.settings.demo_scenario;
    if (scenario === 'SCENARIO_5_SENSOR_ERROR' || dev.connection_status === 'SENSOR_DISCONNECTED') {
      // Keep last_seen fresh for heartbeat while reporting sensor disconnected
      this.ingestTelemetry({
        deviceId: dev.id,
        temperature: null,
        sensorConnected: false,
        isSimulated: true,
        wifiStatus: 'Simulated Link (Demo Mode)',
      });
      return;
    }

    const medicine = this.getMedicine(shipment.medicine_id);
    const baseTemp = dev.current_temperature ?? 5.0;
    let nextTemp = baseTemp;

    if (this.db.settings.demo_auto_drift) {
      const jitter = (Math.random() - 0.45) * 0.25;
      nextTemp = Number((baseTemp + jitter).toFixed(1));
    } else {
      // Subtle realistic sensor micro-fluctuation (+/- 0.1°C) around current target
      const micro = (Math.random() - 0.5) * 0.16;
      nextTemp = Number((baseTemp + micro).toFixed(1));
      if (medicine && scenario === 'SCENARIO_1_NORMAL') {
        const mid = (medicine.min_temperature + medicine.max_temperature) / 2;
        nextTemp = Number((mid + (Math.random() - 0.5) * 0.3).toFixed(1));
      }
    }

    this.ingestTelemetry({
      deviceId: dev.id,
      temperature: nextTemp,
      sensorConnected: true,
      isSimulated: true,
      wifiStatus: 'Simulated Link (Demo Mode)',
      ipAddress: dev.ip_address || '192.168.1.142',
    });
  }

  public triggerDemoScenario(scenario: string) {
    this.db.settings.operation_mode = 'DEMO';
    this.db.settings.demo_scenario = scenario;
    this.db.settings.demo_auto_drift = false;

    const shipment = this.getActiveShipment();
    const dev = (shipment ? this.getDevice(shipment.device_id) : null) || this.db.devices[0];
    const medicine = shipment ? this.getMedicine(shipment.medicine_id) : this.db.medicines[0];

    if (!dev || !medicine) return;

    const mid = Number(((medicine.min_temperature + medicine.max_temperature) / 2).toFixed(1));

    switch (scenario) {
      case 'SCENARIO_1_NORMAL':
        dev.connection_status = 'ONLINE';
        this.ingestTelemetry({
          deviceId: dev.id,
          temperature: medicine.min_temperature === 2 && medicine.max_temperature === 8 ? 5.0 : mid,
          sensorConnected: true,
          isSimulated: true,
        });
        break;
      case 'SCENARIO_2_WARNING':
        dev.connection_status = 'ONLINE';
        this.ingestTelemetry({
          deviceId: dev.id,
          temperature:
            medicine.max_temperature === 8
              ? 7.7
              : Number((medicine.max_temperature - medicine.warning_margin * 0.5).toFixed(1)),
          sensorConnected: true,
          isSimulated: true,
        });
        break;
      case 'SCENARIO_3_CRITICAL_HIGH':
        dev.connection_status = 'ONLINE';
        this.ingestTelemetry({
          deviceId: dev.id,
          temperature:
            medicine.max_temperature === 8 ? 9.5 : Number((medicine.max_temperature + 1.5).toFixed(1)),
          sensorConnected: true,
          isSimulated: true,
        });
        break;
      case 'SCENARIO_4_CRITICAL_LOW':
        dev.connection_status = 'ONLINE';
        this.ingestTelemetry({
          deviceId: dev.id,
          temperature:
            medicine.min_temperature === 2 ? 0.5 : Number((medicine.min_temperature - 1.5).toFixed(1)),
          sensorConnected: true,
          isSimulated: true,
        });
        break;
      case 'SCENARIO_5_SENSOR_ERROR':
        dev.connection_status = 'SENSOR_DISCONNECTED';
        this.ingestTelemetry({
          deviceId: dev.id,
          temperature: null,
          sensorConnected: false,
          isSimulated: true,
        });
        break;
      case 'RISE':
        dev.connection_status = 'ONLINE';
        this.ingestTelemetry({
          deviceId: dev.id,
          temperature: Number(((dev.current_temperature ?? mid) + 0.8).toFixed(1)),
          sensorConnected: true,
          isSimulated: true,
        });
        break;
      case 'FALL':
        dev.connection_status = 'ONLINE';
        this.ingestTelemetry({
          deviceId: dev.id,
          temperature: Number(((dev.current_temperature ?? mid) - 0.8).toFixed(1)),
          sensorConnected: true,
          isSimulated: true,
        });
        break;
      default:
        break;
    }
  }

  public setDemoTemperature(temperature: number) {
    this.db.settings.operation_mode = 'DEMO';
    this.db.settings.demo_scenario = 'CUSTOM_SLIDER';
    const shipment = this.getActiveShipment();
    const dev = (shipment ? this.getDevice(shipment.device_id) : null) || this.db.devices[0];
    if (!dev) return;
    dev.connection_status = 'ONLINE';
    this.ingestTelemetry({
      deviceId: dev.id,
      temperature: Number(temperature.toFixed(1)),
      sensorConnected: true,
      isSimulated: true,
    });
  }

  public addMedicine(input: Omit<MedicineProfile, 'id' | 'created_at'>): MedicineProfile {
    const profile: MedicineProfile = {
      ...input,
      id: `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      created_at: new Date().toISOString(),
    };
    this.db.medicines.push(profile);
    this.persistSync();
    this.broadcastFullSync();
    return profile;
  }

  public updateMedicine(id: string, patch: Partial<MedicineProfile>): MedicineProfile | null {
    const idx = this.db.medicines.findIndex((m) => m.id === id);
    if (idx === -1) return null;
    this.db.medicines[idx] = { ...this.db.medicines[idx], ...patch, id };
    this.persistSync();
    this.broadcastFullSync();
    return this.db.medicines[idx];
  }

  public deleteMedicine(id: string): { ok: boolean; error?: string } {
    const inUse = this.db.shipments.some((s) => s.medicine_id === id);
    if (inUse) {
      return { ok: false, error: 'Cannot delete medicine profile assigned to an existing shipment.' };
    }
    this.db.medicines = this.db.medicines.filter((m) => m.id !== id);
    this.persistSync();
    this.broadcastFullSync();
    return { ok: true };
  }

  public createShipment(input: Omit<ShipmentRecord, 'id' | 'created_at'>): ShipmentRecord {
    const shipment: ShipmentRecord = {
      ...input,
      id: `shp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      created_at: new Date().toISOString(),
    };
    this.db.shipments.unshift(shipment);
    if (shipment.status === 'In Transit') {
      this.db.active_shipment_id = shipment.id;
    }
    this.persistSync();
    this.broadcastFullSync();
    return shipment;
  }

  public updateShipment(id: string, patch: Partial<ShipmentRecord>): ShipmentRecord | null {
    const idx = this.db.shipments.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    this.db.shipments[idx] = { ...this.db.shipments[idx], ...patch, id };
    this.persistSync();
    this.broadcastFullSync();
    return this.db.shipments[idx];
  }

  public setActiveShipment(id: string): ShipmentRecord | null {
    const shp = this.db.shipments.find((s) => s.id === id);
    if (!shp) return null;
    this.db.active_shipment_id = shp.id;
    this.persistSync();
    this.broadcastFullSync();
    return shp;
  }

  public startShipment(id: string): ShipmentRecord | null {
    const shp = this.db.shipments.find((s) => s.id === id);
    if (!shp) return null;
    shp.status = 'In Transit';
    shp.start_time = shp.start_time || new Date().toISOString();
    shp.end_time = null;
    this.db.active_shipment_id = shp.id;
    this.persistSync();
    this.broadcastFullSync();
    return shp;
  }

  public endShipment(id: string, finalStatus: 'Delivered' | 'Completed' = 'Completed'): ShipmentRecord | null {
    const shp = this.db.shipments.find((s) => s.id === id);
    if (!shp) return null;
    const nowIso = new Date().toISOString();
    shp.status = finalStatus;
    shp.end_time = nowIso;

    // Close any open excursion for this shipment
    for (const exc of this.db.excursions) {
      if (exc.shipment_id === shp.id && exc.end_time === null) {
        exc.end_time = nowIso;
        exc.duration_seconds = Math.max(
          1,
          Math.floor((Date.parse(nowIso) - Date.parse(exc.start_time)) / 1000)
        );
      }
    }

    this.persistSync();
    this.broadcastFullSync();
    return shp;
  }

  public acknowledgeAlert(id: string, by: string = 'Operator'): AlertRecord | null {
    const alert = this.db.alerts.find((a) => a.id === id);
    if (!alert) return null;
    alert.acknowledged = true;
    alert.acknowledged_by = by;
    alert.acknowledged_at = new Date().toISOString();

    // Silence buzzer on associated device when operator acknowledges
    const dev = this.getDevice(alert.device_id);
    if (dev) {
      dev.buzzer_active = false;
      this.db.pending_commands[dev.id] = this.db.pending_commands[dev.id] || [];
      this.db.pending_commands[dev.id].push('SILENCE_BUZZER');
    }

    this.persistSync();
    this.broadcastFullSync();
    return alert;
  }

  public clearResolvedAlerts(): number {
    // Never silently clear unacknowledged or critical excursion history; only clear acknowledged WARNING/ERROR alerts
    const before = this.db.alerts.length;
    this.db.alerts = this.db.alerts.filter(
      (a) => !a.acknowledged || a.severity === 'CRITICAL'
    );
    const removed = before - this.db.alerts.length;
    this.persistSync();
    this.broadcastFullSync();
    return removed;
  }

  public sendDeviceCommand(deviceId: string, command: string) {
    const dev = this.getDevice(deviceId);
    if (!dev) return null;
    const nowIso = new Date().toISOString();
    dev.last_command = command;
    dev.last_command_at = nowIso;

    this.db.pending_commands[dev.id] = this.db.pending_commands[dev.id] || [];
    this.db.pending_commands[dev.id].push(command);

    switch (command) {
      case 'CONNECT':
        dev.connection_status = 'ONLINE';
        dev.sensor_connected = true;
        dev.last_seen = nowIso;
        dev.wifi_status =
          this.db.settings.operation_mode === 'DEMO'
            ? 'Simulated Link (Demo Mode)'
            : 'Awaiting ESP32 HTTP Heartbeat';
        break;
      case 'DISCONNECT':
        dev.connection_status = 'OFFLINE';
        dev.sensor_connected = false;
        dev.buzzer_active = false;
        dev.red_led_active = false;
        dev.green_led_active = false;
        dev.wifi_status = 'Disconnected';
        break;
      case 'TEST_BUZZER':
        dev.buzzer_active = !dev.buzzer_active;
        break;
      case 'TEST_RED_LED':
        dev.red_led_active = !dev.red_led_active;
        break;
      case 'TEST_GREEN_LED':
        dev.green_led_active = !dev.green_led_active;
        break;
      case 'TEST_SENSOR':
        if (dev.connection_status !== 'OFFLINE') {
          dev.sensor_connected = true;
          dev.last_seen = nowIso;
        }
        break;
      case 'REFRESH':
        if (dev.connection_status !== 'OFFLINE' && this.db.settings.operation_mode === 'DEMO') {
          dev.last_seen = nowIso;
          dev.connection_status = dev.sensor_connected ? 'ONLINE' : 'SENSOR_DISCONNECTED';
        }
        break;
      default:
        break;
    }

    this.persistSync();
    this.broadcastFullSync();
    return dev;
  }

  public updateDevice(deviceId: string, patch: Partial<DeviceRecord>) {
    const dev = this.getDevice(deviceId);
    if (!dev) return null;
    Object.assign(dev, patch, { id: deviceId });
    this.persistSync();
    this.broadcastFullSync();
    return dev;
  }

  public updateSettings(patch: Partial<SystemSettings>) {
    this.db.settings = { ...this.db.settings, ...patch };
    if (patch.operation_mode === 'LIVE_IOT') {
      this.db.settings.demo_auto_drift = false;
      // In Live IoT mode, set demo simulated link to awaiting real ESP32 packets if never seen from real hardware
      for (const dev of this.db.devices) {
        if (dev.wifi_status.includes('Simulated')) {
          dev.wifi_status = 'Awaiting ESP32 Wi-Fi HTTP POST';
        }
      }
    } else if (patch.operation_mode === 'DEMO') {
      const dev = this.db.devices[0];
      if (dev) {
        dev.connection_status = 'ONLINE';
        dev.sensor_connected = true;
        dev.wifi_status = 'Simulated Link (Demo Mode)';
        dev.last_seen = new Date().toISOString();
      }
    }
    this.persistSync();
    this.broadcastFullSync();
    return this.db.settings;
  }

  public broadcastFullSync() {
    this.onBroadcast('state:sync', this.getPublicState());
  }
}
