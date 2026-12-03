import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  Eye,
  Flag,
  Gauge,
  MapPin,
  Navigation,
  Package,
  Phone,
  Search,
  ShieldAlert,
  Truck,
  Users,
  WifiOff,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import {
  ConnectionStatus,
  SafetyStatus,
  ShipmentRecord,
  computeHeuristicExcursionRisk,
  evaluateTemperatureSafety,
} from '@/shared/safety';
import { EASTERN_INDIA_STATES, NortheastState, formatISTDateTime, formatISTTime } from '@/shared/northeast';
import { NortheastMap, MapShipmentEntry } from '@/src/components/NortheastMap';
import { ShipmentDetailModal } from '@/src/components/ShipmentDetailModal';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import { Input } from '@/src/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/src/components/ui/select';

type SortField = 'code' | 'temp' | 'progress' | 'gps_time';

export const AuthorityPortalPage: React.FC<{ onNavigate?: (page: string) => void }> = ({ onNavigate }) => {
  const { state, nowMs, acknowledgeAlert, resolveIssue } = useMediTemp();

  const [selectedState, setSelectedState] = useState<NortheastState | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [medicineFilter, setMedicineFilter] = useState<string>('ALL');
  const [driverFilter, setDriverFilter] = useState<string>('ALL');
  const [tempStatusFilter, setTempStatusFilter] = useState<SafetyStatus | 'ALL'>('ALL');
  const [deviceStatusFilter, setDeviceStatusFilter] = useState<ConnectionStatus | 'ALL'>('ALL');
  const [sortField, setSortField] = useState<SortField>('code');
  const [sortAsc, setSortAsc] = useState(true);
  const [detailShipment, setDetailShipment] = useState<ShipmentRecord | null>(null);
  const [focusedMapShipmentId, setFocusedMapShipmentId] = useState<string | null>(null);

  const staleTimeout = state?.settings.stale_timeout_seconds ?? 20;

  const enrichedShipments = useMemo(() => {
    if (!state) return [];
    return state.shipments.map((shipment) => {
      const device = state.devices.find((d) => d.id === shipment.device_id);
      const medicine = state.medicines.find((m) => m.id === shipment.medicine_id);
      const evaluation = evaluateTemperatureSafety({
        temperature: device?.current_temperature ?? null,
        sensorConnected: device?.sensor_connected ?? false,
        lastTimestamp: device?.last_seen ?? null,
        staleTimeoutSeconds: staleTimeout,
        profile: medicine,
        deviceConnectionStatus: device?.connection_status,
        nowMs,
      });
      const gpsTrail = (state.gps_trails || []).filter((g) => g.shipment_id === shipment.id);
      const excursionCount = (state.excursions || []).filter((e) => e.shipment_id === shipment.id).length;
      const risk = computeHeuristicExcursionRisk({
        temperature: device?.sensor_connected ? device.current_temperature : null,
        profile: medicine,
        evaluationStatus: evaluation.status,
        excursionCount,
        terrain: shipment.terrain_type,
        gpsStale:
          !device?.last_gps?.gps_fix ||
          device?.connection_status === 'DATA_STALE' ||
          device?.connection_status === 'OFFLINE',
      });
      return {
        shipment,
        device,
        medicine,
        evaluation,
        gpsTrail,
        risk,
      };
    });
  }, [state, staleTimeout, nowMs]);

  const kpis = useMemo(() => {
    const active = enrichedShipments.filter(
      (e) => e.shipment.status === 'In Transit' || e.shipment.status === 'Alert'
    );
    const safeCount = active.filter((e) => e.evaluation.status === 'SAFE').length;
    const warnCount = active.filter((e) => e.evaluation.status === 'WARNING').length;
    const critCount = active.filter((e) => e.evaluation.status === 'CRITICAL').length;
    const offlineDevices = (state?.devices ?? []).filter(
      (d) => d.connection_status === 'OFFLINE' || d.connection_status === 'DATA_STALE' || d.connection_status === 'SENSOR_DISCONNECTED'
    ).length;
    const activeDriverNames = new Set(active.map((e) => e.shipment.driver_name));
    const deliveredCount = enrichedShipments.filter(
      (e) => e.shipment.status === 'Delivered' || e.shipment.status === 'Completed'
    ).length;
    const totalMedicineUnits = active.reduce((acc, e) => acc + (e.shipment.units_count ?? 1000), 0);

    return {
      totalActive: active.length,
      safeCount,
      warnCount,
      critCount,
      offlineDevices,
      activeDrivers: activeDriverNames.size,
      deliveredCount,
      totalMedicineUnits,
    };
  }, [enrichedShipments, state?.devices]);

  const topRiskActive = useMemo(() => {
    const active = enrichedShipments.filter(
      (e) => e.shipment.status === 'In Transit' || e.shipment.status === 'Alert'
    );
    return [...active].sort((a, b) => b.risk.score - a.risk.score).slice(0, 3);
  }, [enrichedShipments]);

  const mapEntries: MapShipmentEntry[] = useMemo(() => {
    return enrichedShipments
      .filter((e) => e.shipment.status !== 'Completed')
      .filter((e) => {
        if (selectedState === 'ALL') return true;
        return e.shipment.origin_state === selectedState || e.shipment.destination_state === selectedState;
      })
      .map((e) => ({
        shipment: e.shipment,
        device: e.device,
        medicine: e.medicine,
        status: e.evaluation.status,
        gpsTrail: e.gpsTrail,
      }));
  }, [enrichedShipments, selectedState]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = enrichedShipments.filter((e) => {
      if (selectedState !== 'ALL') {
        const matchesState =
          e.shipment.origin_state === selectedState || e.shipment.destination_state === selectedState;
        if (!matchesState) return false;
      }
      if (medicineFilter !== 'ALL' && e.shipment.medicine_id !== medicineFilter) return false;
      if (driverFilter !== 'ALL' && e.shipment.driver_name !== driverFilter) return false;
      if (tempStatusFilter !== 'ALL' && e.evaluation.status !== tempStatusFilter) return false;
      if (deviceStatusFilter !== 'ALL' && e.device?.connection_status !== deviceStatusFilter) return false;

      if (q) {
        const hay = `${e.shipment.shipment_code} ${e.shipment.driver_name} ${e.shipment.vehicle_id} ${e.shipment.origin} ${e.shipment.destination} ${e.medicine?.medicine_name ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'code') {
        cmp = a.shipment.shipment_code.localeCompare(b.shipment.shipment_code);
      } else if (sortField === 'temp') {
        cmp = (a.device?.current_temperature ?? -999) - (b.device?.current_temperature ?? -999);
      } else if (sortField === 'progress') {
        cmp = (a.shipment.progress_percent ?? 0) - (b.shipment.progress_percent ?? 0);
      } else if (sortField === 'gps_time') {
        cmp = Date.parse(a.device?.last_gps?.recorded_at ?? '0') - Date.parse(b.device?.last_gps?.recorded_at ?? '0');
      }
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [
    enrichedShipments,
    selectedState,
    medicineFilter,
    driverFilter,
    tempStatusFilter,
    deviceStatusFilter,
    searchQuery,
    sortField,
    sortAsc,
  ]);

  const driverNames = useMemo(() => {
    const set = new Set<string>();
    for (const s of state?.shipments ?? []) set.add(s.driver_name);
    return Array.from(set);
  }, [state?.shipments]);

  const priorityAlerts = useMemo(() => {
    return (state?.alerts ?? []).slice(0, 12);
  }, [state?.alerts]);

  const openIssues = useMemo(() => {
    return (state?.driver_issues ?? []).filter((i) => i.status === 'OPEN');
  }, [state?.driver_issues]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((v) => !v);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-[var(--mt-accent-text)]">
            ORGANIZATION AUTHORITY COMMAND CENTER · EASTERN INDIA (4 STATES)
          </p>
          <h1 className="text-2xl font-bold font-display text-[var(--mt-text)] mt-0.5">
            Regional Cold-Chain Fleet &amp; GPS Monitoring
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {onNavigate && (
            <Button size="sm" variant="secondary" onClick={() => onNavigate('shipments')}>
              <Truck className="h-4 w-4" />
              Manage / Assign Shipments
            </Button>
          )}
        </div>
      </div>

      {/* 8 Authority KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
        <Card className="p-3.5 bg-[#EAF4FF] border-[#BBD9FF] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] font-medium dark:font-normal text-[#172554]/75 dark:text-[var(--mt-text-subtle)]">Active Shipments</p>
            <span className="h-6 w-6 rounded-lg bg-[#FFFFFF]/85 text-[#4169E1] flex items-center justify-center shrink-0 dark:hidden">
              <Truck className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="text-2xl font-mono font-bold text-[#172554] dark:text-[var(--mt-text)] mt-1 tabular-nums">{kpis.totalActive}</p>
        </Card>
        <Card className="p-3.5 bg-[#E3F8EE] border-[#A7E8CB] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] font-medium dark:font-normal text-[#172554]/75 dark:text-[var(--mt-text-subtle)]">Safe Shipments</p>
            <span className="h-6 w-6 rounded-lg bg-[#FFFFFF]/85 text-emerald-600 flex items-center justify-center shrink-0 dark:hidden">
              <CheckCircle2 className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="text-2xl font-mono font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">{kpis.safeCount}</p>
        </Card>
        <Card className="p-3.5 bg-[#FFF0E3] border-[#FCD4AF] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] font-medium dark:font-normal text-[#172554]/75 dark:text-[var(--mt-text-subtle)]">Warnings</p>
            <span className="h-6 w-6 rounded-lg bg-[#FFFFFF]/85 text-[#F59E0B] flex items-center justify-center shrink-0 dark:hidden">
              <AlertTriangle className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="text-2xl font-mono font-bold text-[#D97706] dark:text-amber-400 mt-1 tabular-nums">{kpis.warnCount}</p>
        </Card>
        <Card className="p-3.5 bg-[#FEECEC] border-[#F8B8BA] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] font-medium dark:font-normal text-[#172554]/75 dark:text-[var(--mt-text-subtle)]">Critical Excursions</p>
            <span className="h-6 w-6 rounded-lg bg-[#FFFFFF]/85 text-[#E5484D] flex items-center justify-center shrink-0 dark:hidden">
              <ShieldAlert className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="text-2xl font-mono font-bold text-[#E5484D] dark:text-red-400 mt-1 tabular-nums">{kpis.critCount}</p>
        </Card>
        <Card className="p-3.5 bg-[#F0EBFF] border-[#D3C4FF] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] font-medium dark:font-normal text-[#172554]/75 dark:text-[var(--mt-text-subtle)]">Offline / Stale Units</p>
            <span className="h-6 w-6 rounded-lg bg-[#FFFFFF]/85 text-violet-600 flex items-center justify-center shrink-0 dark:hidden">
              <WifiOff className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="text-2xl font-mono font-bold text-[#172554] dark:text-[var(--mt-text)] mt-1 tabular-nums">{kpis.offlineDevices}</p>
        </Card>
        <Card className="p-3.5 bg-[#FFF9F0] border-[#F2DFC0] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] font-medium dark:font-normal text-[#172554]/75 dark:text-[var(--mt-text-subtle)]">Active Drivers</p>
            <span className="h-6 w-6 rounded-lg bg-[#FFFFFF]/90 text-[#4169E1] flex items-center justify-center shrink-0 dark:hidden">
              <Users className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="text-2xl font-mono font-bold text-[#4169E1] dark:text-[var(--mt-accent-text)] mt-1 tabular-nums">{kpis.activeDrivers}</p>
        </Card>
        <Card className="p-3.5 bg-[#DDF5F2] border-[#A8E6DF] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] font-medium dark:font-normal text-[#172554]/75 dark:text-[var(--mt-text-subtle)]">Delivered</p>
            <span className="h-6 w-6 rounded-lg bg-[#FFFFFF]/85 text-[#0D9488] flex items-center justify-center shrink-0 dark:hidden">
              <Activity className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="text-2xl font-mono font-bold text-[#0F766E] dark:text-teal-300 mt-1 tabular-nums">{kpis.deliveredCount}</p>
        </Card>
        <Card className="p-3.5 bg-[#FFFFFF] border-[#C9D8F0] dark:bg-[var(--mt-surface)] dark:border-[var(--mt-border)]">
          <div className="flex items-center justify-between gap-1.5">
            <p className="text-[11px] font-medium dark:font-normal text-[#172554]/75 dark:text-[var(--mt-text-subtle)]">Doses / Units Transit</p>
            <span className="h-6 w-6 rounded-lg bg-[#EAF4FF] text-[#4169E1] flex items-center justify-center shrink-0 dark:hidden">
              <Package className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="text-2xl font-mono font-bold text-[#172554] dark:text-[var(--mt-text)] mt-1 tabular-nums">
            {kpis.totalMedicineUnits.toLocaleString('en-IN')}
          </p>
        </Card>
      </div>

      {/* State Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => {
            setSelectedState('ALL');
            setFocusedMapShipmentId(null);
          }}
          className={`px-3 py-1.5 rounded-xl dark:rounded-lg text-xs font-medium cursor-pointer transition-colors ${
            selectedState === 'ALL'
              ? 'bg-[#4169E1] text-white border border-[#4169E1] shadow-sm dark:bg-[var(--mt-accent-soft)] dark:text-[var(--mt-accent-text)] dark:border-[var(--mt-border-strong)] dark:shadow-none'
              : 'bg-[#FFFFFF] text-[#172554]/80 border border-[var(--mt-border)] hover:bg-[#EAF4FF] hover:text-[#172554] dark:bg-[var(--mt-surface)] dark:text-[var(--mt-text-muted)] dark:hover:text-[var(--mt-text)]'
          }`}
        >
          All Eastern States
        </button>
        {EASTERN_INDIA_STATES.map((st) => (
          <button
            key={st}
            onClick={() => {
              setSelectedState(st);
              setFocusedMapShipmentId(null);
            }}
            className={`px-3 py-1.5 rounded-xl dark:rounded-lg text-xs font-medium cursor-pointer transition-colors ${
              selectedState === st
                ? 'bg-[#4169E1] text-white border border-[#4169E1] shadow-sm dark:bg-[var(--mt-accent-soft)] dark:text-[var(--mt-accent-text)] dark:border-[var(--mt-border-strong)] dark:shadow-none'
                : 'bg-[#FFFFFF] text-[#172554]/80 border border-[var(--mt-border)] hover:bg-[#EAF4FF] hover:text-[#172554] dark:bg-[var(--mt-surface)] dark:text-[var(--mt-text-muted)] dark:hover:text-[var(--mt-text)]'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Row 2: Eastern India OpenStreetMap Regional View + Authority Alert Queue */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <Card className="xl:col-span-8 flex flex-col bg-[#FFFFFF] dark:bg-[var(--mt-surface)]">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-[var(--mt-accent-text)]" />
                  Eastern India Live GPS Tracking Map
                </CardTitle>
                <CardDescription>
                  Click any vehicle marker for live temperature, safe limits, GPS update time (IST), and shipment inspection.
                </CardDescription>
              </div>
              <span className="text-xs font-mono text-[var(--mt-text-subtle)]">
                {mapEntries.length} shipment(s) plotted
              </span>
            </div>
          </CardHeader>
          <CardContent className="flex-1">
            <NortheastMap
              entries={mapEntries}
              selectedState={selectedState}
              focusedShipmentId={focusedMapShipmentId}
              height={430}
              nowMs={nowMs}
              staleTimeoutSeconds={staleTimeout}
              onSelectShipment={(shpId) => {
                const found = state?.shipments.find((s) => s.id === shpId) || null;
                setDetailShipment(found);
              }}
            />
          </CardContent>
        </Card>

        {/* Authority Alert & Driver Acknowledgment Queue */}
        <Card className="xl:col-span-4 flex flex-col bg-[#FFFFFF] dark:bg-[var(--mt-surface)]">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#E5484D] dark:text-red-400" />
                Authority Alert Queue
              </CardTitle>
              {onNavigate && (
                <button
                  onClick={() => onNavigate('alerts')}
                  className="text-xs text-[var(--mt-accent-text)] hover:underline cursor-pointer"
                >
                  All Alerts
                </button>
              )}
            </div>
            <CardDescription>
              Driver acknowledgment stops the {state?.settings.alarm_repeat_interval_seconds ?? 20}s buzzer; excursions remain monitored until recovered.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-1 space-y-2.5 max-h-[455px] overflow-y-auto pr-1">
            {priorityAlerts.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--mt-text-muted)]">
                <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
                No alerts across Eastern India fleet.
              </div>
            ) : (
              priorityAlerts.map((al) => {
                const shp = state?.shipments.find((s) => s.id === al.shipment_id);
                const med = state?.medicines.find((m) => m.id === al.medicine_id);
                const dev = state?.devices.find((d) => d.id === al.device_id);
                const isCrit = al.severity === 'CRITICAL';
                const isWarn = al.severity === 'WARNING';

                const ongoingExcursion = state?.excursions.some(
                  (e) => e.shipment_id === al.shipment_id && e.end_time === null
                );

                return (
                  <div
                    key={al.id}
                    className={`rounded-2xl dark:rounded-xl border p-3 text-xs space-y-2 ${
                      al.acknowledged
                        ? 'bg-[#E3F8EE] border-[#A7E8CB] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)]'
                        : isCrit
                        ? 'bg-[#FEECEC] border-[#F8B8BA] dark:bg-red-950/40 dark:border-red-500/60'
                        : isWarn
                        ? 'bg-[#FFF0E3] border-[#FCD4AF] dark:bg-amber-950/25 dark:border-amber-500/45'
                        : 'bg-[#F0EBFF] border-[#D3C4FF] dark:bg-[var(--mt-surface-alt)] dark:border-[var(--mt-border)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-semibold ${
                          al.acknowledged
                            ? 'text-emerald-800 dark:text-[var(--mt-text)]'
                            : isCrit
                            ? 'text-[#E5484D] dark:text-red-300'
                            : isWarn
                            ? 'text-[#B45309] dark:text-amber-300'
                            : 'text-violet-700 dark:text-[var(--mt-text)]'
                        }`}
                      >
                        {al.severity} · {shp?.shipment_code ?? al.shipment_id}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--mt-text-subtle)]">
                        {formatISTTime(al.created_at)}
                      </span>
                    </div>

                    <p className="text-[var(--mt-text)]">
                      <span className="font-medium">{shp?.driver_name ?? 'Driver'}</span> ({shp?.vehicle_id}) ·{' '}
                      {med?.medicine_name ?? 'Medicine'}
                    </p>
                    <p className="text-[var(--mt-text-muted)]">
                      {al.temperature !== null ? `${al.temperature.toFixed(1)}°C — ` : ''}
                      {al.message}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--mt-border)]">
                      <div className="space-y-0.5 text-[11px]">
                        <p
                          className={
                            al.acknowledged
                              ? 'text-emerald-700 dark:text-emerald-300 font-medium'
                              : 'text-[#E5484D] dark:text-red-300 font-semibold'
                          }
                        >
                          {al.acknowledged
                            ? `Ack by ${al.acknowledged_by} (${formatISTTime(al.acknowledged_at)})`
                            : `Not Acknowledged · Repeat #${al.repeat_count ?? 1}`}
                        </p>
                        <p className="text-[var(--mt-text-subtle)]">
                          {dev?.connection_status === 'OFFLINE' || dev?.connection_status === 'DATA_STALE'
                            ? 'Device Offline / Stale'
                            : ongoingExcursion
                            ? 'Excursion Ongoing'
                            : 'Temp Recovered / Normal'}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {shp && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-[11px]"
                            onClick={() => setDetailShipment(shp)}
                          >
                            Open
                          </Button>
                        )}
                        {shp?.driver_phone && (
                          <a
                            href={`tel:${shp.driver_phone.replace(/\s+/g, '')}`}
                            className="h-7 px-2 inline-flex items-center gap-1 rounded-md border border-teal-500/40 text-teal-700 dark:text-teal-300 hover:bg-teal-500/15 text-[11px]"
                          >
                            <Phone className="h-3 w-3" />
                            Call
                          </a>
                        )}
                        {!al.acknowledged && (
                          <Button
                            size="sm"
                            variant={isCrit ? 'destructive' : 'secondary'}
                            className="h-7 px-2 text-[11px]"
                            onClick={() => acknowledgeAlert(al.id)}
                          >
                            Ack
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Simulated / Heuristic Fleet Excursion Risk Strip */}
      {topRiskActive.length > 0 && (
        <Card className="bg-[#FFF9F0]/90 dark:bg-[var(--mt-surface)]">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Gauge className="h-4 w-4 text-[#4169E1] dark:text-[var(--mt-accent-text)]" />
                Fleet Excursion Risk Watchlist
              </CardTitle>
              <span className="rounded-md border border-[#D3C4FF] bg-[#F0EBFF] dark:border-[var(--mt-border-strong)] dark:bg-[var(--mt-surface-alt)] px-2.5 py-0.5 text-[11px] font-mono text-[#172554]/80 dark:text-[var(--mt-text-muted)]">
                Simulated / Heuristic Estimate
              </span>
            </div>
            <CardDescription>
              Mathematical heuristic index derived from active thermal margin, prior excursions, terrain type, and GPS link freshness (not predictive AI).
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            {topRiskActive.map(({ shipment, medicine, risk }) => (
              <div
                key={shipment.id}
                onClick={() => setDetailShipment(shipment)}
                className="rounded-2xl dark:rounded-xl border border-[var(--mt-border)] bg-[#FFFFFF] dark:bg-[var(--mt-surface-alt)] p-3.5 space-y-2 cursor-pointer hover:border-[var(--mt-border-strong)] shadow-xs dark:shadow-none transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[var(--mt-text)]">{shipment.shipment_code}</span>
                  <span
                    className={`font-mono font-bold px-2 py-0.5 rounded border text-[10px] ${
                      risk.level === 'HIGH'
                        ? 'border-[#F8B8BA] text-[#E5484D] bg-[#FEECEC] dark:border-red-400 dark:text-red-300 dark:bg-red-950/50'
                        : risk.level === 'ELEVATED'
                        ? 'border-[#FCD4AF] text-[#D97706] bg-[#FFF0E3] dark:border-amber-400 dark:text-amber-300 dark:bg-amber-950/50'
                        : 'border-[#BBD9FF] text-[#4169E1] bg-[#EAF4FF] dark:border-sky-400 dark:text-violet-300 dark:bg-violet-950/50'
                    }`}
                  >
                    {risk.level} · {risk.score}/100
                  </span>
                </div>
                <p className="text-[var(--mt-text-muted)] truncate">
                  {medicine?.medicine_name ?? 'Cargo'} · {shipment.origin_state} → {shipment.destination_state}
                </p>
                <p className="text-[11px] text-[var(--mt-text-subtle)]">{risk.factors.join(' · ')}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Live Shipment Monitoring Table */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Live Regional Shipment Monitoring</CardTitle>
              <CardDescription>
                Filter across Eastern India states, medicines, drivers, temperature status, or ESP32 connection health.
              </CardDescription>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-3">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[var(--mt-text-subtle)] absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                className="pl-8 text-xs"
                placeholder="Search ID, driver, vehicle, city..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <Select value={medicineFilter} onValueChange={setMedicineFilter}>
              <SelectTrigger className="text-xs">
                <SelectValue placeholder="All Medicines" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Medicines</SelectItem>
                {state?.medicines.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.medicine_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={driverFilter} onValueChange={setDriverFilter}>
              <SelectTrigger className="text-xs">
                <SelectValue placeholder="All Drivers" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Drivers</SelectItem>
                {driverNames.map((d) => (
                  <SelectItem key={d} value={d}>
                    {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={tempStatusFilter}
              onValueChange={(v) => setTempStatusFilter(v as SafetyStatus | 'ALL')}
            >
              <SelectTrigger className="text-xs">
                <SelectValue placeholder="All Temp Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Temp Status</SelectItem>
                <SelectItem value="SAFE">SAFE (Green)</SelectItem>
                <SelectItem value="WARNING">WARNING (Orange)</SelectItem>
                <SelectItem value="CRITICAL">CRITICAL (Red)</SelectItem>
                <SelectItem value="SENSOR_ERROR">SENSOR ERROR (Gray)</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={deviceStatusFilter}
              onValueChange={(v) => setDeviceStatusFilter(v as ConnectionStatus | 'ALL')}
            >
              <SelectTrigger className="text-xs">
                <SelectValue placeholder="All Device Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Device Status</SelectItem>
                <SelectItem value="ONLINE">ONLINE</SelectItem>
                <SelectItem value="DATA_STALE">DATA STALE</SelectItem>
                <SelectItem value="SENSOR_DISCONNECTED">SENSOR DISCONNECTED</SelectItem>
                <SelectItem value="OFFLINE">OFFLINE</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-[var(--mt-border)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--mt-surface-alt)] text-[var(--mt-text-muted)] border-b border-[var(--mt-border)] whitespace-nowrap">
                <tr>
                  <th className="px-3 py-2.5 font-medium">
                    <button onClick={() => handleSort('code')} className="inline-flex items-center gap-1 cursor-pointer hover:text-[var(--mt-text)]">
                      Shipment ID <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-medium">Driver</th>
                  <th className="px-3 py-2.5 font-medium">Vehicle</th>
                  <th className="px-3 py-2.5 font-medium">Medicine</th>
                  <th className="px-3 py-2.5 font-medium text-right">
                    <button onClick={() => handleSort('temp')} className="inline-flex items-center gap-1 cursor-pointer hover:text-[var(--mt-text)]">
                      Temp <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-medium">Safe Range</th>
                  <th className="px-3 py-2.5 font-medium">Origin</th>
                  <th className="px-3 py-2.5 font-medium">Destination</th>
                  <th className="px-3 py-2.5 font-medium">Current GPS Location</th>
                  <th className="px-3 py-2.5 font-medium">
                    <button onClick={() => handleSort('gps_time')} className="inline-flex items-center gap-1 cursor-pointer hover:text-[var(--mt-text)]">
                      Last GPS (IST) <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-medium">Device</th>
                  <th className="px-3 py-2.5 font-medium">Temp Status</th>
                  <th className="px-3 py-2.5 font-medium text-right">
                    <button onClick={() => handleSort('progress')} className="inline-flex items-center gap-1 cursor-pointer hover:text-[var(--mt-text)]">
                      Progress <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-medium text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--mt-border)]">
                {filteredRows.map(({ shipment, device, medicine, evaluation }) => {
                  const gps = device?.last_gps;
                  const tempText =
                    device?.sensor_connected && device.current_temperature !== null
                      ? `${device.current_temperature.toFixed(1)}°C`
                      : 'Error';
                  const tempColor =
                    evaluation.status === 'SAFE'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : evaluation.status === 'WARNING'
                      ? 'text-amber-600 dark:text-amber-400'
                      : evaluation.status === 'CRITICAL'
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-[var(--mt-text-subtle)]';

                  return (
                    <tr
                      key={shipment.id}
                      className="hover:bg-[var(--mt-surface-hover)] transition-colors cursor-pointer"
                      onClick={() => setDetailShipment(shipment)}
                    >
                      <td className="px-3 py-2.5 font-mono font-semibold text-[var(--mt-accent-text)] whitespace-nowrap">
                        {shipment.shipment_code}
                      </td>
                      <td className="px-3 py-2.5 text-[var(--mt-text)] whitespace-nowrap">{shipment.driver_name}</td>
                      <td className="px-3 py-2.5 font-mono text-[var(--mt-text-muted)] whitespace-nowrap">{shipment.vehicle_id}</td>
                      <td className="px-3 py-2.5 text-[var(--mt-text)] max-w-[160px] truncate">
                        {medicine?.medicine_name ?? '—'}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-mono font-bold tabular-nums whitespace-nowrap ${tempColor}`}>
                        {tempText}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[var(--mt-text-muted)] whitespace-nowrap tabular-nums">
                        {medicine ? `${medicine.min_temperature.toFixed(1)}–${medicine.max_temperature.toFixed(1)}°C` : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-[var(--mt-text-muted)] max-w-[150px] truncate">{shipment.origin}</td>
                      <td className="px-3 py-2.5 text-[var(--mt-text-muted)] max-w-[150px] truncate">{shipment.destination}</td>
                      <td className="px-3 py-2.5 font-mono text-[11px] whitespace-nowrap">
                        {gps ? (
                          <span className={gps.gps_fix ? 'text-[var(--mt-accent-text)]' : 'text-amber-600 dark:text-amber-300'}>
                            {gps.latitude.toFixed(4)}, {gps.longitude.toFixed(4)}
                            {gps.gps_fix ? '' : ' (Stale)'}
                          </span>
                        ) : (
                          <span className="text-[var(--mt-text-subtle)]">Unavailable</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--mt-text-muted)] whitespace-nowrap">
                        {formatISTDateTime(gps?.recorded_at ?? device?.last_seen)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] whitespace-nowrap">
                        <span
                          className={
                            device?.connection_status === 'ONLINE'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : device?.connection_status === 'DATA_STALE'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-red-600 dark:text-red-400'
                          }
                        >
                          {device?.connection_status ?? 'OFFLINE'}
                        </span>
                      </td>
                      <td className={`px-3 py-2.5 font-semibold whitespace-nowrap ${tempColor}`}>
                        {evaluation.status}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[var(--mt-text)] whitespace-nowrap">
                        {shipment.progress_percent ?? 0}%
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2"
                            onClick={() => setFocusedMapShipmentId(shipment.id)}
                            title="Focus on Map"
                          >
                            <Navigation className="h-3.5 w-3.5 text-[var(--mt-accent-text)]" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2"
                            onClick={() => setDetailShipment(shipment)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Details
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredRows.length === 0 && (
                  <tr>
                    <td colSpan={14} className="px-4 py-8 text-center text-[var(--mt-text-muted)]">
                      No shipments match the selected regional filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Driver Field Issues Panel */}
      {openIssues.length > 0 && (
        <Card className="border-[#FCD4AF] dark:border-amber-500/40">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Flag className="h-4 w-4 text-[#F59E0B] dark:text-amber-400" />
              Open Driver Field Reports ({openIssues.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {openIssues.map((iss) => {
              const shp = state?.shipments.find((s) => s.id === iss.shipment_id);
              return (
                <div
                  key={iss.id}
                  className="rounded-2xl dark:rounded-xl border border-[#FCD4AF] bg-[#FFF0E3] dark:border-amber-500/35 dark:bg-amber-950/20 p-3.5 flex items-start justify-between gap-3"
                >
                  <div className="space-y-1">
                    <p className="font-semibold text-[#B45309] dark:text-amber-200">
                      {iss.category.replaceAll('_', ' ')} · {shp?.shipment_code ?? iss.shipment_id}
                    </p>
                    <p className="text-[var(--mt-text)]">{iss.message}</p>
                    <p className="text-[var(--mt-text-subtle)] font-mono">
                      {iss.driver_name} · {formatISTDateTime(iss.created_at)}
                    </p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => resolveIssue(iss.id)}>
                    Mark Resolved
                  </Button>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Full Shipment Detail Screen Modal */}
      <ShipmentDetailModal shipment={detailShipment} onClose={() => setDetailShipment(null)} />
    </div>
  );
};
