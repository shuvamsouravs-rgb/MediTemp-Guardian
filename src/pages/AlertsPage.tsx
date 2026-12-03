import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import { formatISTDateTime } from '@/shared/northeast';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent } from '@/src/components/ui/card';

export const AlertsPage: React.FC = () => {
  const { state, activeAlerts, acknowledgeAlert, clearResolvedAlerts } = useMediTemp();
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'CRITICAL' | 'WARNING' | 'ERROR'>('ALL');
  const [ackFilter, setAckFilter] = useState<'ALL' | 'UNACKNOWLEDGED' | 'ACKNOWLEDGED'>('ALL');

  const filtered = useMemo(() => {
    return activeAlerts.filter((a) => {
      if (severityFilter !== 'ALL' && a.severity !== severityFilter) return false;
      if (ackFilter === 'UNACKNOWLEDGED' && a.acknowledged) return false;
      if (ackFilter === 'ACKNOWLEDGED' && !a.acknowledged) return false;
      return true;
    });
  }, [activeAlerts, severityFilter, ackFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold font-display text-[var(--mt-text)]">
            Authority Alert Queue &amp; Audit Trail
          </h2>
          <p className="text-sm text-[var(--mt-text-muted)]">
            Tracks {state?.settings.alarm_repeat_interval_seconds ?? 20}s repeating alarms (20s–2 min), driver acknowledgments, temperature at ack, and preserved excursion logs in IST.
          </p>
        </div>

        <Button variant="outline" size="sm" onClick={clearResolvedAlerts}>
          <Trash2 className="h-4 w-4" />
          Clear Resolved Warnings
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(['ALL', 'CRITICAL', 'WARNING', 'ERROR'] as const).map((sev) => (
            <button
              key={sev}
              onClick={() => setSeverityFilter(sev)}
              className={`px-3 py-1.5 rounded-xl dark:rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                severityFilter === sev
                  ? 'bg-[#4169E1] text-white border border-[#4169E1] shadow-sm dark:bg-[var(--mt-accent-soft)] dark:text-[var(--mt-accent-text)] dark:border-[var(--mt-border-strong)] dark:shadow-none'
                  : 'bg-[#FFFFFF] text-[#172554]/80 border border-[var(--mt-border)] hover:bg-[#EAF4FF] hover:text-[#172554] dark:bg-[var(--mt-surface)] dark:text-[var(--mt-text-muted)] dark:hover:text-[var(--mt-text)]'
              }`}
            >
              {sev === 'ALL' ? 'All Severities' : sev}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {(['ALL', 'UNACKNOWLEDGED', 'ACKNOWLEDGED'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setAckFilter(st)}
              className={`px-3 py-1.5 rounded-xl dark:rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                ackFilter === st
                  ? 'bg-[#4169E1] text-white border border-[#4169E1] shadow-sm dark:bg-[var(--mt-accent-soft)] dark:text-[var(--mt-accent-text)] dark:border-[var(--mt-border-strong)] dark:shadow-none'
                  : 'bg-[#FFFFFF] text-[#172554]/80 border border-[var(--mt-border)] hover:bg-[#EAF4FF] hover:text-[#172554] dark:bg-[var(--mt-surface)] dark:text-[var(--mt-text-muted)] dark:hover:text-[var(--mt-text)]'
              }`}
            >
              {st === 'ALL' ? 'All Status' : st === 'UNACKNOWLEDGED' ? 'Unacknowledged' : 'Acknowledged'}
            </button>
          ))}
        </div>
      </div>

      {/* Alerts List */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <Card className="p-10 text-center text-[var(--mt-text-muted)] bg-[#E3F8EE]/60 border-[#A7E8CB] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
            <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
            <p className="text-sm font-medium text-[var(--mt-text)]">No alerts match the selected filters</p>
          </Card>
        ) : (
          filtered.map((alert) => {
            const med = state?.medicines.find((m) => m.id === alert.medicine_id);
            const shp = state?.shipments.find((s) => s.id === alert.shipment_id);
            const dev = state?.devices.find((d) => d.id === alert.device_id);
            const isCrit = alert.severity === 'CRITICAL';
            const isWarn = alert.severity === 'WARNING';

            return (
              <Card
                key={alert.id}
                className={
                  alert.acknowledged
                    ? 'border-[#A7E8CB] bg-[#E3F8EE] dark:border-[var(--mt-border)] dark:bg-[var(--mt-surface)]'
                    : isCrit
                    ? 'border-[#F8B8BA] bg-[#FEECEC] dark:border-red-500/55 dark:bg-red-950/25'
                    : isWarn
                    ? 'border-[#FCD4AF] bg-[#FFF0E3] dark:border-amber-500/45 dark:bg-amber-950/15'
                    : 'border-[#D3C4FF] bg-[#F0EBFF] dark:border-[var(--mt-border)] dark:bg-[var(--mt-surface)]'
                }
              >
                <CardContent className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    {isCrit ? (
                      <AlertOctagon className="h-5 w-5 text-[#E5484D] dark:text-red-400 shrink-0 mt-0.5" />
                    ) : isWarn ? (
                      <AlertTriangle className="h-5 w-5 text-[#F59E0B] dark:text-amber-400 shrink-0 mt-0.5" />
                    ) : (
                      <WifiOff className="h-5 w-5 text-violet-600 dark:text-[var(--mt-text-subtle)] shrink-0 mt-0.5" />
                    )}

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            alert.acknowledged
                              ? 'text-emerald-800 dark:text-[var(--mt-text)]'
                              : isCrit
                              ? 'text-[#E5484D] dark:text-red-300'
                              : isWarn
                              ? 'text-[#B45309] dark:text-amber-300'
                              : 'text-violet-700 dark:text-[var(--mt-text)]'
                          }`}
                        >
                          {alert.severity} · {alert.alert_type.replaceAll('_', ' ')}
                        </span>
                        <span className="text-[var(--mt-text-subtle)]">·</span>
                        <span className="font-mono text-[var(--mt-text)]">{shp?.shipment_code ?? alert.shipment_id}</span>
                        {shp?.driver_name && (
                          <>
                            <span className="text-[var(--mt-text-subtle)]">·</span>
                            <span className="text-[var(--mt-text-muted)]">{shp.driver_name}</span>
                          </>
                        )}
                        <span className="text-[var(--mt-text-subtle)]">·</span>
                        <span className="text-[var(--mt-accent-text)] font-medium">{med?.medicine_name ?? 'Medicine'}</span>
                        {alert.repeat_count !== undefined && alert.repeat_count > 1 && (
                          <>
                            <span className="text-[var(--mt-text-subtle)]">·</span>
                            <span className="font-mono text-[#E5484D] dark:text-red-300 inline-flex items-center gap-1">
                              <BellRing className="h-3 w-3" />
                              Repeat #{alert.repeat_count} ({alert.repeat_interval_seconds ?? state?.settings.alarm_repeat_interval_seconds ?? 20}s)
                            </span>
                          </>
                        )}
                      </div>

                      <p className="text-sm text-[var(--mt-text)]">
                        {alert.temperature !== null && (
                          <span className="font-mono font-bold mr-2 tabular-nums">
                            {alert.temperature.toFixed(1)}°C
                          </span>
                        )}
                        {alert.message}
                      </p>

                      <p className="text-xs text-[var(--mt-text-muted)]">
                        Guidance: {alert.driver_guidance}
                      </p>

                      {alert.latitude !== undefined &&
                      alert.latitude !== null &&
                      alert.longitude !== undefined &&
                      alert.longitude !== null ? (
                        <p className="text-[11px] font-mono text-[var(--mt-accent-text)] flex items-center gap-1">
                          <MapPin className="h-3 w-3" />
                          Alert GPS: {alert.latitude.toFixed(4)}, {alert.longitude.toFixed(4)}
                        </p>
                      ) : dev?.last_gps ? (
                        <p className="text-[11px] font-mono text-[var(--mt-text-subtle)] flex items-center gap-1">
                          <MapPin className="h-3 w-3" />
                          Last Known GPS: {dev.last_gps.latitude.toFixed(4)}, {dev.last_gps.longitude.toFixed(4)} ({dev.last_gps.gps_status})
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-row md:flex-col items-center md:items-end justify-between gap-2 shrink-0">
                    <span className="text-xs font-mono text-[var(--mt-text-subtle)] tabular-nums flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {formatISTDateTime(alert.created_at)}
                    </span>

                    <div className="flex items-center gap-2">
                      {shp?.driver_phone && (
                        <a
                          href={`tel:${shp.driver_phone.replace(/\s+/g, '')}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-teal-500/40 bg-teal-500/10 px-2.5 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-200 hover:bg-teal-500/20"
                        >
                          <Phone className="h-3 w-3" />
                          Call Driver
                        </a>
                      )}

                      {alert.acknowledged ? (
                        <div className="text-right">
                          <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1 justify-end">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Ack by {alert.acknowledged_by ?? 'Operator'}
                          </span>
                          <p className="text-[11px] font-mono text-[var(--mt-text-subtle)]">
                            {formatISTDateTime(alert.acknowledged_at)}
                            {alert.temperature_at_ack !== null && alert.temperature_at_ack !== undefined
                              ? ` · ${alert.temperature_at_ack.toFixed(1)}°C`
                              : ''}
                          </p>
                        </div>
                      ) : (
                        <Button size="sm" variant={isCrit ? 'destructive' : 'secondary'} onClick={() => acknowledgeAlert(alert.id)}>
                          Acknowledge
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
};
