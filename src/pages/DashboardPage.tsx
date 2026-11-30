import React from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  MapPin,
  ShieldAlert,
  ShieldCheck,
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
import { formatDuration } from '@/shared/safety';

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
  } = useMediTemp();

  const isDemo = state?.settings.operation_mode === 'DEMO';
  const unackCritical = activeAlerts.filter((a) => !a.acknowledged && a.severity === 'CRITICAL');
  const recentActiveAlerts = activeAlerts.filter((a) => !a.acknowledged).slice(0, 5);

  const healthTheme =
    evaluation.status === 'SAFE'
      ? {
          bg: 'bg-emerald-500/10 border-emerald-500/40',
          icon: <ShieldCheck className="h-7 w-7 text-emerald-400 shrink-0" />,
          label: 'GREEN — Within configured storage limits',
          textColor: 'text-emerald-300',
        }
      : evaluation.status === 'WARNING'
      ? {
          bg: 'bg-amber-500/10 border-amber-500/40',
          icon: <AlertTriangle className="h-7 w-7 text-amber-400 shrink-0" />,
          label: 'ORANGE — Approaching configured limits',
          textColor: 'text-amber-300',
        }
      : evaluation.status === 'CRITICAL'
      ? {
          bg: 'bg-red-500/15 border-red-500/60 shadow-[0_0_30px_rgba(239,68,68,0.18)]',
          icon: <AlertOctagon className="h-7 w-7 text-red-400 shrink-0" />,
          label: 'RED — Temperature excursion detected',
          textColor: 'text-red-300',
        }
      : {
          bg: 'bg-slate-700/20 border-slate-500/40',
          icon: <WifiOff className="h-7 w-7 text-slate-400 shrink-0" />,
          label: 'SENSOR ERROR — Sensor signal unavailable',
          textColor: 'text-slate-300',
        };

  return (
    <div className="space-y-6">
      {/* Critical Excursion Top Banner */}
      {(evaluation.status === 'CRITICAL' || unackCritical.length > 0) && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/60 bg-red-950/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_0_24px_rgba(239,68,68,0.2)]"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-6 w-6 text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-red-200">
                Critical Temperature Alert — {activeMedicine?.medicine_name ?? 'Cargo'}
              </p>
              <p className="text-xs text-red-200/80 mt-0.5">{evaluation.driverAction}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {unackCritical[0] && (
              <Button size="sm" variant="destructive" onClick={() => acknowledgeAlert(unackCritical[0].id)}>
                Acknowledge & Silence Alarm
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
        {/* Current Temperature Card (Largest Visual Anchor) */}
        <Card className="xl:col-span-5 flex flex-col justify-between bg-gradient-to-b from-[#0D1C38] to-[#0B162B]">
          <CardHeader className="pb-1">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-mono text-cyan-400">
                  {isDemo ? 'SIMULATED DATA' : 'LIVE ESP32 TELEMETRY'}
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

            <div className="w-full mt-5 pt-4 border-t border-[#1E3356] grid grid-cols-2 gap-4 text-xs">
              <div>
                <p className="text-slate-400">Configured Safe Range</p>
                <p className="font-mono font-semibold text-slate-100 mt-0.5 tabular-nums">
                  {activeMedicine
                    ? `${activeMedicine.min_temperature.toFixed(1)}°C to ${activeMedicine.max_temperature.toFixed(1)}°C`
                    : '2.0°C to 8.0°C'}
                </p>
              </div>
              <div className="text-right">
                <p className="text-slate-400">Last Sensor Update</p>
                <p className="font-mono font-semibold text-slate-100 mt-0.5 tabular-nums">
                  {activeDevice?.last_seen
                    ? new Date(activeDevice.last_seen).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })
                    : 'Never'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Right Column: Shipment Health Indicator + Shipment & Medicine Summaries */}
        <div className="xl:col-span-7 flex flex-col gap-5">
          {/* Shipment Health Indicator */}
          <div className={`rounded-xl border p-5 transition-colors ${healthTheme.bg}`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                {healthTheme.icon}
                <div>
                  <p className="text-xs font-mono text-slate-300">
                    SHIPMENT HEALTH INDICATOR · {activeShipment?.shipment_code ?? 'NO ACTIVE SHIPMENT'}
                  </p>
                  <h2 className={`text-xl font-bold font-display mt-0.5 ${healthTheme.textColor}`}>
                    {healthTheme.label}
                  </h2>
                  <p className="text-sm text-slate-200 mt-1.5">{evaluation.driverAction}</p>
                </div>
              </div>

              {excursionSummary.activeExcursion && (
                <div className="shrink-0 rounded-lg bg-red-950/80 border border-red-500/40 px-4 py-2.5 text-center">
                  <p className="text-[11px] font-mono text-red-300">ACTIVE EXPOSURE</p>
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
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Truck className="h-4 w-4 text-cyan-400" />
                    <CardTitle>Current Shipment</CardTitle>
                  </div>
                  <button
                    onClick={() => onNavigate('shipments')}
                    className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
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
                  <span className="text-slate-400">Driver / Vehicle</span>
                  <span className="font-medium text-slate-100 text-right">
                    {activeShipment?.driver_name ?? '—'} · <span className="font-mono">{activeShipment?.vehicle_id ?? '—'}</span>
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400 flex items-center gap-1">
                    <MapPin className="h-3 w-3" /> Route
                  </span>
                  <span className="font-medium text-slate-100 text-right truncate max-w-[210px]">
                    {activeShipment ? `${activeShipment.origin} → ${activeShipment.destination}` : '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Selected Medicine</span>
                  <span className="font-medium text-cyan-300 text-right truncate max-w-[200px]">
                    {activeMedicine?.medicine_name ?? '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-2 pt-1.5 border-t border-[#1E3356]">
                  <span className="text-slate-400">Started</span>
                  <span className="font-mono text-slate-200 tabular-nums">
                    {activeShipment?.start_time
                      ? new Date(activeShipment.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                      : 'Not started'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400">Est. Delivery</span>
                  <span className="font-mono text-slate-200 tabular-nums">
                    {activeShipment?.estimated_delivery
                      ? new Date(activeShipment.estimated_delivery).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '—'}
                  </span>
                </div>
              </CardContent>
            </Card>

            {/* Medicine Profile Card */}
            <Card>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Thermometer className="h-4 w-4 text-teal-400" />
                    <CardTitle>Medicine Profile</CardTitle>
                  </div>
                  <button
                    onClick={() => onNavigate('medicines')}
                    className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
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
                  <p className="text-sm font-semibold text-white truncate">
                    {activeMedicine?.medicine_name ?? 'No Profile Selected'}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-2.5">
                    <p className="text-slate-400">Min Permitted</p>
                    <p className="font-mono text-base font-semibold text-cyan-300 tabular-nums mt-0.5">
                      {activeMedicine ? `${activeMedicine.min_temperature.toFixed(1)} °C` : '—'}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-2.5">
                    <p className="text-slate-400">Max Permitted</p>
                    <p className="font-mono text-base font-semibold text-cyan-300 tabular-nums mt-0.5">
                      {activeMedicine ? `${activeMedicine.max_temperature.toFixed(1)} °C` : '—'}
                    </p>
                  </div>
                </div>
                <div className="flex justify-between gap-2 pt-1">
                  <span className="text-slate-400">Warning Thresholds</span>
                  <span className="font-mono text-amber-300 tabular-nums">
                    ≤ {evaluation.lowWarningThreshold.toFixed(1)}°C / ≥ {evaluation.highWarningThreshold.toFixed(1)}°C
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed pt-1 border-t border-[#1E3356]">
                  Verify actual storage limits against the manufacturer product label before dispatch.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* Row 2: 6 Statistics Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <Card className="p-4">
          <p className="text-xs text-slate-400">Current Temperature</p>
          <p className="text-2xl font-mono font-bold text-white mt-1 tabular-nums">
            {activeDevice?.sensor_connected && activeDevice.current_temperature !== null
              ? `${activeDevice.current_temperature.toFixed(1)} °C`
              : 'Error'}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">{isDemo ? 'Simulated' : 'ESP32 Live'}</p>
        </Card>

        <Card className="p-4">
          <p className="text-xs text-slate-400">Max Recorded</p>
          <p className="text-2xl font-mono font-bold text-slate-100 mt-1 tabular-nums">
            {excursionSummary.highestTemperature !== null
              ? `${excursionSummary.highestTemperature.toFixed(1)} °C`
              : '—'}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Shipment peak</p>
        </Card>

        <Card className="p-4">
          <p className="text-xs text-slate-400">Min Recorded</p>
          <p className="text-2xl font-mono font-bold text-slate-100 mt-1 tabular-nums">
            {excursionSummary.lowestTemperature !== null
              ? `${excursionSummary.lowestTemperature.toFixed(1)} °C`
              : '—'}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Shipment low</p>
        </Card>

        <Card className="p-4">
          <p className="text-xs text-slate-400">Time Outside Safe</p>
          <p
            className={`text-2xl font-mono font-bold mt-1 tabular-nums ${
              excursionSummary.totalExcursionSeconds > 0 ? 'text-red-400' : 'text-emerald-400'
            }`}
          >
            {formatDuration(excursionSummary.totalExcursionSeconds)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Cumulative exposure</p>
        </Card>

        <Card className="p-4">
          <p className="text-xs text-slate-400">Excursion Events</p>
          <p
            className={`text-2xl font-mono font-bold mt-1 tabular-nums ${
              excursionSummary.excursionCount > 0 ? 'text-amber-400' : 'text-slate-100'
            }`}
          >
            {excursionSummary.excursionCount}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">Logged breaches</p>
        </Card>

        <Card className="p-4">
          <p className="text-xs text-slate-400">Sensor Link</p>
          <div className="flex items-center gap-2 mt-1.5">
            <Cpu className="h-4 w-4 text-cyan-400 shrink-0" />
            <p className="text-sm font-semibold text-slate-100 truncate">
              {activeDevice?.connection_status.replace('_', ' ') ?? 'OFFLINE'}
            </p>
          </div>
          <p className="text-[11px] text-slate-400 mt-1 truncate">
            {activeDevice?.wifi_status ?? 'Disconnected'}
          </p>
        </Card>
      </div>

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
                className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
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
              <div className="flex-1 flex flex-col items-center justify-center py-10 text-center text-slate-400">
                <CheckCircle2 className="h-8 w-8 text-emerald-400/80 mb-2" />
                <p className="text-sm font-medium text-slate-200">All clear</p>
                <p className="text-xs text-slate-400 mt-1">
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
                    className={`rounded-lg border p-3 text-xs space-y-1.5 ${
                      isCrit
                        ? 'bg-red-950/35 border-red-500/40'
                        : isWarn
                        ? 'bg-amber-950/30 border-amber-500/40'
                        : 'bg-slate-800/40 border-slate-600/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-semibold ${
                          isCrit ? 'text-red-300' : isWarn ? 'text-amber-300' : 'text-slate-300'
                        }`}
                      >
                        {alert.severity} · {med?.medicine_name ?? 'Medicine'}
                      </span>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {new Date(alert.created_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-slate-200">
                      {alert.temperature !== null ? `${alert.temperature.toFixed(1)}°C — ` : ''}
                      {alert.message}
                    </p>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-slate-400 flex items-center gap-1">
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

      {/* Row 4: Demo Control Panel (prominent in Demo Mode, or subtle switch in Live IoT Mode) */}
      {isDemo ? (
        <DemoControlPanel />
      ) : (
        <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-slate-300">
            <Activity className="h-4 w-4 text-cyan-400" />
            <span>
              Live IoT Mode active — listening for ESP32 HTTP POST telemetry at{' '}
              <code className="font-mono text-cyan-300">/api/esp32/telemetry</code>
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
