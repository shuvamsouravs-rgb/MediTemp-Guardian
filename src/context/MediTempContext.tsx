import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertRecord,
  DeviceRecord,
  ExcursionRecord,
  ExcursionSummary,
  MedicineProfile,
  SafetyEvaluation,
  ShipmentRecord,
  SystemSettings,
  TemperatureReading,
  computeExcursionSummary,
  evaluateTemperatureSafety,
} from '@/shared/safety';

export interface ClientDeviceRecord extends DeviceRecord {
  has_token_configured?: boolean;
}

export interface UserSession {
  id: string;
  name: string;
  email: string;
  role: 'driver' | 'dispatcher' | 'admin' | 'qa_auditor';
}

export interface AppStatePayload {
  users: UserSession[];
  medicines: MedicineProfile[];
  devices: ClientDeviceRecord[];
  shipments: ShipmentRecord[];
  readings: TemperatureReading[];
  alerts: AlertRecord[];
  excursions: ExcursionRecord[];
  settings: SystemSettings;
  active_shipment_id: string;
}

interface MediTempContextValue {
  state: AppStatePayload | null;
  loading: boolean;
  wsConnected: boolean;
  nowMs: number;
  currentUser: UserSession;
  setCurrentUserRole: (userId: string) => void;
  activeShipment: ShipmentRecord | null;
  activeMedicine: MedicineProfile | null;
  activeDevice: ClientDeviceRecord | null;
  activeReadings: TemperatureReading[];
  activeExcursions: ExcursionRecord[];
  activeAlerts: AlertRecord[];
  unacknowledgedCount: number;
  evaluation: SafetyEvaluation;
  excursionSummary: ExcursionSummary;
  // Actions
  triggerScenario: (scenario: string) => Promise<void>;
  setDemoTemperature: (temp: number) => Promise<void>;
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
  sendDeviceCommand: (deviceId: string, command: string) => Promise<void>;
  rotateDeviceToken: (deviceId: string) => Promise<string | null>;
  updateDevice: (deviceId: string, patch: Partial<DeviceRecord>) => Promise<void>;
  updateSettings: (patch: Partial<SystemSettings>) => Promise<void>;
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
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.32);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.34);
  } catch {
    // Ignore audio context autoplay restrictions
  }
}

export function MediTempProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppStatePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedUserId, setSelectedUserId] = useState<string>('usr-driver-01');
  const seenAlertIds = useRef<Set<string>>(new Set());
  const soundEnabledRef = useRef(true);

  useEffect(() => {
    soundEnabledRef.current = state?.settings.sound_alerts_enabled ?? true;
  }, [state?.settings.sound_alerts_enabled]);

  // 1-second clock for continuous excursion duration timers & stale-data detection
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Initial state hydration
  useEffect(() => {
    let cancelled = false;
    fetch('/api/state')
      .then((res) => res.json())
      .then((data: AppStatePayload) => {
        if (cancelled) return;
        for (const a of data.alerts) {
          seenAlertIds.current.add(a.id);
        }
        setState(data);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Real-time WebSocket stream
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let closedByUnmount = false;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${protocol}//${window.location.host}/ws`);

      ws.onopen = () => {
        setWsConnected(true);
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
            setState(nextState);
            setLoading(false);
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
                toast.warning(`Approaching Limit: ${alert.temperature !== null ? `${alert.temperature.toFixed(1)}°C` : ''}`, {
                  description: alert.driver_guidance,
                  duration: 5000,
                });
              }
            }
          }
        } catch {
          // Ignore malformed ws messages
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByUnmount) {
          reconnectTimer = setTimeout(connect, 2000);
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
  }, []);

  const currentUser = useMemo<UserSession>(() => {
    const found = state?.users.find((u) => u.id === selectedUserId);
    return (
      found ||
      state?.users[0] || {
        id: 'usr-driver-01',
        name: 'Marcus Vance',
        email: 'm.vance@meditemp.local',
        role: 'driver',
      }
    );
  }, [state?.users, selectedUserId]);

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

  const apiCall = useCallback(async (url: string, options?: RequestInit) => {
    const res = await fetch(url, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Request failed');
    }
    return data;
  }, []);

  const triggerScenario = useCallback(async (scenario: string) => {
    await apiCall('/api/demo/scenario', { method: 'POST', body: JSON.stringify({ scenario }) });
  }, [apiCall]);

  const setDemoTemperature = useCallback(async (temperature: number) => {
    await apiCall('/api/demo/slider', { method: 'POST', body: JSON.stringify({ temperature }) });
  }, [apiCall]);

  const createMedicine = useCallback(async (data: Omit<MedicineProfile, 'id' | 'created_at'>) => {
    try {
      await apiCall('/api/medicines', { method: 'POST', body: JSON.stringify(data) });
      toast.success('Medicine profile created');
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create medicine');
      return false;
    }
  }, [apiCall]);

  const updateMedicine = useCallback(async (id: string, patch: Partial<MedicineProfile>) => {
    try {
      await apiCall(`/api/medicines/${id}`, { method: 'PUT', body: JSON.stringify(patch) });
      toast.success('Medicine profile updated');
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update medicine');
      return false;
    }
  }, [apiCall]);

  const deleteMedicine = useCallback(async (id: string) => {
    try {
      await apiCall(`/api/medicines/${id}`, { method: 'DELETE' });
      toast.success('Medicine profile deleted');
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cannot delete profile';
      toast.error(msg);
      return { ok: false, error: msg };
    }
  }, [apiCall]);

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

  const updateShipment = useCallback(async (id: string, patch: Partial<ShipmentRecord>) => {
    try {
      await apiCall(`/api/shipments/${id}`, { method: 'PUT', body: JSON.stringify(patch) });
      toast.success('Shipment updated');
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update shipment');
      return false;
    }
  }, [apiCall]);

  const activateShipment = useCallback(async (id: string) => {
    await apiCall(`/api/shipments/${id}/activate`, { method: 'POST' });
    toast.success('Active monitoring switched to selected shipment');
  }, [apiCall]);

  const startShipment = useCallback(async (id: string) => {
    await apiCall(`/api/shipments/${id}/start`, { method: 'POST' });
    toast.success('Shipment monitoring started');
  }, [apiCall]);

  const endShipment = useCallback(async (id: string, status: 'Delivered' | 'Completed' = 'Completed') => {
    await apiCall(`/api/shipments/${id}/end`, { method: 'POST', body: JSON.stringify({ status }) });
    toast.success(`Shipment marked as ${status}`);
  }, [apiCall]);

  const acknowledgeAlert = useCallback(async (id: string) => {
    await apiCall(`/api/alerts/${id}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify({ acknowledged_by: currentUser.name }),
    });
    toast.success('Alert acknowledged & alarm silenced');
  }, [apiCall, currentUser.name]);

  const clearResolvedAlerts = useCallback(async () => {
    const res = (await apiCall('/api/alerts/clear-resolved', { method: 'POST' })) as { removed: number };
    toast.success(`Cleared ${res.removed} resolved warning/sensor logs (critical excursions preserved)`);
  }, [apiCall]);

  const sendDeviceCommand = useCallback(async (deviceId: string, command: string) => {
    await apiCall(`/api/devices/${deviceId}/command`, {
      method: 'POST',
      body: JSON.stringify({ command }),
    });
  }, [apiCall]);

  const rotateDeviceToken = useCallback(async (deviceId: string) => {
    const res = (await apiCall(`/api/devices/${deviceId}/rotate-token`, { method: 'POST' })) as { token: string };
    toast.success('New device token generated — copy it now');
    return res.token;
  }, [apiCall]);

  const updateDevice = useCallback(async (deviceId: string, patch: Partial<DeviceRecord>) => {
    await apiCall(`/api/devices/${deviceId}`, { method: 'PUT', body: JSON.stringify(patch) });
    toast.success('Device settings saved');
  }, [apiCall]);

  const updateSettings = useCallback(async (patch: Partial<SystemSettings>) => {
    await apiCall('/api/settings', { method: 'PUT', body: JSON.stringify(patch) });
  }, [apiCall]);

  return (
    <MediTempContext.Provider
      value={{
        state,
        loading,
        wsConnected,
        nowMs,
        currentUser,
        setCurrentUserRole: setSelectedUserId,
        activeShipment,
        activeMedicine,
        activeDevice,
        activeReadings,
        activeExcursions,
        activeAlerts,
        unacknowledgedCount,
        evaluation,
        excursionSummary,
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
        sendDeviceCommand,
        rotateDeviceToken,
        updateDevice,
        updateSettings,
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
