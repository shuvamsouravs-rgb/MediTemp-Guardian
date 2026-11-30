import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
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
          <h2 className="text-xl font-bold font-display text-white">Alert History & Audit Trail</h2>
          <p className="text-sm text-slate-400">
            Critical temperature excursions are permanently preserved even after temperatures return to normal.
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
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                severityFilter === sev
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  : 'bg-[#0B162B] text-slate-400 border border-[#1E3356] hover:text-slate-200'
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
              className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                ackFilter === st
                  ? 'bg-[#14294D] text-white border border-cyan-500/40'
                  : 'bg-[#0B162B] text-slate-400 border border-[#1E3356] hover:text-slate-200'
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
          <Card className="p-10 text-center text-slate-400">
            <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-200">No alerts match the selected filters</p>
          </Card>
        ) : (
          filtered.map((alert) => {
            const med = state?.medicines.find((m) => m.id === alert.medicine_id);
            const shp = state?.shipments.find((s) => s.id === alert.shipment_id);
            const isCrit = alert.severity === 'CRITICAL';
            const isWarn = alert.severity === 'WARNING';

            return (
              <Card
                key={alert.id}
                className={
                  isCrit && !alert.acknowledged
                    ? 'border-red-500/50 bg-red-950/25'
                    : isWarn && !alert.acknowledged
                    ? 'border-amber-500/40 bg-amber-950/15'
                    : ''
                }
              >
                <CardContent className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    {isCrit ? (
                      <AlertOctagon className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
                    ) : isWarn ? (
                      <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                    ) : (
                      <WifiOff className="h-5 w-5 text-slate-400 shrink-0 mt-0.5" />
                    )}

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            isCrit ? 'text-red-300' : isWarn ? 'text-amber-300' : 'text-slate-300'
                          }`}
                        >
                          {alert.severity} · {alert.alert_type.replaceAll('_', ' ')}
                        </span>
                        <span className="text-slate-500">·</span>
                        <span className="font-mono text-slate-300">{shp?.shipment_code ?? alert.shipment_id}</span>
                        <span className="text-slate-500">·</span>
                        <span className="text-cyan-300">{med?.medicine_name ?? 'Medicine'}</span>
                      </div>

                      <p className="text-sm text-slate-100">
                        {alert.temperature !== null && (
                          <span className="font-mono font-bold mr-2 tabular-nums">
                            {alert.temperature.toFixed(1)}°C
                          </span>
                        )}
                        {alert.message}
                      </p>

                      <p className="text-xs text-slate-400">
                        Guidance: {alert.driver_guidance}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-row md:flex-col items-center md:items-end justify-between gap-2 shrink-0">
                    <span className="text-xs font-mono text-slate-400 tabular-nums flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {new Date(alert.created_at).toLocaleString()}
                    </span>

                    {alert.acknowledged ? (
                      <span className="text-xs text-emerald-400 font-medium flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Ack by {alert.acknowledged_by ?? 'Operator'}
                      </span>
                    ) : (
                      <Button size="sm" variant={isCrit ? 'destructive' : 'secondary'} onClick={() => acknowledgeAlert(alert.id)}>
                        Acknowledge
                      </Button>
                    )}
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
