import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  MapPin,
  Play,
  Plus,
  Square,
  Truck,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import { ShipmentRecord, computeExcursionSummary, formatDuration } from '@/shared/safety';
import { TemperatureChart } from '@/src/components/TemperatureChart';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/src/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import { Input } from '@/src/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/src/components/ui/select';
import { Switch } from '@/src/components/ui/switch';

export const ShipmentsPage: React.FC = () => {
  const {
    state,
    activeShipment,
    createShipment,
    updateShipment,
    activateShipment,
    startShipment,
    endShipment,
    nowMs,
  } = useMediTemp();

  const [createOpen, setCreateOpen] = useState(false);
  const [detailShipment, setDetailShipment] = useState<ShipmentRecord | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Form fields
  const [shipmentCode, setShipmentCode] = useState(`SHP-2026-${Math.floor(500 + Math.random() * 400)}`);
  const [medicineId, setMedicineId] = useState(state?.medicines[0]?.id ?? '');
  const [deviceId, setDeviceId] = useState(state?.devices[0]?.id ?? 'MTG-ESP32-001');
  const [driverName, setDriverName] = useState('');
  const [vehicleId, setVehicleId] = useState('REEFER-TX-18');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [startImmediately, setStartImmediately] = useState(true);

  const shipments = useMemo(() => {
    if (!state) return [];
    if (statusFilter === 'ALL') return state.shipments;
    return state.shipments.filter((s) => s.status === statusFilter);
  }, [state, statusFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await createShipment({
      shipment_code: shipmentCode,
      medicine_id: medicineId || state?.medicines[0]?.id || '',
      device_id: deviceId || state?.devices[0]?.id || 'MTG-ESP32-001',
      driver_name: driverName,
      vehicle_id: vehicleId,
      origin,
      destination,
      status: startImmediately ? 'In Transit' : 'Scheduled',
      start_time: startImmediately ? new Date().toISOString() : null,
      estimated_delivery: new Date(Date.now() + 4 * 3600_000).toISOString(),
      end_time: null,
      start_immediately: startImmediately,
    });
    if (ok) {
      setCreateOpen(false);
      setShipmentCode(`SHP-2026-${Math.floor(500 + Math.random() * 400)}`);
      setDriverName('');
      setOrigin('');
      setDestination('');
    }
  };

  const detailReadings = useMemo(() => {
    if (!detailShipment || !state) return [];
    return state.readings.filter((r) => r.shipment_id === detailShipment.id);
  }, [detailShipment, state]);

  const detailExcursions = useMemo(() => {
    if (!detailShipment || !state) return [];
    return state.excursions.filter((e) => e.shipment_id === detailShipment.id);
  }, [detailShipment, state]);

  const detailMedicine = useMemo(() => {
    if (!detailShipment || !state) return null;
    return state.medicines.find((m) => m.id === detailShipment.medicine_id) || null;
  }, [detailShipment, state]);

  const detailSummary = useMemo(
    () => computeExcursionSummary(detailExcursions, detailReadings, nowMs),
    [detailExcursions, detailReadings, nowMs]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold font-display text-white">Shipment Management</h2>
          <p className="text-sm text-slate-400">
            Assign cold-chain medicine profiles, start live transit monitoring, and inspect excursion history.
          </p>
        </div>

        <Button
          onClick={() => {
            setMedicineId(state?.medicines[0]?.id ?? '');
            setDeviceId(state?.devices[0]?.id ?? 'MTG-ESP32-001');
            setCreateOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          New Shipment
        </Button>
      </div>

      {/* Status Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {['ALL', 'In Transit', 'Alert', 'Scheduled', 'Delivered', 'Completed'].map((st) => (
          <button
            key={st}
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              statusFilter === st
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'bg-[#0B162B] text-slate-400 border border-[#1E3356] hover:text-slate-200'
            }`}
          >
            {st === 'ALL' ? 'All Shipments' : st}
          </button>
        ))}
      </div>

      {/* Shipments Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {shipments.map((shp) => {
          const med = state?.medicines.find((m) => m.id === shp.medicine_id);
          const isCurrent = activeShipment?.id === shp.id;
          const excCount = state?.excursions.filter((e) => e.shipment_id === shp.id).length ?? 0;

          const statusTextColor =
            shp.status === 'Alert'
              ? 'text-red-400'
              : shp.status === 'In Transit'
              ? 'text-cyan-400'
              : shp.status === 'Completed' || shp.status === 'Delivered'
              ? 'text-emerald-400'
              : 'text-slate-300';

          return (
            <Card key={shp.id} className={isCurrent ? 'border-cyan-500/50' : ''}>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
                      <span>{shp.shipment_code}</span>
                      <span aria-hidden="true">·</span>
                      <span className={statusTextColor}>{shp.status}</span>
                      {isCurrent && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-cyan-300 font-semibold">ACTIVE MONITOR</span>
                        </>
                      )}
                    </div>
                    <CardTitle className="mt-1 flex items-center gap-2">
                      <Truck className="h-4 w-4 text-cyan-400 shrink-0" />
                      <span>{shp.origin} → {shp.destination}</span>
                    </CardTitle>
                  </div>

                  <Button size="sm" variant="outline" onClick={() => setDetailShipment(shp)}>
                    <Eye className="h-3.5 w-3.5" />
                    Details
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-slate-400">Driver & Vehicle</p>
                    <p className="text-slate-100 font-medium mt-0.5">
                      {shp.driver_name} · <span className="font-mono">{shp.vehicle_id}</span>
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">ESP32 Unit & Excursions</p>
                    <p className="text-slate-100 font-mono mt-0.5">
                      {shp.device_id} · {excCount} excursion{excCount === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>

                {/* Inline Medicine Reassignment (Automatically updates thresholds across the app) */}
                <div className="pt-2 border-t border-[#1E3356] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <label className="text-slate-400 block mb-1">
                      Cargo Medicine Profile ({med ? `${med.min_temperature.toFixed(1)}°C – ${med.max_temperature.toFixed(1)}°C` : '—'})
                    </label>
                    <Select
                      value={shp.medicine_id}
                      onValueChange={(val) => updateShipment(shp.id, { medicine_id: val })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select medicine" />
                      </SelectTrigger>
                      <SelectContent>
                        {state?.medicines.map((m) => (
                          <SelectItem key={m.id} value={m.id}>
                            {m.medicine_name} ({m.min_temperature.toFixed(1)}°C to {m.max_temperature.toFixed(1)}°C)
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 sm:pt-5">
                    {!isCurrent && (shp.status === 'In Transit' || shp.status === 'Alert') && (
                      <Button size="sm" variant="secondary" onClick={() => activateShipment(shp.id)}>
                        Monitor Live
                      </Button>
                    )}
                    {shp.status === 'Scheduled' && (
                      <Button size="sm" onClick={() => startShipment(shp.id)}>
                        <Play className="h-3.5 w-3.5" />
                        Start Transit
                      </Button>
                    )}
                    {(shp.status === 'In Transit' || shp.status === 'Alert') && (
                      <Button size="sm" variant="outline" onClick={() => endShipment(shp.id, 'Completed')}>
                        <Square className="h-3.5 w-3.5" />
                        End Shipment
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Create Shipment Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New Cold-Chain Shipment</DialogTitle>
            <DialogDescription>
              Assign driver, route, ESP32 device, and medicine temperature profile.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-300 block mb-1">Shipment ID</label>
                <Input value={shipmentCode} onChange={(e) => setShipmentCode(e.target.value)} required />
              </div>
              <div>
                <label className="text-xs text-slate-300 block mb-1">Vehicle ID</label>
                <Input value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} required />
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-300 block mb-1">Driver Full Name</label>
              <Input
                placeholder="e.g. Jordan Patel"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-300 block mb-1">Origin Facility</label>
                <Input
                  placeholder="Boston Cold Hub"
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="text-xs text-slate-300 block mb-1">Destination</label>
                <Input
                  placeholder="Mercy General Hospital"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-300 block mb-1">Medicine Profile</label>
                <Select value={medicineId} onValueChange={setMedicineId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose medicine" />
                  </SelectTrigger>
                  <SelectContent>
                    {state?.medicines.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.medicine_name} ({m.min_temperature}°C–{m.max_temperature}°C)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-slate-300 block mb-1">ESP32 Sensor Unit</label>
                <Select value={deviceId} onValueChange={setDeviceId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose device" />
                  </SelectTrigger>
                  <SelectContent>
                    {state?.devices.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.id} — {d.device_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <label className="flex items-center justify-between rounded-lg border border-[#1E3356] bg-[#071021] p-3 cursor-pointer">
              <div>
                <p className="text-xs font-medium text-slate-200">Start Transit Monitoring Immediately</p>
                <p className="text-[11px] text-slate-400">Sets this shipment as the active live dashboard feed.</p>
              </div>
              <Switch checked={startImmediately} onCheckedChange={setStartImmediately} />
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Create Shipment</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Shipment Detail Modal */}
      <Dialog open={Boolean(detailShipment)} onOpenChange={(open) => !open && setDetailShipment(null)}>
        <DialogContent className="max-w-3xl">
          {detailShipment && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <span>{detailShipment.shipment_code}</span>
                  <span className="text-slate-400 font-normal text-sm">· {detailShipment.status}</span>
                </DialogTitle>
                <DialogDescription>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5" />
                    {detailShipment.origin} → {detailShipment.destination} · Driver: {detailShipment.driver_name}
                  </span>
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-3">
                    <p className="text-slate-400">Min Recorded</p>
                    <p className="font-mono text-lg font-bold text-white tabular-nums mt-0.5">
                      {detailSummary.lowestTemperature !== null ? `${detailSummary.lowestTemperature.toFixed(1)}°C` : '—'}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-3">
                    <p className="text-slate-400">Max Recorded</p>
                    <p className="font-mono text-lg font-bold text-white tabular-nums mt-0.5">
                      {detailSummary.highestTemperature !== null ? `${detailSummary.highestTemperature.toFixed(1)}°C` : '—'}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-3">
                    <p className="text-slate-400">Excursions</p>
                    <p className="font-mono text-lg font-bold text-amber-400 tabular-nums mt-0.5">
                      {detailSummary.excursionCount}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-3">
                    <p className="text-slate-400">Total Exposure</p>
                    <p className="font-mono text-lg font-bold text-red-400 tabular-nums mt-0.5">
                      {formatDuration(detailSummary.totalExcursionSeconds)}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg bg-[#071021] border border-[#1E3356] p-3">
                  <TemperatureChart readings={detailReadings} medicine={detailMedicine} height={220} />
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-slate-300 mb-2">Excursion Events Log</h4>
                  {detailExcursions.length === 0 ? (
                    <div className="flex items-center gap-2 text-xs text-emerald-300 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>No temperature excursions logged for this shipment.</span>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {detailExcursions.map((exc) => (
                        <div
                          key={exc.id}
                          className="rounded-lg border border-red-500/30 bg-red-950/25 p-3 text-xs flex flex-wrap items-center justify-between gap-2"
                        >
                          <div>
                            <p className="font-semibold text-red-300">
                              {exc.direction === 'ABOVE_MAX' ? 'High-Temp Excursion' : 'Low-Temp Excursion'}
                            </p>
                            <p className="text-slate-400 font-mono mt-0.5">
                              {new Date(exc.start_time).toLocaleString()} →{' '}
                              {exc.end_time ? new Date(exc.end_time).toLocaleTimeString() : 'Ongoing'}
                            </p>
                          </div>
                          <div className="text-right font-mono tabular-nums">
                            <p className="text-slate-200 flex items-center gap-1 justify-end">
                              <Clock className="h-3 w-3 text-red-400" />
                              {formatDuration(exc.duration_seconds)}
                            </p>
                            <p className="text-slate-400">
                              Peak {exc.max_temperature.toFixed(1)}°C / Low {exc.min_temperature.toFixed(1)}°C
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
