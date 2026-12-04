import React, { useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  Clock,
  Cpu,
  Maximize2,
  Minimize2,
  ShieldCheck,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import { TemperatureGauge } from '@/src/components/TemperatureGauge';
import { TemperatureChart } from '@/src/components/TemperatureChart';
import { DemoControlPanel } from '@/src/components/DemoControlPanel';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card';
import { formatDuration } from '@/shared/safety';
import { formatISTTime } from '@/shared/northeast';

export const LiveMonitoringPage: React.FC = () => {
  const {
    state,
    activeShipment,
    activeMedicine,
    activeDevice,
    activeReadings,
    activeAlerts,
    evaluation,
    excursionSummary,
    isEsp32Connected,
    esp32Transport,
    esp32ConnectedDevice,
    acknowledgeAlert,
    sendDeviceCommand,
  } = useMediTemp();

  const containerRef = useRef<HTMLDivElement>(null);
  const [isFullscreenOverlay, setIsFullscreenOverlay] = useState(false);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreenOverlay(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && !isFullscreenOverlay && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
        setIsFullscreenOverlay(true);
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreenOverlay(false);
      } else {
        setIsFullscreenOverlay((v) => !v);
      }
    } catch {
      setIsFullscreenOverlay((v) => !v);
    }
  };

  const handleSilenceBuzzer = async () => {
    if (!activeDevice) return;
    const unackCrit = activeAlerts.find(
      (a) => a.device_id === activeDevice.id && a.severity === 'CRITICAL' && !a.acknowledged
    );
    if (unackCrit) {
      await acknowledgeAlert(unackCrit.id);
    } else {
      await sendDeviceCommand(activeDevice.id, 'SILENCE_BUZZER');
    }
  };

  const isDemo = state?.settings.operation_mode === 'DEMO';

  const bannerTone =
    evaluation.status === 'SAFE'
      ? 'bg-[#E3F8EE] dark:bg-emerald-500/10 border-[#A7E8CB] dark:border-emerald-500/45 text-[#14532D] dark:text-emerald-300'
      : evaluation.status === 'WARNING'
      ? 'bg-[#FFF0E3] dark:bg-amber-500/15 border-[#FCD4AF] dark:border-amber-500/50 text-[#9A3412] dark:text-amber-300'
      : evaluation.status === 'CRITICAL'
      ? 'bg-[#FEECEC] dark:bg-red-500/20 border-[#E5484D]/70 dark:border-red-500/70 text-[#991B1B] dark:text-red-200'
      : 'bg-[#F0EBFF] dark:bg-slate-800/35 border-[#D3C4FF] dark:border-slate-400/40 text-[#4C1D95] dark:text-slate-300';

  return (
    <div
      ref={containerRef}
      className={
        isFullscreenOverlay
          ? 'fixed inset-0 z-50 bg-[var(--mt-bg)] overflow-y-auto p-4 sm:p-6 space-y-5'
          : 'space-y-5'
      }
    >
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-mono text-[var(--mt-accent-text)] flex flex-wrap items-center gap-2">
            <span>
              {isEsp32Connected
                ? `ESP32 DevKit is connected (${esp32ConnectedDevice?.id ?? 'MTG-ESP32-001'} · ${
                    esp32Transport === 'USB_SERIAL' ? 'USB 115200' : 'Wi-Fi'
                  })`
                : isDemo
                ? 'SIMULATED DATA'
                : 'LIVE ESP32 STREAM'}{' '}
              · {activeShipment?.shipment_code ?? 'UNASSIGNED'}
            </span>
          </p>
          <h2 className="text-xl font-bold font-display text-[var(--mt-text)]">Real-Time Cold-Chain Monitor</h2>
        </div>

        <div className="flex items-center gap-2.5">
          {activeDevice?.buzzer_active && (
            <Button size="sm" variant="destructive" onClick={handleSilenceBuzzer}>
              <VolumeX className="h-4 w-4" />
              Silence Buzzer
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={toggleFullscreen}>
            {isFullscreenOverlay ? (
              <>
                <Minimize2 className="h-4 w-4" />
                Exit Full-Screen
              </>
            ) : (
              <>
                <Maximize2 className="h-4 w-4" />
                Full-Screen Monitor
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Prominent Status Strip */}
      <div className={`rounded-2xl dark:rounded-xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${bannerTone}`}>
        <div className="flex items-center gap-3">
          {evaluation.status === 'SAFE' && <ShieldCheck className="h-7 w-7 text-[#16A34A] dark:text-emerald-400 shrink-0" />}
          {evaluation.status === 'WARNING' && <AlertTriangle className="h-7 w-7 text-[#D97706] dark:text-amber-400 shrink-0" />}
          {evaluation.status === 'CRITICAL' && <AlertOctagon className="h-7 w-7 text-[#E5484D] dark:text-red-400 shrink-0" />}
          {evaluation.status === 'SENSOR_ERROR' && <WifiOff className="h-7 w-7 text-[#7C3AED] dark:text-slate-400 shrink-0" />}
          <div>
            <p className="text-lg font-bold font-display">{evaluation.headline}</p>
            <p className="text-xs opacity-90 mt-0.5">{evaluation.driverAction}</p>
          </div>
        </div>

        <div className="flex items-center gap-6 shrink-0 font-mono text-xs tabular-nums">
          <div>
            <p className="opacity-70">MEDICINE</p>
            <p className="font-semibold text-[var(--mt-text)] text-sm">{activeMedicine?.medicine_name ?? '—'}</p>
          </div>
          <div>
            <p className="opacity-70">EXCURSION TIMER</p>
            <p
              className={`font-bold text-lg ${
                excursionSummary.activeExcursion ? 'text-red-600 dark:text-red-300' : 'text-[var(--mt-text)]'
              }`}
            >
              {formatDuration(
                excursionSummary.activeExcursion
                  ? excursionSummary.activeExcursion.duration_seconds
                  : excursionSummary.totalExcursionSeconds
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Main Telemetry Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <Card className="lg:col-span-5 flex flex-col justify-between">
          <CardHeader className="pb-2">
            <CardTitle>Live Sensor Readout</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex justify-center py-2">
              <TemperatureGauge
                temperature={activeDevice?.sensor_connected ? activeDevice.current_temperature : null}
                minTemp={activeMedicine?.min_temperature ?? 2.0}
                maxTemp={activeMedicine?.max_temperature ?? 8.0}
                warningMargin={activeMedicine?.warning_margin ?? 0.5}
                status={evaluation.status}
                size="lg"
              />
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl dark:rounded-lg bg-[#E3F8EE] dark:bg-[var(--mt-surface-alt)] border border-[#B8EBD4] dark:border-[var(--mt-border)] p-2.5">
                <p className="text-[var(--mt-text-subtle)]">Safe Range</p>
                <p className="font-mono font-semibold text-[#15803D] dark:text-emerald-400 mt-1 tabular-nums">
                  {activeMedicine
                    ? `${activeMedicine.min_temperature.toFixed(1)}–${activeMedicine.max_temperature.toFixed(1)}°C`
                    : '—'}
                </p>
              </div>
              <div className="rounded-xl dark:rounded-lg bg-[#FFF0E3] dark:bg-[var(--mt-surface-alt)] border border-[#FCD4AF] dark:border-[var(--mt-border)] p-2.5">
                <p className="text-[var(--mt-text-subtle)]">Warning Band</p>
                <p className="font-mono font-semibold text-[#D97706] dark:text-amber-400 mt-1 tabular-nums">
                  ≤{evaluation.lowWarningThreshold.toFixed(1)} / ≥{evaluation.highWarningThreshold.toFixed(1)}
                </p>
              </div>
              <div className="rounded-xl dark:rounded-lg bg-[#EAF4FF] dark:bg-[var(--mt-surface-alt)] border border-[#BBD9FF] dark:border-[var(--mt-border)] p-2.5">
                <p className="text-[var(--mt-text-subtle)]">Last Seen</p>
                <p className="font-mono font-semibold text-[var(--mt-text)] mt-1 tabular-nums">
                  {activeDevice?.last_seen ? formatISTTime(activeDevice.last_seen) : 'Never'}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-[var(--mt-border)] grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="rounded-xl dark:rounded-lg bg-[#F0EBFF]/75 dark:bg-[var(--mt-surface-alt)] border border-[#DDD2FF] dark:border-[var(--mt-border)] p-2.5 flex flex-col items-center gap-1">
                <Cpu
                  className={`h-4 w-4 ${
                    activeDevice?.sensor_connected ? 'text-[var(--mt-accent-text)]' : 'text-[var(--mt-text-subtle)]'
                  }`}
                />
                <span className="text-[var(--mt-text-subtle)]">Probe</span>
                <span className="font-mono font-semibold text-[var(--mt-text)]">
                  {activeDevice?.sensor_connected ? 'OK' : 'FAULT'}
                </span>
              </div>

              <div className="rounded-xl dark:rounded-lg bg-[#FFF9F0] dark:bg-[var(--mt-surface-alt)] border border-[#F3E2C7] dark:border-[var(--mt-border)] p-2.5 flex flex-col items-center gap-1">
                {activeDevice?.buzzer_active ? (
                  <Volume2 className="h-4 w-4 text-[#E5484D] dark:text-red-500" />
                ) : (
                  <Bell className="h-4 w-4 text-[var(--mt-text-subtle)]" />
                )}
                <span className="text-[var(--mt-text-subtle)]">Buzzer</span>
                <span
                  className={`font-mono font-semibold ${
                    activeDevice?.buzzer_active ? 'text-[#E5484D] dark:text-red-400' : 'text-[var(--mt-text-muted)]'
                  }`}
                >
                  {activeDevice?.buzzer_active ? 'ACTIVE' : 'OFF'}
                </span>
              </div>

              <div className="rounded-xl dark:rounded-lg bg-[#FEECEC]/70 dark:bg-[var(--mt-surface-alt)] border border-[#F8B8BA] dark:border-[var(--mt-border)] p-2.5 flex flex-col items-center gap-1">
                <span
                  className={`h-3.5 w-3.5 rounded-full border ${
                    activeDevice?.red_led_active
                      ? 'bg-[#E5484D] dark:bg-red-500 border-red-300 shadow-[0_0_12px_rgba(229,72,77,0.85)]'
                      : 'bg-red-200 dark:bg-red-950/50 border-red-300 dark:border-red-900'
                  }`}
                />
                <span className="text-[var(--mt-text-subtle)]">Red LED</span>
                <span
                  className={`font-mono font-semibold ${
                    activeDevice?.red_led_active ? 'text-[#E5484D] dark:text-red-400' : 'text-[var(--mt-text-subtle)]'
                  }`}
                >
                  {activeDevice?.red_led_active ? 'ON' : 'OFF'}
                </span>
              </div>

              <div className="rounded-xl dark:rounded-lg bg-[#DDF5F2] dark:bg-[var(--mt-surface-alt)] border border-[#A8E6DF] dark:border-[var(--mt-border)] p-2.5 flex flex-col items-center gap-1">
                <span
                  className={`h-3.5 w-3.5 rounded-full border ${
                    activeDevice?.green_led_active
                      ? 'bg-emerald-500 border-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.85)]'
                      : 'bg-emerald-200 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-900'
                  }`}
                />
                <span className="text-[var(--mt-text-subtle)]">Green LED</span>
                <span
                  className={`font-mono font-semibold ${
                    activeDevice?.green_led_active
                      ? 'text-[#0F766E] dark:text-emerald-400'
                      : 'text-[var(--mt-text-subtle)]'
                  }`}
                >
                  {activeDevice?.green_led_active ? 'ON' : 'OFF'}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-7 flex flex-col">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Live Thermal Stream</CardTitle>
              <span className="text-xs font-mono text-[var(--mt-text-subtle)] flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[var(--mt-accent-text)]" />
                {activeReadings.length} samples logged
              </span>
            </div>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col justify-center">
            <TemperatureChart readings={activeReadings} medicine={activeMedicine} height={380} />
          </CardContent>
        </Card>
      </div>

      {isDemo && <DemoControlPanel compact={isFullscreenOverlay} />}
    </div>
  );
};
