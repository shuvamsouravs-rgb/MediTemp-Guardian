import React, { useMemo, useState } from 'react';
import { Download, FileText, Printer } from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import { computeExcursionSummary, formatDuration } from '@/shared/safety';
import { formatISTDateTime, formatISTTime } from '@/shared/northeast';
import { TemperatureChart } from '@/src/components/TemperatureChart';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/src/components/ui/select';
import { Input } from '@/src/components/ui/input';

function sanitizeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const ReportsPage: React.FC = () => {
  const { state, activeShipment, nowMs } = useMediTemp();
  const [selectedShipmentId, setSelectedShipmentId] = useState<string>(
    activeShipment?.id || state?.shipments[0]?.id || ''
  );
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  const shipment = useMemo(() => {
    if (!state) return null;
    return state.shipments.find((s) => s.id === selectedShipmentId) || activeShipment || state.shipments[0] || null;
  }, [state, selectedShipmentId, activeShipment]);

  const medicine = useMemo(() => {
    if (!state || !shipment) return null;
    return state.medicines.find((m) => m.id === shipment.medicine_id) || null;
  }, [state, shipment]);

  const device = useMemo(() => {
    if (!state || !shipment) return null;
    return state.devices.find((d) => d.id === shipment.device_id) || null;
  }, [state, shipment]);

  const gpsTrailCount = useMemo(() => {
    if (!state?.gps_trails || !shipment) return 0;
    return state.gps_trails.filter((g) => g.shipment_id === shipment.id).length;
  }, [state?.gps_trails, shipment]);

  const filteredReadings = useMemo(() => {
    if (!state || !shipment) return [];
    const startMs = startDate ? Date.parse(`${startDate}T00:00:00+05:30`) : null;
    const endMs = endDate ? Date.parse(`${endDate}T23:59:59.999+05:30`) : null;

    return state.readings.filter((r) => {
      if (r.shipment_id !== shipment.id) return false;
      const t = Date.parse(r.recorded_at);
      if (startMs && t < startMs) return false;
      if (endMs && t > endMs) return false;
      return true;
    });
  }, [state, shipment, startDate, endDate]);

  const shipmentExcursions = useMemo(() => {
    if (!state || !shipment) return [];
    return state.excursions.filter((e) => e.shipment_id === shipment.id);
  }, [state, shipment]);

  const shipmentAlerts = useMemo(() => {
    if (!state || !shipment) return [];
    return state.alerts.filter((a) => a.shipment_id === shipment.id);
  }, [state, shipment]);

  const summary = useMemo(
    () => computeExcursionSummary(shipmentExcursions, filteredReadings, nowMs),
    [shipmentExcursions, filteredReadings, nowMs]
  );

  const avgTemp = useMemo(() => {
    const valid = filteredReadings
      .map((r) => r.temperature)
      .filter((t): t is number => t !== null && Number.isFinite(t));
    if (valid.length === 0) return null;
    return valid.reduce((a, b) => a + b, 0) / valid.length;
  }, [filteredReadings]);

  const shipmentDurationSeconds = useMemo(() => {
    if (!shipment?.start_time) return 0;
    const start = Date.parse(shipment.start_time);
    const end = shipment.end_time ? Date.parse(shipment.end_time) : nowMs;
    return Math.max(0, Math.floor((end - start) / 1000));
  }, [shipment, nowMs]);

  const exportCsv = () => {
    if (!shipment) return;
    const headers = [
      'Shipment Code',
      'Medicine',
      'Origin State',
      'Destination State',
      'Terrain',
      'Device ID',
      'Timestamp (IST)',
      'Timestamp (ISO-8601)',
      'Temperature (C)',
      'Safety Status',
      'Sensor Connected',
      'Data Source',
    ];
    const rows = filteredReadings.map((r) => [
      shipment.shipment_code,
      medicine?.medicine_name ?? '',
      shipment.origin_state ?? 'Odisha',
      shipment.destination_state ?? 'Odisha',
      shipment.terrain_type ?? 'Valley / Highway',
      r.device_id,
      formatISTDateTime(r.recorded_at),
      r.recorded_at,
      r.temperature !== null ? r.temperature.toFixed(2) : '',
      r.status,
      r.sensor_connected ? 'YES' : 'NO',
      r.is_simulated ? 'SIMULATED' : 'LIVE_ESP32',
    ]);

    const csv = [headers.map(sanitizeCsvCell).join(','), ...rows.map((row) => row.map(sanitizeCsvCell).join(','))].join(
      '\n'
    );

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `meditemp-report-${shipment.shipment_code}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-bold font-display text-[var(--mt-text)]">
            Eastern India Compliance Reports
          </h2>
          <p className="text-sm text-[var(--mt-text-muted)]">
            Inspect historical cold-chain records in IST (DD/MM/YYYY), GPS fixes, driver acknowledgments, and export CSV or print-ready audits.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button variant="secondary" onClick={exportCsv} disabled={filteredReadings.length === 0}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
          <Button onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Print Report
          </Button>
        </div>
      </div>

      {/* Report Filter Controls */}
      <Card className="p-4 no-print">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="text-[var(--mt-text-subtle)] block mb-1">Select Shipment</label>
            <Select value={shipment?.id ?? ''} onValueChange={setSelectedShipmentId}>
              <SelectTrigger>
                <SelectValue placeholder="Choose shipment" />
              </SelectTrigger>
              <SelectContent>
                {state?.shipments.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.shipment_code} — {s.origin} → {s.destination} ({s.status})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="text-[var(--mt-text-subtle)] block mb-1">From Date (Optional)</label>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>

          <div>
            <label className="text-[var(--mt-text-subtle)] block mb-1">To Date (Optional)</label>
            <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
        </div>
      </Card>

      {/* Printable Report Header */}
      <Card className="print-surface">
        <CardHeader className="border-b border-[var(--mt-border)] pb-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-mono text-[var(--mt-accent-text)] flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5" />
                MEDITEMP GUARDIAN · EASTERN INDIA COLD CHAIN AUDIT
              </p>
              <CardTitle className="text-xl mt-1">
                Shipment {shipment?.shipment_code ?? '—'} · {medicine?.medicine_name ?? '—'}
              </CardTitle>
              <CardDescription className="mt-1">
                Generated {formatISTDateTime(nowMs)} · Device {device?.id ?? '—'} ({device?.connection_status ?? '—'}) ·{' '}
                {gpsTrailCount} GPS fixes logged
              </CardDescription>
            </div>
            <div className="text-right text-xs font-mono tabular-nums">
              <p className="text-[var(--mt-text-subtle)]">Permitted Limits</p>
              <p className="text-base font-bold text-[var(--mt-accent-text)]">
                {medicine ? `${medicine.min_temperature.toFixed(1)}°C to ${medicine.max_temperature.toFixed(1)}°C` : '—'}
              </p>
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-5 space-y-6">
          {/* Shipment & Medicine Metadata */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
            <div>
              <p className="text-[var(--mt-text-subtle)]">Driver / Vehicle</p>
              <p className="font-medium text-[var(--mt-text)] mt-0.5">
                {shipment?.driver_name ?? '—'} · {shipment?.vehicle_id ?? '—'}
              </p>
              {shipment?.driver_phone && (
                <p className="font-mono text-[var(--mt-text-subtle)] mt-0.5">{shipment.driver_phone}</p>
              )}
            </div>
            <div>
              <p className="text-[var(--mt-text-subtle)]">Regional Corridor</p>
              <p className="font-medium text-[var(--mt-text)] mt-0.5">
                {shipment ? `${shipment.origin} → ${shipment.destination}` : '—'}
              </p>
              <p className="text-[var(--mt-text-subtle)] mt-0.5">
                {shipment?.origin_state ?? 'Odisha'} → {shipment?.destination_state ?? 'Odisha'}
              </p>
            </div>
            <div>
              <p className="text-[var(--mt-text-subtle)]">Terrain &amp; Corridor</p>
              <p className="font-medium text-[var(--mt-text)] mt-0.5">{shipment?.terrain_type ?? 'Valley / Highway'}</p>
              <p className="text-[var(--mt-text-subtle)] mt-0.5">{shipment?.route_corridor ?? 'Regional Highway'}</p>
            </div>
            <div>
              <p className="text-[var(--mt-text-subtle)]">Duration &amp; Status</p>
              <p className="font-mono font-medium text-[var(--mt-text)] mt-0.5 tabular-nums">
                {formatDuration(shipmentDurationSeconds)} · {shipment?.status ?? '—'}
              </p>
              <p className="text-[var(--mt-text-subtle)] mt-0.5">Units: {shipment?.units_count ?? '—'}</p>
            </div>
          </div>

          {/* Recorded Statistics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            <div className="rounded-xl dark:rounded-lg bg-[#EAF4FF] dark:bg-[var(--mt-surface-alt)] border border-[#BBD9FF] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Min Temp</p>
              <p className="font-mono text-lg font-bold text-[#172554] dark:text-[var(--mt-text)] tabular-nums mt-0.5">
                {summary.lowestTemperature !== null ? `${summary.lowestTemperature.toFixed(1)}°C` : '—'}
              </p>
            </div>
            <div className="rounded-xl dark:rounded-lg bg-[#FFF0E3] dark:bg-[var(--mt-surface-alt)] border border-[#FCD4AF] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Max Temp</p>
              <p className="font-mono text-lg font-bold text-[#172554] dark:text-[var(--mt-text)] tabular-nums mt-0.5">
                {summary.highestTemperature !== null ? `${summary.highestTemperature.toFixed(1)}°C` : '—'}
              </p>
            </div>
            <div className="rounded-xl dark:rounded-lg bg-[#F0EBFF] dark:bg-[var(--mt-surface-alt)] border border-[#D3C4FF] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Average Temp</p>
              <p className="font-mono text-lg font-bold text-[#4169E1] dark:text-[var(--mt-accent-text)] tabular-nums mt-0.5">
                {avgTemp !== null ? `${avgTemp.toFixed(1)}°C` : '—'}
              </p>
            </div>
            <div className="rounded-xl dark:rounded-lg bg-[#FFF9F0] dark:bg-[var(--mt-surface-alt)] border border-[#F5D0A9] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Excursions</p>
              <p className="font-mono text-lg font-bold text-[#D97706] dark:text-amber-400 tabular-nums mt-0.5">
                {summary.excursionCount}
              </p>
            </div>
            <div className="rounded-xl dark:rounded-lg bg-[#FEECEC] dark:bg-[var(--mt-surface-alt)] border border-[#F8B8BA] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Time Above Max</p>
              <p className="font-mono text-lg font-bold text-[#E5484D] dark:text-red-400 tabular-nums mt-0.5">
                {formatDuration(summary.timeAboveMaxSeconds)}
              </p>
            </div>
            <div className="rounded-xl dark:rounded-lg bg-[#DDF5F2] dark:bg-[var(--mt-surface-alt)] border border-[#A8E6DF] dark:border-[var(--mt-border)] p-3">
              <p className="text-[var(--mt-text-subtle)]">Time Below Min</p>
              <p className="font-mono text-lg font-bold text-[#E5484D] dark:text-red-400 tabular-nums mt-0.5">
                {formatDuration(summary.timeBelowMinSeconds)}
              </p>
            </div>
          </div>

          {/* Temperature Graph */}
          <div className="pt-2">
            <h4 className="text-xs font-semibold text-[var(--mt-text)] mb-3">Recorded Temperature Curve</h4>
            <TemperatureChart readings={filteredReadings} medicine={medicine} height={260} showTimeFilter={false} />
          </div>

          {/* Excursion History Table */}
          <div>
            <h4 className="text-xs font-semibold text-[var(--mt-text)] mb-2">Excursion Events Summary (IST)</h4>
            {shipmentExcursions.length === 0 ? (
              <p className="text-xs text-[#14532D] dark:text-emerald-400 rounded-xl dark:rounded-lg border border-[#A7E8CB] dark:border-emerald-500/35 bg-[#E3F8EE] dark:bg-emerald-500/10 p-3">
                Zero excursion events recorded for this shipment.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl dark:rounded-lg border border-[var(--mt-border)]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#EAF4FF]/70 dark:bg-[var(--mt-surface-alt)] text-[var(--mt-text-muted)] border-b border-[var(--mt-border)]">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">Direction</th>
                      <th className="px-3 py-2.5 font-medium">Start Time (IST)</th>
                      <th className="px-3 py-2.5 font-medium">End Time (IST)</th>
                      <th className="px-3 py-2.5 font-medium text-right">Duration</th>
                      <th className="px-3 py-2.5 font-medium text-right">Min / Max (°C)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--mt-border)] font-mono tabular-nums">
                    {shipmentExcursions.map((exc) => (
                      <tr key={exc.id} className="hover:bg-[var(--mt-surface-hover)]">
                        <td className="px-3 py-2.5 font-sans text-red-600 dark:text-red-300 font-medium">
                          {exc.direction === 'ABOVE_MAX' ? 'Above Maximum' : 'Below Minimum'}
                        </td>
                        <td className="px-3 py-2.5 text-[var(--mt-text-muted)]">{formatISTDateTime(exc.start_time)}</td>
                        <td className="px-3 py-2.5 text-[var(--mt-text-muted)]">
                          {exc.end_time ? formatISTDateTime(exc.end_time) : 'Active'}
                        </td>
                        <td className="px-3 py-2.5 text-right text-[var(--mt-text)]">{formatDuration(exc.duration_seconds)}</td>
                        <td className="px-3 py-2.5 text-right text-[var(--mt-text)]">
                          {exc.min_temperature.toFixed(1)}° / {exc.max_temperature.toFixed(1)}°
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Driver Acknowledgments Audit */}
          {shipmentAlerts.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold text-[var(--mt-text)] mb-2">Alarm &amp; Driver Acknowledgment Audit</h4>
              <div className="overflow-x-auto rounded-xl dark:rounded-lg border border-[var(--mt-border)]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#EAF4FF]/70 dark:bg-[var(--mt-surface-alt)] text-[var(--mt-text-muted)] border-b border-[var(--mt-border)]">
                    <tr>
                      <th className="px-3 py-2 font-medium">Alert Type</th>
                      <th className="px-3 py-2 font-medium">Triggered (IST)</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium">Acknowledged By</th>
                      <th className="px-3 py-2 font-medium text-right">Temp at Ack</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--mt-border)] font-mono tabular-nums">
                    {shipmentAlerts.map((a) => (
                      <tr key={a.id}>
                        <td className="px-3 py-2 font-sans text-[var(--mt-text)]">{a.severity} · {a.alert_type}</td>
                        <td className="px-3 py-2 text-[var(--mt-text-muted)]">{formatISTTime(a.created_at)}</td>
                        <td className="px-3 py-2 font-sans text-[var(--mt-text-muted)]">
                          {a.acknowledged ? 'Acknowledged' : 'Unacknowledged'}
                        </td>
                        <td className="px-3 py-2 font-sans text-[var(--mt-text-muted)]">
                          {a.acknowledged_by ? `${a.acknowledged_by} (${formatISTTime(a.acknowledged_at)})` : '—'}
                        </td>
                        <td className="px-3 py-2 text-right text-[var(--mt-accent-text)]">
                          {a.temperature_at_ack !== null && a.temperature_at_ack !== undefined
                            ? `${a.temperature_at_ack.toFixed(1)}°C`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
