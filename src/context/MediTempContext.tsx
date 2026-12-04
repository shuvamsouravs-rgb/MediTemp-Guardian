import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertRecord,
  DeviceRecord,
  DigitalEvidencePassport,
  DriverIssueReport,
  EvidenceDocumentRecord,
  ExcursionRecord,
  ExcursionSummary,
  GpsTrailPoint,
  MedicineProfile,
  OrganizationRecord,
  PassportAiSummary,
  PassportDetailPayload,
  PassportDocumentType,
  PassportSummaryItem,
  PassportVerificationStatus,
  SafetyEvaluation,
  ShipmentRecord,
  ShipmentTimelineEvent,
  SystemSettings,
  TemperatureReading,
  ThemePreference,
  UserRole,
  computeExcursionSummary,
  evaluateTemperatureSafety,
} from '@/shared/safety';
import { useTheme } from '@/src/context/ThemeContext';

export interface ClientDeviceRecord extends DeviceRecord {
  has_token_configured?: boolean;
}

export interface UserSession {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone?: string;
  assigned_state?: string;
  organization_id?: string;
  has_password?: boolean;
  must_change_password?: boolean;
  theme_preference?: ThemePreference;
}

export interface AuthCatalog {
  organization?: OrganizationRecord;
  operation_mode: 'DEMO' | 'LIVE_IOT';
  admin_claimed: boolean;
  accounts: Array<{
    id: string;
    name: string;
    email: string;
    role: UserRole;
    phone: string;
    assigned_state?: string;
    has_password: boolean;
  }>;
}

export interface OfflineQueueItem {
  id: string;
  kind: 'ACK' | 'ISSUE';
  payload: Record<string, unknown>;
  created_at: string;
}

export interface AppStatePayload {
  organizations?: OrganizationRecord[];
  users: UserSession[];
  medicines: MedicineProfile[];
  devices: ClientDeviceRecord[];
  shipments: ShipmentRecord[];
  readings: TemperatureReading[];
  gps_trails?: GpsTrailPoint[];
  alerts: AlertRecord[];
  excursions: ExcursionRecord[];
  driver_issues?: DriverIssueReport[];
  timeline?: ShipmentTimelineEvent[];
  passport_summaries?: PassportSummaryItem[];
  settings: SystemSettings;
  active_shipment_id: string;
}

interface MediTempContextValue {
  state: AppStatePayload | null;
  authCatalog: AuthCatalog | null;
  authToken: string | null;
  currentUser: UserSession | null;
  loading: boolean;
  wsConnected: boolean;
  isOnline: boolean;
  networkSimulatedOffline: boolean;
  offlineQueue: OfflineQueueItem[];
  nowMs: number;
  activeShipment: ShipmentRecord | null;
  activeMedicine: MedicineProfile | null;
  activeDevice: ClientDeviceRecord | null;
  activeReadings: TemperatureReading[];
  activeExcursions: ExcursionRecord[];
  activeAlerts: AlertRecord[];
  unacknowledgedCount: number;
  evaluation: SafetyEvaluation;
  excursionSummary: ExcursionSummary;
  // ESP32 Live Connection & USB Web Serial Bridge
  isEsp32Connected: boolean;
  esp32Transport: 'USB_SERIAL' | 'WIFI_HTTP' | null;
  esp32ConnectedDevice: ClientDeviceRecord | null;
  isInIframe: boolean;
  usbSerialSupported: boolean;
  usbSerialBlocked: boolean;
  usbSerialConnected: boolean;
  usbSerialConnecting: boolean;
  usbSerialPortLabel: string | null;
  usbSerialLogs: string[];
  connectEsp32Usb: (deviceId?: string) => Promise<boolean>;
  disconnectEsp32Usb: () => Promise<void>;
  // Auth
  loginWithPassword: (
    identifier: string,
    password: string,
    portal?: 'admin' | 'driver'
  ) => Promise<{ ok: boolean; error?: string }>;
  claimAdminPassword: (password: string) => Promise<{ ok: boolean; error?: string }>;
  changeOwnPassword: (currentPassword: string | null, newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  setupWithToken: (token: string, newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  refreshCatalog: () => Promise<void>;
  saveThemePreference: (pref: ThemePreference) => Promise<void>;
  geocodeAddress: (address: string) => Promise<{ formatted_address?: string; latitude: number | null; longitude: number | null; source?: string } | null>;
  fetchRoute: (params: {
    originLat: number;
    originLng: number;
    destLat: number;
    destLng: number;
  }) => Promise<{ path: Array<{ lat: number; lng: number }>; distanceKm: number; durationMinutes: number; source: string } | null>;
  // Offline & Network
  toggleSimulatedOffline: (offline: boolean) => void;
  syncOfflineNow: () => Promise<void>;
  // Existing & Enhanced Actions
  triggerScenario: (scenario: string, shipmentId?: string) => Promise<void>;
  setDemoTemperature: (temp: number, shipmentId?: string) => Promise<void>;
  createMedicine: (data: Omit<MedicineProfile, 'id' | 'created_at'>) => Promise<boolean>;
  updateMedicine: (id: string, patch: Partial<MedicineProfile>) => Promise<boolean>;
  deleteMedicine: (id: string) => Promise<{ ok: boolean; error?: string }>;
  createShipment: (data: Omit<ShipmentRecord, 'id' | 'created_at'> & { start_immediately?: boolean }) => Promise<boolean>;
  updateShipment: (id: string, patch: Partial<ShipmentRecord>) => Promise<boolean>;
  activateShipment: (id: string) => Promise<void>;
  startShipment: (id: string) => Promise<void>;
  endShipment: (id: string, status?: 'Delivered' | 'Completed') => Promise<void>;
  acknowledgeAlert: (id: string) => Promise<void>;
  clearResolvedAlerts: () => Promise<void>;
  reportIssue: (params: {
    shipmentId: string;
    category: DriverIssueReport['category'];
    message: string;
    latitude?: number | null;
    longitude?: number | null;
  }) => Promise<boolean>;
  resolveIssue: (issueId: string) => Promise<void>;
  createUser: (data: {
    name: string;
    email: string;
    role: UserRole;
    phone: string;
    assigned_state: string;
    password?: string;
    require_change?: boolean;
  }) => Promise<boolean>;
  setUserPassword: (userId: string, password: string, requireChange?: boolean) => Promise<boolean>;
  issueUserSetupToken: (userId: string) => Promise<{ ok: boolean; token?: string; expires_at?: string; email?: string; error?: string }>;
  sendDeviceCommand: (deviceId: string, command: string) => Promise<boolean>;
  rotateDeviceToken: (deviceId: string) => Promise<string | null>;
  updateDevice: (deviceId: string, patch: Partial<DeviceRecord>) => Promise<void>;
  updateSettings: (patch: Partial<SystemSettings>) => Promise<boolean>;
  // Digital Evidence Passport actions
  fetchPassportDetail: (passportOrShipmentId: string) => Promise<PassportDetailPayload | null>;
  ensurePassport: (shipmentId: string) => Promise<DigitalEvidencePassport | null>;
  recordPassportMilestone: (
    passportId: string,
    params: { event_type: 'PACKED' | 'DISPATCH_CONFIRMED' | 'ROUTE_CHANGE' | 'DELAY_EVENT'; title: string; detail?: string }
  ) => Promise<boolean>;
  recordManualTemperature: (
    passportId: string,
    params: { temperature: number; recorded_at?: string; notes?: string }
  ) => Promise<boolean>;
  uploadPassportDocument: (
    passportId: string,
    params: {
      document_type: PassportDocumentType;
      file_name: string;
      mime_type: string;
      content_base64: string;
      notes?: string;
    }
  ) => Promise<Omit<EvidenceDocumentRecord, 'storage_key'> | null>;
  downloadPassportDocument: (passportId: string, docId: string, fileName: string) => Promise<void>;
  verifyPassport: (
    passportId: string,
    params: { status: PassportVerificationStatus; notes: string }
  ) => Promise<boolean>;
  generatePassportAiRisk: (
    passportId: string
  ) => Promise<{ ok: true; summary: PassportAiSummary } | { ok: false; error: string }>;
}

const MediTempContext = createContext<MediTempContextValue | null>(null);

function playAlertTone(severity: 'WARNING' | 'CRITICAL' | 'ERROR') {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = severity === 'CRITICAL' ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(severity === 'CRITICAL' ? 880 : 587, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.42);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.44);
  } catch {
    // Ignore audio context autoplay restrictions
  }
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  return Array.from(new Map(items.map((item) => [item.id, item])).values());
}

interface SerialPortLike {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable?: ReadableStream<Uint8Array> | null;
  writable?: WritableStream<Uint8Array> | null;
  getInfo?: () => { usbVendorId?: number; usbProductId?: number };
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

type NavigatorWithSerial = Navigator & {
  serial?: {
    requestPort: (options?: unknown) => Promise<SerialPortLike>;
    getPorts?: () => Promise<SerialPortLike[]>;
  };
};

export function MediTempProvider({ children }: { children: React.ReactNode }) {
  const { setThemePreference } = useTheme();
  const [authCatalog, setAuthCatalog] = useState<AuthCatalog | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<UserSession | null>(null);
  const [state, setState] = useState<AppStatePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [networkSimulatedOffline, setNetworkSimulatedOffline] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // ESP32 USB Web Serial Bridge state
  const [usbSerialConnected, setUsbSerialConnected] = useState(false);
  const [usbSerialConnecting, setUsbSerialConnecting] = useState(false);
  const [usbSerialBlocked, setUsbSerialBlocked] = useState(false);
  const [usbSerialPortLabel, setUsbSerialPortLabel] = useState<string | null>(null);
  const [usbSerialDeviceId, setUsbSerialDeviceId] = useState<string>('MTG-ESP32-001');
  const [usbSerialLogs, setUsbSerialLogs] = useState<string[]>([]);

  const seenAlertIds = useRef<Set<string>>(new Set());
  const soundEnabledRef = useRef(true);
  const authTokenRef = useRef<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const lastLocalOfflineBeepRef = useRef<number>(0);
  const serialPortRef = useRef<SerialPortLike | null>(null);
  const serialReaderRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const serialWriterRef = useRef<WritableStreamDefaultWriter<Uint8Array> | null>(null);
  const serialHeartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const serialActiveRef = useRef(false);
  const serialDeviceIdRef = useRef<string>('MTG-ESP32-001');
  const serialDisconnectHandlerRef = useRef<(() => void) | null>(null);
  const serialVisibilityHandlerRef = useRef<(() => void) | null>(null);
  const serialAutoAttemptedRef = useRef(false);

  const isInIframe =
    typeof window !== 'undefined' && (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();
  const usbSerialSupported = typeof navigator !== 'undefined' && 'serial' in navigator;

  const isOnline = browserOnline && !networkSimulatedOffline;

  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);

  useEffect(() => {
    soundEnabledRef.current = state?.settings.sound_alerts_enabled ?? true;
  }, [state?.settings.sound_alerts_enabled]);

  // Browser online/offline listeners
  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // 1-second clock for continuous excursion duration timers, repeating alarm countdown (20s-2m), & offline local alarm
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setNowMs(now);

      // Local offline repeating buzzer safety fallback when internet is disconnected
      if (!isOnline && state && soundEnabledRef.current) {
        const unackCrit = state.alerts.find(
          (a) => a.severity === 'CRITICAL' && !a.acknowledged && a.alarm_status === 'ACTIVE'
        );
        const intervalSec = Math.max(
          20,
          Math.min(120, unackCrit?.repeat_interval_seconds ?? state.settings.alarm_repeat_interval_seconds ?? 20)
        );
        if (unackCrit && now - lastLocalOfflineBeepRef.current >= intervalSec * 1000) {
          lastLocalOfflineBeepRef.current = now;
          playAlertTone('CRITICAL');
        }
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [isOnline, state]);

  const refreshCatalog = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/catalog');
      if (res.ok) {
        const data = (await res.json()) as AuthCatalog;
        setAuthCatalog({
          ...data,
          accounts: dedupeById(data.accounts ?? []),
        });
      }
    } catch {
      // Offline or startup
    }
  }, []);

  const fetchScopedState = useCallback(async (token: string) => {
    const res = await fetch('/api/state', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      if (res.status === 401) {
        setAuthToken(null);
        setCurrentUser(null);
        setState(null);
      }
      return;
    }
    const data = (await res.json()) as AppStatePayload;
    for (const a of data.alerts) {
      seenAlertIds.current.add(a.id);
    }
    setState({ ...data, users: dedupeById(data.users ?? []) });
  }, []);

  useEffect(() => {
    let active = true;
    const bootstrapAuth = async () => {
      await refreshCatalog();
      try {
        const res = await fetch('/api/auth/session', {
          credentials: 'include',
          headers: { 'X-Requested-With': 'MediTemp-SPA' },
        });
        if (res.ok && active) {
          const data = (await res.json()) as { token?: string; user?: UserSession };
          if (data.token && data.user) {
            setAuthToken(data.token);
            setCurrentUser(data.user);
            if (data.user.theme_preference && !localStorage.getItem('meditemp_theme_pref')) {
              setThemePreference(data.user.theme_preference);
            }
            await fetchScopedState(data.token);
          }
        }
      } catch {
        // Offline or unauthenticated
      } finally {
        if (active) setLoading(false);
      }
    };
    void bootstrapAuth();
    return () => {
      active = false;
    };
  }, [fetchScopedState, refreshCatalog, setThemePreference]);

  // Real-time WebSocket stream with session authentication
  useEffect(() => {
    if (!authToken || networkSimulatedOffline) {
      wsRef.current?.close();
      wsRef.current = null;
      setWsConnected(false);
      return;
    }

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let closedByUnmount = false;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        if (authTokenRef.current) {
          ws?.send(JSON.stringify({ event: 'auth', token: authTokenRef.current }));
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as { event: string; payload: unknown };
          if (msg.event === 'state:sync') {
            const nextState = msg.payload as AppStatePayload;
            for (const a of nextState.alerts) {
              if (!seenAlertIds.current.has(a.id)) {
                seenAlertIds.current.add(a.id);
              }
            }
            setState({ ...nextState, users: dedupeById(nextState.users ?? []) });
          } else if (msg.event === 'alert:created') {
            const alert = msg.payload as AlertRecord;
            if (!seenAlertIds.current.has(alert.id)) {
              seenAlertIds.current.add(alert.id);
              if (soundEnabledRef.current) {
                playAlertTone(alert.severity);
              }
              if (alert.severity === 'CRITICAL') {
                toast.error(`Critical Excursion: ${alert.temperature !== null ? `${alert.temperature.toFixed(1)}°C` : 'Threshold Breach'}`, {
                  description: alert.driver_guidance,
                  duration: 7000,
                });
              } else if (alert.severity === 'ERROR') {
                toast.error('Sensor Signal Unavailable', {
                  description: alert.message,
                  duration: 6000,
                });
              } else {
                toast.warning(`Warning: ${alert.alert_type.replaceAll('_', ' ')}`, {
                  description: alert.message,
                  duration: 5000,
                });
              }
            }
          } else if (msg.event === 'alarm:beep') {
            const beep = msg.payload as {
              repeat_count: number;
              repeat_interval_seconds?: number;
              temperature?: number | null;
            };
            const intervalSec = Math.max(20, Math.min(120, beep.repeat_interval_seconds ?? 20));
            if (soundEnabledRef.current) {
              playAlertTone('CRITICAL');
            }
            if (beep.repeat_count > 1) {
              toast.error(`Alarm Repeat #${beep.repeat_count} (Unacknowledged)`, {
                description: `${intervalSec}s repeating alarm active${beep.temperature !== null && beep.temperature !== undefined ? ` at ${beep.temperature.toFixed(1)}°C` : ''}. Driver acknowledgment required.`,
                duration: 4500,
              });
            }
          } else if (msg.event === 'alarm:acknowledged') {
            const ack = msg.payload as { acknowledged_by: string; temperature_at_ack?: number | null };
            toast.success(`Alarm Acknowledged by ${ack.acknowledged_by}`, {
              description:
                ack.temperature_at_ack !== null && ack.temperature_at_ack !== undefined
                  ? `Recorded at ${ack.temperature_at_ack.toFixed(1)}°C. Buzzer silenced.`
                  : 'Repeating buzzer silenced.',
            });
          } else if (msg.event === 'issue:created') {
            const issue = msg.payload as DriverIssueReport;
            toast.warning(`Field Report from ${issue.driver_name}`, {
              description: `${issue.category.replaceAll('_', ' ')}: ${issue.message}`,
            });
          } else if (msg.event === 'auth:invalid') {
            setAuthToken(null);
            setCurrentUser(null);
            setState(null);
            refreshCatalog();
          }
        } catch {
          // Ignore malformed ws frames
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByUnmount && authTokenRef.current) {
          reconnectTimer = setTimeout(connect, 2500);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      closedByUnmount = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [authToken, networkSimulatedOffline]);

  // Fallback REST polling when WebSocket is disconnected
  useEffect(() => {
    if (!authToken || wsConnected || networkSimulatedOffline || !browserOnline) {
      return;
    }
    const timer = setInterval(() => {
      void fetchScopedState(authToken);
    }, 10_000);
    return () => clearInterval(timer);
  }, [authToken, browserOnline, fetchScopedState, networkSimulatedOffline, wsConnected]);

  const apiCall = useCallback(
    async (url: string, options?: RequestInit) => {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'MediTemp-SPA',
        ...(options?.headers as Record<string, string> | undefined),
      };
      if (authTokenRef.current) {
        headers.Authorization = `Bearer ${authTokenRef.current}`;
      }
      const res = await fetch(url, { credentials: 'include', ...options, headers });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        setAuthToken(null);
        setCurrentUser(null);
        setState(null);
      }
      if (!res.ok) {
        throw new Error(data.error || 'Request failed');
      }
      return data;
    },
    []
  );

  // Automatic flush of offline queue when connectivity returns
  const syncOfflineNow = useCallback(async () => {
    if (!isOnline || !authTokenRef.current || offlineQueue.length === 0) return;

    const acknowledgments = offlineQueue
      .filter((item) => item.kind === 'ACK')
      .map((item) => item.payload);
    const issues = offlineQueue
      .filter((item) => item.kind === 'ISSUE')
      .map((item) => item.payload);

    try {
      const res = (await apiCall('/api/offline/sync', {
        method: 'POST',
        body: JSON.stringify({ acknowledgments, issues }),
      })) as { syncedAcks: number; syncedIssues: number };

      setOfflineQueue([]);
      await fetchScopedState(authTokenRef.current);
      toast.success(
        `Offline queue synchronized (${res.syncedAcks} acks, ${res.syncedIssues} reports)`
      );
    } catch {
      // Retain queue until network stabilizes
    }
  }, [apiCall, fetchScopedState, isOnline, offlineQueue]);

  useEffect(() => {
    if (isOnline && offlineQueue.length > 0 && authToken) {
      syncOfflineNow();
    }
  }, [isOnline, offlineQueue.length, authToken, syncOfflineNow]);

  const loginWithPassword = useCallback(
    async (identifier: string, password: string, portal?: 'admin' | 'driver') => {
      try {
        const endpoint =
          portal === 'admin'
            ? '/api/auth/admin/login'
            : portal === 'driver'
            ? '/api/auth/driver/login'
            : '/api/auth/login';
        const res = await fetch(endpoint, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'MediTemp-SPA',
          },
          body: JSON.stringify({ identifier, email: identifier, password, portal }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: data.error || 'Sign-in failed' };
        }
        setAuthToken(data.token);
        setCurrentUser(data.user);
        if (data.user?.theme_preference && !localStorage.getItem('meditemp_theme_pref')) {
          setThemePreference(data.user.theme_preference);
        }
        await fetchScopedState(data.token);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while signing in' };
      }
    },
    [fetchScopedState, setThemePreference]
  );

  const claimAdminPassword = useCallback(
    async (password: string) => {
      try {
        const res = await fetch('/api/auth/claim-admin', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'MediTemp-SPA',
          },
          body: JSON.stringify({ password }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: data.error || 'Failed to set admin passcode' };
        }
        setAuthToken(data.token);
        setCurrentUser(data.user);
        await refreshCatalog();
        await fetchScopedState(data.token);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error during admin setup' };
      }
    },
    [fetchScopedState, refreshCatalog]
  );

  const changeOwnPassword = useCallback(
    async (currentPassword: string | null, newPassword: string) => {
      try {
        const data = (await apiCall('/api/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({
            current_password: currentPassword,
            new_password: newPassword,
          }),
        })) as { ok: boolean; user: UserSession };
        setCurrentUser(data.user);
        toast.success('Password updated successfully');
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Unable to update password' };
      }
    },
    [apiCall]
  );

  const setupWithToken = useCallback(
    async (token: string, newPassword: string) => {
      try {
        const res = await fetch('/api/auth/setup-with-token', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'MediTemp-SPA',
          },
          body: JSON.stringify({ token, new_password: newPassword }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: data.error || 'Setup link is invalid or expired' };
        }
        setAuthToken(data.token);
        setCurrentUser(data.user);
        await refreshCatalog();
        await fetchScopedState(data.token);
        toast.success('Account password configured & signed in');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error during account setup' };
      }
    },
    [fetchScopedState, refreshCatalog]
  );

  const saveThemePreference = useCallback(
    async (pref: ThemePreference) => {
      setThemePreference(pref);
      if (authTokenRef.current) {
        try {
          await apiCall('/api/auth/preferences', {
            method: 'POST',
            body: JSON.stringify({ theme_preference: pref }),
          });
          setCurrentUser((prev) => (prev ? { ...prev, theme_preference: pref } : prev));
        } catch {
          // Keep local preference even if offline
        }
      }
    },
    [apiCall, setThemePreference]
  );

  const geocodeAddress = useCallback(
    async (address: string) => {
      try {
        const data = (await apiCall('/api/maps/geocode', {
          method: 'POST',
          body: JSON.stringify({ address }),
        })) as { formatted_address?: string; latitude: number | null; longitude: number | null; source?: string };
        return data;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Geocoding failed');
        return null;
      }
    },
    [apiCall]
  );

  const fetchRoute = useCallback(
    async (params: { originLat: number; originLng: number; destLat: number; destLng: number }) => {
      try {
        const data = (await apiCall('/api/maps/route', {
          method: 'POST',
          body: JSON.stringify(params),
        })) as {
          path: Array<{ lat: number; lng: number }>;
          distanceKm: number;
          durationMinutes: number;
          source: string;
        };
        return data;
      } catch {
        return null;
      }
    },
    [apiCall]
  );

  const appendSerialLog = useCallback((line: string) => {
    const clean = line.trim();
    if (!clean) return;
    setUsbSerialLogs((prev) => [...prev.slice(-24), clean]);
  }, []);

  const forwardSerialPayload = useCallback(
    async (payload: Record<string, unknown>) => {
      if (!authTokenRef.current) return;
      try {
        const res = await fetch('/api/esp32/usb-bridge', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'MediTemp-SPA',
            Authorization: `Bearer ${authTokenRef.current}`,
          },
          body: JSON.stringify(payload),
        });
        const data = (await res.json().catch(() => ({}))) as {
          pending_commands?: string[];
        };
        if (
          res.ok &&
          Array.isArray(data.pending_commands) &&
          data.pending_commands.length > 0 &&
          serialWriterRef.current
        ) {
          const enc = new TextEncoder();
          for (const cmd of data.pending_commands) {
            try {
              await serialWriterRef.current.write(enc.encode(`${cmd}\n`));
              appendSerialLog(`[TX -> ESP32] ${cmd}`);
            } catch {
              // Ignore write error if closing
            }
          }
        }
      } catch {
        // Ignore transient bridge post errors
      }
    },
    [appendSerialLog]
  );

  const disconnectEsp32Usb = useCallback(async () => {
    serialActiveRef.current = false;
    if (serialHeartbeatRef.current) {
      clearInterval(serialHeartbeatRef.current);
      serialHeartbeatRef.current = null;
    }
    if (serialVisibilityHandlerRef.current && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', serialVisibilityHandlerRef.current);
      serialVisibilityHandlerRef.current = null;
    }
    const port = serialPortRef.current;
    if (port && serialDisconnectHandlerRef.current && port.removeEventListener) {
      port.removeEventListener('disconnect', serialDisconnectHandlerRef.current);
    }
    serialDisconnectHandlerRef.current = null;

    try {
      await serialReaderRef.current?.cancel();
    } catch {
      // Ignore cancel errors
    }
    try {
      serialReaderRef.current?.releaseLock();
    } catch {
      // Ignore release errors
    }
    serialReaderRef.current = null;

    try {
      await serialWriterRef.current?.close();
    } catch {
      // Ignore close errors
    }
    try {
      serialWriterRef.current?.releaseLock();
    } catch {
      // Ignore release errors
    }
    serialWriterRef.current = null;

    try {
      await port?.close();
    } catch {
      // Ignore port close errors
    }
    serialPortRef.current = null;
    setUsbSerialConnected(false);
    setUsbSerialPortLabel(null);
    await forwardSerialPayload({
      device_id: serialDeviceIdRef.current,
      event: 'DISCONNECTED',
    });
  }, [forwardSerialPayload]);

  const parseAndSendSerialLine = useCallback(
    async (rawLine: string, deviceId: string, label: string) => {
      const line = rawLine.trim();
      if (!line) return;
      appendSerialLog(line);

      // 1. Structured JSON frame: MTG_SERIAL:{...} or raw {...}
      const jsonStr = line.startsWith('MTG_SERIAL:')
        ? line.slice('MTG_SERIAL:'.length).trim()
        : line.startsWith('{') && line.endsWith('}')
        ? line
        : null;

      let targetDeviceId = deviceId;

      if (jsonStr) {
        try {
          const parsed = JSON.parse(jsonStr) as {
            device_id?: string;
            temperature?: number | null;
            sensor_connected?: boolean;
            buzzer_active?: boolean;
            firmware_version?: string;
            gps_connected?: boolean;
          };
          targetDeviceId = parsed.device_id || deviceId;
          await forwardSerialPayload({
            device_id: targetDeviceId,
            event: 'TELEMETRY',
            port_label: label,
            temperature: typeof parsed.temperature === 'number' ? parsed.temperature : null,
            sensor_connected: typeof parsed.sensor_connected === 'boolean' ? parsed.sensor_connected : true,
            buzzer_active: typeof parsed.buzzer_active === 'boolean' ? parsed.buzzer_active : undefined,
            firmware_version: parsed.firmware_version,
            gps_connected: parsed.gps_connected ?? false,
          });
          return;
        } catch {
          // Fall through to plain-text parsing
        }
      }

      // 2. DS18B20 disconnected error line (-127.00 / SENSOR_ERR / DISCONNECTED)
      if (/(-127(?:\.0+)?|DEVICE_DISCONNECTED|SENSOR_ERR|PROBE_ERR)/i.test(line)) {
        await forwardSerialPayload({
          device_id: targetDeviceId,
          event: 'TELEMETRY',
          port_label: label,
          temperature: null,
          sensor_connected: false,
          gps_connected: false,
        });
        return;
      }

      // 3. Ignore ESP32 ROM bootloader & diagnostic log lines (prevents duplicate reads from [TELEMETRY]/[OFFLINE] after MTG_SERIAL)
      if (/^(ets |rst:0x|boot:0x|configsip:|clk_drv:|mode:|load:0x|entry 0x|\[WIFI\]|\[CONFIG\]|\[CMD\]|\[BUFFER\]|\[ALARM\]|\[SYNC\]|\[TELEMETRY\]|\[OFFLINE\]|\[SENSOR\]|===)/i.test(line)) {
        return;
      }

      // 4. Plain text temperature readout (e.g. "Temp=22.35C", "Temperature is: 22.35", or "22.35")
      const tempMatch =
        line.match(/(?:temp(?:erature)?(?:\s+is)?|ds18b20|probe(?:\s*\d+)?)\s*[:=]\s*(-?\d+(?:\.\d+)?)\s*°?\s*C?/i) ||
        line.match(/^(-?\d+(?:\.\d+)?)\s*°?\s*C?$/i);
      if (tempMatch) {
        const val = Number(tempMatch[1]);
        if (Number.isFinite(val) && val > -55 && val < 125) {
          await forwardSerialPayload({
            device_id: targetDeviceId,
            event: 'TELEMETRY',
            port_label: label,
            temperature: val,
            sensor_connected: true,
            gps_connected: false,
          });
        }
      }
    },
    [appendSerialLog, forwardSerialPayload]
  );

  const attachSerialPort = useCallback(
    async (port: SerialPortLike, deviceId: string, silentOnBusy = false) => {
      try {
        try {
          await port.open({ baudRate: 115200 });
        } catch (openErr) {
          if (!(openErr instanceof Error && openErr.name === 'InvalidStateError')) {
            throw openErr;
          }
        }

        const info = port.getInfo?.();
        const vid = info?.usbVendorId;
        const pid = info?.usbProductId;
        const label =
          vid === 0x10c4
            ? 'USB Serial (CP2102 · 115200 baud)'
            : vid === 0x1a86
            ? 'USB Serial (CH340 · 115200 baud)'
            : vid
            ? `USB Serial (0x${vid.toString(16)}:${(pid ?? 0).toString(16)})`
            : 'USB Serial (115200 baud)';

        serialPortRef.current = port;
        serialDeviceIdRef.current = deviceId;
        serialActiveRef.current = true;
        setUsbSerialBlocked(false);
        setUsbSerialDeviceId(deviceId);
        setUsbSerialPortLabel(label);
        setUsbSerialConnected(true);
        appendSerialLog(`[USB] ESP32 DevKit connected on ${label}`);

        if (port.writable && !port.writable.locked) {
          serialWriterRef.current = port.writable.getWriter();
        }

        await forwardSerialPayload({
          device_id: deviceId,
          event: 'CONNECTED',
          port_label: label,
        });

        const onPhysicalDisconnect = () => {
          appendSerialLog('[USB] ESP32 USB cable unplugged');
          void disconnectEsp32Usb();
          toast.warning('ESP32 DevKit USB disconnected');
        };
        serialDisconnectHandlerRef.current = onPhysicalDisconnect;
        port.addEventListener?.('disconnect', onPhysicalDisconnect);

        if (serialHeartbeatRef.current) clearInterval(serialHeartbeatRef.current);
        serialHeartbeatRef.current = setInterval(() => {
          if (!serialActiveRef.current) return;
          void forwardSerialPayload({
            device_id: serialDeviceIdRef.current,
            event: 'HEARTBEAT',
            port_label: label,
          });
        }, 4000);

        if (typeof document !== 'undefined') {
          if (serialVisibilityHandlerRef.current) {
            document.removeEventListener('visibilitychange', serialVisibilityHandlerRef.current);
          }
          const onVisibilityChange = () => {
            if (document.visibilityState === 'visible' && serialActiveRef.current) {
              void forwardSerialPayload({
                device_id: serialDeviceIdRef.current,
                event: 'HEARTBEAT',
                port_label: label,
              });
            }
          };
          serialVisibilityHandlerRef.current = onVisibilityChange;
          document.addEventListener('visibilitychange', onVisibilityChange);
        }

        const reader = port.readable?.getReader();
        if (reader) {
          serialReaderRef.current = reader;
          const decoder = new TextDecoder();
          let buffer = '';
          void (async () => {
            try {
              while (serialActiveRef.current) {
                const { value, done } = await reader.read();
                if (done) break;
                if (value) {
                  buffer += decoder.decode(value, { stream: true });
                  const lines = buffer.split(/\r?\n/);
                  buffer = lines.pop() ?? '';
                  for (const ln of lines) {
                    await parseAndSendSerialLine(ln, deviceId, label);
                  }
                }
              }
            } catch {
              if (serialActiveRef.current) {
                appendSerialLog('[USB] Serial read stream closed');
                void disconnectEsp32Usb();
              }
            }
          })();
        }

        if (!silentOnBusy) {
          toast.success('ESP32 DevKit is connected', {
            description: `${label} streaming live to ${deviceId}`,
          });
        }
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to open ESP32 USB serial port';
        if (err instanceof Error && err.name === 'SecurityError') {
          setUsbSerialBlocked(true);
          if (!silentOnBusy) {
            appendSerialLog('[USB] Blocked by preview iframe Permissions-Policy — click "Open in New Tab (USB)" to connect COM3.');
            toast.error('USB Serial is blocked inside embedded preview iframe — click "Open in New Tab (USB)" to connect COM3.');
          }
        } else if (!silentOnBusy) {
          appendSerialLog(`[USB ERR] ${msg}`);
          toast.error(msg);
        }
        return false;
      }
    },
    [appendSerialLog, disconnectEsp32Usb, forwardSerialPayload, parseAndSendSerialLine]
  );

  const connectEsp32Usb = useCallback(
    async (deviceId = 'MTG-ESP32-001') => {
      if (!usbSerialSupported) {
        toast.error('Web Serial USB requires Google Chrome or Microsoft Edge on desktop. Alternatively use Wi-Fi Mode B.');
        return false;
      }
      if (usbSerialConnected) {
        await disconnectEsp32Usb();
      }

      setUsbSerialConnecting(true);
      try {
        const serialApi = (navigator as NavigatorWithSerial).serial;
        if (!serialApi) throw new Error('Web Serial API unavailable');
        const port = await serialApi.requestPort();
        return await attachSerialPort(port, deviceId, false);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to open ESP32 USB serial port';
        if (err instanceof Error && err.name === 'NotFoundError') {
          toast.info('ESP32 USB port selection cancelled');
        } else if (err instanceof Error && err.name === 'SecurityError') {
          setUsbSerialBlocked(true);
          appendSerialLog('[USB] Blocked by preview iframe Permissions-Policy — click "Open in New Tab (USB)" to connect COM3.');
          toast.error('USB Serial is blocked inside embedded preview iframe — click "Open in New Tab (USB)" to connect COM3.');
        } else {
          appendSerialLog(`[USB ERR] ${msg}`);
          toast.error(msg);
        }
        return false;
      } finally {
        setUsbSerialConnecting(false);
      }
    },
    [appendSerialLog, attachSerialPort, disconnectEsp32Usb, usbSerialConnected, usbSerialSupported]
  );

  // Auto-reconnect already-paired ESP32 USB port when logged in on a top-level Chrome/Edge tab
  useEffect(() => {
    if (!authToken || !usbSerialSupported || isInIframe || usbSerialConnected || serialAutoAttemptedRef.current) {
      return;
    }
    const serialApi = (navigator as NavigatorWithSerial).serial;
    if (!serialApi?.getPorts) return;
    serialAutoAttemptedRef.current = true;

    void (async () => {
      try {
        const ports = await serialApi.getPorts!();
        const espPort =
          ports.find((p) => {
            const vid = p.getInfo?.()?.usbVendorId;
            return vid === 0x10c4 || vid === 0x1a86 || vid === 0x0403 || vid === 0x303a;
          }) || ports[0];
        if (espPort && !serialActiveRef.current) {
          await attachSerialPort(espPort, 'MTG-ESP32-001', true);
        }
      } catch {
        // Ignore if permissions policy disallows getPorts
      }
    })();
  }, [attachSerialPort, authToken, isInIframe, usbSerialConnected, usbSerialSupported]);

  useEffect(() => {
    return () => {
      serialActiveRef.current = false;
      if (serialHeartbeatRef.current) clearInterval(serialHeartbeatRef.current);
      if (serialVisibilityHandlerRef.current && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', serialVisibilityHandlerRef.current);
      }
    };
  }, []);

  const logout = useCallback(() => {
    void disconnectEsp32Usb();
    serialAutoAttemptedRef.current = false;
    setUsbSerialBlocked(false);
    wsRef.current?.close();
    setAuthToken(null);
    setCurrentUser(null);
    setState(null);
    setOfflineQueue([]);
    setNetworkSimulatedOffline(false);
    void fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'X-Requested-With': 'MediTemp-SPA' },
    }).catch(() => {});
    try {
      if (typeof window !== 'undefined' && window.location.pathname !== '/') {
        window.history.replaceState({}, '', '/');
      }
    } catch {
      // Ignore history errors
    }
    void refreshCatalog();
  }, [disconnectEsp32Usb, refreshCatalog]);

  const toggleSimulatedOffline = useCallback((offline: boolean) => {
    setNetworkSimulatedOffline(offline);
    if (offline) {
      const intervalSec = state?.settings.alarm_repeat_interval_seconds ?? 20;
      toast.warning('Weak Network / Offline Simulation Enabled', {
        description: `Local monitoring & ${intervalSec}s repeating buzzer continue; acknowledgments and issues will queue until back online.`,
      });
    }
  }, [state?.settings.alarm_repeat_interval_seconds]);

  const activeShipment = useMemo(() => {
    if (!state) return null;
    return (
      state.shipments.find((s) => s.id === state.active_shipment_id) ||
      state.shipments.find((s) => s.status === 'In Transit' || s.status === 'Alert') ||
      state.shipments[0] ||
      null
    );
  }, [state]);

  const activeMedicine = useMemo(() => {
    if (!state || !activeShipment) return state?.medicines[0] ?? null;
    return state.medicines.find((m) => m.id === activeShipment.medicine_id) || state.medicines[0] || null;
  }, [state, activeShipment]);

  const activeDevice = useMemo(() => {
    if (!state || !activeShipment) return state?.devices[0] ?? null;
    return state.devices.find((d) => d.id === activeShipment.device_id) || state.devices[0] || null;
  }, [state, activeShipment]);

  const activeReadings = useMemo(() => {
    if (!state || !activeShipment) return [];
    return state.readings.filter((r) => r.shipment_id === activeShipment.id);
  }, [state, activeShipment]);

  const activeExcursions = useMemo(() => {
    if (!state || !activeShipment) return [];
    return state.excursions.filter((e) => e.shipment_id === activeShipment.id);
  }, [state, activeShipment]);

  const activeAlerts = useMemo(() => {
    if (!state) return [];
    return state.alerts;
  }, [state]);

  const unacknowledgedCount = useMemo(() => {
    return activeAlerts.filter((a) => !a.acknowledged).length;
  }, [activeAlerts]);

  const evaluation = useMemo(() => {
    return evaluateTemperatureSafety({
      temperature: activeDevice?.current_temperature ?? null,
      sensorConnected: activeDevice?.sensor_connected ?? false,
      lastTimestamp: activeDevice?.last_seen ?? null,
      staleTimeoutSeconds: state?.settings.stale_timeout_seconds ?? 20,
      profile: activeMedicine,
      deviceConnectionStatus: activeDevice?.connection_status,
      nowMs,
    });
  }, [activeDevice, activeMedicine, state?.settings.stale_timeout_seconds, nowMs]);

  const excursionSummary = useMemo(() => {
    return computeExcursionSummary(activeExcursions, activeReadings, nowMs);
  }, [activeExcursions, activeReadings, nowMs]);

  const esp32ConnectedDevice = useMemo(() => {
    if (!state) return null;
    if (usbSerialConnected) {
      return state.devices.find((d) => d.id === usbSerialDeviceId) ?? activeDevice ?? state.devices[0] ?? null;
    }
    const staleThresholdMs = Math.max(90_000, (state.settings.stale_timeout_seconds ?? 20) * 1000);
    const liveUsbDevice = state.devices.find(
      (d) =>
        d.network_status === 'USB_SERIAL_115200' &&
        d.connection_status !== 'OFFLINE' &&
        d.last_seen &&
        nowMs - Date.parse(d.last_seen) <= staleThresholdMs
    );
    if (liveUsbDevice) return liveUsbDevice;

    if (state.settings.operation_mode === 'LIVE_IOT') {
      const wifiDevice = state.devices.find(
        (d) =>
          (d.connection_status === 'ONLINE' || d.connection_status === 'SENSOR_DISCONNECTED') &&
          !d.wifi_status.includes('Simulated') &&
          !d.wifi_status.includes('Awaiting') &&
          d.last_seen &&
          nowMs - Date.parse(d.last_seen) <= (state.settings.stale_timeout_seconds ?? 20) * 1000
      );
      if (wifiDevice) return wifiDevice;
    }
    return null;
  }, [activeDevice, nowMs, state, usbSerialConnected, usbSerialDeviceId]);

  const isEsp32Connected = usbSerialConnected || Boolean(esp32ConnectedDevice);
  const esp32Transport: 'USB_SERIAL' | 'WIFI_HTTP' | null = usbSerialConnected
    ? 'USB_SERIAL'
    : esp32ConnectedDevice?.network_status === 'USB_SERIAL_115200'
    ? 'USB_SERIAL'
    : esp32ConnectedDevice
    ? 'WIFI_HTTP'
    : null;

  const triggerScenario = useCallback(
    async (scenario: string, shipmentId?: string) => {
      try {
        await apiCall('/api/demo/scenario', {
          method: 'POST',
          body: JSON.stringify({ scenario, shipment_id: shipmentId }),
        });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to run simulation scenario');
      }
    },
    [apiCall]
  );

  const setDemoTemperature = useCallback(
    async (temperature: number, shipmentId?: string) => {
      try {
        await apiCall('/api/demo/slider', {
          method: 'POST',
          body: JSON.stringify({ temperature, shipment_id: shipmentId }),
        });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to adjust simulated temperature');
      }
    },
    [apiCall]
  );

  const createMedicine = useCallback(
    async (data: Omit<MedicineProfile, 'id' | 'created_at'>) => {
      try {
        await apiCall('/api/medicines', { method: 'POST', body: JSON.stringify(data) });
        toast.success('Medicine profile created');
        return true;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to create medicine');
        return false;
      }
    },
    [apiCall]
  );

  const updateMedicine = useCallback(
    async (id: string, patch: Partial<MedicineProfile>) => {
      try {
        await apiCall(`/api/medicines/${id}`, { method: 'PUT', body: JSON.stringify(patch) });
        toast.success('Medicine profile updated');
        return true;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to update medicine');
        return false;
      }
    },
    [apiCall]
  );

  const deleteMedicine = useCallback(
    async (id: string) => {
      try {
        await apiCall(`/api/medicines/${id}`, { method: 'DELETE' });
        toast.success('Medicine profile deleted');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cannot delete profile';
        toast.error(msg);
        return { ok: false, error: msg };
      }
    },
    [apiCall]
  );

  const createShipment = useCallback(
    async (data: Omit<ShipmentRecord, 'id' | 'created_at'> & { start_immediately?: boolean }) => {
      try {
        await apiCall('/api/shipments', { method: 'POST', body: JSON.stringify(data) });
        toast.success(`Shipment ${data.shipment_code} created`);
        return true;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to create shipment');
        return false;
      }
    },
    [apiCall]
  );

  const updateShipment = useCallback(
    async (id: string, patch: Partial<ShipmentRecord>) => {
      try {
        await apiCall(`/api/shipments/${id}`, { method: 'PUT', body: JSON.stringify(patch) });
        toast.success('Shipment updated');
        return true;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to update shipment');
        return false;
      }
    },
    [apiCall]
  );

  const activateShipment = useCallback(
    async (id: string) => {
      try {
        await apiCall(`/api/shipments/${id}/activate`, { method: 'POST' });
        toast.success('Active monitoring switched to selected shipment');
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to activate shipment');
      }
    },
    [apiCall]
  );

  const startShipment = useCallback(
    async (id: string) => {
      try {
        await apiCall(`/api/shipments/${id}/start`, { method: 'POST' });
        toast.success('Shipment transit started');
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to start shipment');
      }
    },
    [apiCall]
  );

  const endShipment = useCallback(
    async (id: string, status: 'Delivered' | 'Completed' = 'Delivered') => {
      try {
        await apiCall(`/api/shipments/${id}/end`, { method: 'POST', body: JSON.stringify({ status }) });
        toast.success(`Shipment marked as ${status}`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to complete shipment');
      }
    },
    [apiCall]
  );

  const acknowledgeAlert = useCallback(
    async (id: string) => {
      const ackIso = new Date().toISOString();
      const tempAtAck = activeDevice?.current_temperature ?? null;

      if (!isOnline) {
        setOfflineQueue((prev) => [
          ...prev,
          {
            id: `q-${Date.now()}`,
            kind: 'ACK',
            payload: { alert_id: id, acknowledged_at: ackIso, temperature_at_ack: tempAtAck },
            created_at: ackIso,
          },
        ]);
        // Optimistically update local state so local repeating buzzer stops immediately
        setState((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            alerts: prev.alerts.map((a) =>
              a.id === id
                ? {
                    ...a,
                    acknowledged: true,
                    alarm_status: 'ACKNOWLEDGED',
                    acknowledged_by: currentUser?.name ?? 'Driver',
                    acknowledged_at: ackIso,
                    temperature_at_ack: tempAtAck,
                  }
                : a
            ),
            devices: prev.devices.map((d) => (d.id === activeDevice?.id ? { ...d, buzzer_active: false } : d)),
          };
        });
        toast.warning('Acknowledged locally (Offline Queue)', {
          description: 'Buzzer silenced. Acknowledgment will sync to Authority automatically when network returns.',
        });
        return;
      }

      try {
        await apiCall(`/api/alerts/${id}/acknowledge`, {
          method: 'POST',
          body: JSON.stringify({ acknowledged_by: currentUser?.name ?? 'Operator' }),
        });
        toast.success('Alarm acknowledged & repeating buzzer stopped');
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to acknowledge alarm');
      }
    },
    [activeDevice?.current_temperature, activeDevice?.id, apiCall, currentUser?.name, isOnline]
  );

  const clearResolvedAlerts = useCallback(async () => {
    try {
      const res = (await apiCall('/api/alerts/clear-resolved', { method: 'POST' })) as { removed: number };
      toast.success(`Cleared ${res.removed} resolved warning/sensor logs (critical excursions preserved)`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to clear resolved alerts');
    }
  }, [apiCall]);

  const reportIssue = useCallback(
    async (params: {
      shipmentId: string;
      category: DriverIssueReport['category'];
      message: string;
      latitude?: number | null;
      longitude?: number | null;
    }) => {
      if (!isOnline) {
        const nowIso = new Date().toISOString();
        setOfflineQueue((prev) => [
          ...prev,
          {
            id: `q-${Date.now()}`,
            kind: 'ISSUE',
            payload: {
              shipment_id: params.shipmentId,
              category: params.category,
              message: params.message,
              latitude: params.latitude ?? null,
              longitude: params.longitude ?? null,
            },
            created_at: nowIso,
          },
        ]);
        toast.warning('Issue queued offline — will transmit to Organization Authority once connected');
        return true;
      }

      try {
        await apiCall('/api/issues', {
          method: 'POST',
          body: JSON.stringify({
            shipment_id: params.shipmentId,
            category: params.category,
            message: params.message,
            latitude: params.latitude ?? null,
            longitude: params.longitude ?? null,
          }),
        });
        toast.success('Issue report transmitted to Organization Authority');
        return true;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to submit issue');
        return false;
      }
    },
    [apiCall, isOnline]
  );

  const resolveIssue = useCallback(
    async (issueId: string) => {
      try {
        await apiCall(`/api/issues/${issueId}/resolve`, { method: 'POST' });
        toast.success('Field issue marked resolved');
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to resolve field issue');
      }
    },
    [apiCall]
  );

  const createUser = useCallback(
    async (data: {
      name: string;
      email: string;
      role: UserRole;
      phone: string;
      assigned_state: string;
      password?: string;
      require_change?: boolean;
    }) => {
      try {
        await apiCall('/api/users', { method: 'POST', body: JSON.stringify(data) });
        toast.success(`User ${data.name} added`);
        return true;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to create user');
        return false;
      }
    },
    [apiCall]
  );

  const setUserPassword = useCallback(
    async (userId: string, password: string, requireChange = true) => {
      try {
        await apiCall(`/api/users/${userId}/password`, {
          method: 'PUT',
          body: JSON.stringify({ password, require_change: requireChange }),
        });
        toast.success(
          requireChange
            ? 'Initial account password updated (first-login change enforced)'
            : 'Account password updated'
        );
        await refreshCatalog();
        return true;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to update password');
        return false;
      }
    },
    [apiCall, refreshCatalog]
  );

  const issueUserSetupToken = useCallback(
    async (userId: string) => {
      try {
        const data = (await apiCall(`/api/users/${userId}/setup-token`, {
          method: 'POST',
        })) as { ok: boolean; token: string; expires_at: string; email: string };
        return data;
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to generate setup link',
        };
      }
    },
    [apiCall]
  );

  const sendDeviceCommand = useCallback(
    async (deviceId: string, command: string) => {
      try {
        await apiCall(`/api/devices/${deviceId}/command`, {
          method: 'POST',
          body: JSON.stringify({ command }),
        });
        return true;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to send device command');
        return false;
      }
    },
    [apiCall]
  );

  const rotateDeviceToken = useCallback(
    async (deviceId: string) => {
      const res = (await apiCall(`/api/devices/${deviceId}/rotate-token`, { method: 'POST' })) as { token: string };
      toast.success('New device token generated — copy it now');
      return res.token;
    },
    [apiCall]
  );

  const updateDevice = useCallback(
    async (deviceId: string, patch: Partial<DeviceRecord>) => {
      await apiCall(`/api/devices/${deviceId}`, { method: 'PUT', body: JSON.stringify(patch) });
      toast.success('Device settings saved');
    },
    [apiCall]
  );

  const updateSettings = useCallback(
    async (patch: Partial<SystemSettings>) => {
      try {
        await apiCall('/api/settings', { method: 'PUT', body: JSON.stringify(patch) });
        return true;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to update settings');
        return false;
      }
    },
    [apiCall]
  );

  const fetchPassportDetail = useCallback(
    async (passportOrShipmentId: string): Promise<PassportDetailPayload | null> => {
      try {
        const res = (await apiCall(`/api/passports/${encodeURIComponent(passportOrShipmentId)}`)) as PassportDetailPayload;
        return res;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Unable to load Digital Evidence Passport');
        return null;
      }
    },
    [apiCall]
  );

  const ensurePassport = useCallback(
    async (shipmentId: string): Promise<DigitalEvidencePassport | null> => {
      try {
        const res = (await apiCall('/api/passports/ensure', {
          method: 'POST',
          body: JSON.stringify({ shipment_id: shipmentId }),
        })) as { passport: DigitalEvidencePassport; created: boolean };
        toast.success(
          res.created
            ? `Digital Evidence Passport ${res.passport.id} generated`
            : `Linked existing Passport ${res.passport.id}`
        );
        return res.passport;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to generate passport');
        return null;
      }
    },
    [apiCall]
  );

  const recordPassportMilestone = useCallback(
    async (
      passportId: string,
      params: { event_type: 'PACKED' | 'DISPATCH_CONFIRMED' | 'ROUTE_CHANGE' | 'DELAY_EVENT'; title: string; detail?: string }
    ) => {
      try {
        await apiCall(`/api/passports/${encodeURIComponent(passportId)}/milestones`, {
          method: 'POST',
          body: JSON.stringify(params),
        });
        toast.success('Supply-chain milestone logged in Passport timeline');
        return true;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to record milestone');
        return false;
      }
    },
    [apiCall]
  );

  const recordManualTemperature = useCallback(
    async (
      passportId: string,
      params: { temperature: number; recorded_at?: string; notes?: string }
    ) => {
      try {
        await apiCall(`/api/passports/${encodeURIComponent(passportId)}/manual-reading`, {
          method: 'POST',
          body: JSON.stringify(params),
        });
        toast.success('Manual temperature observation recorded (tagged MANUAL_ENTRY)');
        return true;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to log manual reading');
        return false;
      }
    },
    [apiCall]
  );

  const uploadPassportDocument = useCallback(
    async (
      passportId: string,
      params: {
        document_type: PassportDocumentType;
        file_name: string;
        mime_type: string;
        content_base64: string;
        notes?: string;
      }
    ): Promise<Omit<EvidenceDocumentRecord, 'storage_key'> | null> => {
      try {
        const doc = (await apiCall(`/api/passports/${encodeURIComponent(passportId)}/documents`, {
          method: 'POST',
          body: JSON.stringify(params),
        })) as Omit<EvidenceDocumentRecord, 'storage_key'>;
        toast.success(`Uploaded ${doc.file_name} to Passport evidence`);
        return doc;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to upload evidence document');
        return null;
      }
    },
    [apiCall]
  );

  const downloadPassportDocument = useCallback(
    async (passportId: string, docId: string, fileName: string) => {
      try {
        const headers: Record<string, string> = { 'X-Requested-With': 'MediTemp-SPA' };
        if (authTokenRef.current) {
          headers.Authorization = `Bearer ${authTokenRef.current}`;
        }
        const res = await fetch(
          `/api/passports/${encodeURIComponent(passportId)}/documents/${encodeURIComponent(docId)}/download`,
          { credentials: 'include', headers }
        );
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Document download failed');
        }
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to download document');
      }
    },
    []
  );

  const verifyPassport = useCallback(
    async (passportId: string, params: { status: PassportVerificationStatus; notes: string }) => {
      try {
        await apiCall(`/api/passports/${encodeURIComponent(passportId)}/verify`, {
          method: 'POST',
          body: JSON.stringify(params),
        });
        toast.success(`Passport verification updated to ${params.status.replaceAll('_', ' ')}`);
        return true;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to submit verification decision');
        return false;
      }
    },
    [apiCall]
  );

  const generatePassportAiRisk = useCallback(
    async (
      passportId: string
    ): Promise<{ ok: true; summary: PassportAiSummary } | { ok: false; error: string }> => {
      try {
        const summary = (await apiCall(`/api/passports/${encodeURIComponent(passportId)}/ai-risk`, {
          method: 'POST',
        })) as PassportAiSummary;
        toast.success('Advisory AI Risk Summary generated');
        return { ok: true, summary };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to generate AI risk summary';
        toast.error(msg);
        return { ok: false, error: msg };
      }
    },
    [apiCall]
  );

  return (
    <MediTempContext.Provider
      value={{
        state,
        authCatalog,
        authToken,
        currentUser,
        loading,
        wsConnected,
        isOnline,
        networkSimulatedOffline,
        offlineQueue,
        nowMs,
        activeShipment,
        activeMedicine,
        activeDevice,
        activeReadings,
        activeExcursions,
        activeAlerts,
        unacknowledgedCount,
        evaluation,
        excursionSummary,
        isEsp32Connected,
        esp32Transport,
        esp32ConnectedDevice,
        isInIframe,
        usbSerialSupported,
        usbSerialBlocked,
        usbSerialConnected,
        usbSerialConnecting,
        usbSerialPortLabel,
        usbSerialLogs,
        connectEsp32Usb,
        disconnectEsp32Usb,
        loginWithPassword,
        claimAdminPassword,
        changeOwnPassword,
        setupWithToken,
        logout,
        refreshCatalog,
        saveThemePreference,
        geocodeAddress,
        fetchRoute,
        toggleSimulatedOffline,
        syncOfflineNow,
        triggerScenario,
        setDemoTemperature,
        createMedicine,
        updateMedicine,
        deleteMedicine,
        createShipment,
        updateShipment,
        activateShipment,
        startShipment,
        endShipment,
        acknowledgeAlert,
        clearResolvedAlerts,
        reportIssue,
        resolveIssue,
        createUser,
        setUserPassword,
        issueUserSetupToken,
        sendDeviceCommand,
        rotateDeviceToken,
        updateDevice,
        updateSettings,
        fetchPassportDetail,
        ensurePassport,
        recordPassportMilestone,
        recordManualTemperature,
        uploadPassportDocument,
        downloadPassportDocument,
        verifyPassport,
        generatePassportAiRisk,
      }}
    >
      {children}
    </MediTempContext.Provider>
  );
}

export function useMediTemp() {
  const ctx = useContext(MediTempContext);
  if (!ctx) throw new Error('useMediTemp must be used within MediTempProvider');
  return ctx;
}
