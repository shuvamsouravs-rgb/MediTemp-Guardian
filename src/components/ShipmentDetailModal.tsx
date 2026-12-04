import React, { useMemo } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  Clock,
  Cpu,
  FileCheck2,
  History,
  MapPin,
  Navigation,
  Phone,
  ShieldAlert,
  Thermometer,
  Truck,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import {
  ShipmentRecord,
  computeExcursionSummary,
  evaluateTemperatureSafety,
  formatDuration,
} from '@/shared/safety';
import { formatISTDateTime, formatISTTime } from '@/shared/northeast';
import { TemperatureChart } from '@/src/components/TemperatureChart';
import { NortheastMap } from '@/src/components/NortheastMap';
import { Button } from '@/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';

interface ShipmentDetailModalProps {
  shipment: ShipmentRecord | null;
  onClose: () => void;
  onOpenPassport?: (passportOrShipmentId: string) => void;
}

export const ShipmentDetailModal: React.FC<ShipmentDetailModalProps> = ({
  shipment: propShipment,
  onClose,
  onOpenPassport,
}) => {
  const { state, nowMs, acknowledgeAlert, activateShipment } = useMediTemp();

  const shipment = useMemo(() => {
    if (!propShipment) return null;
    if (!state) return propShipment;
    return state.shipments.find((s) => s.id === propShipment.id) ?? propShipment;
  }, [propShipment, state]);

  const medicine = useMemo(() => {
    if (!shipment || !state) return null;
    return state.medicines.find((m) => m.id === shipment.medicine_id) || null;
  }, [shipment, state]);

  const device = useMemo(() => {
    if (!shipment || !state) return null;
    return state.devices.find((d) => d.id === shipment.device_id) || null;
  }, [shipment, state]);

  const readings = useMemo(() => {
    if (!shipment || !state) return [];
    return state.readings.filter((r) => r.shipment_id === shipment.id);
  }, [shipment, state]);

  const excursions = useMemo(() => {
    if (!shipment || !state) return [];
    return state.excursions.filter((e) => e.shipment_id === shipment.id);
  }, [shipment, state]);

  const alerts = useMemo(() => {
    if (!shipment || !state) return [];
    return state.alerts.filter((a) => a.shipment_id === shipment.id);
  }, [shipment, state]);

  const gpsTrail = useMemo(() => {
    if (!shipment || !state?.gps_trails) return [];
    return state.gps_trails.filter((g) => g.shipment_id === shipment.id);
  }, [shipment, state?.gps_trails]);

  const timeline = useMemo(() => {
    if (!shipment || !state?.timeline) return [];
    return state.timeline.filter((t) => t.shipment_id === shipment.id);
  }, [shipment, state?.timeline]);

  const summary = useMemo(
    () => computeExcursionSummary(excursions, readings, nowMs),
    [excursions, readings, nowMs]
  );

  const evaluation = useMemo(() => {
    return evaluateTemperatureSafety({
      temperature: device?.current_temperature ?? null,
      sensorConnected: device?.sensor_connected ?? false,
      lastTimestamp: device?.last_seen ?? null,
      staleTimeoutSeconds: state?.settings.stale_timeout_seconds ?? 20,
      profile: medicine,
      deviceConnectionStatus: device?.connection_status,
      nowMs,
    });
  }, [device, medicine, state?.settings.stale_timeout_seconds, nowMs]);

  const passportSummary = useMemo(() => {
    if (!shipment || !state?.passport_summaries) return null;
    return state.passport_summaries.find((p) => p.passport.shipment_id === shipment.id) || null;
  }, [shipment, state?.passport_summaries]);

  const gps = device?.last_gps ?? null;

  return (
    <Dialog open={Boolean(shipment)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        {shipment && (
          <>
            <DialogHeader>
              <div className="flex flex-wrap items-center justify-between gap-3 pr-6">
                <div>
                  <DialogTitle className="flex flex-wrap items-center gap-2 text-lg">
                    <span className="font-mono text-[var(--mt-accent-text)]">{shipment.shipment_code}</span>
                    <span className="text-[var(--mt-text-subtle)]">·</span>
                    <span>{shipment.status}</span>
                    <span className="text-[var(--mt-text-subtle)]">·</span>
                    <span
                      className={
                        evaluation.status === 'SAFE'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : evaluation.status === 'WARNING'
                          ? 'text-amber-600 dark:text-amber-400'
                          : evaluation.status === 'CRITICAL'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-[var(--mt-text-muted)]'
                      }
                    >
                      {evaluation.status}
                    </span>
                  </DialogTitle>
                  <DialogDescription className="mt-1">
                    {shipment.origin} → {shipment.destination} · {shipment.route_corridor ?? 'Regional Corridor'}
                  </DialogDescription>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {onOpenPassport && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const targetId = passportSummary?.passport.id ?? shipment.id;
                        onClose();
                        onOpenPassport(targetId);
                      }}
                    >
                      <FileCheck2 className="h-3.5 w-3.5" />
                      {passportSummary ? passportSummary.passport.id : 'Digital Passport'}
                    </Button>
                  )}
                  {shipment.driver_phone && (
                    <a
                      href={`tel:${shipment.driver_phone.replace(/\s+/g, '')}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-teal-500/40 bg-teal-500/10 px-3 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-200 hover:bg-teal-500/20"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      Call Driver
                    </a>
                  )}
                  {(shipment.status === 'In Transit' || shipment.status === 'Alert') && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        activateShipment(shipment.id);
                        onClose();
                      }}
                    >
                      Monitor in Live View
                    </Button>
                  )}
                </div>
              </div>
            </DialogHeader>

            <div className="space-y-5 text-xs">
              {/* Driver, Vehicle, Medicine, Device & Current Temp Summary */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="rounded-2xl dark:rounded-xl bg-[#EAF4FF] border-[#BBD9FF] dark:bg-[var(--mt-surface-alt)] border dark:border-[var(--mt-border)] p-3.5 space-y-1.5">
                  <p className="text-[var(--mt-text-muted)] flex items-center gap-1.5 font-medium">
                    <Truck className="h-3.5 w-3.5 text-[#4169E1] dark:text-[var(--mt-accent)]" /> Driver &amp; Vehicle
                  </p>
                  <p className="text-sm font-semibold text-[var(--mt-text)]">{shipment.driver_name}</p>
                  <p className="font-mono text-[var(--mt-text)]">
                    {shipment.vehicle_id} · {shipment.driver_phone ?? '+91 —'}
                  </p>
                  <p className="text-[var(--mt-text-muted)]">
                    Terrain: {shipment.terrain_type ?? 'Mountainous'} · Progress: {shipment.progress_percent ?? 0}%
                  </p>
                </div>

                <div className="rounded-2xl dark:rounded-xl bg-[#DDF5F2] border-[#A8E6DF] dark:bg-[var(--mt-surface-alt)] border dark:border-[var(--mt-border)] p-3.5 space-y-1.5">
                  <p className="text-[var(--mt-text-muted)] flex items-center gap-1.5 font-medium">
                    <Thermometer className="h-3.5 w-3.5 text-[#0D9488] dark:text-teal-500" /> Cargo &amp; Thermal Band
                  </p>
                  <p className="text-sm font-semibold text-[var(--mt-text)] truncate">
                    {medicine?.medicine_name ?? 'Medicine'}
                  </p>
                  <p className="font-mono text-[#0F766E] dark:text-[var(--mt-accent-text)]">
                    Limits:{' '}
                    {medicine
                      ? `${medicine.min_temperature.toFixed(1)}°C to ${medicine.max_temperature.toFixed(1)}°C`
                      : '—'}
                  </p>
                  <p className="font-mono text-[var(--mt-text)]">
                    Current:{' '}
                    {device?.sensor_connected && device.current_temperature !== null
                      ? `${device.current_temperature.toFixed(1)} °C`
                      : 'Sensor Error'}
                  </p>
                </div>

                <div className="rounded-2xl dark:rounded-xl bg-[#F0EBFF] border-[#D3C4FF] dark:bg-[var(--mt-surface-alt)] border dark:border-[var(--mt-border)] p-3.5 space-y-1.5">
                  <p className="text-[var(--mt-text-muted)] flex items-center gap-1.5 font-medium">
                    <Cpu className="h-3.5 w-3.5 text-violet-600 dark:text-[var(--mt-accent)]" /> Device &amp; GPS Telemetry
                  </p>
                  <p className="text-sm font-semibold font-mono text-[var(--mt-text)]">
                    {device?.id ?? shipment.device_id} · {device?.connection_status.replaceAll('_', ' ') ?? 'OFFLINE'}
                  </p>
                  <p className="font-mono text-[var(--mt-text)]">
                    {gps
                      ? `${gps.latitude.toFixed(4)}, ${gps.longitude.toFixed(4)} (${gps.gps_status})`
                      : 'No GPS coordinates'}
                  </p>
                  <p className="text-[var(--mt-text-muted)]">
                    Last GPS: {formatISTDateTime(gps?.recorded_at ?? device?.last_seen)}
                  </p>
                </div>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl dark:rounded-lg bg-[#EAF4FF] border-[#BBD9FF] dark:bg-[var(--mt-surface-alt)] border dark:border-[var(--mt-border)] p-3">
                  <p className="text-[var(--mt-text-muted)]">Min Recorded</p>
                  <p className="font-mono text-lg font-bold text-[#172554] dark:text-[var(--mt-text)] tabular-nums mt-0.5">
                    {summary.lowestTemperature !== null ? `${summary.lowestTemperature.toFixed(1)}°C` : '—'}
                  </p>
                </div>
                <div className="rounded-xl dark:rounded-lg bg-[#FFF0E3] border-[#FCD4AF] dark:bg-[var(--mt-surface-alt)] border dark:border-[var(--mt-border)] p-3">
                  <p className="text-[var(--mt-text-muted)]">Max Recorded</p>
                  <p className="font-mono text-lg font-bold text-[#B45309] dark:text-[var(--mt-text)] tabular-nums mt-0.5">
                    {summary.highestTemperature !== null ? `${summary.highestTemperature.toFixed(1)}°C` : '—'}
                  </p>
                </div>
                <div className="rounded-xl dark:rounded-lg bg-[#FFF9F0] border-[#F2DFC0] dark:bg-[var(--mt-surface-alt)] border dark:border-[var(--mt-border)] p-3">
                  <p className="text-[var(--mt-text-muted)]">Excursions</p>
                  <p className="font-mono text-lg font-bold text-[#D97706] dark:text-amber-400 tabular-nums mt-0.5">
                    {summary.excursionCount}
                  </p>
                </div>
                <div className="rounded-xl dark:rounded-lg bg-[#FEECEC] border-[#F8B8BA] dark:bg-[var(--mt-surface-alt)] border dark:border-[var(--mt-border)] p-3">
                  <p className="text-[var(--mt-text-muted)]">Total Exposure</p>
                  <p className="font-mono text-lg font-bold text-[#E5484D] dark:text-red-400 tabular-nums mt-0.5">
                    {formatDuration(summary.totalExcursionSeconds)}
                  </p>
                </div>
              </div>

              {/* Interactive Route & GPS Trail Map + Temperature Graph */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <h4 className="font-semibold text-[var(--mt-text)] flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[var(--mt-accent)]" />
                    Route &amp; GPS Breadcrumb Trail ({gpsTrail.length} fixes)
                  </h4>
                  <NortheastMap
                    entries={[
                      {
                        shipment,
                        device: device ?? undefined,
                        medicine: medicine ?? undefined,
                        status: evaluation.status,
                        gpsTrail,
                      },
                    ]}
                    focusedShipmentId={shipment.id}
                    height={250}
                    nowMs={nowMs}
                    staleTimeoutSeconds={state?.settings.stale_timeout_seconds ?? 20}
                    showHubs={false}
                  />
                </div>

                <div className="space-y-2">
                  <h4 className="font-semibold text-[var(--mt-text)] flex items-center gap-1.5">
                    <Thermometer className="h-3.5 w-3.5 text-teal-500" />
                    Temperature History Graph
                  </h4>
                  <div className="rounded-2xl dark:rounded-xl bg-[#FFFFFF] dark:bg-[var(--mt-surface-alt)] border border-[var(--mt-border)] p-3">
                    <TemperatureChart readings={readings} medicine={medicine} height={225} showTimeFilter={false} />
                  </div>
                </div>
              </div>

              {/* Alarm History & Driver Acknowledgments + Excursions */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <h4 className="font-semibold text-[var(--mt-text)] flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5 text-[#E5484D] dark:text-red-500" />
                    Alarm History &amp; Driver Acknowledgments ({alerts.length})
                  </h4>
                  {alerts.length === 0 ? (
                    <div className="rounded-xl dark:rounded-lg border border-[#A7E8CB] bg-[#E3F8EE] dark:border-emerald-500/30 dark:bg-emerald-500/10 p-3 text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      No alarms recorded for this shipment.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                      {alerts.map((al) => (
                        <div
                          key={al.id}
                          className={`rounded-xl dark:rounded-lg border p-3 space-y-1.5 ${
                            al.acknowledged
                              ? 'bg-[#E3F8EE] border-[#A7E8CB] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)]'
                              : al.severity === 'CRITICAL'
                              ? 'bg-[#FEECEC] border-[#F8B8BA] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)]'
                              : al.severity === 'WARNING'
                              ? 'bg-[#FFF0E3] border-[#FCD4AF] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)]'
                              : 'bg-[#F0EBFF] border-[#D3C4FF] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`font-semibold ${
                                al.severity === 'CRITICAL'
                                  ? 'text-[#E5484D] dark:text-red-300'
                                  : al.severity === 'WARNING'
                                  ? 'text-[#B45309] dark:text-amber-300'
                                  : 'text-violet-700 dark:text-[var(--mt-text)]'
                              }`}
                            >
                              {al.severity} · {al.alert_type.replaceAll('_', ' ')}
                              {al.repeat_count && al.repeat_count > 1 ? ` (Repeat #${al.repeat_count})` : ''}
                            </span>
                            <span className="font-mono text-[var(--mt-text-muted)]">{formatISTTime(al.created_at)}</span>
                          </div>
                          <p className="text-[var(--mt-text)]">{al.message}</p>
                          <div className="flex items-center justify-between pt-1">
                            {al.acknowledged ? (
                              <span className="text-emerald-700 dark:text-emerald-300 font-medium">
                                Acknowledged by {al.acknowledged_by} at {formatISTTime(al.acknowledged_at)}
                                {al.temperature_at_ack !== null && al.temperature_at_ack !== undefined
                                  ? ` (${al.temperature_at_ack.toFixed(1)}°C)`
                                  : ''}
                              </span>
                            ) : (
                              <>
                                <span className="text-red-600 dark:text-red-300 font-medium">Pending Driver Acknowledgment</span>
                                <Button size="sm" variant="destructive" onClick={() => acknowledgeAlert(al.id)}>
                                  Acknowledge
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <h4 className="font-semibold text-[var(--mt-text)] flex items-center gap-1.5">
                    <AlertOctagon className="h-3.5 w-3.5 text-amber-500" />
                    Temperature Excursions ({excursions.length})
                  </h4>
                  {excursions.length === 0 ? (
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      Zero temperature excursions logged.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                      {excursions.map((exc) => (
                        <div
                          key={exc.id}
                          className="rounded-lg border border-red-500/35 bg-red-500/10 p-3 flex items-center justify-between gap-2"
                        >
                          <div>
                            <p className="font-semibold text-red-700 dark:text-red-300">
                              {exc.direction === 'ABOVE_MAX' ? 'Above Maximum Limit' : 'Below Minimum Limit'}
                            </p>
                            <p className="text-[var(--mt-text-muted)] font-mono mt-0.5">
                              {formatISTDateTime(exc.start_time)} →{' '}
                              {exc.end_time ? formatISTTime(exc.end_time) : 'Ongoing'}
                            </p>
                          </div>
                          <div className="text-right font-mono tabular-nums">
                            <p className="text-[var(--mt-text)] font-semibold flex items-center gap-1 justify-end">
                              <Clock className="h-3 w-3 text-red-500" />
                              {formatDuration(exc.duration_seconds)}
                            </p>
                            <p className="text-[var(--mt-text-muted)]">
                              {exc.min_temperature.toFixed(1)}°C / {exc.max_temperature.toFixed(1)}°C
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* GPS Travel History & Shipment Timeline */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <h4 className="font-semibold text-[var(--mt-text)] flex items-center gap-1.5">
                    <Navigation className="h-3.5 w-3.5 text-[var(--mt-accent)]" />
                    GPS Travel History (Latest Fixes)
                  </h4>
                  <div className="rounded-lg border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] max-h-48 overflow-y-auto">
                    <table className="w-full text-left font-mono text-[11px] tabular-nums">
                      <thead className="border-b border-[var(--mt-border)] text-[var(--mt-text-muted)] bg-[var(--mt-surface-solid)]">
                        <tr>
                          <th className="px-3 py-2">Time (IST)</th>
                          <th className="px-3 py-2">Lat / Lng</th>
                          <th className="px-3 py-2 text-right">Speed</th>
                          <th className="px-3 py-2 text-right">Acc</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--mt-border)]">
                        {[...gpsTrail].reverse().slice(0, 15).map((pt) => (
                          <tr key={pt.id}>
                            <td className="px-3 py-1.5 text-[var(--mt-text-muted)]">{formatISTTime(pt.recorded_at)}</td>
                            <td className="px-3 py-1.5 text-[var(--mt-accent-text)]">
                              {pt.latitude.toFixed(4)}, {pt.longitude.toFixed(4)}
                            </td>
                            <td className="px-3 py-1.5 text-right text-[var(--mt-text)]">{pt.speed_kmh} km/h</td>
                            <td className="px-3 py-1.5 text-right text-[var(--mt-text-muted)]">±{pt.accuracy_m}m</td>
                          </tr>
                        ))}
                        {gpsTrail.length === 0 && (
                          <tr>
                            <td colSpan={4} className="px-3 py-4 text-center text-[var(--mt-text-muted)] font-sans">
                              No GPS coordinates recorded yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="font-semibold text-[var(--mt-text)] flex items-center gap-1.5">
                    <History className="h-3.5 w-3.5 text-teal-500" />
                    Shipment Timeline
                  </h4>
                  <div className="rounded-lg border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] p-3 space-y-2.5 max-h-48 overflow-y-auto">
                    {timeline.length === 0 ? (
                      <p className="text-[var(--mt-text-muted)]">No timeline entries logged.</p>
                    ) : (
                      timeline.map((ev) => (
                        <div key={ev.id} className="flex items-start justify-between gap-3 border-b border-[var(--mt-border)] pb-2 last:border-0 last:pb-0">
                          <div>
                            <p className="font-semibold text-[var(--mt-text)]">{ev.title}</p>
                            <p className="text-[var(--mt-text-muted)]">{ev.detail}</p>
                          </div>
                          <span className="font-mono text-[10px] text-[var(--mt-text-muted)] shrink-0">
                            {formatISTTime(ev.created_at)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};
