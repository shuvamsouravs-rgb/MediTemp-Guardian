import React, { useMemo, useState } from 'react';
import {
  Eye,
  MapPin,
  Navigation,
  Play,
  Plus,
  Square,
  Truck,
} from 'lucide-react';
import { useMediTemp } from '@/src/context/MediTempContext';
import { ShipmentRecord } from '@/shared/safety';
import {
  NORTHEAST_HUBS,
  NORTHEAST_STATES,
  NortheastState,
  TerrainType,
  formatISTDateTime,
} from '@/shared/northeast';
import { ShipmentDetailModal } from '@/src/components/ShipmentDetailModal';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card';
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
  } = useMediTemp();

  const [createOpen, setCreateOpen] = useState(false);
  const [detailShipment, setDetailShipment] = useState<ShipmentRecord | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const drivers = useMemo(
    () => (state?.users ?? []).filter((u) => u.role === 'driver'),
    [state?.users]
  );

  // Form fields
  const [shipmentCode, setShipmentCode] = useState(`SHP-2026-${Math.floor(500 + Math.random() * 400)}`);
  const [medicineId, setMedicineId] = useState(state?.medicines[0]?.id ?? '');
  const [deviceId, setDeviceId] = useState(state?.devices[0]?.id ?? 'MTG-ESP32-001');
  const [selectedDriverId, setSelectedDriverId] = useState<string>('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('+91 98640 00000');
  const [vehicleId, setVehicleId] = useState('AS-01-RC-4421');
  const [originHubId, setOriginHubId] = useState<string>('hub-ghy');
  const [destHubId, setDestHubId] = useState<string>('hub-shl');
  const [origin, setOrigin] = useState('Guwahati Central Cold Hub');
  const [originState, setOriginState] = useState<NortheastState>('Assam');
  const [originDistrict, setOriginDistrict] = useState('Kamrup Metropolitan');
  const [originCity, setOriginCity] = useState('Guwahati');
  const [destination, setDestination] = useState('Shillong NEIGRIHMS Cold Store');
  const [destinationState, setDestinationState] = useState<NortheastState>('Meghalaya');
  const [destinationDistrict, setDestinationDistrict] = useState('East Khasi Hills');
  const [destinationCity, setDestinationCity] = useState('Shillong');
  const [terrainType, setTerrainType] = useState<TerrainType>('Mountainous');
  const [routeCorridor, setRouteCorridor] = useState('NH-6 Mountain Corridor');
  const [unitsCount, setUnitsCount] = useState('2500');
  const [startImmediately, setStartImmediately] = useState(true);

  const applyOriginHub = (hubId: string) => {
    setOriginHubId(hubId);
    const hub = NORTHEAST_HUBS.find((h) => h.id === hubId);
    if (hub) {
      setOrigin(hub.name);
      setOriginState(hub.state);
      setOriginDistrict(hub.district);
      setOriginCity(hub.city);
      setRouteCorridor(`${hub.city} → ${destinationCity || 'Destination'} Corridor`);
    }
  };

  const applyDestHub = (hubId: string) => {
    setDestHubId(hubId);
    const hub = NORTHEAST_HUBS.find((h) => h.id === hubId);
    if (hub) {
      setDestination(hub.name);
      setDestinationState(hub.state);
      setDestinationDistrict(hub.district);
      setDestinationCity(hub.city);
      setRouteCorridor(`${originCity || 'Origin'} → ${hub.city} Corridor`);
    }
  };

  const handleSelectDriver = (userId: string) => {
    setSelectedDriverId(userId);
    const d = drivers.find((u) => u.id === userId);
    if (d) {
      setDriverName(d.name);
      if (d.phone) setDriverPhone(d.phone);
    }
  };

  const shipments = useMemo(() => {
    if (!state) return [];
    if (statusFilter === 'ALL') return state.shipments;
    return state.shipments.filter((s) => s.status === statusFilter);
  }, [state, statusFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const oHub = NORTHEAST_HUBS.find((h) => h.id === originHubId);
    const dHub = NORTHEAST_HUBS.find((h) => h.id === destHubId);
    const ok = await createShipment({
      shipment_code: shipmentCode,
      medicine_id: medicineId || state?.medicines[0]?.id || '',
      device_id: deviceId || state?.devices[0]?.id || 'MTG-ESP32-001',
      driver_id: selectedDriverId || undefined,
      driver_name: driverName,
      driver_phone: driverPhone,
      vehicle_id: vehicleId,
      origin,
      destination,
      origin_state: originState,
      origin_district: originDistrict,
      origin_city: originCity,
      destination_state: destinationState,
      destination_district: destinationDistrict,
      destination_city: destinationCity,
      origin_lat: oHub?.lat,
      origin_lng: oHub?.lng,
      destination_lat: dHub?.lat,
      destination_lng: dHub?.lng,
      route_corridor: routeCorridor,
      terrain_type: terrainType,
      units_count: Number(unitsCount) || 1500,
      status: startImmediately ? 'In Transit' : 'Scheduled',
      start_time: startImmediately ? new Date().toISOString() : null,
      estimated_delivery: new Date(Date.now() + 5 * 3600_000).toISOString(),
      end_time: null,
      start_immediately: startImmediately,
    });
    if (ok) {
      setCreateOpen(false);
      setShipmentCode(`SHP-2026-${Math.floor(500 + Math.random() * 400)}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold font-display text-white">Northeast India Shipment Management</h2>
          <p className="text-sm text-slate-400">
            Assign cold-chain medicine profiles, regional corridors across 12 East &amp; NE states, and inspect GPS &amp; thermal logs.
          </p>
        </div>

        <Button
          onClick={() => {
            setMedicineId(state?.medicines[0]?.id ?? '');
            setDeviceId(state?.devices[0]?.id ?? 'MTG-ESP32-001');
            if (drivers[0]) {
              setSelectedDriverId(drivers[0].id);
              setDriverName(drivers[0].name);
              setDriverPhone(drivers[0].phone ?? '+91 98640 00000');
            }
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
          const dev = state?.devices.find((d) => d.id === shp.device_id);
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
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400">
                      <span>{shp.shipment_code}</span>
                      <span aria-hidden="true">·</span>
                      <span className={statusTextColor}>{shp.status}</span>
                      {shp.terrain_type && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{shp.terrain_type}</span>
                        </>
                      )}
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
                    {(shp.origin_state || shp.destination_state) && (
                      <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-1.5">
                        <MapPin className="h-3 w-3 text-teal-400 shrink-0" />
                        <span>
                          {shp.origin_district ? `${shp.origin_district}, ` : ''}
                          {shp.origin_state ?? 'Assam'} →{' '}
                          {shp.destination_district ? `${shp.destination_district}, ` : ''}
                          {shp.destination_state ?? 'Meghalaya'}
                          {shp.route_corridor ? ` · ${shp.route_corridor}` : ''}
                        </span>
                      </p>
                    )}
                  </div>

                  <Button size="sm" variant="outline" onClick={() => setDetailShipment(shp)}>
                    <Eye className="h-3.5 w-3.5" />
                    Details
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-4 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <p className="text-slate-400">Driver & Vehicle</p>
                    <p className="text-slate-100 font-medium mt-0.5">
                      {shp.driver_name} · <span className="font-mono">{shp.vehicle_id}</span>
                    </p>
                    {shp.driver_phone && (
                      <p className="text-[11px] font-mono text-slate-400 mt-0.5">{shp.driver_phone}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-slate-400">ESP32 Unit & Excursions</p>
                    <p className="text-slate-100 font-mono mt-0.5">
                      {shp.device_id} · {excCount} excursion{excCount === 1 ? '' : 's'}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Started: {shp.start_time ? formatISTDateTime(shp.start_time) : 'Scheduled'}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-400">GPS Link</p>
                    <p className="text-slate-100 font-mono mt-0.5 flex items-center gap-1">
                      <Navigation className="h-3 w-3 text-cyan-400" />
                      {dev?.last_gps?.gps_status ?? 'UNAVAILABLE'}
                    </p>
                    {dev?.last_gps && (
                      <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                        {dev.last_gps.latitude.toFixed(3)}, {dev.last_gps.longitude.toFixed(3)}
                      </p>
                    )}
                  </div>
                </div>

                {/* Inline Medicine Reassignment */}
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
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Northeast India Cold-Chain Shipment</DialogTitle>
            <DialogDescription>
              Assign driver, vehicle, Northeast regional corridor, ESP32 GPS unit, and medicine profile.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs text-slate-300 block mb-1">Shipment ID</label>
                <Input value={shipmentCode} onChange={(e) => setShipmentCode(e.target.value)} required />
              </div>
              <div>
                <label className="text-xs text-slate-300 block mb-1">Vehicle Registration</label>
                <Input value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} required />
              </div>
              <div>
                <label className="text-xs text-slate-300 block mb-1">Units / Vials</label>
                <Input type="number" min={1} value={unitsCount} onChange={(e) => setUnitsCount(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs text-slate-300 block mb-1">Assign Registered Driver</label>
                <Select value={selectedDriverId} onValueChange={handleSelectDriver}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose driver" />
                  </SelectTrigger>
                  <SelectContent>
                    {drivers.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.name} ({d.assigned_state ?? 'NE'})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-slate-300 block mb-1">Driver Full Name</label>
                <Input
                  placeholder="e.g. Bikash Das"
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="text-xs text-slate-300 block mb-1">Driver Mobile (IST)</label>
                <Input
                  placeholder="+91 98640 00000"
                  value={driverPhone}
                  onChange={(e) => setDriverPhone(e.target.value)}
                  required
                />
              </div>
            </div>

            {/* Hub Presets */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-[#1E3356] bg-[#071021] p-3">
              <div>
                <label className="text-xs text-cyan-300 block mb-1">Pickup Hub Preset (NE India)</label>
                <Select value={originHubId} onValueChange={applyOriginHub}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select pickup hub" />
                  </SelectTrigger>
                  <SelectContent>
                    {NORTHEAST_HUBS.map((h) => (
                      <SelectItem key={h.id} value={h.id}>
                        {h.city}, {h.state} — {h.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-cyan-300 block mb-1">Delivery Hub Preset (NE India)</label>
                <Select value={destHubId} onValueChange={applyDestHub}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select delivery hub" />
                  </SelectTrigger>
                  <SelectContent>
                    {NORTHEAST_HUBS.map((h) => (
                      <SelectItem key={h.id} value={h.id}>
                        {h.city}, {h.state} — {h.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <label className="text-xs text-slate-300 block">Pickup Location & State / District</label>
                <Input value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="Origin Facility" required />
                <div className="grid grid-cols-2 gap-2">
                  <Select value={originState} onValueChange={(v) => setOriginState(v as NortheastState)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {NORTHEAST_STATES.map((st) => (
                        <SelectItem key={st} value={st}>
                          {st}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    value={originDistrict}
                    onChange={(e) => setOriginDistrict(e.target.value)}
                    placeholder="District"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs text-slate-300 block">Delivery Location & State / District</label>
                <Input
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="Destination Facility"
                  required
                />
                <div className="grid grid-cols-2 gap-2">
                  <Select value={destinationState} onValueChange={(v) => setDestinationState(v as NortheastState)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {NORTHEAST_STATES.map((st) => (
                        <SelectItem key={st} value={st}>
                          {st}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    value={destinationDistrict}
                    onChange={(e) => setDestinationDistrict(e.target.value)}
                    placeholder="District"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-300 block mb-1">Highway / Route Corridor</label>
                <Input value={routeCorridor} onChange={(e) => setRouteCorridor(e.target.value)} />
              </div>
              <div>
                <label className="text-xs text-slate-300 block mb-1">Route Terrain Type</label>
                <Select value={terrainType} onValueChange={(v) => setTerrainType(v as TerrainType)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Mountainous">Mountainous (Hill Highway)</SelectItem>
                    <SelectItem value="Valley / Highway">Valley / Highway</SelectItem>
                    <SelectItem value="Remote Hill Route">Remote Hill Route (Weak Signal)</SelectItem>
                  </SelectContent>
                </Select>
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
                <label className="text-xs text-slate-300 block mb-1">ESP32 + GPS Sensor Unit</label>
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
                <p className="text-[11px] text-slate-400">Sets this shipment as active with GPS & thermal tracking.</p>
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

      {/* Complete Shipment Detail Modal (Route Map, GPS Trail, Temp Graph, Alarms, Timeline) */}
      <ShipmentDetailModal shipment={detailShipment} onClose={() => setDetailShipment(null)} />
    </div>
  );
};
