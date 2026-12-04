import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  Eye,
  FileCheck2,
  MapPin,
  Navigation,
  Play,
  Plus,
  Search,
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
  formatIndianMobile,
  isValidIndianMobile,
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

interface ShipmentsPageProps {
  onOpenPassport?: (passportOrShipmentId: string) => void;
}

export const ShipmentsPage: React.FC<ShipmentsPageProps> = ({ onOpenPassport }) => {
  const {
    state,
    activeShipment,
    createShipment,
    updateShipment,
    activateShipment,
    startShipment,
    endShipment,
    geocodeAddress,
  } = useMediTemp();

  const [createOpen, setCreateOpen] = useState(false);
  const [detailShipment, setDetailShipment] = useState<ShipmentRecord | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [geocodingOrigin, setGeocodingOrigin] = useState(false);
  const [geocodingDest, setGeocodingDest] = useState(false);

  const drivers = useMemo(
    () => (state?.users ?? []).filter((u) => u.role === 'driver'),
    [state?.users]
  );

  // Form fields
  const [shipmentCode, setShipmentCode] = useState(`SHP-2026-${Math.floor(500 + Math.random() * 400)}`);
  const [batchNumber, setBatchNumber] = useState('');
  const [medicineId, setMedicineId] = useState(state?.medicines[0]?.id ?? '');
  const [deviceId, setDeviceId] = useState(state?.devices[0]?.id ?? 'MTG-ESP32-001');
  const [selectedDriverId, setSelectedDriverId] = useState<string>('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('+91 99380 64555');
  const [vehicleId, setVehicleId] = useState('OD-02-MC-1108');
  const [originHubId, setOriginHubId] = useState<string>('hub-bbi');
  const [destHubId, setDestHubId] = useState<string>('hub-ctc');
  const [origin, setOrigin] = useState('Bhubaneswar AIIMS Odisha Hub');
  const [originState, setOriginState] = useState<NortheastState>('Odisha');
  const [originDistrict, setOriginDistrict] = useState('Khordha');
  const [originCity, setOriginCity] = useState('Bhubaneswar');
  const [originLat, setOriginLat] = useState<number | undefined>(20.2961);
  const [originLng, setOriginLng] = useState<number | undefined>(85.8245);
  const [destination, setDestination] = useState('Cuttack SCB Medical Cold Store');
  const [destinationState, setDestinationState] = useState<NortheastState>('Odisha');
  const [destinationDistrict, setDestinationDistrict] = useState('Cuttack');
  const [destinationCity, setDestinationCity] = useState('Cuttack');
  const [destinationLat, setDestinationLat] = useState<number | undefined>(20.4625);
  const [destinationLng, setDestinationLng] = useState<number | undefined>(85.883);
  const [terrainType, setTerrainType] = useState<TerrainType>('Valley / Highway');
  const [routeCorridor, setRouteCorridor] = useState('NH-16 Bhubaneswar–Cuttack Medical Corridor');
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
      setOriginLat(hub.lat);
      setOriginLng(hub.lng);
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
      setDestinationLat(hub.lat);
      setDestinationLng(hub.lng);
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

  const handleGeocodeOrigin = async () => {
    setGeocodingOrigin(true);
    const result = await geocodeAddress(`${origin}, ${originDistrict}, ${originState}, India`);
    setGeocodingOrigin(false);
    if (result?.latitude && result?.longitude) {
      setOriginLat(result.latitude);
      setOriginLng(result.longitude);
      toast.success(`Resolved origin coordinates (${result.latitude.toFixed(4)}, ${result.longitude.toFixed(4)})`);
    } else {
      toast.info('Address unresolved via OpenStreetMap Nominatim — using regional hub coordinates.');
    }
  };

  const handleGeocodeDest = async () => {
    setGeocodingDest(true);
    const result = await geocodeAddress(`${destination}, ${destinationDistrict}, ${destinationState}, India`);
    setGeocodingDest(false);
    if (result?.latitude && result?.longitude) {
      setDestinationLat(result.latitude);
      setDestinationLng(result.longitude);
      toast.success(`Resolved destination coordinates (${result.latitude.toFixed(4)}, ${result.longitude.toFixed(4)})`);
    } else {
      toast.info('Address unresolved via OpenStreetMap Nominatim — using regional hub coordinates.');
    }
  };

  const shipments = useMemo(() => {
    if (!state) return [];
    if (statusFilter === 'ALL') return state.shipments;
    return state.shipments.filter((s) => s.status === statusFilter);
  }, [state, statusFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidIndianMobile(driverPhone)) {
      toast.error('Please enter a valid 10-digit Indian mobile number (+91 XXXXX XXXXX).');
      return;
    }
    const oHub = NORTHEAST_HUBS.find((h) => h.id === originHubId);
    const dHub = NORTHEAST_HUBS.find((h) => h.id === destHubId);
    const ok = await createShipment({
      shipment_code: shipmentCode,
      batch_number: batchNumber.trim() || undefined,
      medicine_id: medicineId || state?.medicines[0]?.id || '',
      device_id: deviceId || state?.devices[0]?.id || 'MTG-ESP32-001',
      driver_id: selectedDriverId || undefined,
      driver_name: driverName,
      driver_phone: formatIndianMobile(driverPhone),
      vehicle_id: vehicleId,
      origin,
      destination,
      origin_state: originState,
      origin_district: originDistrict,
      origin_city: originCity,
      destination_state: destinationState,
      destination_district: destinationDistrict,
      destination_city: destinationCity,
      origin_lat: originLat ?? oHub?.lat,
      origin_lng: originLng ?? oHub?.lng,
      destination_lat: destinationLat ?? dHub?.lat,
      destination_lng: destinationLng ?? dHub?.lng,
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
      setBatchNumber('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold font-display text-[var(--mt-text)]">
            Eastern India Shipment Management
          </h2>
          <p className="text-sm text-[var(--mt-text-muted)]">
            Assign cold-chain medicine profiles, regional corridors across 4 Eastern India states, and inspect GPS &amp; thermal logs.
          </p>
        </div>

        <Button
          onClick={() => {
            setMedicineId(state?.medicines[0]?.id ?? '');
            setDeviceId(state?.devices[0]?.id ?? 'MTG-ESP32-001');
            if (drivers[0]) {
              setSelectedDriverId(drivers[0].id);
              setDriverName(drivers[0].name);
              setDriverPhone(drivers[0].phone ?? '+91 99380 64555');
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
            className={`px-3 py-1.5 rounded-xl dark:rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              statusFilter === st
                ? 'bg-[#4169E1] text-white border border-[#4169E1] shadow-sm dark:bg-[var(--mt-accent-soft)] dark:text-[var(--mt-accent-text)] dark:border-[var(--mt-border-strong)] dark:shadow-none'
                : 'bg-[#FFFFFF] text-[#475569] border border-[#DCE6F5] hover:bg-[#EAF4FF] hover:text-[#172554] dark:bg-[var(--mt-surface)] dark:text-[var(--mt-text-muted)] dark:border-[var(--mt-border)] dark:hover:bg-[var(--mt-surface)] dark:hover:text-[var(--mt-text)]'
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
              ? 'text-[#E5484D] dark:text-red-400'
              : shp.status === 'In Transit'
              ? 'text-[#4169E1] dark:text-[var(--mt-accent-text)]'
              : shp.status === 'Completed' || shp.status === 'Delivered'
              ? 'text-[#0F766E] dark:text-emerald-400'
              : 'text-[var(--mt-text-muted)]';

          return (
            <Card key={shp.id} className={isCurrent ? 'border-[#4169E1]/65 dark:border-[var(--mt-border-strong)] ring-1 ring-[#4169E1]/20 dark:ring-violet-500/25' : ''}>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[var(--mt-text-subtle)]">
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
                          <span className="text-[var(--mt-accent-text)] font-semibold">ACTIVE MONITOR</span>
                        </>
                      )}
                    </div>
                    <CardTitle className="mt-1 flex items-center gap-2">
                      <Truck className="h-4 w-4 text-[#4169E1] dark:text-[var(--mt-accent-text)] shrink-0" />
                      <span>{shp.origin} → {shp.destination}</span>
                    </CardTitle>
                    {(shp.origin_state || shp.destination_state) && (
                      <p className="text-[11px] text-[var(--mt-text-subtle)] mt-1 flex items-center gap-1.5">
                        <MapPin className="h-3 w-3 text-[#0D9488] dark:text-teal-400 shrink-0" />
                        <span>
                          {shp.origin_district ? `${shp.origin_district}, ` : ''}
                          {shp.origin_state ?? 'Odisha'} →{' '}
                          {shp.destination_district ? `${shp.destination_district}, ` : ''}
                          {shp.destination_state ?? 'Odisha'}
                          {shp.route_corridor ? ` · ${shp.route_corridor}` : ''}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {onOpenPassport && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const linked = state?.passport_summaries?.find((p) => p.passport.shipment_id === shp.id);
                          onOpenPassport(linked?.passport.id ?? shp.id);
                        }}
                      >
                        <FileCheck2 className="h-3.5 w-3.5" />
                        Passport
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => setDetailShipment(shp)}>
                      <Eye className="h-3.5 w-3.5" />
                      Details
                    </Button>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl dark:rounded-none bg-[#EAF4FF]/65 dark:bg-transparent border border-[#DCE6F5] dark:border-0 p-2.5 dark:p-0">
                    <p className="text-[var(--mt-text-subtle)]">Driver &amp; Vehicle</p>
                    <p className="text-[var(--mt-text)] font-medium mt-0.5">
                      {shp.driver_name} · <span className="font-mono">{shp.vehicle_id}</span>
                    </p>
                    {shp.driver_phone && (
                      <p className="text-[11px] font-mono text-[var(--mt-text-subtle)] mt-0.5">{shp.driver_phone}</p>
                    )}
                  </div>
                  <div className="rounded-xl dark:rounded-none bg-[#FFF9F0]/85 dark:bg-transparent border border-[#F3E2C7] dark:border-0 p-2.5 dark:p-0">
                    <p className="text-[var(--mt-text-subtle)]">ESP32 Unit &amp; Excursions</p>
                    <p className="text-[var(--mt-text)] font-mono mt-0.5">
                      {shp.device_id} · {excCount} excursion{excCount === 1 ? '' : 's'}
                    </p>
                    <p className="text-[11px] text-[var(--mt-text-subtle)] mt-0.5">
                      Started: {shp.start_time ? formatISTDateTime(shp.start_time) : 'Scheduled'}
                    </p>
                  </div>
                  <div className="rounded-xl dark:rounded-none bg-[#F0EBFF]/65 dark:bg-transparent border border-[#E0D6FF] dark:border-0 p-2.5 dark:p-0">
                    <p className="text-[var(--mt-text-subtle)]">GPS Link</p>
                    <p className="text-[var(--mt-text)] font-mono mt-0.5 flex items-center gap-1">
                      <Navigation className="h-3 w-3 text-[var(--mt-accent-text)]" />
                      {dev?.last_gps?.gps_status ?? 'UNAVAILABLE'}
                    </p>
                    {dev?.last_gps && (
                      <p className="text-[11px] font-mono text-[var(--mt-text-subtle)] mt-0.5">
                        {dev.last_gps.latitude.toFixed(3)}, {dev.last_gps.longitude.toFixed(3)}
                      </p>
                    )}
                  </div>
                </div>

                {/* Inline Medicine Reassignment */}
                <div className="pt-2 border-t border-[var(--mt-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <label className="text-[var(--mt-text-subtle)] block mb-1">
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
            <DialogTitle>Create Eastern India Cold-Chain Shipment</DialogTitle>
            <DialogDescription>
              Assign driver, vehicle, regional corridor across Odisha, West Bengal, Bihar &amp; Jharkhand, ESP32 GPS unit, and medicine profile.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Shipment ID</label>
                <Input value={shipmentCode} onChange={(e) => setShipmentCode(e.target.value)} required />
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Batch Number</label>
                <Input
                  value={batchNumber}
                  onChange={(e) => setBatchNumber(e.target.value)}
                  placeholder="Auto if blank"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Vehicle Registration</label>
                <Input value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} required />
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Units / Vials</label>
                <Input type="number" min={1} value={unitsCount} onChange={(e) => setUnitsCount(e.target.value)} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Assign Registered Driver</label>
                <Select value={selectedDriverId} onValueChange={handleSelectDriver}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose driver" />
                  </SelectTrigger>
                  <SelectContent>
                    {drivers.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.name} ({d.assigned_state ?? 'India'})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Driver Full Name</label>
                <Input
                  placeholder="e.g. Atman Acharya"
                  value={driverName}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setDriverName(nextName);
                    if (selectedDriverId) {
                      const matched = drivers.find((d) => d.id === selectedDriverId);
                      if (!matched || matched.name !== nextName) {
                        setSelectedDriverId('');
                      }
                    }
                  }}
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Driver Mobile (+91)</label>
                <Input
                  placeholder="+91 99380 64555"
                  value={driverPhone}
                  onChange={(e) => setDriverPhone(e.target.value)}
                  required
                />
              </div>
            </div>

            {/* Hub Presets */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] p-3">
              <div>
                <label className="text-xs font-medium text-[var(--mt-accent-text)] block mb-1">
                  Pickup Hub Preset (Eastern India)
                </label>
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
                <label className="text-xs font-medium text-[var(--mt-accent-text)] block mb-1">
                  Delivery Hub Preset (Eastern India)
                </label>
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
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[var(--mt-text)]">Pickup Location &amp; State / District</label>
                  <button
                    type="button"
                    onClick={handleGeocodeOrigin}
                    disabled={geocodingOrigin}
                    className="text-[11px] text-[var(--mt-accent-text)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Search className="h-3 w-3" />
                    {geocodingOrigin ? 'Looking up...' : 'Geocode Address'}
                  </button>
                </div>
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
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[var(--mt-text)]">Delivery Location &amp; State / District</label>
                  <button
                    type="button"
                    onClick={handleGeocodeDest}
                    disabled={geocodingDest}
                    className="text-[11px] text-[var(--mt-accent-text)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Search className="h-3 w-3" />
                    {geocodingDest ? 'Looking up...' : 'Geocode Address'}
                  </button>
                </div>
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
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Highway / Route Corridor</label>
                <Input value={routeCorridor} onChange={(e) => setRouteCorridor(e.target.value)} />
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Route Terrain Type</label>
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
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">Medicine Profile</label>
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
                <label className="text-xs font-medium text-[var(--mt-text)] block mb-1">ESP32 + GPS Sensor Unit</label>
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

            <label className="flex items-center justify-between rounded-lg border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] p-3 cursor-pointer">
              <div>
                <p className="text-xs font-medium text-[var(--mt-text)]">Start Transit Monitoring Immediately</p>
                <p className="text-[11px] text-[var(--mt-text-subtle)]">Sets this shipment as active with GPS &amp; thermal tracking.</p>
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

      <ShipmentDetailModal
        shipment={detailShipment}
        onClose={() => setDetailShipment(null)}
        onOpenPassport={onOpenPassport}
      />
    </div>
  );
};
