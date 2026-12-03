import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  ColorScheme,
  InfoWindow,
  Map,
  Pin,
  Polyline,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { AlertTriangle, KeyRound, MapPin, Navigation, Satellite } from 'lucide-react';
import {
  DeviceRecord,
  GpsTrailPoint,
  MedicineProfile,
  SafetyStatus,
  ShipmentRecord,
  evaluateTemperatureSafety,
} from '@/shared/safety';
import {
  NORTHEAST_HUBS,
  NORTHEAST_STATES,
  NORTHEAST_STATE_CENTERS,
  NortheastHub,
  NortheastState,
  formatISTDateTime,
} from '@/shared/northeast';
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

interface ComputedRouteInfo {
  path: Array<{ lat: number; lng: number }>;
  distanceKm?: number;
  durationMinutes?: number;
}

const DEFAULT_EAST_NE_CENTER = { lat: 24.4, lng: 89.2 };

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

  useEffect(() => {
    if (!map) return;

    if (focusedShipmentId) {
      const target = entries.find((e) => e.shipment.id === focusedShipmentId);
      const gps = target?.device?.last_gps;
      if (gps && Number.isFinite(gps.latitude) && Number.isFinite(gps.longitude)) {
        map.panTo({ lat: gps.latitude, lng: gps.longitude });
        map.setZoom(9);
        return;
      }
      if (
        typeof target?.shipment.origin_lat === 'number' &&
        typeof target?.shipment.origin_lng === 'number'
      ) {
        map.panTo({ lat: target.shipment.origin_lat, lng: target.shipment.origin_lng });
        map.setZoom(8);
        return;
      }
    }

    if (selectedState !== 'ALL') {
      const center = NORTHEAST_STATE_CENTERS[selectedState];
      if (center) {
        map.panTo({ lat: center.lat, lng: center.lng });
        map.setZoom(8);
      }
    } else {
      map.panTo(DEFAULT_EAST_NE_CENTER);
      map.setZoom(6);
    }
  }, [map, selectedState, focusedShipmentId, entries]);

  return null;
}

function RoutesVisualizer({
  evaluatedEntries,
  resolvedTheme,
  onRouteMeta,
}: {
  evaluatedEntries: Array<{
    entry: MapShipmentEntry;
    visual: MarkerVisual;
    gpsAgeStale: boolean;
  }>;
  resolvedTheme: 'light' | 'dark';
  onRouteMeta: (shipmentId: string, meta: ComputedRouteInfo) => void;
}) {
  const routesLib = useMapsLibrary('routes');
  const [routePaths, setRoutePaths] = useState<Record<string, ComputedRouteInfo>>({});
  const requestedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!routesLib) return;
    const RouteApi = (routesLib as unknown as {
      Route?: {
        computeRoutes?: (req: Record<string, unknown>) => Promise<{
          routes?: Array<{
            path?: Array<{ lat: () => number; lng: () => number } | { lat: number; lng: number }>;
            distanceMeters?: number;
            durationMillis?: number;
          }>;
        }>;
      };
    }).Route;

    if (!RouteApi?.computeRoutes) return;

    for (const { entry } of evaluatedEntries) {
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
      if (requestedKeysRef.current.has(routeKey)) continue;
      requestedKeysRef.current.add(routeKey);

      RouteApi.computeRoutes({
        origin: { lat: s.origin_lat, lng: s.origin_lng },
        destination: { lat: s.destination_lat, lng: s.destination_lng },
        travelMode: 'DRIVE',
        fields: ['path', 'distanceMeters', 'durationMillis'],
      })
        .then((res) => {
          const topRoute = res?.routes?.[0];
          if (!topRoute?.path?.length) return;
          const pts = topRoute.path
            .map((p) => ({
              lat: typeof (p as { lat: unknown }).lat === 'function' ? (p as { lat: () => number }).lat() : (p as { lat: number }).lat,
              lng: typeof (p as { lng: unknown }).lng === 'function' ? (p as { lng: () => number }).lng() : (p as { lng: number }).lng,
            }))
            .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));

          if (pts.length > 1) {
            const info: ComputedRouteInfo = {
              path: pts,
              distanceKm:
                typeof topRoute.distanceMeters === 'number'
                  ? Math.round(topRoute.distanceMeters / 1000)
                  : undefined,
              durationMinutes:
                typeof topRoute.durationMillis === 'number'
                  ? Math.round(topRoute.durationMillis / 60000)
                  : undefined,
            };
            setRoutePaths((prev) => ({ ...prev, [s.id]: info }));
            onRouteMeta(s.id, info);
          }
        })
        .catch(() => {
          // Routes API optional or disabled on project key — keep straight corridor polyline fallback cleanly
        });
    }
  }, [routesLib, evaluatedEntries, onRouteMeta]);

  const plannedStroke = resolvedTheme === 'dark' ? '#6366F1' : '#0284C7';

  return (
    <>
      {evaluatedEntries.map(({ entry, visual }) => {
        const s = entry.shipment;
        const hasEndpoints =
          typeof s.origin_lat === 'number' &&
          typeof s.origin_lng === 'number' &&
          typeof s.destination_lat === 'number' &&
          typeof s.destination_lng === 'number';

        const computed = routePaths[s.id];
        const plannedPath = computed?.path?.length
          ? computed.path
          : hasEndpoints
          ? [
              { lat: s.origin_lat!, lng: s.origin_lng! },
              { lat: s.destination_lat!, lng: s.destination_lng! },
            ]
          : null;

        const trailPath =
          entry.gpsTrail.length > 1
            ? entry.gpsTrail.map((p) => ({ lat: p.latitude, lng: p.longitude }))
            : null;

        return (
          <React.Fragment key={`route-${s.id}`}>
            {plannedPath && (
              <Polyline
                path={plannedPath}
                strokeColor={plannedStroke}
                strokeOpacity={computed ? 0.65 : 0.45}
                strokeWeight={computed ? 3.5 : 2}
                geodesic
              />
            )}
            {trailPath && (
              <Polyline
                path={trailPath}
                strokeColor={visual.fill}
                strokeOpacity={0.9}
                strokeWeight={4}
                geodesic
              />
            )}
          </React.Fragment>
        );
      })}
    </>
  );
}

function InnerGoogleMap({
  entries,
  selectedState,
  focusedShipmentId,
  height,
  nowMs,
  staleTimeoutSeconds,
  onSelectShipment,
  showHubs,
  mapId,
}: Required<Omit<NortheastMapProps, 'onSelectShipment' | 'focusedShipmentId'>> & {
  focusedShipmentId: string | null;
  onSelectShipment?: (shipmentId: string) => void;
  mapId: string;
}) {
  const { resolvedTheme } = useTheme();
  const loadingStatus = useApiLoadingStatus();
  const [authFailure, setAuthFailure] = useState(false);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [selectedHub, setSelectedHub] = useState<NortheastHub | null>(null);
  const [routeMetaMap, setRouteMetaMap] = useState<Record<string, ComputedRouteInfo>>({});

  useEffect(() => {
    const win = window as unknown as { gm_authFailure?: () => void };
    const prev = win.gm_authFailure;
    win.gm_authFailure = () => {
      setAuthFailure(true);
      if (typeof prev === 'function') prev();
    };
    return () => {
      win.gm_authFailure = prev;
    };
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
    return NORTHEAST_HUBS.filter((hub) => selectedState === 'ALL' || hub.state === selectedState);
  }, [showHubs, selectedState]);

  const selectedData = useMemo(
    () => evaluatedEntries.find((item) => item.entry.shipment.id === selectedEntryId) ?? null,
    [evaluatedEntries, selectedEntryId]
  );

  if (
    authFailure ||
    loadingStatus === APILoadingStatus.AUTH_FAILURE ||
    loadingStatus === APILoadingStatus.FAILED
  ) {
    return (
      <MapConfigurationNotice
        height={height}
        entries={entries}
        reason="Google Maps JavaScript API failed authentication or billing verification. Verify VITE_GOOGLE_MAPS_API_KEY, enabled APIs (Maps JS, Routes, Geocoding), and Cloud Billing."
      />
    );
  }

  return (
    <div className="relative rounded-xl overflow-hidden border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] shadow-[var(--mt-shadow)]">
      <div style={{ height }} className="w-full relative">
        <Map
          mapId={mapId}
          colorScheme={resolvedTheme === 'dark' ? ColorScheme.DARK : ColorScheme.LIGHT}
          defaultCenter={DEFAULT_EAST_NE_CENTER}
          defaultZoom={6}
          gestureHandling="greedy"
          disableDefaultUI={false}
          streetViewControl={false}
          mapTypeControl={false}
          fullscreenControl={true}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio', 'gmp_git_agentskills_v1']}
          className="w-full h-full"
        >
          <MapCameraController
            entries={entries}
            selectedState={selectedState}
            focusedShipmentId={focusedShipmentId}
          />

          <RoutesVisualizer
            evaluatedEntries={evaluatedEntries}
            resolvedTheme={resolvedTheme}
            onRouteMeta={(shipmentId, info) => {
              setRouteMetaMap((prev) => ({ ...prev, [shipmentId]: info }));
            }}
          />

          {/* Regional Medical Hubs across 12 East & NE Indian States */}
          {visibleHubs.map((hub) => (
            <AdvancedMarker
              key={`hub-${hub.name}-${hub.state}`}
              position={{ lat: hub.lat, lng: hub.lng }}
              title={`${hub.name} (${hub.state})`}
              onClick={() => {
                setSelectedEntryId(null);
                setSelectedHub(hub);
              }}
            >
              <Pin
                background={resolvedTheme === 'dark' ? '#1E1B4B' : '#E0F2FE'}
                borderColor={resolvedTheme === 'dark' ? '#8B5CF6' : '#0284C7'}
                glyphColor={resolvedTheme === 'dark' ? '#C4B5FD' : '#0369A1'}
                scale={0.62}
              />
            </AdvancedMarker>
          ))}

          {/* Shipment Origin & Destination Endpoints */}
          {evaluatedEntries.map(({ entry }) => {
            const s = entry.shipment;
            return (
              <React.Fragment key={`endpoints-${s.id}`}>
                {typeof s.origin_lat === 'number' && typeof s.origin_lng === 'number' && (
                  <AdvancedMarker
                    position={{ lat: s.origin_lat, lng: s.origin_lng }}
                    title={`Origin: ${s.origin}`}
                  >
                    <div className="h-3 w-3 rounded-full bg-cyan-400 border-2 border-white dark:border-slate-950 shadow" />
                  </AdvancedMarker>
                )}
                {typeof s.destination_lat === 'number' && typeof s.destination_lng === 'number' && (
                  <AdvancedMarker
                    position={{ lat: s.destination_lat, lng: s.destination_lng }}
                    title={`Destination: ${s.destination}`}
                  >
                    <div className="h-3 w-3 rounded-full bg-teal-500 border-2 border-white dark:border-slate-950 shadow" />
                  </AdvancedMarker>
                )}
              </React.Fragment>
            );
          })}

          {/* Active Vehicle Markers (Green/Orange/Red/Gray) */}
          {evaluatedEntries.map(({ entry, visual }) => {
            const { shipment, device } = entry;
            const gps = device?.last_gps;
            const lat = gps?.latitude ?? shipment.origin_lat;
            const lng = gps?.longitude ?? shipment.origin_lng;
            if (typeof lat !== 'number' || typeof lng !== 'number') return null;

            return (
              <AdvancedMarker
                key={`veh-${shipment.id}`}
                position={{ lat, lng }}
                title={`${shipment.shipment_code} — ${shipment.driver_name} (${visual.label})`}
                onClick={() => {
                  setSelectedHub(null);
                  setSelectedEntryId(shipment.id);
                }}
              >
                <Pin
                  background={visual.fill}
                  borderColor={visual.border}
                  glyphColor={visual.glyphColor}
                  glyphText={shipment.shipment_code.slice(-2)}
                  scale={1.05}
                />
              </AdvancedMarker>
            );
          })}

          {/* Vehicle InfoWindow */}
          {selectedData && (() => {
            const { entry, visual, gpsAgeStale } = selectedData;
            const { shipment, device, medicine } = entry;
            const gps = device?.last_gps;
            const lat = gps?.latitude ?? shipment.origin_lat;
            const lng = gps?.longitude ?? shipment.origin_lng;
            if (typeof lat !== 'number' || typeof lng !== 'number') return null;
            const routeMeta = routeMetaMap[shipment.id];

            return (
              <InfoWindow
                position={{ lat, lng }}
                onCloseClick={() => setSelectedEntryId(null)}
              >
                <div className="text-xs text-slate-900 space-y-1.5 min-w-[230px] p-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-sky-700">{shipment.shipment_code}</span>
                    <span
                      className="px-1.5 py-0.5 rounded text-[10px] font-bold text-white"
                      style={{ backgroundColor: visual.fill }}
                    >
                      {visual.label}
                    </span>
                  </div>
                  <div className="font-semibold text-slate-900">
                    {shipment.driver_name} · {shipment.vehicle_id}
                  </div>
                  <div className="text-slate-600">{medicine?.medicine_name ?? 'Medicine Payload'}</div>
                  <div className="text-[11px] text-slate-700">
                    {shipment.origin} → {shipment.destination}
                  </div>
                  <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-1.5">
                    <div>
                      <div className="text-[10px] text-slate-500">Temperature</div>
                      <div className="font-mono font-bold text-slate-900">
                        {device?.sensor_connected && device.current_temperature !== null
                          ? `${device.current_temperature.toFixed(1)} °C`
                          : 'Sensor Error'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Safe Limits</div>
                      <div className="font-mono text-slate-800">
                        {medicine
                          ? `${medicine.min_temperature.toFixed(1)}°C – ${medicine.max_temperature.toFixed(1)}°C`
                          : '—'}
                      </div>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-600 space-y-0.5 border-t border-slate-200 pt-1.5">
                    <div>
                      GPS: {gps ? `${gps.latitude.toFixed(4)}, ${gps.longitude.toFixed(4)} (±${gps.accuracy_m}m)` : 'Unavailable'}
                    </div>
                    <div>
                      Signal: {gpsAgeStale ? 'Last Known / Stale' : gps?.is_simulated ? 'Simulated GPS' : 'Live Hardware GPS'} ·{' '}
                      {device?.connection_status ?? 'OFFLINE'}
                    </div>
                    <div>Last Update: {formatISTDateTime(gps?.recorded_at ?? device?.last_seen)}</div>
                    {routeMeta?.distanceKm && (
                      <div>
                        Route Est: {routeMeta.distanceKm} km
                        {routeMeta.durationMinutes ? ` · ${Math.round(routeMeta.durationMinutes / 60)}h ${routeMeta.durationMinutes % 60}m` : ''}
                      </div>
                    )}
                  </div>
                  {onSelectShipment && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectShipment(shipment.id);
                        setSelectedEntryId(null);
                      }}
                      className="mt-1.5 w-full py-1.5 px-2.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white font-semibold text-[11px] cursor-pointer"
                    >
                      Inspect Shipment &amp; History
                    </button>
                  )}
                </div>
              </InfoWindow>
            );
          })()}

          {/* Regional Hub InfoWindow */}
          {selectedHub && (
            <InfoWindow
              position={{ lat: selectedHub.lat, lng: selectedHub.lng }}
              onCloseClick={() => setSelectedHub(null)}
            >
              <div className="text-xs text-slate-900 space-y-1 p-0.5">
                <div className="font-bold text-sky-800">{selectedHub.name}</div>
                <div className="text-slate-600">
                  {selectedHub.city}, {selectedHub.district} · {selectedHub.state}
                </div>
                <div className="text-[10px] font-mono text-slate-500">
                  {selectedHub.facilityType} · {selectedHub.lat.toFixed(4)}, {selectedHub.lng.toFixed(4)}
                </div>
              </div>
            </InfoWindow>
          )}
        </Map>
      </div>

      <MapLegendFooter />
    </div>
  );
}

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
          Medical Hubs ({NORTHEAST_STATES.length} East &amp; NE States)
        </span>
      </div>
      <div className="flex items-center gap-1.5 font-mono text-[var(--mt-text-muted)]">
        <Navigation className="h-3 w-3 text-emerald-500" />
        Google Maps · Eastern &amp; Northeast India
      </div>
    </div>
  );
}

function MapConfigurationNotice({
  height,
  entries,
  reason,
}: {
  height: number;
  entries: MapShipmentEntry[];
  reason: string;
}) {
  return (
    <div className="rounded-xl overflow-hidden border border-[var(--mt-border)] bg-[var(--mt-surface)] shadow-[var(--mt-shadow)]">
      <div
        style={{ minHeight: Math.min(height, 420) }}
        className="p-5 flex flex-col justify-between gap-4 cold-chain-lattice"
      >
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3">
          <div className="h-9 w-9 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0 text-amber-600 dark:text-amber-300">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <div className="text-sm font-semibold text-[var(--mt-text)] flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-amber-600 dark:text-amber-300" />
              Google Maps API Configuration Required
            </div>
            <p className="text-xs text-[var(--mt-text-muted)] leading-relaxed">{reason}</p>
            <p className="text-[11px] font-mono text-[var(--mt-text-subtle)]">
              Set <span className="font-semibold text-[var(--mt-text)]">VITE_GOOGLE_MAPS_API_KEY</span> (Maps JS + Routes + Geocoding enabled with Billing) and restart the server.
            </p>
          </div>
        </div>

        {/* Real GPS Coordinate Table while Google Map is awaiting API key */}
        <div className="rounded-xl border border-[var(--mt-border)] bg-[var(--mt-surface-solid)] p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--mt-text)]">
            <span className="flex items-center gap-1.5">
              <Satellite className="h-4 w-4 text-[var(--mt-accent)]" />
              Hardware GPS Coordinate Telemetry Feed (Tabular Readout)
            </span>
            <span className="text-[11px] font-mono text-[var(--mt-text-muted)]">
              {entries.length} tracked shipment(s)
            </span>
          </div>
          {entries.length === 0 ? (
            <p className="text-xs text-[var(--mt-text-muted)] py-2">No shipments matching current state filter.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-56 overflow-y-auto">
              {entries.map(({ shipment, device, status }) => {
                const gps = device?.last_gps;
                const visual = getMarkerColors(status, gps?.gps_status);
                return (
                  <div
                    key={shipment.id}
                    className="p-2.5 rounded-lg border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: visual.fill }} />
                        <span className="font-mono font-semibold text-[var(--mt-text)] truncate">
                          {shipment.shipment_code}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--mt-text-muted)] truncate">
                        {shipment.origin} → {shipment.destination}
                      </div>
                    </div>
                    <div className="text-right font-mono text-[11px] shrink-0">
                      <div className="text-[var(--mt-text)]">
                        {gps ? `${gps.latitude.toFixed(4)}, ${gps.longitude.toFixed(4)}` : 'No GPS Fix'}
                      </div>
                      <div className="text-[10px] text-[var(--mt-text-muted)]">
                        {formatISTDateTime(gps?.recorded_at ?? device?.last_seen)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <MapLegendFooter />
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
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || '';
  const mapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID?.trim() || 'DEMO_MAP_ID';

  if (!apiKey) {
    return (
      <MapConfigurationNotice
        height={height}
        entries={entries}
        reason="No Google Maps API key was found in VITE_GOOGLE_MAPS_API_KEY. Live interactive map rendering is paused rather than displaying a simulated map."
      />
    );
  }

  return (
    <APIProvider apiKey={apiKey} libraries={['routes', 'marker']} region="IN" language="en">
      <InnerGoogleMap
        entries={entries}
        selectedState={selectedState}
        focusedShipmentId={focusedShipmentId}
        height={height}
        nowMs={nowMs}
        staleTimeoutSeconds={staleTimeoutSeconds}
        onSelectShipment={onSelectShipment}
        showHubs={showHubs}
        mapId={mapId}
      />
    </APIProvider>
  );
};
