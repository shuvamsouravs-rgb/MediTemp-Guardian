import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Cpu,
  ExternalLink,
  FileCheck2,
  Flag,
  LogOut,
  MapPin,
  Moon,
  Navigation,
  Phone,
  Play,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Truck,
  Usb,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import { useTheme } from '@/src/context/ThemeContext';
import { TemperatureGauge } from '@/src/components/TemperatureGauge';
import { NortheastMap } from '@/src/components/NortheastMap';
import { PassportDetailView } from '@/src/components/PassportDetailView';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import { Textarea } from '@/src/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/src/components/ui/select';
import { DriverIssueReport, formatDuration } from '@/shared/safety';
import { formatISTDateTime, formatISTTime } from '@/shared/northeast';

type DriverTab = 'home' | 'route' | 'passport' | 'issue';

interface DriverPortalPageProps {
  initialPassportId?: string | null;
  onOpenPublicVerify?: (url: string) => void;
}

export const DriverPortalPage: React.FC<DriverPortalPageProps> = ({
  initialPassportId,
  onOpenPublicVerify,
}) => {
  const {
    state,
    currentUser,
    activeShipment,
    activeMedicine,
    activeDevice,
    activeAlerts,
    evaluation,
    excursionSummary,
    isOnline,
    wsConnected,
    networkSimulatedOffline,
    offlineQueue,
    nowMs,
    isEsp32Connected,
    esp32Transport,
    esp32ConnectedDevice,
    isInIframe,
    usbSerialSupported,
    usbSerialBlocked,
    usbSerialConnected,
    usbSerialConnecting,
    connectEsp32Usb,
    disconnectEsp32Usb,
    logout,
    saveThemePreference,
    activateShipment,
    startShipment,
    endShipment,
    acknowledgeAlert,
    reportIssue,
    triggerScenario,
    toggleSimulatedOffline,
    syncOfflineNow,
  } = useMediTemp();
  const { resolvedTheme } = useTheme();

  const [tab, setTab] = useState<DriverTab>('home');
  const [contactOpen, setContactOpen] = useState(false);
  const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);
  const [showSimDrawer, setShowSimDrawer] = useState(false);

  const [issueCategory, setIssueCategory] = useState<DriverIssueReport['category']>('REEFER_FAULT');
  const [issueMessage, setIssueMessage] = useState('');
  const [submittingIssue, setSubmittingIssue] = useState(false);

  const org = state?.organizations?.[0];
  const assignedShipments = state?.shipments ?? [];
  const isDemo = state?.settings.operation_mode === 'DEMO';

  const activePassportSummary = useMemo(() => {
    if (!activeShipment || !state?.passport_summaries) return null;
    return state.passport_summaries.find((p) => p.passport.shipment_id === activeShipment.id) ?? null;
  }, [activeShipment, state?.passport_summaries]);

  React.useEffect(() => {
    if (initialPassportId) {
      setTab('passport');
    }
  }, [initialPassportId]);

  const unackCritical = useMemo(() => {
    if (!activeShipment) return null;
    return (
      activeAlerts.find(
        (a) =>
          a.shipment_id === activeShipment.id &&
          a.severity === 'CRITICAL' &&
          !a.acknowledged &&
          a.alarm_status === 'ACTIVE'
      ) || null
    );
  }, [activeAlerts, activeShipment]);

  const anyUnackAlert = useMemo(() => {
    if (!activeShipment) return null;
    return activeAlerts.find((a) => a.shipment_id === activeShipment.id && !a.acknowledged) || null;
  }, [activeAlerts, activeShipment]);

  const ackedOngoingCritical = useMemo(() => {
    if (!activeShipment || evaluation.status !== 'CRITICAL') return null;
    return (
      activeAlerts.find(
        (a) =>
          a.shipment_id === activeShipment.id &&
          a.severity === 'CRITICAL' &&
          a.acknowledged &&
          a.alarm_status === 'ACKNOWLEDGED'
      ) || null
    );
  }, [activeAlerts, activeShipment, evaluation.status]);

  const repeatCountdownSec = useMemo(() => {
    if (!unackCritical) return null;
    const intervalSec =
      unackCritical.repeat_interval_seconds ?? state?.settings.alarm_repeat_interval_seconds ?? 20;
    const lastMs = unackCritical.last_triggered_at
      ? Date.parse(unackCritical.last_triggered_at)
      : Date.parse(unackCritical.created_at);
    const elapsed = Math.max(0, Math.floor((nowMs - lastMs) / 1000));
    return Math.max(0, intervalSec - (elapsed % intervalSec));
  }, [unackCritical, state?.settings.alarm_repeat_interval_seconds, nowMs]);

  const gps = activeDevice?.last_gps ?? null;
  const gpsUnavailable =
    !gps ||
    !gps.gps_fix ||
    gps.gps_status === 'UNAVAILABLE' ||
    !activeDevice?.gps_module_connected;
  const gpsStale = !gpsUnavailable && (!isOnline || activeDevice?.connection_status === 'DATA_STALE');

  const statusVisual =
    evaluation.status === 'SAFE'
      ? {
          badge: 'GREEN — SAFE',
          border: 'border-[#A7E8CB] dark:border-emerald-500/45 bg-[#E3F8EE] dark:bg-emerald-500/10',
          text: 'text-[#14532D] dark:text-emerald-300',
          icon: <ShieldCheck className="h-7 w-7 text-[#16A34A] dark:text-emerald-400 shrink-0" />,
        }
      : evaluation.status === 'WARNING'
      ? {
          badge: 'ORANGE — APPROACHING LIMIT',
          border: 'border-[#FCD4AF] dark:border-amber-500/55 bg-[#FFF0E3] dark:bg-amber-500/15',
          text: 'text-[#9A3412] dark:text-amber-300',
          icon: <AlertTriangle className="h-7 w-7 text-[#D97706] dark:text-amber-400 shrink-0" />,
        }
      : evaluation.status === 'CRITICAL'
      ? {
          badge: 'RED — CRITICAL EXCURSION',
          border: 'border-[#E5484D]/80 dark:border-red-500/80 bg-[#FEECEC] dark:bg-red-950/60 shadow-[0_0_24px_rgba(229,72,77,0.22)] dark:shadow-[0_0_24px_rgba(239,68,68,0.22)]',
          text: 'text-[#991B1B] dark:text-red-200',
          icon: <AlertOctagon className="h-7 w-7 text-[#E5484D] dark:text-red-400 shrink-0" />,
        }
      : {
          badge: 'GRAY — SENSOR UNAVAILABLE',
          border: 'border-[#D3C4FF] dark:border-slate-400/50 bg-[#F0EBFF] dark:bg-slate-800/40',
          text: 'text-[#4C1D95] dark:text-slate-300',
          icon: <WifiOff className="h-7 w-7 text-[#7C3AED] dark:text-slate-400 shrink-0" />,
        };

  const shipmentGpsTrail = useMemo(() => {
    if (!state?.gps_trails || !activeShipment) return [];
    return state.gps_trails.filter((g) => g.shipment_id === activeShipment.id);
  }, [state?.gps_trails, activeShipment]);

  const handleIssueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShipment || !issueMessage.trim()) return;
    setSubmittingIssue(true);
    const ok = await reportIssue({
      shipmentId: activeShipment.id,
      category: issueCategory,
      message: issueMessage,
      latitude: gps?.latitude ?? null,
      longitude: gps?.longitude ?? null,
    });
    setSubmittingIssue(false);
    if (ok) {
      setIssueMessage('');
      setTab('home');
    }
  };

  return (
    <div className="min-h-screen cold-chain-lattice text-[var(--mt-text)] pb-24 lg:pb-8">
      {/* Compact Sticky Driver Header */}
      <header className="sticky top-0 z-30 h-14 border-b border-[var(--mt-border)] bg-[#FFFFFF]/95 dark:bg-[var(--mt-surface-solid)]/90 backdrop-blur-md px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-xl dark:rounded-lg bg-[#EAF4FF] dark:bg-[var(--mt-accent-soft)] border border-[#BBD9FF] dark:border-[var(--mt-border-strong)] flex items-center justify-center text-[#4169E1] dark:text-[var(--mt-accent-text)] shrink-0">
            <Truck className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold font-display text-[var(--mt-text)] truncate">
              MediTemp Driver Portal
            </p>
            <p className="text-[11px] text-[var(--mt-text-subtle)] truncate">
              {currentUser?.name} · {activeShipment?.shipment_code ?? 'No Shipment'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <nav className="hidden lg:flex items-center gap-1 mr-1" aria-label="Driver Navigation">
            {(
              [
                { id: 'home', label: 'Monitor' },
                { id: 'route', label: 'Route & GPS' },
                { id: 'passport', label: 'Evidence Passport' },
                { id: 'issue', label: 'Report Issue' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`px-3.5 py-2 rounded-xl dark:rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  tab === item.id
                    ? 'bg-[#4169E1] text-white border border-[#4169E1] shadow-sm dark:bg-[var(--mt-accent-soft)] dark:text-[var(--mt-accent-text)] dark:border-[var(--mt-border-strong)] dark:shadow-none'
                    : 'text-[var(--mt-text-muted)] hover:bg-[#EAF4FF] dark:hover:bg-[var(--mt-surface-hover)] hover:text-[#172554] dark:hover:text-[var(--mt-text)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <Button
            size="sm"
            variant="outline"
            onClick={() => void saveThemePreference(resolvedTheme === 'dark' ? 'light' : 'dark')}
            aria-label="Toggle Light and Dark Theme"
            title={resolvedTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4 text-[#4169E1]" />
            )}
          </Button>

          <Button size="sm" variant="ghost" onClick={logout} title="Sign Out">
            <LogOut className="h-4 w-4" />
            <span className="hidden sm:inline">Sign Out</span>
          </Button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-4 sm:p-6 space-y-5">
        {/* ESP32 DevKit Connection Status Banner */}
        {isEsp32Connected ? (
          <div className="rounded-xl border border-emerald-500/50 bg-emerald-50 dark:bg-emerald-950/35 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
                <Cpu className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div>
                <p className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>ESP32 DevKit is connected</span>
                </p>
                <p className="text-emerald-800/85 dark:text-emerald-300/85 font-mono">
                  {esp32ConnectedDevice?.id ?? activeDevice?.id ?? 'MTG-ESP32-001'} ·{' '}
                  {esp32Transport === 'USB_SERIAL' ? 'USB Serial (115200 baud)' : 'Wi-Fi Live IoT'}
                  {esp32ConnectedDevice?.sensor_connected && esp32ConnectedDevice.current_temperature !== null
                    ? ` · DS18B20: ${esp32ConnectedDevice.current_temperature.toFixed(1)} °C`
                    : ''}
                </p>
              </div>
            </div>
            {usbSerialConnected && (
              <Button size="sm" variant="outline" onClick={() => void disconnectEsp32Usb()}>
                Disconnect USB
              </Button>
            )}
          </div>
        ) : (
          !isDemo && (
            <div className="rounded-xl border border-[var(--mt-border)] bg-[var(--mt-surface-solid)] p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5">
                <Cpu className="h-5 w-5 text-[var(--mt-text-subtle)] shrink-0" />
                <div>
                  <p className="font-semibold text-[var(--mt-text)]">ESP32 DevKit Not Connected</p>
                  <p className="text-[var(--mt-text-muted)]">
                    Awaiting live Wi-Fi telemetry from {activeDevice?.id ?? 'MTG-ESP32-001'} or direct USB serial connection.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {usbSerialSupported && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={usbSerialConnecting}
                    onClick={() => void connectEsp32Usb(activeDevice?.id ?? 'MTG-ESP32-001')}
                  >
                    <Usb className="h-3.5 w-3.5" />
                    {usbSerialConnecting ? 'Connecting...' : 'Connect ESP32 DevKit (USB)'}
                  </Button>
                )}
                {(isInIframe || usbSerialBlocked || !usbSerialSupported) && (
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-500/45 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 text-xs font-semibold transition-colors"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open in New Tab (USB)
                  </a>
                )}
              </div>
            </div>
          )
        )}

        {/* Offline / Weak Network Connectivity Banner */}
        {(!isOnline || offlineQueue.length > 0) && (
          <div className="rounded-2xl dark:rounded-xl border border-[#FCD4AF] dark:border-amber-500/50 bg-[#FFF0E3] dark:bg-amber-950/40 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <WifiOff className="h-5 w-5 text-[#D97706] dark:text-amber-400 shrink-0" />
              <div>
                <p className="font-semibold text-[#9A3412] dark:text-amber-200">
                  {!isOnline
                    ? 'Weak / Disconnected Internet — Local Cold-Chain Protection Active'
                    : 'Connectivity Restored — Syncing Queued Records'}
                </p>
                <p className="text-[#9A3412]/85 dark:text-amber-200/80">
                  Local {state?.settings.alarm_repeat_interval_seconds ?? 20}s buzzer &amp; temperature safety monitoring continue normally. Queued events:{' '}
                  <span className="font-mono font-bold">{offlineQueue.length}</span>
                </p>
              </div>
            </div>
            {isOnline && offlineQueue.length > 0 && (
              <Button size="sm" variant="warning" onClick={syncOfflineNow}>
                <RefreshCw className="h-3.5 w-3.5" />
                Sync Now
              </Button>
            )}
          </div>
        )}

        {/* FULL-WIDTH CRITICAL TEMPERATURE EXCURSION BANNER */}
        {(evaluation.status === 'CRITICAL' || unackCritical) && (
          <div
            role="alert"
            className="rounded-2xl border-2 border-[#E5484D] dark:border-red-500 bg-[#E5484D] dark:bg-red-950/90 text-white p-4 sm:p-5 space-y-4 shadow-[0_0_36px_rgba(229,72,77,0.34)] dark:shadow-[0_0_36px_rgba(239,68,68,0.38)]"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <ShieldAlert className="h-9 w-9 text-red-100 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-xs font-mono font-bold text-red-100">
                    CRITICAL TEMPERATURE EXCURSION · {activeShipment?.shipment_code}
                  </p>
                  <h1 className="text-xl sm:text-2xl font-extrabold font-display text-white">
                    {activeDevice?.current_temperature !== null && activeDevice?.current_temperature !== undefined
                      ? `Cargo at ${activeDevice.current_temperature.toFixed(1)} °C`
                      : 'Critical Cargo Threshold Breach'}
                  </h1>
                  <p className="text-xs sm:text-sm text-red-50">
                    Required Safe Range:{' '}
                    <span className="font-mono font-bold">
                      {activeMedicine
                        ? `${activeMedicine.min_temperature.toFixed(1)}°C to ${activeMedicine.max_temperature.toFixed(1)}°C`
                        : '2.0°C to 8.0°C'}
                    </span>{' '}
                    · Outside Safe Limits For:{' '}
                    <span className="font-mono font-bold">
                      {formatDuration(
                        excursionSummary.activeExcursion?.duration_seconds ??
                          excursionSummary.totalExcursionSeconds
                      )}
                    </span>
                  </p>
                </div>
              </div>

              {unackCritical ? (
                <div className="shrink-0 flex flex-col items-stretch sm:items-end gap-1.5">
                  <Button
                    size="lg"
                    variant="destructive"
                    className="min-h-[56px] px-6 text-base font-bold bg-white text-red-700 hover:bg-red-50 dark:bg-red-600 dark:text-white dark:hover:bg-red-500 border-2 border-white/80 shadow-lg cursor-pointer"
                    onClick={() => acknowledgeAlert(unackCritical.id)}
                  >
                    <BellRing className="h-5 w-5" />
                    ACKNOWLEDGE ALARM
                  </Button>
                  <p className="text-[11px] font-mono text-red-100 text-center sm:text-right">
                    {unackCritical.repeat_interval_seconds ?? state?.settings.alarm_repeat_interval_seconds ?? 20}s Repeating Buzzer Active · Repeat #{unackCritical.repeat_count ?? 1} · Next beep in{' '}
                    {repeatCountdownSec ?? unackCritical.repeat_interval_seconds ?? state?.settings.alarm_repeat_interval_seconds ?? 20}s
                  </p>
                </div>
              ) : (
                ackedOngoingCritical && (
                  <div className="rounded-xl bg-black/25 border border-white/30 px-4 py-2.5 text-xs text-white shrink-0">
                    <p className="font-semibold flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                      Alarm Acknowledged at {formatISTTime(ackedOngoingCritical.acknowledged_at)}
                    </p>
                    <p className="text-red-100 mt-0.5">
                      Buzzer silenced — cargo still outside safe limits!
                    </p>
                  </div>
                )
              )}
            </div>

            <div className="rounded-xl bg-black/25 border border-white/25 p-3 text-xs sm:text-sm text-red-50">
              <strong className="text-white">Immediate Driver Action:</strong> Pull over safely where road width allows, inspect cargo reefer compressor &amp; door seals, and follow organization cold-chain emergency SOP.
            </div>
          </div>
        )}

        {/* Assigned Shipment Selector */}
        {assignedShipments.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[var(--mt-text-muted)] mr-1">Assigned Shipments:</span>
            {assignedShipments.map((s) => (
              <button
                key={s.id}
                onClick={() => activateShipment(s.id)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl dark:rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  activeShipment?.id === s.id
                    ? 'bg-[#4169E1] text-white border border-[#4169E1] dark:bg-[var(--mt-accent-soft)] dark:text-[var(--mt-accent-text)] dark:border-[var(--mt-border-strong)]'
                    : 'bg-[#FFFFFF] dark:bg-[var(--mt-surface)] text-[var(--mt-text-muted)] border border-[var(--mt-border)] hover:text-[var(--mt-text)]'
                }`}
              >
                {s.shipment_code} ({s.status})
              </button>
            ))}
          </div>
        )}

        {tab === 'home' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <Card className="lg:col-span-6 flex flex-col justify-between">
                <CardHeader className="pb-1">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-mono text-[var(--mt-accent-text)]">
                        {isDemo ? 'SIMULATED DATA' : 'LIVE ESP32 PROBE'} · {activeDevice?.id ?? 'MTG-ESP32'}
                      </p>
                      <CardTitle className="text-lg mt-0.5">Cargo Compartment Temperature</CardTitle>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="flex flex-col items-center py-3">
                  <TemperatureGauge
                    temperature={activeDevice?.sensor_connected ? activeDevice.current_temperature : null}
                    minTemp={activeMedicine?.min_temperature ?? 2.0}
                    maxTemp={activeMedicine?.max_temperature ?? 8.0}
                    warningMargin={activeMedicine?.warning_margin ?? 0.5}
                    status={evaluation.status}
                    size="lg"
                  />

                  <div className={`w-full mt-4 rounded-xl border p-3.5 flex items-start gap-3 ${statusVisual.border}`}>
                    {statusVisual.icon}
                    <div>
                      <p className={`text-sm font-bold font-display ${statusVisual.text}`}>
                        {statusVisual.badge}
                      </p>
                      <p className="text-xs text-[var(--mt-text)] mt-0.5">{evaluation.driverAction}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <div className="lg:col-span-6 flex flex-col gap-4">
                <Card>
                  <CardHeader className="pb-2">
                    <CardDescription className="font-mono text-xs text-[var(--mt-accent-text)]">
                      ASSIGNED MEDICINE &amp; LIMITS
                    </CardDescription>
                    <CardTitle className="text-base">{activeMedicine?.medicine_name ?? 'Cold-Chain Medicine'}</CardTitle>
                  </CardHeader>
                  <CardContent className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl dark:rounded-lg bg-[#E3F8EE] dark:bg-[var(--mt-surface-alt)] border border-[#A7E8CB] dark:border-[var(--mt-border)] p-3">
                      <p className="text-[var(--mt-text-subtle)]">Required Safe Range</p>
                      <p className="font-mono text-base font-bold text-[#15803D] dark:text-emerald-300 mt-0.5 tabular-nums">
                        {activeMedicine
                          ? `${activeMedicine.min_temperature.toFixed(1)}°C – ${activeMedicine.max_temperature.toFixed(1)}°C`
                          : '2.0°C – 8.0°C'}
                      </p>
                    </div>
                    <div className="rounded-xl dark:rounded-lg bg-[#FFF0E3] dark:bg-[var(--mt-surface-alt)] border border-[#FCD4AF] dark:border-[var(--mt-border)] p-3">
                      <p className="text-[var(--mt-text-subtle)]">Warning Thresholds</p>
                      <p className="font-mono text-base font-bold text-[#D97706] dark:text-amber-300 mt-0.5 tabular-nums">
                        ≤{evaluation.lowWarningThreshold.toFixed(1)}° / ≥{evaluation.highWarningThreshold.toFixed(1)}°
                      </p>
                    </div>
                  </CardContent>
                </Card>

                <Card className="flex-1">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="text-base">
                        {activeShipment?.shipment_code ?? 'Unassigned'} · {activeShipment?.vehicle_id ?? '—'}
                      </CardTitle>
                      <span className="text-xs font-mono font-semibold text-[#4169E1] dark:text-[var(--mt-accent-text)]">
                        {activeShipment?.status ?? 'Idle'}
                      </span>
                    </div>
                    <CardDescription>
                      Driver: {currentUser?.name} · {activeShipment?.route_corridor ?? 'Regional Corridor'}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="rounded-xl dark:rounded-lg bg-[#EAF4FF] dark:bg-[var(--mt-surface-alt)] border border-[#BBD9FF] dark:border-[var(--mt-border)] p-2.5">
                        <p className="text-[var(--mt-text-subtle)]">Pickup Location</p>
                        <p className="font-medium text-[var(--mt-text)] mt-0.5">{activeShipment?.origin ?? '—'}</p>
                        <p className="text-[11px] text-[var(--mt-text-subtle)]">
                          {activeShipment?.origin_district}, {activeShipment?.origin_state}
                        </p>
                      </div>
                      <div className="rounded-xl dark:rounded-lg bg-[#DDF5F2] dark:bg-[var(--mt-surface-alt)] border border-[#A8E6DF] dark:border-[var(--mt-border)] p-2.5">
                        <p className="text-[var(--mt-text-subtle)]">Delivery Location</p>
                        <p className="font-medium text-[var(--mt-text)] mt-0.5">{activeShipment?.destination ?? '—'}</p>
                        <p className="text-[11px] text-[var(--mt-text-subtle)]">
                          {activeShipment?.destination_district}, {activeShipment?.destination_state}
                        </p>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between mb-1">
                        <span className="text-[var(--mt-text-subtle)]">
                          Route Progress ({activeShipment?.terrain_type ?? 'Hill Route'})
                        </span>
                        <span className="font-mono font-semibold text-[#4169E1] dark:text-[var(--mt-accent-text)] tabular-nums">
                          {activeShipment?.progress_percent ?? 0}%
                        </span>
                      </div>
                      <div className="h-2.5 rounded-full bg-[var(--mt-surface-alt)] border border-[var(--mt-border)] overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#4169E1] to-[#0D9488] dark:from-violet-600 dark:to-purple-400 transition-all"
                          style={{ width: `${activeShipment?.progress_percent ?? 0}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      <div className="rounded-xl dark:rounded-lg bg-[#F0EBFF]/75 dark:bg-[var(--mt-surface-alt)] border border-[#D3C4FF] dark:border-[var(--mt-border)] p-2.5">
                        <div className="flex items-center gap-1.5 text-[var(--mt-text-subtle)]">
                          <Navigation className="h-3.5 w-3.5 text-[#4169E1] dark:text-[var(--mt-accent-text)]" />
                          <span>GPS Status</span>
                        </div>
                        <p
                          className={`font-semibold mt-1 ${
                            gpsUnavailable
                              ? 'text-[#E5484D] dark:text-red-300'
                              : gpsStale
                              ? 'text-[#D97706] dark:text-amber-300'
                              : 'text-[#15803D] dark:text-emerald-300'
                          }`}
                        >
                          {gpsUnavailable
                            ? 'Unavailable (No Fix)'
                            : gpsStale
                            ? 'Last Known (Stale)'
                            : gps?.is_simulated
                            ? 'Active (SIMULATED GPS)'
                            : 'Live Satellite Fix'}
                        </p>
                        <p className="text-[10px] font-mono text-[var(--mt-text-subtle)] mt-0.5 truncate">
                          {gps ? `${gps.latitude.toFixed(4)}, ${gps.longitude.toFixed(4)}` : 'No coordinates'}
                        </p>
                      </div>

                      <div className="rounded-xl dark:rounded-lg bg-[#FFF9F0] dark:bg-[var(--mt-surface-alt)] border border-[#F3E2C7] dark:border-[var(--mt-border)] p-2.5">
                        <div className="flex items-center gap-1.5 text-[var(--mt-text-subtle)]">
                          {isOnline && wsConnected ? (
                            <Wifi className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <WifiOff className="h-3.5 w-3.5 text-amber-500" />
                          )}
                          <span>Internet Link</span>
                        </div>
                        <p
                          className={`font-semibold mt-1 ${
                            !isOnline
                              ? 'text-[#E5484D] dark:text-red-300'
                              : wsConnected
                              ? 'text-[#15803D] dark:text-emerald-300'
                              : 'text-[#D97706] dark:text-amber-300'
                          }`}
                        >
                          {!isOnline ? 'Offline (Queuing)' : wsConnected ? 'Connected (Live)' : 'Delayed / Reconnecting'}
                        </p>
                        <p className="text-[10px] font-mono text-[var(--mt-text-subtle)] mt-0.5 truncate">
                          Last sync: {formatISTTime(activeDevice?.last_seen)}
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>

            {/* Clear Driver Action Buttons */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Driver Actions</CardTitle>
                <CardDescription>Use only when vehicle is safely parked.</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {activeShipment?.status === 'Scheduled' && (
                  <Button
                    size="lg"
                    className="min-h-[50px] justify-start"
                    onClick={() => startShipment(activeShipment.id)}
                  >
                    <Play className="h-4 w-4" />
                    Start Shipment
                  </Button>
                )}

                {anyUnackAlert && (
                  <Button
                    size="lg"
                    variant="destructive"
                    className="min-h-[50px] justify-start"
                    onClick={() => acknowledgeAlert(anyUnackAlert.id)}
                  >
                    <BellRing className="h-4 w-4" />
                    Acknowledge Alarm
                  </Button>
                )}

                <Button
                  size="lg"
                  variant="secondary"
                  className="min-h-[50px] justify-start"
                  onClick={() => setTab('route')}
                >
                  <MapPin className="h-4 w-4 text-[var(--mt-accent-text)]" />
                  View Route &amp; GPS
                </Button>

                <Button
                  size="lg"
                  variant="secondary"
                  className="min-h-[50px] justify-start"
                  onClick={() => setContactOpen(true)}
                >
                  <Phone className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                  Contact Authority
                </Button>

                <Button
                  size="lg"
                  variant="outline"
                  className="min-h-[50px] justify-start"
                  onClick={() => setTab('passport')}
                >
                  <FileCheck2 className="h-4 w-4 text-[#4169E1] dark:text-[var(--mt-accent)]" />
                  {activePassportSummary ? `Passport ${activePassportSummary.passport.id}` : 'Digital Passport'}
                </Button>

                <Button
                  size="lg"
                  variant="outline"
                  className="min-h-[50px] justify-start"
                  onClick={() => setTab('issue')}
                >
                  <Flag className="h-4 w-4 text-amber-500 dark:text-amber-400" />
                  Report Issue
                </Button>

                {(activeShipment?.status === 'In Transit' || activeShipment?.status === 'Alert') && (
                  <Button
                    size="lg"
                    variant="success"
                    className="min-h-[50px] justify-start"
                    onClick={() => setConfirmCompleteOpen(true)}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Mark Delivery Completed
                  </Button>
                )}
              </CardContent>
            </Card>

            {/* Optional Demo & Weak-Network Field Tester */}
            <Card className="border-[#FCD4AF] bg-[#FFF9F0]/90 dark:border-amber-500/35 dark:bg-[var(--mt-surface)]">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm flex items-center gap-2 text-[#B45309] dark:text-amber-300">
                    <SlidersHorizontal className="h-4 w-4" />
                    Demo &amp; Field Connectivity Simulator
                  </CardTitle>
                  <Button size="sm" variant="ghost" onClick={() => setShowSimDrawer((v) => !v)}>
                    {showSimDrawer ? 'Hide Controls' : 'Open Test Controls'}
                  </Button>
                </div>
              </CardHeader>
              {showSimDrawer && (
                <CardContent className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-2">
                  <Button size="sm" variant="outline" onClick={() => triggerScenario('SCENARIO_1_NORMAL')}>
                    Safe (5.0°C)
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => triggerScenario('SCENARIO_2_WARNING')}>
                    Warning (7.7°C)
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => triggerScenario('SCENARIO_3_CRITICAL_HIGH')}>
                    Critical (9.5°C)
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      triggerScenario(gpsUnavailable ? 'SCENARIO_GPS_RESTORE' : 'SCENARIO_GPS_LOST')
                    }
                  >
                    {gpsUnavailable ? 'Restore GPS' : 'Drop GPS'}
                  </Button>
                  <Button
                    size="sm"
                    variant={networkSimulatedOffline ? 'warning' : 'outline'}
                    onClick={() => toggleSimulatedOffline(!networkSimulatedOffline)}
                  >
                    {networkSimulatedOffline ? 'Reconnect Net' : 'Simulate Offline'}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => triggerScenario('SCENARIO_5_SENSOR_ERROR')}>
                    Sensor Fault
                  </Button>
                </CardContent>
              )}
            </Card>
          </div>
        )}

        {tab === 'route' && activeShipment && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold font-display text-[var(--mt-text)]">
                  Route Map — {activeShipment.shipment_code}
                </h2>
                <p className="text-xs text-[var(--mt-text-muted)]">
                  {activeShipment.route_corridor} · {activeShipment.terrain_type} ({activeShipment.estimated_distance_km ?? 100} km)
                </p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => setTab('home')}>
                Back to Temperature Monitor
              </Button>
            </div>

            <NortheastMap
              entries={[
                {
                  shipment: activeShipment,
                  device: activeDevice ?? undefined,
                  medicine: activeMedicine ?? undefined,
                  status: evaluation.status,
                  gpsTrail: shipmentGpsTrail,
                },
              ]}
              focusedShipmentId={activeShipment.id}
              height={360}
              nowMs={nowMs}
              staleTimeoutSeconds={state?.settings.stale_timeout_seconds ?? 20}
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <Card className="p-3.5 bg-[#EAF4FF]/70 border-[#BBD9FF] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
                <p className="text-[var(--mt-text-subtle)]">Last Known GPS Coordinates</p>
                <p className="font-mono font-semibold text-[var(--mt-text)] mt-1">
                  {gps ? `${gps.latitude.toFixed(5)}, ${gps.longitude.toFixed(5)}` : 'No GPS Coordinates'}
                </p>
                <p className="text-[11px] text-[var(--mt-text-subtle)] mt-0.5">
                  {gpsUnavailable
                    ? 'GPS unavailable — displaying last known fix'
                    : `Accuracy ±${gps?.accuracy_m ?? 10}m · ${gps?.speed_kmh ?? 0} km/h`}
                </p>
              </Card>
              <Card className="p-3.5 bg-[#F0EBFF]/75 border-[#D3C4FF] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
                <p className="text-[var(--mt-text-subtle)]">Last GPS Timestamp</p>
                <p className="font-mono font-semibold text-[#4169E1] dark:text-[var(--mt-accent-text)] mt-1">
                  {formatISTDateTime(gps?.recorded_at)}
                </p>
                <p className="text-[11px] text-[var(--mt-text-subtle)] mt-0.5">
                  {gps?.is_simulated ? 'SIMULATED GPS MODE' : 'Hardware UART GPS'}
                </p>
              </Card>
              <Card className="p-3.5 bg-[#E3F8EE]/80 border-[#A7E8CB] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
                <p className="text-[var(--mt-text-subtle)]">Estimated Delivery</p>
                <p className="font-mono font-semibold text-[var(--mt-text)] mt-1">
                  {formatISTDateTime(activeShipment.estimated_delivery)}
                </p>
                <p className="text-[11px] text-[var(--mt-text-subtle)] mt-0.5">
                  Progress: {activeShipment.progress_percent ?? 0}%
                </p>
              </Card>
            </div>
          </div>
        )}

        {tab === 'passport' && activeShipment && (
          <PassportDetailView
            passportId={activePassportSummary?.passport.id ?? activeShipment.id}
            onBack={() => setTab('home')}
            onOpenPublicVerify={onOpenPublicVerify}
          />
        )}

        {tab === 'issue' && activeShipment && (
          <Card>
            <CardHeader>
              <CardTitle>Report Field Issue to Organization Authority</CardTitle>
              <CardDescription>
                Report reefer faults, hill-road landslides, traffic blocks, or dead cellular zones. Reports queue automatically if offline.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleIssueSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="text-[var(--mt-text)] font-medium block mb-1.5">Issue Category</label>
                  <Select
                    value={issueCategory}
                    onValueChange={(v) => setIssueCategory(v as DriverIssueReport['category'])}
                  >
                    <SelectTrigger className="min-h-[44px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="REEFER_FAULT">Cooling / Reefer Unit Fault</SelectItem>
                      <SelectItem value="ROAD_LANDSLIDE">Hill Roadblock / Landslide / Weather</SelectItem>
                      <SelectItem value="WEAK_NETWORK">Weak Cellular Connectivity Zone</SelectItem>
                      <SelectItem value="DOOR_SEAL">Cargo Door Seal / Insulation Issue</SelectItem>
                      <SelectItem value="OTHER">Other Transport Incident</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="text-[var(--mt-text)] font-medium block mb-1.5">Situation Details</label>
                  <Textarea
                    rows={4}
                    placeholder="Describe location, cargo status, and assistance needed..."
                    value={issueMessage}
                    onChange={(e) => setIssueMessage(e.target.value)}
                    required
                  />
                </div>

                <div className="flex flex-wrap gap-3">
                  <Button type="button" variant="ghost" className="min-h-[44px]" onClick={() => setTab('home')}>
                    Cancel
                  </Button>
                  <Button type="submit" className="min-h-[44px] flex-1 sm:flex-initial" disabled={submittingIssue}>
                    <Radio className="h-4 w-4" />
                    {isOnline ? 'Send Report Now' : 'Queue Report Offline'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}
      </main>

      {/* Mobile Bottom Tab Navigation */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#FFFFFF]/95 dark:bg-[var(--mt-surface-solid)]/95 backdrop-blur-md border-t border-[var(--mt-border)] grid grid-cols-4 items-center px-1"
        aria-label="Driver Mobile Tabs"
      >
        <button
          onClick={() => setTab('home')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl dark:rounded-lg text-[10px] font-medium cursor-pointer ${
            tab === 'home' ? 'bg-[#EAF4FF] text-[#4169E1] dark:bg-transparent dark:text-[var(--mt-accent-text)]' : 'text-[var(--mt-text-subtle)]'
          }`}
        >
          <ShieldCheck className="h-5 w-5" />
          <span>Monitor</span>
        </button>
        <button
          onClick={() => setTab('route')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl dark:rounded-lg text-[10px] font-medium cursor-pointer ${
            tab === 'route' ? 'bg-[#EAF4FF] text-[#4169E1] dark:bg-transparent dark:text-[var(--mt-accent-text)]' : 'text-[var(--mt-text-subtle)]'
          }`}
        >
          <MapPin className="h-5 w-5" />
          <span>Route</span>
        </button>
        <button
          onClick={() => setTab('passport')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl dark:rounded-lg text-[10px] font-medium cursor-pointer ${
            tab === 'passport' ? 'bg-[#EAF4FF] text-[#4169E1] dark:bg-transparent dark:text-[var(--mt-accent-text)]' : 'text-[var(--mt-text-subtle)]'
          }`}
        >
          <FileCheck2 className="h-5 w-5" />
          <span>Passport</span>
        </button>
        <button
          onClick={() => setTab('issue')}
          className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-xl dark:rounded-lg text-[10px] font-medium cursor-pointer ${
            tab === 'issue' ? 'bg-[#EAF4FF] text-[#4169E1] dark:bg-transparent dark:text-[var(--mt-accent-text)]' : 'text-[var(--mt-text-subtle)]'
          }`}
        >
          <Flag className="h-5 w-5" />
          <span>Issue</span>
        </button>
      </nav>

      {/* Contact Organization Authority Modal */}
      <Dialog open={contactOpen} onOpenChange={setContactOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Contact Organization Cold-Chain Control</DialogTitle>
            <DialogDescription>
              {org?.name ?? 'Eastern India Pharma Cold-Chain Logistics'} · 24×7 Dispatch Desk
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 text-xs">
            <div className="rounded-xl bg-[var(--mt-surface-alt)] border border-[var(--mt-border)] p-4 space-y-2">
              <p className="text-[var(--mt-text-subtle)]">Emergency Cold-Chain Hotline (IST 24/7)</p>
              <p className="text-lg font-mono font-bold text-[var(--mt-accent-text)]">
                {org?.emergency_hotline ?? '+91 674 223 4500'}
              </p>
              <p className="text-[var(--mt-text-muted)]">Email: {org?.contact_email ?? 'control@eastpharma.in'}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={`tel:${(org?.emergency_hotline ?? '+916742234500').replace(/\s+/g, '')}`}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white font-semibold px-4"
              >
                <Phone className="h-4 w-4" />
                Call Control Desk
              </a>
              <Button variant="outline" className="min-h-[44px]" onClick={() => setContactOpen(false)}>
                Close
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirm Delivery Completed Modal */}
      <Dialog open={confirmCompleteOpen} onOpenChange={setConfirmCompleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Delivery Completion</DialogTitle>
            <DialogDescription>
              Mark {activeShipment?.shipment_code} as Delivered at {activeShipment?.destination}?
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 text-xs">
            <p className="text-[var(--mt-text-muted)]">
              Cold-chain excursion history and GPS travel logs will be sealed for Organization QA review.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirmCompleteOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="success"
                onClick={async () => {
                  if (activeShipment) {
                    await endShipment(activeShipment.id, 'Delivered');
                  }
                  setConfirmCompleteOpen(false);
                }}
              >
                <CheckCircle2 className="h-4 w-4" />
                Confirm Delivered
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};
