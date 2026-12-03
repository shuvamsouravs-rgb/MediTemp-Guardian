import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  ColorScheme,
  InfoWindow,
  Map as GoogleMap,
  Polyline,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
} from '@vis.gl/react-google-maps';
import { AlertTriangle, Layers, MapPin, Navigation } from 'lucide-react';
import {
  DeviceRecord,
  GpsTrailPoint,
  MedicineProfile,
  SafetyStatus,
  ShipmentRecord,
  evaluateTemperatureSafety,
} from '@/shared/safety';
import {
  EASTERN_INDIA_STATES,
  NORTHEAST_HUBS,
  NORTHEAST_STATE_CENTERS,
  NortheastHub,
  NortheastState,
  formatISTDateTime,
} from '@/shared/northeast';
import { useMediTemp } from '@/src/context/MediTempContext';
import { useTheme } from '@/src/context/ThemeContext';

export interface MapShipmentEntry {
  shipment: ShipmentRecord;
  device: DeviceRecord | undefined;
  medicine: MedicineProfile | undefined;
  status: SafetyStatus;
  gpsTrail: GpsTrailPoint[];
}

export interface NortheastMapProps {
  entries: MapShipmentEntry[];
  selectedState?: NortheastState | 'ALL';
  focusedShipmentId?: string | null;
  height?: number;
  nowMs?: number;
  staleTimeoutSeconds?: number;
  onSelectShipment?: (shipmentId: string) => void;
  showHubs?: boolean;
}

interface MarkerVisual {
  fill: string;
  border: string;
  glyphColor: string;
  label: string;
}

interface ComputedRouteInfo {
  path: Array<{ lat: number; lng: number }>;
  distanceKm?: number;
  durationMinutes?: number;
  source?: string;
}

const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ?? '';

// Focused center & zoom for Eastern India (Odisha, West Bengal, Bihar, Jharkhand)
const DEFAULT_EASTERN_INDIA_CENTER = { lat: 23.25, lng: 86.15 };
const DEFAULT_EASTERN_INDIA_ZOOM = 6;
const EASTERN_INDIA_STATE_SET = new Set<string>(EASTERN_INDIA_STATES);

function getMarkerColors(status: SafetyStatus, gpsStatus?: string): MarkerVisual {
  if (gpsStatus === 'UNAVAILABLE' || gpsStatus === 'STALE' || status === 'SENSOR_ERROR') {
    return { fill: '#64748B', border: '#CBD5E1', glyphColor: '#FFFFFF', label: 'OFFLINE / STALE GPS' };
  }
  if (status === 'CRITICAL') {
    return { fill: '#EF4444', border: '#FCA5A5', glyphColor: '#FFFFFF', label: 'CRITICAL ALERT' };
  }
  if (status === 'WARNING') {
    return { fill: '#F59E0B', border: '#FDE68A', glyphColor: '#0F172A', label: 'TEMP WARNING' };
  }
  return { fill: '#10B981', border: '#6EE7B7', glyphColor: '#FFFFFF', label: 'SAFE' };
}

function MapCameraController({
  entries,
  selectedState,
  focusedShipmentId,
}: {
  entries: MapShipmentEntry[];
  selectedState: NortheastState | 'ALL';
  focusedShipmentId: string | null;
}) {
  const map = useMap();
  const lastCameraKeyRef = useRef<string>('');

  useEffect(() => {
    if (!map) return;

    const cameraKey = `${selectedState}:${focusedShipmentId ?? 'none'}`;
    if (lastCameraKeyRef.current === cameraKey) return;
    lastCameraKeyRef.current = cameraKey;

    if (focusedShipmentId) {
      const target = entries.find((e) => e.shipment.id === focusedShipmentId);
      const gps = target?.device?.last_gps;
      if (gps && Number.isFinite(gps.latitude) && Number.isFinite(gps.longitude)) {
        map.panTo({ lat: gps.latitude, lng: gps.longitude });
        map.setZoom(9);
        return;
      }
      if (typeof target?.shipment.origin_lat === 'number' && typeof target?.shipment.origin_lng === 'number') {
        map.panTo({ lat: target.shipment.origin_lat, lng: target.shipment.origin_lng });
        map.setZoom(8);
        return;
      }
    }

    if (selectedState !== 'ALL') {
      const center = NORTHEAST_STATE_CENTERS[selectedState];
      if (center) {
        map.panTo({ lat: center.lat, lng: center.lng });
        map.setZoom(7);
        return;
      }
    }

    map.panTo(DEFAULT_EASTERN_INDIA_CENTER);
    map.setZoom(DEFAULT_EASTERN_INDIA_ZOOM);
  }, [map, selectedState, focusedShipmentId, entries]);

  return null;
}

function HubMarkerWithInfoWindow({
  hub,
  isDark,
  isOpen,
  onOpen,
  onClose,
}: {
  hub: NortheastHub;
  isDark: boolean;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: hub.lat, lng: hub.lng }}
        title={`${hub.name} (${hub.state})`}
        anchorLeft="-50%"
        anchorTop="-50%"
        onClick={onOpen}
        zIndex={100}
      >
        <div
          style={{
            width: '12px',
            height: '12px',
            borderRadius: '3px',
            transform: 'rotate(45deg)',
            backgroundColor: isDark ? '#1E1B4B' : '#E0F2FE',
            border: `2px solid ${isDark ? '#8B5CF6' : '#0284C7'}`,
            boxShadow: '0 2px 6px rgba(2, 132, 199, 0.35)',
          }}
        />
      </AdvancedMarker>

      {isOpen && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose} maxWidth={250}>
          <div className="text-xs space-y-1 p-0.5 min-w-[190px] text-slate-900 dark:text-slate-100">
            <div className="font-bold text-sky-700 dark:text-violet-300">{hub.name}</div>
            <div className="text-slate-600 dark:text-slate-300">
              {hub.city}, {hub.district} · {hub.state}
            </div>
            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
              {hub.facilityType} · {hub.lat.toFixed(4)}, {hub.lng.toFixed(4)}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function VehicleMarkerWithInfoWindow({
  entry,
  visual,
  isCritical,
  gpsAgeStale,
  routeMeta,
  position,
  isOpen,
  onOpen,
  onClose,
  onInspect,
}: {
  entry: MapShipmentEntry;
  visual: MarkerVisual;
  isCritical: boolean;
  gpsAgeStale: boolean;
  routeMeta?: ComputedRouteInfo;
  position: { lat: number; lng: number };
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  onInspect?: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const { shipment, device, medicine } = entry;
  const gps = device?.last_gps;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={position}
        title={`${shipment.shipment_code} — ${shipment.driver_name} (${visual.label})`}
        anchorLeft="-50%"
        anchorTop="-50%"
        onClick={onOpen}
        zIndex={isOpen ? 900 : 500}
      >
        <div className="relative w-9 h-9 flex items-center justify-center cursor-pointer">
          {isCritical && (
            <span
              className="absolute inset-0 rounded-full animate-ping"
              style={{ backgroundColor: 'rgba(239, 68, 68, 0.35)' }}
            />
          )}
          <div
            style={{
              position: 'relative',
              width: '30px',
              height: '30px',
              borderRadius: '9999px',
              backgroundColor: visual.fill,
              border: `2.5px solid ${visual.border}`,
              color: visual.glyphColor,
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 6px 16px rgba(15, 23, 42, 0.38)',
            }}
          >
            {shipment.shipment_code.slice(-2)}
          </div>
        </div>
      </AdvancedMarker>

      {isOpen && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose} maxWidth={290}>
          <div className="text-xs space-y-1.5 min-w-[235px] p-0.5 text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-bold text-sky-700 dark:text-violet-300">
                {shipment.shipment_code}
              </span>
              <span
                className="px-1.5 py-0.5 rounded text-[10px] font-bold text-white"
                style={{ backgroundColor: visual.fill }}
              >
                {visual.label}
              </span>
            </div>

            <div className="font-semibold">
              {shipment.driver_name} · {shipment.vehicle_id}
            </div>
            <div className="text-slate-600 dark:text-slate-300">
              {medicine?.medicine_name ?? 'Medicine Payload'}
            </div>
            <div className="text-[11px]">
              {shipment.origin} → {shipment.destination}
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-slate-200 dark:border-slate-700 pt-1.5">
              <div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Temperature</div>
                <div className="font-mono font-bold">
                  {device?.sensor_connected && device.current_temperature !== null
                    ? `${device.current_temperature.toFixed(1)} °C`
                    : 'Sensor Error'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">Safe Limits</div>
                <div className="font-mono">
                  {medicine
                    ? `${medicine.min_temperature.toFixed(1)}°C – ${medicine.max_temperature.toFixed(1)}°C`
                    : '—'}
                </div>
              </div>
            </div>

            <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5 border-t border-slate-200 dark:border-slate-700 pt-1.5">
              <div>
                GPS:{' '}
                {gps
                  ? `${gps.latitude.toFixed(4)}, ${gps.longitude.toFixed(4)} (±${gps.accuracy_m}m)`
                  : 'Unavailable'}
              </div>
              <div>
                Signal:{' '}
                {gpsAgeStale
                  ? 'Last Known / Stale'
                  : gps?.is_simulated
                  ? 'Simulated GPS'
                  : 'Live Hardware GPS'}{' '}
                · {device?.connection_status ?? 'OFFLINE'}
              </div>
              <div>Last Update: {formatISTDateTime(gps?.recorded_at ?? device?.last_seen)}</div>
              {routeMeta?.distanceKm && (
                <div>
                  Route Est: {routeMeta.distanceKm} km
                  {routeMeta.durationMinutes
                    ? ` · ${Math.round(routeMeta.durationMinutes / 60)}h ${routeMeta.durationMinutes % 60}m`
                    : ''}
                </div>
              )}
            </div>

            {onInspect && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onClose();
                  onInspect();
                }}
                className="mt-1.5 w-full py-1.5 px-2.5 rounded-md bg-sky-600 hover:bg-sky-700 dark:bg-violet-600 dark:hover:bg-violet-700 text-white font-semibold text-[11px] cursor-pointer"
              >
                Inspect Shipment &amp; History
              </button>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function EasternIndiaGoogleMapInner({
  entries,
  selectedState,
  focusedShipmentId,
  height,
  nowMs,
  staleTimeoutSeconds,
  onSelectShipment,
  showHubs,
}: Required<
  Pick<
    NortheastMapProps,
    'entries' | 'selectedState' | 'focusedShipmentId' | 'height' | 'nowMs' | 'staleTimeoutSeconds' | 'showHubs'
  >
> & {
  onSelectShipment?: (shipmentId: string) => void;
}) {
  const { resolvedTheme } = useTheme();
  const { fetchRoute } = useMediTemp();
  const apiStatus = useApiLoadingStatus();

  const [basemapStyle, setBasemapStyle] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [routeMetaMap, setRouteMetaMap] = useState<Record<string, ComputedRouteInfo>>({});
  const [openPopupKey, setOpenPopupKey] = useState<string | null>(null);
  const requestedRoutesRef = useRef<Record<string, boolean>>({});

  const initialCamera = useMemo(() => {
    if (focusedShipmentId) {
      const target = entries.find((e) => e.shipment.id === focusedShipmentId);
      const gps = target?.device?.last_gps;
      if (gps && Number.isFinite(gps.latitude) && Number.isFinite(gps.longitude)) {
        return { center: { lat: gps.latitude, lng: gps.longitude }, zoom: 9 };
      }
      if (typeof target?.shipment.origin_lat === 'number' && typeof target?.shipment.origin_lng === 'number') {
        return { center: { lat: target.shipment.origin_lat, lng: target.shipment.origin_lng }, zoom: 8 };
      }
    }
    if (selectedState !== 'ALL') {
      const center = NORTHEAST_STATE_CENTERS[selectedState];
      if (center) {
        return { center: { lat: center.lat, lng: center.lng }, zoom: 7 };
      }
    }
    return { center: DEFAULT_EASTERN_INDIA_CENTER, zoom: DEFAULT_EASTERN_INDIA_ZOOM };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const evaluatedEntries = useMemo(() => {
    return entries.map((entry) => {
      const { device, medicine } = entry;
      const evaluation = evaluateTemperatureSafety({
        temperature: device?.current_temperature ?? null,
        sensorConnected: device?.sensor_connected ?? false,
        lastTimestamp: device?.last_seen ?? null,
        staleTimeoutSeconds,
        profile: medicine,
        deviceConnectionStatus: device?.connection_status,
        nowMs,
      });

      const gps = device?.last_gps;
      const gpsAgeStale =
        !gps ||
        !gps.gps_fix ||
        gps.gps_status !== 'LIVE' ||
        device?.connection_status === 'DATA_STALE' ||
        device?.connection_status === 'OFFLINE';

      const visual = getMarkerColors(evaluation.status, gpsAgeStale ? 'STALE' : 'LIVE');
      return { entry, evaluation, visual, gpsAgeStale };
    });
  }, [entries, nowMs, staleTimeoutSeconds]);

  const visibleHubs = useMemo(() => {
    if (!showHubs) return [];
    return NORTHEAST_HUBS.filter((hub) =>
      selectedState === 'ALL' ? EASTERN_INDIA_STATE_SET.has(hub.state) : hub.state === selectedState
    );
  }, [showHubs, selectedState]);

  // Fetch Road Routes via existing Backend Route API
  useEffect(() => {
    let cancelled = false;
    for (const entry of entries) {
      const s = entry.shipment;
      if (
        typeof s.origin_lat !== 'number' ||
        typeof s.origin_lng !== 'number' ||
        typeof s.destination_lat !== 'number' ||
        typeof s.destination_lng !== 'number'
      ) {
        continue;
      }

      const routeKey = `${s.id}:${s.origin_lat.toFixed(4)},${s.origin_lng.toFixed(4)}->${s.destination_lat.toFixed(4)},${s.destination_lng.toFixed(4)}`;
      if (requestedRoutesRef.current[routeKey]) continue;
      requestedRoutesRef.current[routeKey] = true;

      void fetchRoute({
        originLat: s.origin_lat,
        originLng: s.origin_lng,
        destLat: s.destination_lat,
        destLng: s.destination_lng,
      }).then((res) => {
        if (!cancelled && res && res.path.length > 1) {
          setRouteMetaMap((prev) => ({ ...prev, [s.id]: res }));
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [entries, fetchRoute]);

  const handleMapClick = useCallback(() => {
    setOpenPopupKey(null);
  }, []);

  const plannedStroke = resolvedTheme === 'dark' ? '#6366F1' : '#0284C7';
  const isDark = resolvedTheme === 'dark';

  if (apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div
        style={{ height }}
        className="w-full flex flex-col items-center justify-center gap-2 p-6 text-center bg-[var(--mt-surface-alt)] text-[var(--mt-text-muted)]"
      >
        <AlertTriangle className="h-7 w-7 text-amber-500" />
        <p className="text-sm font-semibold text-[var(--mt-text)]">Unable to load Google Maps</p>
        <p className="text-xs max-w-md">
          Please check your network connection or Google Maps API key configuration.
        </p>
      </div>
    );
  }

  return (
    <div style={{ height }} className="w-full relative isolate">
      <GoogleMap
        defaultCenter={initialCamera.center}
        defaultZoom={initialCamera.zoom}
        mapId="DEMO_MAP_ID"
        mapTypeId={basemapStyle}
        colorScheme={isDark ? ColorScheme.DARK : ColorScheme.LIGHT}
        gestureHandling="greedy"
        zoomControl={true}
        mapTypeControl={false}
        streetViewControl={false}
        fullscreenControl={true}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        onClick={handleMapClick}
        className="w-full h-full"
        style={{ width: '100%', height: '100%' }}
      >
        <MapCameraController
          entries={entries}
          selectedState={selectedState}
          focusedShipmentId={focusedShipmentId}
        />

        {/* Regional Medical Hubs (Odisha, West Bengal, Bihar, Jharkhand) */}
        {visibleHubs.map((hub) => {
          const popupKey = `hub:${hub.id}`;
          return (
            <HubMarkerWithInfoWindow
              key={hub.id}
              hub={hub}
              isDark={isDark}
              isOpen={openPopupKey === popupKey}
              onOpen={() => setOpenPopupKey(popupKey)}
              onClose={() => setOpenPopupKey((prev) => (prev === popupKey ? null : prev))}
            />
          );
        })}

        {/* Planned Routes, Live GPS Breadcrumb Trails, Endpoints & Vehicle Markers */}
        {evaluatedEntries.map(({ entry, evaluation, visual, gpsAgeStale }) => {
          const s = entry.shipment;
          const hasEndpoints =
            typeof s.origin_lat === 'number' &&
            typeof s.origin_lng === 'number' &&
            typeof s.destination_lat === 'number' &&
            typeof s.destination_lng === 'number';

          const computed = routeMetaMap[s.id];
          const isOsrm = computed?.source === 'osrm_public';
          const plannedPoints = computed?.path?.length
            ? computed.path.map((p) => ({ lat: p.lat, lng: p.lng }))
            : hasEndpoints
            ? [
                { lat: s.origin_lat!, lng: s.origin_lng! },
                { lat: s.destination_lat!, lng: s.destination_lng! },
              ]
            : null;

          const trailPoints =
            entry.gpsTrail.length > 1
              ? entry.gpsTrail.map((p) => ({ lat: p.latitude, lng: p.longitude }))
              : null;

          const gps = entry.device?.last_gps;
          const vehicleLat = gps?.latitude ?? s.origin_lat;
          const vehicleLng = gps?.longitude ?? s.origin_lng;
          const vehiclePopupKey = `vehicle:${s.id}`;

          return (
            <React.Fragment key={s.id}>
              {plannedPoints && (
                <Polyline
                  path={plannedPoints}
                  strokeColor={plannedStroke}
                  strokeOpacity={isOsrm ? 0.65 : 0}
                  strokeWeight={isOsrm ? 3.5 : 2}
                  icons={
                    isOsrm
                      ? undefined
                      : [
                          {
                            icon: {
                              path: 'M 0,-1 0,1',
                              strokeOpacity: 0.45,
                              strokeColor: plannedStroke,
                              scale: 2.5,
                            },
                            offset: '0',
                            repeat: '12px',
                          },
                        ]
                  }
                />
              )}

              {trailPoints && (
                <Polyline
                  path={trailPoints}
                  strokeColor={visual.fill}
                  strokeOpacity={0.92}
                  strokeWeight={4}
                />
              )}

              {typeof s.origin_lat === 'number' && typeof s.origin_lng === 'number' && (
                <AdvancedMarker
                  position={{ lat: s.origin_lat, lng: s.origin_lng }}
                  title={`Origin: ${s.origin}`}
                  anchorLeft="-50%"
                  anchorTop="-50%"
                  zIndex={200}
                >
                  <div
                    style={{
                      width: '12px',
                      height: '12px',
                      borderRadius: '9999px',
                      backgroundColor: '#06B6D4',
                      border: '2px solid #ffffff',
                      boxShadow: '0 2px 6px rgba(15, 23, 42, 0.45)',
                    }}
                  />
                </AdvancedMarker>
              )}

              {typeof s.destination_lat === 'number' && typeof s.destination_lng === 'number' && (
                <AdvancedMarker
                  position={{ lat: s.destination_lat, lng: s.destination_lng }}
                  title={`Destination: ${s.destination}`}
                  anchorLeft="-50%"
                  anchorTop="-50%"
                  zIndex={200}
                >
                  <div
                    style={{
                      width: '12px',
                      height: '12px',
                      borderRadius: '9999px',
                      backgroundColor: '#14B8A6',
                      border: '2px solid #ffffff',
                      boxShadow: '0 2px 6px rgba(15, 23, 42, 0.45)',
                    }}
                  />
                </AdvancedMarker>
              )}

              {typeof vehicleLat === 'number' && typeof vehicleLng === 'number' && (
                <VehicleMarkerWithInfoWindow
                  entry={entry}
                  visual={visual}
                  isCritical={evaluation.status === 'CRITICAL'}
                  gpsAgeStale={gpsAgeStale}
                  routeMeta={computed}
                  position={{ lat: vehicleLat, lng: vehicleLng }}
                  isOpen={openPopupKey === vehiclePopupKey}
                  onOpen={() => setOpenPopupKey(vehiclePopupKey)}
                  onClose={() => setOpenPopupKey((prev) => (prev === vehiclePopupKey ? null : prev))}
                  onInspect={
                    onSelectShipment
                      ? () => {
                          onSelectShipment(s.id);
                        }
                      : undefined
                  }
                />
              )}
            </React.Fragment>
          );
        })}
      </GoogleMap>

      {/* Map Type Switcher (Google Maps Roadmap / Satellite Hybrid) */}
      <div className="absolute top-3 right-14 z-[10] flex items-center gap-1 rounded-lg border border-[var(--mt-border)] bg-[var(--mt-surface-solid)]/90 backdrop-blur-md p-1 shadow-sm text-[11px]">
        <Layers className="h-3.5 w-3.5 text-[var(--mt-accent-text)] ml-1.5 mr-0.5" />
        <button
          type="button"
          onClick={() => setBasemapStyle('roadmap')}
          className={`px-2 py-1 rounded-md font-medium transition-colors cursor-pointer ${
            basemapStyle === 'roadmap'
              ? 'bg-[var(--mt-accent-soft)] text-[var(--mt-accent-text)]'
              : 'text-[var(--mt-text-muted)] hover:text-[var(--mt-text)]'
          }`}
        >
          Map
        </button>
        <button
          type="button"
          onClick={() => setBasemapStyle('hybrid')}
          className={`px-2 py-1 rounded-md font-medium transition-colors cursor-pointer ${
            basemapStyle === 'hybrid'
              ? 'bg-[var(--mt-accent-soft)] text-[var(--mt-accent-text)]'
              : 'text-[var(--mt-text-muted)] hover:text-[var(--mt-text)]'
          }`}
        >
          Satellite
        </button>
      </div>
    </div>
  );
}

export const NortheastMap: React.FC<NortheastMapProps> = ({
  entries,
  selectedState = 'ALL',
  focusedShipmentId = null,
  height = 420,
  nowMs = Date.now(),
  staleTimeoutSeconds = 20,
  onSelectShipment,
  showHubs = true,
}) => {
  return (
    <div className="relative rounded-xl overflow-hidden border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] shadow-[var(--mt-shadow)]">
      {!GOOGLE_MAPS_API_KEY ? (
        <div
          style={{ height }}
          className="w-full flex flex-col items-center justify-center gap-2 p-6 text-center bg-[var(--mt-surface-alt)] text-[var(--mt-text-muted)]"
        >
          <AlertTriangle className="h-7 w-7 text-amber-500" />
          <p className="text-sm font-semibold text-[var(--mt-text)]">Google Maps API Key Required</p>
          <p className="text-xs max-w-md">
            Configure <code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code> in your environment to render the Eastern India Google Map.
          </p>
        </div>
      ) : (
        <APIProvider apiKey={GOOGLE_MAPS_API_KEY} libraries={['marker']} language="en" region="IN">
          <EasternIndiaGoogleMapInner
            entries={entries}
            selectedState={selectedState}
            focusedShipmentId={focusedShipmentId}
            height={height}
            nowMs={nowMs}
            staleTimeoutSeconds={staleTimeoutSeconds}
            onSelectShipment={onSelectShipment}
            showHubs={showHubs}
          />
        </APIProvider>
      )}

      <MapLegendFooter />
    </div>
  );
};

function MapLegendFooter() {
  return (
    <div className="bg-[var(--mt-surface-solid)] border-t border-[var(--mt-border)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[11px] text-[var(--mt-text-muted)]">
      <div className="flex flex-wrap items-center gap-4">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
          Safe Shipment
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
          Temp Warning
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
          Critical Alert
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-500" />
          Offline / Stale GPS
        </span>
        <span className="inline-flex items-center gap-1.5 text-[var(--mt-accent-text)] font-medium">
          <MapPin className="h-3 w-3" />
          Medical Hubs ({EASTERN_INDIA_STATES.length} Eastern India States)
        </span>
      </div>
      <div className="flex items-center gap-1.5 font-mono text-[var(--mt-text-muted)]">
        <Navigation className="h-3 w-3 text-emerald-500" />
        Google Maps JavaScript API · Eastern India Focus
      </div>
    </div>
  );
}
