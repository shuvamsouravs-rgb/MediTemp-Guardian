import React, { useMemo } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  Gauge,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Snowflake,
  Thermometer,
  Truck,
  WifiOff,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import { TemperatureGauge } from '@/src/components/TemperatureGauge';
import { TemperatureChart } from '@/src/components/TemperatureChart';
import { DemoControlPanel } from '@/src/components/DemoControlPanel';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { computeHeuristicExcursionRisk, formatDuration } from '@/shared/safety';
import { formatISTTime } from '@/shared/northeast';

interface DashboardPageProps {
  onNavigate: (tab: string) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ onNavigate }) => {
  const {
    state,
    activeShipment,
    activeMedicine,
    activeDevice,
    activeReadings,
    activeAlerts,
    evaluation,
    excursionSummary,
    acknowledgeAlert,
    isEsp32Connected,
    esp32Transport,
    esp32ConnectedDevice,
  } = useMediTemp();

  const isDemo = state?.settings.operation_mode === 'DEMO';
  const unackCritical = activeAlerts.filter(
    (a) => !a.acknowledged && a.severity === 'CRITICAL' && a.alarm_status === 'ACTIVE'
  );
  const recentActiveAlerts = activeAlerts.filter((a) => !a.acknowledged).slice(0, 5);

  const heuristicRisk = useMemo(
    () =>
      computeHeuristicExcursionRisk({
        temperature: activeDevice?.sensor_connected ? activeDevice.current_temperature : null,
        profile: activeMedicine,
        evaluationStatus: evaluation.status,
        excursionCount: excursionSummary.excursionCount,
        terrain: activeShipment?.terrain_type,
        gpsStale:
          !activeDevice?.last_gps?.gps_fix ||
          activeDevice?.connection_status === 'DATA_STALE' ||
          activeDevice?.connection_status === 'OFFLINE',
      }),
    [activeDevice, activeMedicine, evaluation.status, excursionSummary.excursionCount, activeShipment?.terrain_type]
  );

  const healthTheme =
    evaluation.status === 'SAFE'
      ? {
          bg: 'bg-[#E3F8EE] border-[#A7E8CB] dark:bg-emerald-500/10 dark:border-emerald-500/40',
          icon: <ShieldCheck className="h-7 w-7 text-emerald-600 dark:text-emerald-400 shrink-0" />,
          label: 'GREEN — Within configured storage limits',
          textColor: 'text-emerald-800 dark:text-emerald-300',
        }
      : evaluation.status === 'WARNING'
      ? {
          bg: 'bg-[#FFF0E3] border-[#FCD4AF] dark:bg-amber-500/10 dark:border-amber-500/45',
          icon: <AlertTriangle className="h-7 w-7 text-[#F59E0B] dark:text-amber-400 shrink-0" />,
          label: 'ORANGE — Approaching configured limits',
          textColor: 'text-[#B45309] dark:text-amber-300',
        }
      : evaluation.status === 'CRITICAL'
      ? {
          bg: 'bg-[#FEECEC] border-[#F8B8BA] shadow-[0_8px_24px_-6px_rgba(229,72,77,0.2)] dark:bg-red-500/15 dark:border-red-500/60 dark:shadow-[0_0_24px_rgba(239,68,68,0.16)]',
          icon: <AlertOctagon className="h-7 w-7 text-[#E5484D] dark:text-red-400 shrink-0" />,
          label: 'RED — Temperature excursion detected',
          textColor: 'text-[#E5484D] dark:text-red-300',
        }
      : {
          bg: 'bg-[#F0EBFF] border-[#D3C4FF] dark:bg-slate-800/35 dark:border-slate-400/40',
          icon: <WifiOff className="h-7 w-7 text-violet-600 dark:text-slate-400 shrink-0" />,
          label: 'SENSOR ERROR — Sensor signal unavailable',
          textColor: 'text-[#172554] dark:text-slate-300',
        };

  const riskBadgeClass =
    heuristicRisk.level === 'HIGH'
      ? 'bg-[#FEECEC] text-[#E5484D] border-[#F8B8BA] dark:bg-red-950/60 dark:text-red-300 dark:border-red-500/50'
      : heuristicRisk.level === 'ELEVATED'
      ? 'bg-[#FFF0E3] text-[#B45309] border-[#FCD4AF] dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-500/50'
      : heuristicRisk.level === 'MODERATE'
      ? 'bg-[#EAF4FF] text-[#4169E1] border-[#BBD9FF] dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-500/50'
      : 'bg-[#E3F8EE] text-emerald-800 border-[#A7E8CB] dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-500/50';

  return (
    <div className="space-y-6">
      {/* Live ESP32 DevKit Status Banner */}
      {isEsp32Connected && (
        <div className="rounded-xl border border-emerald-500/45 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <Cpu className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <p className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>ESP32 DevKit is connected</span>
              </p>
              <p className="text-emerald-800/85 dark:text-emerald-300/85 font-mono">
                {esp32ConnectedDevice?.id ?? activeDevice?.id ?? 'MTG-ESP32-001'} ·{' '}
                {esp32Transport === 'USB_SERIAL' ? 'USB Serial (115200 baud)' : 'Wi-Fi Live Telemetry'}
                {esp32ConnectedDevice?.sensor_connected && esp32ConnectedDevice.current_temperature !== null
                  ? ` · DS18B20 Probe: ${esp32ConnectedDevice.current_temperature.toFixed(1)} °C`
                  : ''}
              </p>
            </div>
          </div>
          <Button size="sm" variant="outline" onClick={() => onNavigate('devices')}>
            Open ESP32 Console
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      {/* Critical Excursion Top Banner */}
      {(evaluation.status === 'CRITICAL' || unackCritical.length > 0) && (
        <div
          role="alert"
          className="rounded-2xl dark:rounded-xl border border-[#F8B8BA] bg-[#FEECEC] dark:border-red-500/60 dark:bg-red-950/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_8px_24px_-8px_rgba(229,72,77,0.22)] dark:shadow-[0_0_24px_rgba(239,68,68,0.18)]"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-6 w-6 text-[#E5484D] dark:text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-[#9F1239] dark:text-red-200">
                Critical Temperature Alert — {activeMedicine?.medicine_name ?? 'Cargo'}
              </p>
              <p className="text-xs text-[#E5484D] dark:text-red-200/85 mt-0.5">{evaluation.driverAction}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {unackCritical[0] && (
              <Button size="sm" variant="destructive" onClick={() => acknowledgeAlert(unackCritical[0].id)}>
                Acknowledge &amp; Silence Alarm
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => onNavigate('live')}>
              Open Live Monitor
            </Button>
          </div>
        </div>
      )}

      {/* Row 1: Primary Driver Anchor (Current Temperature + Shipment Health Indicator) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Current Temperature Card */}
        <Card className="xl:col-span-5 flex flex-col justify-between">
          <CardHeader className="pb-1">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-mono text-[var(--mt-accent-text)] flex items-center gap-1.5">
                  <Snowflake className="h-3.5 w-3.5" />
                  {isEsp32Connected
                    ? 'ESP32 DEVKIT CONNECTED'
                    : isDemo
                    ? 'SIMULATED DATA'
                    : 'LIVE ESP32 TELEMETRY'}
                  {activeDevice ? ` · ${activeDevice.id}` : ''}
                </p>
                <CardTitle className="text-lg mt-0.5">Current Cargo Temperature</CardTitle>
              </div>
              <Button size="sm" variant="secondary" onClick={() => onNavigate('live')}>
                Live Screen
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </CardHeader>

          <CardContent className="flex flex-col items-center justify-center py-4">
            <TemperatureGauge
              temperature={activeDevice?.sensor_connected ? activeDevice.current_temperature : null}
              minTemp={activeMedicine?.min_temperature ?? 2.0}
              maxTemp={activeMedicine?.max_temperature ?? 8.0}
              warningMargin={activeMedicine?.warning_margin ?? 0.5}
              status={evaluation.status}
              size="lg"
            />

            <div className="w-full mt-5 pt-4 border-t border-[var(--mt-border)] grid grid-cols-2 gap-4 text-xs">
              <div>
                <p className="text-[var(--mt-text-subtle)]">Configured Safe Range</p>
                <p className="font-mono font-semibold text-[var(--mt-text)] mt-0.5 tabular-nums">
                  {activeMedicine
                    ? `${activeMedicine.min_temperature.toFixed(1)}°C to ${activeMedicine.max_temperature.toFixed(1)}°C`
                    : '2.0°C to 8.0°C'}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[var(--mt-text-subtle)]">Last Sensor Update</p>
                <p className="font-mono font-semibold text-[var(--mt-text)] mt-0.5 tabular-nums">
                  {activeDevice?.last_seen ? formatISTTime(activeDevice.last_seen) : 'Never'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Right Column: Shipment Health Indicator + Shipment & Medicine Summaries */}
        <div className="xl:col-span-7 flex flex-col gap-5">
          {/* Shipment Health Indicator */}
          <div className={`rounded-2xl dark:rounded-xl border p-5 transition-colors ${healthTheme.bg}`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                {healthTheme.icon}
                <div>
                  <p className="text-xs font-mono text-[var(--mt-text-muted)]">
                    SHIPMENT HEALTH INDICATOR · {activeShipment?.shipment_code ?? 'NO ACTIVE SHIPMENT'}
                  </p>
                  <h2 className={`text-xl font-bold font-display mt-0.5 ${healthTheme.textColor}`}>
                    {healthTheme.label}
                  </h2>
                  <p className="text-sm text-[var(--mt-text)] mt-1.5">{evaluation.driverAction}</p>
                </div>
              </div>

              {excursionSummary.activeExcursion && (
                <div className="shrink-0 rounded-xl dark:rounded-lg bg-[#E5484D] dark:bg-red-950/85 border border-red-400/60 px-4 py-2.5 text-center">
                  <p className="text-[11px] font-mono text-red-100">ACTIVE EXPOSURE</p>
                  <p className="text-xl font-mono font-bold text-white tabular-nums mt-0.5">
                    {formatDuration(excursionSummary.activeExcursion.duration_seconds)}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Current Shipment + Selected Medicine Profile Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 flex-1">
            {/* Current Shipment Card */}
            <Card className="bg-[#EAF4FF]/65 border-[#C4DCFF] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Truck className="h-4 w-4 text-[#4169E1] dark:text-[var(--mt-accent-text)]" />
                    <CardTitle>Current Shipment</CardTitle>
                  </div>
                  <button
                    onClick={() => onNavigate('shipments')}
                    className="text-xs text-[var(--mt-accent-text)] hover:underline cursor-pointer"
                  >
                    Manage
                  </button>
                </div>
                <CardDescription>
                  {activeShipment?.shipment_code ?? 'Unassigned'} · {activeShipment?.status ?? 'Idle'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--mt-text-subtle)]">Driver / Vehicle</span>
                  <span className="font-medium text-[var(--mt-text)] text-right">
                    {activeShipment?.driver_name ?? '—'} · <span className="font-mono">{activeShipment?.vehicle_id ?? '—'}</span>
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--mt-text-subtle)] flex items-center gap-1">
                    <MapPin className="h-3 w-3" /> Route
                  </span>
                  <span className="font-medium text-[var(--mt-text)] text-right truncate max-w-[210px]">
                    {activeShipment ? `${activeShipment.origin} → ${activeShipment.destination}` : '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--mt-text-subtle)]">Selected Medicine</span>
                  <span className="font-medium text-[var(--mt-accent-text)] text-right truncate max-w-[200px]">
                    {activeMedicine?.medicine_name ?? '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2 pt-1.5 border-t border-[var(--mt-border)]">
                  <span className="text-[var(--mt-text-subtle)]">Started</span>
                  <span className="font-mono text-[var(--mt-text)] tabular-nums">
                    {activeShipment?.start_time ? formatISTTime(activeShipment.start_time) : 'Not started'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--mt-text-subtle)]">Est. Delivery</span>
                  <span className="font-mono text-[var(--mt-text)] tabular-nums">
                    {activeShipment?.estimated_delivery ? formatISTTime(activeShipment.estimated_delivery) : '—'}
                  </span>
                </div>
              </CardContent>
            </Card>

            {/* Medicine Profile Card */}
            <Card className="bg-[#F0EBFF]/65 border-[#D5C7FF] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Thermometer className="h-4 w-4 text-violet-600 dark:text-[var(--mt-accent-text)]" />
                    <CardTitle>Medicine Profile</CardTitle>
                  </div>
                  <button
                    onClick={() => onNavigate('medicines')}
                    className="text-xs text-[var(--mt-accent-text)] hover:underline cursor-pointer"
                  >
                    Switch
                  </button>
                </div>
                <CardDescription className="truncate">
                  {activeMedicine?.category ?? 'Pharmaceutical Profile'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 text-xs">
                <div>
                  <p className="text-sm font-semibold text-[var(--mt-text)] truncate">
                    {activeMedicine?.medicine_name ?? 'No Profile Selected'}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="rounded-xl dark:rounded-lg bg-[#FFFFFF] dark:bg-[var(--mt-surface-alt)] border border-[#D8CAFF] dark:border-[var(--mt-border)] p-2.5">
                    <p className="text-[var(--mt-text-subtle)]">Min Permitted</p>
                    <p className="font-mono text-base font-semibold text-[#0D9488] dark:text-[var(--mt-accent-text)] tabular-nums mt-0.5">
                      {activeMedicine ? `${activeMedicine.min_temperature.toFixed(1)} °C` : '—'}
                    </p>
                  </div>
                  <div className="rounded-xl dark:rounded-lg bg-[#FFFFFF] dark:bg-[var(--mt-surface-alt)] border border-[#D8CAFF] dark:border-[var(--mt-border)] p-2.5">
                    <p className="text-[var(--mt-text-subtle)]">Max Permitted</p>
                    <p className="font-mono text-base font-semibold text-[#4169E1] dark:text-[var(--mt-accent-text)] tabular-nums mt-0.5">
                      {activeMedicine ? `${activeMedicine.max_temperature.toFixed(1)} °C` : '—'}
                    </p>
                  </div>
                </div>
                <div className="flex justify-between gap-2 pt-1">
                  <span className="text-[var(--mt-text-subtle)]">Warning Thresholds</span>
                  <span className="font-mono text-[#D97706] dark:text-amber-300 tabular-nums">
                    ≤ {evaluation.lowWarningThreshold.toFixed(1)}°C / ≥ {evaluation.highWarningThreshold.toFixed(1)}°C
                  </span>
                </div>
                <p className="text-[11px] text-[var(--mt-text-subtle)] leading-relaxed pt-1 border-t border-[var(--mt-border)]">
                  Verify actual storage limits against the manufacturer product label before dispatch.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* Row 2: 6 Statistics Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <Card className="p-4 bg-[#EAF4FF] border-[#BBD9FF] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
          <p className="text-xs font-medium dark:font-normal text-[#172554]/75 dark:text-[var(--mt-text-subtle)]">Current Temperature</p>
          <p className="text-2xl font-mono font-bold text-[#172554] dark:text-[var(--mt-text)] mt-1 tabular-nums">
            {activeDevice?.sensor_connected && activeDevice.current_temperature !== null
              ? `${activeDevice.current_temperature.toFixed(1)} °C`
              : 'Error'}
          </p>
          <p className="text-[11px] text-[#4169E1] dark:text-[var(--mt-text-subtle)] mt-1">{isDemo ? 'Simulated' : 'ESP32 Live'}</p>
        </Card>

        <Card className="p-4 bg-[#FFF0E3] border-[#FCD4AF] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
          <p className="text-xs font-medium dark:font-normal text-[#172554]/75 dark:text-[var(--mt-text-subtle)]">Max Recorded</p>
          <p className="text-2xl font-mono font-bold text-[#B45309] dark:text-[var(--mt-text)] mt-1 tabular-nums">
            {excursionSummary.highestTemperature !== null
              ? `${excursionSummary.highestTemperature.toFixed(1)} °C`
              : '—'}
          </p>
          <p className="text-[11px] text-[#172554]/65 dark:text-[var(--mt-text-subtle)] mt-1">Shipment peak</p>
        </Card>

        <Card className="p-4 bg-[#DDF5F2] border-[#A8E6DF] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
          <p className="text-xs font-medium dark:font-normal text-[#172554]/75 dark:text-[var(--mt-text-subtle)]">Min Recorded</p>
          <p className="text-2xl font-mono font-bold text-[#0F766E] dark:text-[var(--mt-text)] mt-1 tabular-nums">
            {excursionSummary.lowestTemperature !== null
              ? `${excursionSummary.lowestTemperature.toFixed(1)} °C`
              : '—'}
          </p>
          <p className="text-[11px] text-[#172554]/65 dark:text-[var(--mt-text-subtle)] mt-1">Shipment low</p>
        </Card>

        <Card
          className={`p-4 ${
            excursionSummary.totalExcursionSeconds > 0
              ? 'bg-[#FEECEC] border-[#F8B8BA]'
              : 'bg-[#E3F8EE] border-[#A7E8CB]'
          } dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]`}
        >
          <p className="text-xs font-medium dark:font-normal text-[#172554]/75 dark:text-[var(--mt-text-subtle)]">Time Outside Safe</p>
          <p
            className={`text-2xl font-mono font-bold mt-1 tabular-nums ${
              excursionSummary.totalExcursionSeconds > 0
                ? 'text-[#E5484D] dark:text-red-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {formatDuration(excursionSummary.totalExcursionSeconds)}
          </p>
          <p className="text-[11px] text-[#172554]/65 dark:text-[var(--mt-text-subtle)] mt-1">Cumulative exposure</p>
        </Card>

        <Card className="p-4 bg-[#FFF9F0] border-[#F2DFC0] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
          <p className="text-xs font-medium dark:font-normal text-[#172554]/75 dark:text-[var(--mt-text-subtle)]">Excursion Events</p>
          <p
            className={`text-2xl font-mono font-bold mt-1 tabular-nums ${
              excursionSummary.excursionCount > 0 ? 'text-[#D97706] dark:text-amber-400' : 'text-[#172554] dark:text-[var(--mt-text)]'
            }`}
          >
            {excursionSummary.excursionCount}
          </p>
          <p className="text-[11px] text-[#172554]/65 dark:text-[var(--mt-text-subtle)] mt-1">Logged breaches</p>
        </Card>

        <Card className="p-4 bg-[#F0EBFF] border-[#D3C4FF] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
          <p className="text-xs font-medium dark:font-normal text-[#172554]/75 dark:text-[var(--mt-text-subtle)]">Sensor Link</p>
          <div className="flex items-center gap-2 mt-1.5">
            <Cpu className="h-4 w-4 text-violet-600 dark:text-[var(--mt-accent-text)] shrink-0" />
            <p className="text-sm font-semibold text-[#172554] dark:text-[var(--mt-text)] truncate">
              {activeDevice?.connection_status.replace('_', ' ') ?? 'OFFLINE'}
            </p>
          </div>
          <p className="text-[11px] text-[#172554]/65 dark:text-[var(--mt-text-subtle)] mt-1 truncate">
            {activeDevice?.wifi_status ?? 'Disconnected'}
          </p>
        </Card>
      </div>

      {/* Simulated / Heuristic Excursion Risk Estimate Card */}
      <Card className="p-4 bg-[#FFF9F0]/90 dark:bg-[var(--mt-surface)]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#F0EBFF] dark:bg-[var(--mt-accent-soft)] flex items-center justify-center text-[#4169E1] dark:text-[var(--mt-accent-text)] shrink-0">
              <Gauge className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold font-display text-[var(--mt-text)]">
                  Excursion Risk Estimate ({activeShipment?.shipment_code ?? 'Active Cargo'})
                </h3>
                <span className="rounded-md border border-[#D3C4FF] bg-[#F0EBFF] dark:border-[var(--mt-border-strong)] dark:bg-[var(--mt-surface-alt)] px-2 py-0.5 text-[10px] font-mono text-[#172554]/80 dark:text-[var(--mt-text-muted)]">
                  Simulated / Heuristic Estimate
                </span>
                <span className={`rounded-md border px-2 py-0.5 text-[10px] font-mono font-bold ${riskBadgeClass}`}>
                  {heuristicRisk.level} · {heuristicRisk.score}/100
                </span>
              </div>
              <p className="text-xs text-[var(--mt-text-muted)] mt-1">
                Factors: {heuristicRisk.factors.join(' · ')}
              </p>
              <p className="text-[11px] text-[var(--mt-text-subtle)] mt-1">{heuristicRisk.disclaimer}</p>
            </div>
          </div>

          <div className="w-full md:w-52 shrink-0">
            <div className="flex justify-between text-[11px] font-mono text-[var(--mt-text-muted)] mb-1">
              <span>Risk Index</span>
              <span>{heuristicRisk.score}%</span>
            </div>
            <div className="h-2.5 rounded-full bg-[#FFFFFF] dark:bg-[var(--mt-surface-alt)] border border-[var(--mt-border)] overflow-hidden">
              <div
                className={`h-full transition-all ${
                  heuristicRisk.score >= 75
                    ? 'bg-[#E5484D] dark:bg-red-500'
                    : heuristicRisk.score >= 50
                    ? 'bg-[#F59E0B] dark:bg-amber-500'
                    : heuristicRisk.score >= 25
                    ? 'bg-[#4169E1] dark:bg-violet-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${heuristicRisk.score}%` }}
              />
            </div>
          </div>
        </div>
      </Card>

      {/* Row 3: Real-Time Temperature Graph + Active Alerts Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <Card className="xl:col-span-8">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle>Real-Time Temperature Telemetry</CardTitle>
                <CardDescription>
                  {activeShipment?.shipment_code ?? 'Shipment'} · Configured bounds{' '}
                  {activeMedicine
                    ? `${activeMedicine.min_temperature.toFixed(1)}°C – ${activeMedicine.max_temperature.toFixed(1)}°C`
                    : ''}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <TemperatureChart readings={activeReadings} medicine={activeMedicine} height={310} />
          </CardContent>
        </Card>

        {/* Active Alert Panel */}
        <Card className="xl:col-span-4 flex flex-col">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Active Alerts</CardTitle>
              <button
                onClick={() => onNavigate('alerts')}
                className="text-xs text-[var(--mt-accent-text)] hover:underline cursor-pointer"
              >
                Full History
              </button>
            </div>
            <CardDescription>
              {recentActiveAlerts.length === 0
                ? 'No unacknowledged alerts'
                : `${recentActiveAlerts.length} unacknowledged alert(s)`}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col gap-3">
            {recentActiveAlerts.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-10 text-center text-[var(--mt-text-muted)]">
                <CheckCircle2 className="h-8 w-8 text-emerald-500 mb-2" />
                <p className="text-sm font-medium text-[var(--mt-text)]">All clear</p>
                <p className="text-xs text-[var(--mt-text-subtle)] mt-1">
                  No unacknowledged threshold warnings or sensor faults.
                </p>
              </div>
            ) : (
              recentActiveAlerts.map((alert) => {
                const med = state?.medicines.find((m) => m.id === alert.medicine_id);
                const isCrit = alert.severity === 'CRITICAL';
                const isWarn = alert.severity === 'WARNING';
                return (
                  <div
                    key={alert.id}
                    className={`rounded-xl dark:rounded-lg border p-3 text-xs space-y-1.5 ${
                      isCrit
                        ? 'bg-[#FEECEC] border-[#F8B8BA] dark:bg-red-950/35 dark:border-red-500/40'
                        : isWarn
                        ? 'bg-[#FFF0E3] border-[#FCD4AF] dark:bg-amber-950/30 dark:border-amber-500/40'
                        : 'bg-[#F0EBFF] border-[#D3C4FF] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-semibold ${
                          isCrit
                            ? 'text-[#E5484D] dark:text-red-300'
                            : isWarn
                            ? 'text-[#B45309] dark:text-amber-300'
                            : 'text-violet-700 dark:text-[var(--mt-text)]'
                        }`}
                      >
                        {alert.severity} · {med?.medicine_name ?? 'Medicine'}
                      </span>
                      <span className="font-mono text-[var(--mt-text-subtle)] tabular-nums">
                        {formatISTTime(alert.created_at)}
                      </span>
                    </div>
                    <p className="text-[var(--mt-text)]">
                      {alert.temperature !== null ? `${alert.temperature.toFixed(1)}°C — ` : ''}
                      {alert.message}
                    </p>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[var(--mt-text-subtle)] flex items-center gap-1">
                        <Clock className="h-3 w-3" /> Pending ack
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="min-h-[28px] px-2.5 py-1 text-[11px]"
                        onClick={() => acknowledgeAlert(alert.id)}
                      >
                        Acknowledge
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Row 4: Demo Control Panel */}
      {isDemo ? (
        <DemoControlPanel />
      ) : (
        <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-[var(--mt-text-muted)]">
            <Activity className="h-4 w-4 text-[var(--mt-accent-text)]" />
            <span>
              Live IoT Mode active — listening for ESP32 HTTP POST telemetry at{' '}
              <code className="font-mono text-[var(--mt-accent-text)]">/api/esp32/telemetry</code>
            </span>
          </div>
          <Button size="sm" variant="secondary" onClick={() => onNavigate('devices')}>
            ESP32 Integration Guide
          </Button>
        </Card>
      )}
    </div>
  );
};
