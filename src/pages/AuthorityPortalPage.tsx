import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  Eye,
  Flag,
  MapPin,
  Navigation,
  Phone,
  Search,
  ShieldAlert,
  Truck,
  WifiOff,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import {
  ConnectionStatus,
  SafetyStatus,
  ShipmentRecord,
  evaluateTemperatureSafety,
} from '@/shared/safety';
import { NORTHEAST_STATES, NortheastState, formatISTDateTime, formatISTTime } from '@/shared/northeast';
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

  // Enrich every shipment with live device, medicine, safety evaluation, and GPS trail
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
      return {
        shipment,
        device,
        medicine,
        evaluation,
        gpsTrail,
      };
    });
  }, [state, staleTimeout, nowMs]);

  // 8 Organization KPIs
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

  // Map entries (active / alert / scheduled shipments matching selected NE state)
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

  // Filtered & sorted table rows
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
          <p className="text-xs font-mono text-cyan-400">
            ORGANIZATION AUTHORITY COMMAND CENTER · EAST &amp; NORTHEAST INDIA (12 STATES)
          </p>
          <h1 className="text-2xl font-bold font-display text-white mt-0.5">
            Regional Cold-Chain Fleet & GPS Monitoring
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
        <Card className="p-3.5">
          <p className="text-[11px] text-slate-400">Active Shipments</p>
          <p className="text-2xl font-mono font-bold text-white mt-1 tabular-nums">{kpis.totalActive}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-slate-400">Safe Shipments</p>
          <p className="text-2xl font-mono font-bold text-emerald-400 mt-1 tabular-nums">{kpis.safeCount}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-slate-400">Warnings</p>
          <p className="text-2xl font-mono font-bold text-amber-400 mt-1 tabular-nums">{kpis.warnCount}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-slate-400">Critical Excursions</p>
          <p className="text-2xl font-mono font-bold text-red-400 mt-1 tabular-nums">{kpis.critCount}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-slate-400">Offline / Stale Units</p>
          <p className="text-2xl font-mono font-bold text-slate-200 mt-1 tabular-nums">{kpis.offlineDevices}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-slate-400">Active Drivers</p>
          <p className="text-2xl font-mono font-bold text-cyan-300 mt-1 tabular-nums">{kpis.activeDrivers}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-slate-400">Delivered</p>
          <p className="text-2xl font-mono font-bold text-teal-300 mt-1 tabular-nums">{kpis.deliveredCount}</p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] text-slate-400">Doses / Units Transit</p>
          <p className="text-2xl font-mono font-bold text-white mt-1 tabular-nums">
            {kpis.totalMedicineUnits.toLocaleString('en-IN')}
          </p>
        </Card>
      </div>

      {/* Northeast India State Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => {
            setSelectedState('ALL');
            setFocusedMapShipmentId(null);
          }}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
            selectedState === 'ALL'
              ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
              : 'bg-[#0B162B] text-slate-400 border border-[#1E3356] hover:text-white'
          }`}
        >
          All East & NE States
        </button>
        {NORTHEAST_STATES.map((st) => (
          <button
            key={st}
            onClick={() => {
              setSelectedState(st);
              setFocusedMapShipmentId(null);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
              selectedState === st
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                : 'bg-[#0B162B] text-slate-400 border border-[#1E3356] hover:text-white'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Row 2: Interactive Northeast India Map + Authority Alert Queue */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <Card className="xl:col-span-8 flex flex-col">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-cyan-400" />
                  Northeast India Live Logistics & GPS Map
                </CardTitle>
                <CardDescription>
                  Click any vehicle marker for live temperature, safe limits, GPS update time (IST), and shipment inspection.
                </CardDescription>
              </div>
              <span className="text-xs font-mono text-slate-400">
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
        <Card className="xl:col-span-4 flex flex-col">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-red-400" />
                Authority Alert Queue
              </CardTitle>
              {onNavigate && (
                <button
                  onClick={() => onNavigate('alerts')}
                  className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
                >
                  All Alerts
                </button>
              )}
            </div>
            <CardDescription>
              Driver acknowledgment stops the 20s buzzer; excursions remain monitored until recovered.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex-1 space-y-2.5 max-h-[455px] overflow-y-auto pr-1">
            {priorityAlerts.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto mb-2" />
                No alerts across Northeast India fleet.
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
                    className={`rounded-xl border p-3 text-xs space-y-2 ${
                      isCrit && !al.acknowledged
                        ? 'bg-red-950/40 border-red-500/60'
                        : isWarn && !al.acknowledged
                        ? 'bg-amber-950/25 border-amber-500/40'
                        : 'bg-[#071021] border-[#1E3356]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-semibold ${
                          isCrit ? 'text-red-300' : isWarn ? 'text-amber-300' : 'text-slate-300'
                        }`}
                      >
                        {al.severity} · {shp?.shipment_code ?? al.shipment_id}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {formatISTTime(al.created_at)}
                      </span>
                    </div>

                    <p className="text-slate-100">
                      <span className="font-medium">{shp?.driver_name ?? 'Driver'}</span> ({shp?.vehicle_id}) ·{' '}
                      {med?.medicine_name ?? 'Medicine'}
                    </p>
                    <p className="text-slate-300">
                      {al.temperature !== null ? `${al.temperature.toFixed(1)}°C — ` : ''}
                      {al.message}
                    </p>

                    {/* Driver Acknowledgment & Excursion Condition State */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#1E3356]/70">
                      <div className="space-y-0.5 text-[11px]">
                        <p className={al.acknowledged ? 'text-emerald-300 font-medium' : 'text-red-300 font-semibold'}>
                          {al.acknowledged
                            ? `Ack by ${al.acknowledged_by} (${formatISTTime(al.acknowledged_at)})`
                            : `Not Acknowledged · Repeat #${al.repeat_count ?? 1}`}
                        </p>
                        <p className="text-slate-400">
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
                            className="h-7 px-2 inline-flex items-center gap-1 rounded-md border border-teal-500/40 text-teal-300 hover:bg-teal-500/15 text-[11px]"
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

      {/* Live Shipment Monitoring Table (13 columns + Search/Filter/Sort) */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Live Regional Shipment Monitoring</CardTitle>
              <CardDescription>
                Filter across Northeast India states, medicines, drivers, temperature status, or ESP32 connection health.
              </CardDescription>
            </div>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-3">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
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
          <div className="overflow-x-auto rounded-lg border border-[#1E3356]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#071021] text-slate-400 border-b border-[#1E3356] whitespace-nowrap">
                <tr>
                  <th className="px-3 py-2.5 font-medium">
                    <button onClick={() => handleSort('code')} className="inline-flex items-center gap-1 cursor-pointer hover:text-white">
                      Shipment ID <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-medium">Driver</th>
                  <th className="px-3 py-2.5 font-medium">Vehicle</th>
                  <th className="px-3 py-2.5 font-medium">Medicine</th>
                  <th className="px-3 py-2.5 font-medium text-right">
                    <button onClick={() => handleSort('temp')} className="inline-flex items-center gap-1 cursor-pointer hover:text-white">
                      Temp <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-medium">Safe Range</th>
                  <th className="px-3 py-2.5 font-medium">Origin</th>
                  <th className="px-3 py-2.5 font-medium">Destination</th>
                  <th className="px-3 py-2.5 font-medium">Current GPS Location</th>
                  <th className="px-3 py-2.5 font-medium">
                    <button onClick={() => handleSort('gps_time')} className="inline-flex items-center gap-1 cursor-pointer hover:text-white">
                      Last GPS (IST) <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-medium">Device</th>
                  <th className="px-3 py-2.5 font-medium">Temp Status</th>
                  <th className="px-3 py-2.5 font-medium text-right">
                    <button onClick={() => handleSort('progress')} className="inline-flex items-center gap-1 cursor-pointer hover:text-white">
                      Progress <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 font-medium text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E3356]">
                {filteredRows.map(({ shipment, device, medicine, evaluation }) => {
                  const gps = device?.last_gps;
                  const tempText =
                    device?.sensor_connected && device.current_temperature !== null
                      ? `${device.current_temperature.toFixed(1)}°C`
                      : 'Error';
                  const tempColor =
                    evaluation.status === 'SAFE'
                      ? 'text-emerald-400'
                      : evaluation.status === 'WARNING'
                      ? 'text-amber-400'
                      : evaluation.status === 'CRITICAL'
                      ? 'text-red-400'
                      : 'text-slate-400';

                  return (
                    <tr
                      key={shipment.id}
                      className="hover:bg-[#10203C]/50 transition-colors cursor-pointer"
                      onClick={() => setDetailShipment(shipment)}
                    >
                      <td className="px-3 py-2.5 font-mono font-semibold text-cyan-300 whitespace-nowrap">
                        {shipment.shipment_code}
                      </td>
                      <td className="px-3 py-2.5 text-slate-100 whitespace-nowrap">{shipment.driver_name}</td>
                      <td className="px-3 py-2.5 font-mono text-slate-300 whitespace-nowrap">{shipment.vehicle_id}</td>
                      <td className="px-3 py-2.5 text-slate-200 max-w-[160px] truncate">
                        {medicine?.medicine_name ?? '—'}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-mono font-bold tabular-nums whitespace-nowrap ${tempColor}`}>
                        {tempText}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-300 whitespace-nowrap tabular-nums">
                        {medicine ? `${medicine.min_temperature.toFixed(1)}–${medicine.max_temperature.toFixed(1)}°C` : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-slate-300 max-w-[150px] truncate">{shipment.origin}</td>
                      <td className="px-3 py-2.5 text-slate-300 max-w-[150px] truncate">{shipment.destination}</td>
                      <td className="px-3 py-2.5 font-mono text-[11px] whitespace-nowrap">
                        {gps ? (
                          <span className={gps.gps_fix ? 'text-cyan-300' : 'text-amber-300'}>
                            {gps.latitude.toFixed(4)}, {gps.longitude.toFixed(4)}
                            {gps.gps_fix ? '' : ' (Stale)'}
                          </span>
                        ) : (
                          <span className="text-slate-500">Unavailable</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-300 whitespace-nowrap">
                        {formatISTDateTime(gps?.recorded_at ?? device?.last_seen)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] whitespace-nowrap">
                        <span
                          className={
                            device?.connection_status === 'ONLINE'
                              ? 'text-emerald-400'
                              : device?.connection_status === 'DATA_STALE'
                              ? 'text-amber-400'
                              : 'text-red-400'
                          }
                        >
                          {device?.connection_status ?? 'OFFLINE'}
                        </span>
                      </td>
                      <td className={`px-3 py-2.5 font-semibold whitespace-nowrap ${tempColor}`}>
                        {evaluation.status}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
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
                            <Navigation className="h-3.5 w-3.5 text-cyan-400" />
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
                    <td colSpan={14} className="px-4 py-8 text-center text-slate-400">
                      No shipments match the selected Northeast India filters.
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
        <Card className="border-amber-500/40">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Flag className="h-4 w-4 text-amber-400" />
              Open Driver Field Reports ({openIssues.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {openIssues.map((iss) => {
              const shp = state?.shipments.find((s) => s.id === iss.shipment_id);
              return (
                <div
                  key={iss.id}
                  className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3.5 flex items-start justify-between gap-3"
                >
                  <div className="space-y-1">
                    <p className="font-semibold text-amber-200">
                      {iss.category.replaceAll('_', ' ')} · {shp?.shipment_code ?? iss.shipment_id}
                    </p>
                    <p className="text-slate-200">{iss.message}</p>
                    <p className="text-slate-400 font-mono">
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
