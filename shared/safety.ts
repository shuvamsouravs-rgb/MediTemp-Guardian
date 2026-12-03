import { NortheastState, TerrainType } from './northeast.js';

export type SafetyStatus = 'SAFE' | 'WARNING' | 'CRITICAL' | 'SENSOR_ERROR';

export type ConnectionStatus = 'ONLINE' | 'OFFLINE' | 'SENSOR_DISCONNECTED' | 'DATA_STALE';

export type ShipmentStatus = 'Scheduled' | 'In Transit' | 'Delivered' | 'Alert' | 'Completed';

export type AlertSeverity = 'WARNING' | 'CRITICAL' | 'ERROR';

export type ThemePreference = 'light' | 'dark' | 'system';

export type AlertType =
  | 'HIGH_TEMP_WARNING'
  | 'LOW_TEMP_WARNING'
  | 'HIGH_TEMP_EXCURSION'
  | 'LOW_TEMP_EXCURSION'
  | 'SENSOR_FAILURE'
  | 'DEVICE_OFFLINE'
  | 'GPS_LOSS'
  | 'ROUTE_DELAY';

export type UserRole = 'driver' | 'authority' | 'admin' | 'dispatcher' | 'qa_auditor';

export type GpsSignalStatus = 'LIVE' | 'STALE' | 'UNAVAILABLE';

export type AlarmStatus = 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED';

export interface OrganizationRecord {
  id: string;
  name: string;
  code: string;
  primary_state: NortheastState;
  emergency_hotline: string;
  contact_email: string;
}

export interface GpsPosition {
  latitude: number;
  longitude: number;
  accuracy_m: number;
  speed_kmh: number;
  heading: number | null;
  gps_fix: boolean;
  gps_status: GpsSignalStatus;
  is_simulated: boolean;
  recorded_at: string;
}

export interface GpsTrailPoint {
  id: string;
  shipment_id: string;
  device_id: string;
  latitude: number;
  longitude: number;
  accuracy_m: number;
  speed_kmh: number;
  heading: number | null;
  gps_fix: boolean;
  is_simulated: boolean;
  recorded_at: string;
}

export interface DriverIssueReport {
  id: string;
  shipment_id: string;
  driver_id: string;
  driver_name: string;
  category: 'REEFER_FAULT' | 'ROAD_LANDSLIDE' | 'WEAK_NETWORK' | 'DOOR_SEAL' | 'OTHER';
  message: string;
  latitude: number | null;
  longitude: number | null;
  status: 'OPEN' | 'RESOLVED';
  created_at: string;
}

export interface ShipmentTimelineEvent {
  id: string;
  shipment_id: string;
  event_type:
    | 'CREATED'
    | 'STARTED'
    | 'TEMP_ALERT'
    | 'ALARM_ACK'
    | 'TEMP_RECOVERED'
    | 'GPS_LOSS'
    | 'ISSUE_REPORTED'
    | 'DELIVERED';
  title: string;
  detail: string;
  actor_name: string;
  created_at: string;
}

export interface MedicineProfile {
  id: string;
  medicine_name: string;
  category: string;
  recommended_range?: string;
  min_temperature: number;
  max_temperature: number;
  warning_margin: number;
  freeze_sensitivity?: boolean;
  heat_sensitivity?: boolean;
  light_sensitivity?: boolean;
  storage_notes: string;
  transportation_instructions?: string;
  precautions?: string;
  excursion_allowance_notes?: string;
  bulk_storage_notes?: string;
  reference_info: string;
  needs_verification_warning?: boolean;
  is_demo_profile?: boolean;
  created_at: string;
}

export interface DeviceRecord {
  id: string;
  device_name: string;
  firmware_version: string;
  connection_status: ConnectionStatus;
  ip_address: string | null;
  wifi_status: string;
  wifi_rssi: number | null;
  sensor_connected: boolean;
  buzzer_active: boolean;
  red_led_active: boolean;
  green_led_active: boolean;
  current_temperature: number | null;
  last_seen: string | null;
  last_command: string | null;
  last_command_at: string | null;
  created_at: string;
  gps_module_connected?: boolean;
  last_gps?: GpsPosition | null;
  last_gps_timestamp?: string | null;
  alarm_repeat_interval_seconds?: number;
  last_alarm_beep_at?: string | null;
  alarm_repeat_count?: number;
  active_alarm_event_id?: string | null;
  offline_queue_count?: number;
  last_heartbeat_at?: string | null;
  oled_status?: string;
  network_status?: string;
}

export interface ShipmentRecord {
  id: string;
  shipment_code: string;
  medicine_id: string;
  device_id: string;
  driver_name: string;
  vehicle_id: string;
  origin: string;
  destination: string;
  status: ShipmentStatus;
  start_time: string | null;
  estimated_delivery: string | null;
  end_time: string | null;
  created_at: string;
  organization_id?: string;
  driver_id?: string;
  driver_phone?: string;
  origin_state?: NortheastState;
  origin_district?: string;
  origin_city?: string;
  destination_state?: NortheastState;
  destination_district?: string;
  destination_city?: string;
  origin_lat?: number;
  origin_lng?: number;
  destination_lat?: number;
  destination_lng?: number;
  route_corridor?: string;
  terrain_type?: TerrainType;
  progress_percent?: number;
  estimated_distance_km?: number;
  gps_update_interval_seconds?: number;
  units_count?: number;
}

export interface TemperatureReading {
  id: string;
  device_id: string;
  shipment_id: string;
  medicine_id?: string;
  temperature: number | null;
  status: SafetyStatus;
  sensor_connected: boolean;
  is_simulated: boolean;
  recorded_at: string;
}

export interface AlertRecord {
  id: string;
  device_id: string;
  shipment_id: string;
  medicine_id: string;
  alert_type: AlertType;
  severity: AlertSeverity;
  temperature: number | null;
  message: string;
  driver_guidance: string;
  acknowledged: boolean;
  acknowledged_by: string | null;
  acknowledged_at: string | null;
  created_at: string;
  alarm_status?: AlarmStatus;
  repeat_interval_seconds?: number;
  repeat_count?: number;
  last_triggered_at?: string | null;
  acknowledged_driver_id?: string | null;
  temperature_at_ack?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  excursion_started_at?: string | null;
}

export interface ExcursionRecord {
  id: string;
  shipment_id: string;
  device_id: string;
  medicine_id: string;
  direction: 'ABOVE_MAX' | 'BELOW_MIN';
  start_time: string;
  end_time: string | null;
  duration_seconds: number;
  max_temperature: number;
  min_temperature: number;
}

export interface SystemSettings {
  operation_mode: 'DEMO' | 'LIVE_IOT';
  stale_timeout_seconds: number;
  auto_alarm_on_critical: boolean;
  sound_alerts_enabled: boolean;
  esp32_endpoint_path: string;
  local_network_url: string;
  demo_scenario: string;
  demo_auto_drift: boolean;
  gps_update_interval_seconds?: number;
  gps_simulation_enabled?: boolean;
  alarm_repeat_interval_seconds?: number;
  region_focus?: string;
  theme_preference?: ThemePreference;
}

export interface SafetyEvaluation {
  status: SafetyStatus;
  headline: string;
  driverAction: string;
  detail: string;
  isStale: boolean;
  lowWarningThreshold: number;
  highWarningThreshold: number;
}

export function isTimestampStale(
  lastTimestampIso: string | null | undefined,
  staleTimeoutSeconds: number,
  nowMs: number = Date.now()
): boolean {
  if (!lastTimestampIso) return true;
  const parsed = Date.parse(lastTimestampIso);
  if (!Number.isFinite(parsed)) return true;
  return nowMs - parsed > staleTimeoutSeconds * 1000;
}

export function evaluateTemperatureSafety(params: {
  temperature: number | null | undefined;
  sensorConnected: boolean;
  lastTimestamp: string | null | undefined;
  staleTimeoutSeconds: number;
  profile: Pick<MedicineProfile, 'medicine_name' | 'min_temperature' | 'max_temperature' | 'warning_margin'> | null | undefined;
  deviceConnectionStatus?: ConnectionStatus;
  nowMs?: number;
}): SafetyEvaluation {
  const {
    temperature,
    sensorConnected,
    lastTimestamp,
    staleTimeoutSeconds,
    profile,
    deviceConnectionStatus,
    nowMs = Date.now(),
  } = params;

  const minT = profile?.min_temperature ?? 2.0;
  const maxT = profile?.max_temperature ?? 8.0;
  const margin = Math.max(0, profile?.warning_margin ?? 0.5);
  const lowWarn = Number((minT + margin).toFixed(2));
  const highWarn = Number((maxT - margin).toFixed(2));
  const isStale = isTimestampStale(lastTimestamp, staleTimeoutSeconds, nowMs);

  if (
    deviceConnectionStatus === 'OFFLINE' ||
    deviceConnectionStatus === 'SENSOR_DISCONNECTED' ||
    !sensorConnected ||
    temperature === null ||
    temperature === undefined ||
    !Number.isFinite(temperature) ||
    temperature < -80 ||
    temperature > 125 ||
    isStale
  ) {
    const reason =
      deviceConnectionStatus === 'OFFLINE'
        ? 'ESP32 telemetry unit is offline.'
        : !sensorConnected || temperature === null || temperature === undefined || !Number.isFinite(temperature)
        ? 'Temperature probe disconnected or invalid sensor reading.'
        : isStale
        ? `No sensor update received within ${staleTimeoutSeconds}s timeout.`
        : 'Sensor reading out of physical probe range.';

    return {
      status: 'SENSOR_ERROR',
      headline: 'Sensor signal unavailable',
      driverAction: 'Inspect the ESP32 probe cable, power LED, and cellular/Wi-Fi link before continuing.',
      detail: reason,
      isStale,
      lowWarningThreshold: lowWarn,
      highWarningThreshold: highWarn,
    };
  }

  if (temperature > maxT) {
    return {
      status: 'CRITICAL',
      headline: 'Temperature excursion detected',
      driverAction: `Compartment above ${maxT.toFixed(1)}°C limit. Pull over safely, verify chiller power, close cargo doors, and inspect insulation immediately.`,
      detail: `Measured ${temperature.toFixed(1)}°C exceeds configured maximum of ${maxT.toFixed(1)}°C.`,
      isStale: false,
      lowWarningThreshold: lowWarn,
      highWarningThreshold: highWarn,
    };
  }

  if (temperature < minT) {
    return {
      status: 'CRITICAL',
      headline: 'Temperature excursion detected',
      driverAction: `Compartment below ${minT.toFixed(1)}°C limit (freezing risk). Pull over safely, reduce chiller intensity, and check thermal barrier immediately.`,
      detail: `Measured ${temperature.toFixed(1)}°C is below configured minimum of ${minT.toFixed(1)}°C.`,
      isStale: false,
      lowWarningThreshold: lowWarn,
      highWarningThreshold: highWarn,
    };
  }

  if (temperature >= highWarn) {
    return {
      status: 'WARNING',
      headline: 'Approaching configured limits',
      driverAction: `Temperature rising toward ${maxT.toFixed(1)}°C upper threshold. Check cooling unit airflow and avoid opening cargo doors.`,
      detail: `Measured ${temperature.toFixed(1)}°C is within ${margin.toFixed(1)}°C warning margin of ${maxT.toFixed(1)}°C max.`,
      isStale: false,
      lowWarningThreshold: lowWarn,
      highWarningThreshold: highWarn,
    };
  }

  if (temperature <= lowWarn) {
    return {
      status: 'WARNING',
      headline: 'Approaching configured limits',
      driverAction: `Temperature dropping toward ${minT.toFixed(1)}°C lower threshold. Monitor refrigeration cycle to prevent sub-limit cooling.`,
      detail: `Measured ${temperature.toFixed(1)}°C is within ${margin.toFixed(1)}°C warning margin of ${minT.toFixed(1)}°C min.`,
      isStale: false,
      lowWarningThreshold: lowWarn,
      highWarningThreshold: highWarn,
    };
  }

  return {
    status: 'SAFE',
    headline: 'Within configured storage limits',
    driverAction: 'Continue transport normally. Temperature conditions remain inside configured profile limits.',
    detail: `Measured ${temperature.toFixed(1)}°C inside ${minT.toFixed(1)}°C – ${maxT.toFixed(1)}°C configured range.`,
    isStale: false,
    lowWarningThreshold: lowWarn,
    highWarningThreshold: highWarn,
  };
}

export interface ExcursionSummary {
  totalExcursionSeconds: number;
  excursionCount: number;
  highestTemperature: number | null;
  lowestTemperature: number | null;
  timeAboveMaxSeconds: number;
  timeBelowMinSeconds: number;
  activeExcursion: ExcursionRecord | null;
}

export function computeExcursionSummary(
  excursions: ExcursionRecord[],
  readings: TemperatureReading[],
  nowMs: number = Date.now()
): ExcursionSummary {
  let totalExcursionSeconds = 0;
  let timeAboveMaxSeconds = 0;
  let timeBelowMinSeconds = 0;
  let activeExcursion: ExcursionRecord | null = null;

  for (const exc of excursions) {
    const startMs = Date.parse(exc.start_time);
    const endMs = exc.end_time ? Date.parse(exc.end_time) : nowMs;
    const duration = exc.end_time
      ? exc.duration_seconds
      : Math.max(0, Math.floor((endMs - startMs) / 1000));

    if (!exc.end_time) {
      activeExcursion = { ...exc, duration_seconds: duration };
    }
    totalExcursionSeconds += duration;
    if (exc.direction === 'ABOVE_MAX') {
      timeAboveMaxSeconds += duration;
    } else {
      timeBelowMinSeconds += duration;
    }
  }

  const validTemps = readings
    .map((r) => r.temperature)
    .filter((t): t is number => t !== null && Number.isFinite(t));

  return {
    totalExcursionSeconds,
    excursionCount: excursions.length,
    highestTemperature: validTemps.length > 0 ? Math.max(...validTemps) : null,
    lowestTemperature: validTemps.length > 0 ? Math.min(...validTemps) : null,
    timeAboveMaxSeconds,
    timeBelowMinSeconds,
    activeExcursion,
  };
}

export interface HeuristicRiskResult {
  score: number;
  level: 'LOW' | 'MODERATE' | 'ELEVATED' | 'HIGH';
  factors: string[];
  is_heuristic: true;
  disclaimer: string;
}

export function computeHeuristicExcursionRisk(params: {
  temperature: number | null | undefined;
  profile: MedicineProfile | null | undefined;
  evaluationStatus: SafetyStatus;
  excursionCount: number;
  terrain?: TerrainType;
  gpsStale?: boolean;
}): HeuristicRiskResult {
  const { temperature, profile, evaluationStatus, excursionCount, terrain, gpsStale } = params;
  let score = 8;
  const factors: string[] = [];

  if (evaluationStatus === 'CRITICAL') {
    score += 55;
    factors.push('Active threshold breach');
  } else if (evaluationStatus === 'SENSOR_ERROR') {
    score += 42;
    factors.push('Probe or telemetry timeout');
  } else if (evaluationStatus === 'WARNING') {
    score += 28;
    factors.push('Inside warning margin band');
  }

  if (profile && temperature !== null && temperature !== undefined && Number.isFinite(temperature)) {
    const span = Math.max(0.5, profile.max_temperature - profile.min_temperature);
    const midpoint = (profile.min_temperature + profile.max_temperature) / 2;
    const normalizedDist = Math.min(1.5, Math.abs(temperature - midpoint) / (span / 2));
    score += Math.round(normalizedDist * 18);
    if (profile.freeze_sensitivity && temperature <= profile.min_temperature + profile.warning_margin) {
      score += 10;
      factors.push('Freeze-sensitive payload near lower limit');
    }
  }

  if (excursionCount > 0) {
    score += Math.min(20, excursionCount * 7);
    factors.push(`${excursionCount} prior excursion event(s)`);
  }

  if (terrain === 'Remote Hill Route') {
    score += 9;
    factors.push('Remote hill corridor latency');
  } else if (terrain === 'Mountainous') {
    score += 5;
    factors.push('Mountain gradient ambient swing');
  }

  if (gpsStale) {
    score += 6;
    factors.push('Stale/offline GPS link');
  }

  const bounded = Math.max(0, Math.min(100, score));
  const level: HeuristicRiskResult['level'] =
    bounded >= 75 ? 'HIGH' : bounded >= 50 ? 'ELEVATED' : bounded >= 25 ? 'MODERATE' : 'LOW';

  if (factors.length === 0) {
    factors.push('Steady mid-band thermal stability');
  }

  return {
    score: bounded,
    level,
    factors,
    is_heuristic: true,
    disclaimer: 'Simulated / Heuristic mathematical estimate derived from thermal margins and route telemetry — not predictive AI or stability certification.',
  };
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function isAuthorityRole(role: UserRole | string | undefined): boolean {
  return role === 'authority' || role === 'admin' || role === 'dispatcher' || role === 'qa_auditor';
}
