import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Navigation } from 'lucide-react';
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

// Focused center & zoom for Eastern India (Odisha, West Bengal, Bihar, Jharkhand)
const DEFAULT_EASTERN_INDIA_CENTER: [number, number] = [23.25, 86.15];
const DEFAULT_EASTERN_INDIA_ZOOM = 6;
const EASTERN_INDIA_STATE_SET = new Set<string>(EASTERN_INDIA_STATES);

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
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

function createHubDivIcon(isDark: boolean): L.DivIcon {
  const bg = isDark ? '#1E1B4B' : '#EAF4FF';
  const border = isDark ? '#8B5CF6' : '#4169E1';
  return L.divIcon({
    className: '',
    iconSize: [14, 14],
    iconAnchor: [7, 7],
    popupAnchor: [0, -8],
    html: `<div style="width:12px;height:12px;border-radius:3px;transform:rotate(45deg);background-color:${bg};border:2px solid ${border};box-shadow:0 2px 6px rgba(65,105,225,0.35);"></div>`,
  });
}

function createVehicleDivIcon(code: string, visual: MarkerVisual, isCritical: boolean): L.DivIcon {
  const shortCode = escapeHtml(code.slice(-2));
  const pulseRing = isCritical
    ? `<span class="animate-ping" style="position:absolute;inset:0;border-radius:9999px;background-color:rgba(239,68,68,0.35);"></span>`
    : '';

  return L.divIcon({
    className: '',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -18],
    html: `
      <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;cursor:pointer;">
        ${pulseRing}
        <div style="position:relative;width:30px;height:30px;border-radius:9999px;background-color:${visual.fill};border:2.5px solid ${visual.border};color:${visual.glyphColor};font-family:var(--font-mono);font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 16px rgba(15,23,42,0.38);">
          ${shortCode}
        </div>
      </div>
    `,
  });
}

function buildHubPopupHtml(hub: NortheastHub): string {
  return `
    <div class="text-xs space-y-1 p-0.5 min-w-[190px]">
      <div class="font-bold text-[#4169E1] dark:text-violet-300">${escapeHtml(hub.name)}</div>
      <div class="text-slate-600 dark:text-slate-300">
        ${escapeHtml(hub.city)}, ${escapeHtml(hub.district)} · ${escapeHtml(hub.state)}
      </div>
      <div class="text-[10px] font-mono text-slate-500 dark:text-slate-400">
        ${escapeHtml(hub.facilityType)} · ${hub.lat.toFixed(4)}, ${hub.lng.toFixed(4)}
      </div>
    </div>
  `;
}

function buildVehiclePopupHtml({
  entry,
  visual,
  gpsAgeStale,
  routeMeta,
  canInspect,
}: {
  entry: MapShipmentEntry;
  visual: MarkerVisual;
  gpsAgeStale: boolean;
  routeMeta?: ComputedRouteInfo;
  canInspect: boolean;
}): string {
  const { shipment, device, medicine } = entry;
  const gps = device?.last_gps;

  const tempText =
    device?.sensor_connected && device.current_temperature !== null
      ? `${device.current_temperature.toFixed(1)} °C`
      : 'Sensor Error';

  const safeLimitsText = medicine
    ? `${medicine.min_temperature.toFixed(1)}°C – ${medicine.max_temperature.toFixed(1)}°C`
    : '—';

  const gpsCoordsText = gps
    ? `${gps.latitude.toFixed(4)}, ${gps.longitude.toFixed(4)} (±${gps.accuracy_m}m)`
    : 'Unavailable';

  const signalLabel = gpsAgeStale
    ? 'Last Known / Stale'
    : gps?.is_simulated
    ? 'Simulated GPS'
    : 'Live Hardware GPS';

  const lastUpdate = formatISTDateTime(gps?.recorded_at ?? device?.last_seen);

  const routeEstHtml = routeMeta?.distanceKm
    ? `<div>Route Est: ${routeMeta.distanceKm} km${
        routeMeta.durationMinutes
          ? ` · ${Math.round(routeMeta.durationMinutes / 60)}h ${routeMeta.durationMinutes % 60}m`
          : ''
      }</div>`
    : '';

  const inspectButtonHtml = canInspect
    ? `<button
         type="button"
         data-inspect-shipment="${escapeHtml(shipment.id)}"
         class="mt-1.5 w-full py-1.5 px-2.5 rounded-md bg-[#4169E1] hover:bg-[#3154C4] dark:bg-violet-600 dark:hover:bg-violet-700 text-white font-semibold text-[11px] cursor-pointer"
       >
         Inspect Shipment &amp; History
       </button>`
    : '';

  return `
    <div class="text-xs space-y-1.5 min-w-[235px] p-0.5">
      <div class="flex items-center justify-between gap-2">
        <span class="font-mono font-bold text-[#4169E1] dark:text-violet-300">
          ${escapeHtml(shipment.shipment_code)}
        </span>
        <span
          class="px-1.5 py-0.5 rounded text-[10px] font-bold text-white"
          style="background-color:${visual.fill}"
        >
          ${escapeHtml(visual.label)}
        </span>
      </div>

      <div class="font-semibold">
        ${escapeHtml(shipment.driver_name)} · ${escapeHtml(shipment.vehicle_id)}
      </div>
      <div class="text-slate-600 dark:text-slate-300">
        ${escapeHtml(medicine?.medicine_name ?? 'Medicine Payload')}
      </div>
      <div class="text-[11px]">
        ${escapeHtml(shipment.origin)} → ${escapeHtml(shipment.destination)}
      </div>

      <div class="grid grid-cols-2 gap-2 border-t border-slate-200 dark:border-slate-700 pt-1.5">
        <div>
          <div class="text-[10px] text-slate-500 dark:text-slate-400">Temperature</div>
          <div class="font-mono font-bold">${escapeHtml(tempText)}</div>
        </div>
        <div>
          <div class="text-[10px] text-slate-500 dark:text-slate-400">Safe Limits</div>
          <div class="font-mono">${escapeHtml(safeLimitsText)}</div>
        </div>
      </div>

      <div class="text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5 border-t border-slate-200 dark:border-slate-700 pt-1.5">
        <div>GPS: ${escapeHtml(gpsCoordsText)}</div>
        <div>Signal: ${escapeHtml(signalLabel)} · ${escapeHtml(device?.connection_status ?? 'OFFLINE')}</div>
        <div>Last Update: ${escapeHtml(lastUpdate)}</div>
        ${routeEstHtml}
      </div>

      ${inspectButtonHtml}
    </div>
  `;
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
  const { resolvedTheme } = useTheme();
  const { fetchRoute } = useMediTemp();

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const hubsLayerRef = useRef<L.LayerGroup | null>(null);
  const routesLayerRef = useRef<L.LayerGroup | null>(null);
  const vehicleMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const endpointLayerRef = useRef<L.LayerGroup | null>(null);
  const lastCameraKeyRef = useRef<string>('');
  const onSelectShipmentRef = useRef(onSelectShipment);
  onSelectShipmentRef.current = onSelectShipment;

  const [routeMetaMap, setRouteMetaMap] = useState<Record<string, ComputedRouteInfo>>({});
  const requestedRoutesRef = useRef<Record<string, boolean>>({});

  const isDark = resolvedTheme === 'dark';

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

  // Initialize Leaflet Map with OpenStreetMap Standard (OSM Streets) ONLY
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: DEFAULT_EASTERN_INDIA_CENTER,
      zoom: DEFAULT_EASTERN_INDIA_ZOOM,
      zoomControl: true,
      minZoom: 4,
      maxZoom: 19,
    });

    const osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      subdomains: ['a', 'b', 'c'],
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    });
    osmLayer.addTo(map);

    const routesLayer = L.layerGroup().addTo(map);
    const hubsLayer = L.layerGroup().addTo(map);
    const endpointLayer = L.layerGroup().addTo(map);

    const handlePopupClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest<HTMLButtonElement>('button[data-inspect-shipment]');
      if (!btn) return;
      const shipmentId = btn.getAttribute('data-inspect-shipment');
      if (shipmentId && onSelectShipmentRef.current) {
        e.preventDefault();
        e.stopPropagation();
        map.closePopup();
        onSelectShipmentRef.current(shipmentId);
      }
    };

    container.addEventListener('click', handlePopupClick);

    mapRef.current = map;
    routesLayerRef.current = routesLayer;
    hubsLayerRef.current = hubsLayer;
    endpointLayerRef.current = endpointLayer;

    // Ensure proper sizing immediately, after next frame, and after container/modal transitions
    const rafId = window.requestAnimationFrame(() => {
      map.invalidateSize();
    });
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.invalidateSize();
          })
        : null;
    resizeObserver?.observe(container);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(resizeTimer);
      resizeObserver?.disconnect();
      container.removeEventListener('click', handlePopupClick);
      vehicleMarkersRef.current.clear();
      map.remove();
      delete (container as HTMLElement & { _leaflet_id?: number })._leaflet_id;
      mapRef.current = null;
      routesLayerRef.current = null;
      hubsLayerRef.current = null;
      endpointLayerRef.current = null;
      lastCameraKeyRef.current = '';
    };
  }, []);

  // Recalculate size when height prop changes
  useEffect(() => {
    mapRef.current?.invalidateSize();
  }, [height]);

  // Camera updates on state filter or focused shipment change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const cameraKey = `${selectedState}:${focusedShipmentId ?? 'none'}`;
    if (lastCameraKeyRef.current === cameraKey) return;
    lastCameraKeyRef.current = cameraKey;

    if (focusedShipmentId) {
      const target = entries.find((e) => e.shipment.id === focusedShipmentId);
      const gps = target?.device?.last_gps;
      if (gps && Number.isFinite(gps.latitude) && Number.isFinite(gps.longitude)) {
        map.setView([gps.latitude, gps.longitude], 9, { animate: true });
        return;
      }
      if (typeof target?.shipment.origin_lat === 'number' && typeof target?.shipment.origin_lng === 'number') {
        map.setView([target.shipment.origin_lat, target.shipment.origin_lng], 8, { animate: true });
        return;
      }
    }

    if (selectedState !== 'ALL') {
      const center = NORTHEAST_STATE_CENTERS[selectedState];
      if (center) {
        map.setView([center.lat, center.lng], 7, { animate: true });
        return;
      }
    }

    map.setView(DEFAULT_EASTERN_INDIA_CENTER, DEFAULT_EASTERN_INDIA_ZOOM, { animate: true });
  }, [selectedState, focusedShipmentId, entries]);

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

  // Render Regional Medical Hubs (Odisha, West Bengal, Bihar, Jharkhand)
  useEffect(() => {
    const hubsLayer = hubsLayerRef.current;
    if (!hubsLayer) return;

    hubsLayer.clearLayers();
    const icon = createHubDivIcon(isDark);

    for (const hub of visibleHubs) {
      const marker = L.marker([hub.lat, hub.lng], {
        icon,
        title: `${hub.name} (${hub.state})`,
        zIndexOffset: 100,
      });
      marker.bindPopup(buildHubPopupHtml(hub), { maxWidth: 260 });
      marker.addTo(hubsLayer);
    }
  }, [visibleHubs, isDark]);

  // Render Planned Routes, Live GPS Breadcrumb Trails, Endpoints & Clickable Vehicle Markers
  useEffect(() => {
    const map = mapRef.current;
    const routesLayer = routesLayerRef.current;
    const endpointLayer = endpointLayerRef.current;
    if (!map || !routesLayer || !endpointLayer) return;

    routesLayer.clearLayers();
    endpointLayer.clearLayers();

    const plannedStroke = isDark ? '#6366F1' : '#4169E1';
    const activeIds = new Set<string>();

    for (const { entry, evaluation, visual, gpsAgeStale } of evaluatedEntries) {
      const s = entry.shipment;
      const hasEndpoints =
        typeof s.origin_lat === 'number' &&
        typeof s.origin_lng === 'number' &&
        typeof s.destination_lat === 'number' &&
        typeof s.destination_lng === 'number';

      const computed = routeMetaMap[s.id];
      const isOsrm = computed?.source === 'osrm_public';
      const plannedLatLngs: L.LatLngExpression[] | null = computed?.path?.length
        ? computed.path.map((p) => [p.lat, p.lng])
        : hasEndpoints
        ? [
            [s.origin_lat!, s.origin_lng!],
            [s.destination_lat!, s.destination_lng!],
          ]
        : null;

      if (plannedLatLngs) {
        L.polyline(plannedLatLngs, {
          color: plannedStroke,
          weight: isOsrm ? 3.5 : 2.5,
          opacity: isOsrm ? 0.68 : 0.5,
          dashArray: isOsrm ? undefined : '6 6',
        }).addTo(routesLayer);
      }

      if (entry.gpsTrail.length > 1) {
        const trailLatLngs: L.LatLngExpression[] = entry.gpsTrail.map((p) => [p.latitude, p.longitude]);
        L.polyline(trailLatLngs, {
          color: visual.fill,
          weight: 4,
          opacity: 0.92,
        }).addTo(routesLayer);
      }

      if (typeof s.origin_lat === 'number' && typeof s.origin_lng === 'number') {
        L.circleMarker([s.origin_lat, s.origin_lng], {
          radius: 6,
          fillColor: '#06B6D4',
          color: '#ffffff',
          weight: 2,
          fillOpacity: 1,
        })
          .bindTooltip(`Origin: ${s.origin}`)
          .addTo(endpointLayer);
      }

      if (typeof s.destination_lat === 'number' && typeof s.destination_lng === 'number') {
        L.circleMarker([s.destination_lat, s.destination_lng], {
          radius: 6,
          fillColor: '#14B8A6',
          color: '#ffffff',
          weight: 2,
          fillOpacity: 1,
        })
          .bindTooltip(`Destination: ${s.destination}`)
          .addTo(endpointLayer);
      }

      const gps = entry.device?.last_gps;
      const vehicleLat = gps?.latitude ?? s.origin_lat;
      const vehicleLng = gps?.longitude ?? s.origin_lng;

      if (typeof vehicleLat === 'number' && typeof vehicleLng === 'number') {
        activeIds.add(s.id);
        const icon = createVehicleDivIcon(s.shipment_code, visual, evaluation.status === 'CRITICAL');
        const popupHtml = buildVehiclePopupHtml({
          entry,
          visual,
          gpsAgeStale,
          routeMeta: computed,
          canInspect: Boolean(onSelectShipment),
        });

        const existing = vehicleMarkersRef.current.get(s.id);
        if (existing) {
          existing.setLatLng([vehicleLat, vehicleLng]);
          existing.setIcon(icon);
          existing.setPopupContent(popupHtml);
        } else {
          const marker = L.marker([vehicleLat, vehicleLng], {
            icon,
            title: `${s.shipment_code} — ${s.driver_name} (${visual.label})`,
            zIndexOffset: 500,
          });
          marker.bindPopup(popupHtml, { maxWidth: 300 });
          marker.addTo(map);
          vehicleMarkersRef.current.set(s.id, marker);
        }
      }
    }

    // Remove markers for shipments no longer visible
    for (const [id, marker] of vehicleMarkersRef.current.entries()) {
      if (!activeIds.has(id)) {
        marker.remove();
        vehicleMarkersRef.current.delete(id);
      }
    }
  }, [evaluatedEntries, routeMetaMap, isDark, onSelectShipment]);

  return (
    <div className="relative rounded-2xl dark:rounded-xl overflow-hidden border border-[var(--mt-border)] bg-[#FFFFFF] dark:bg-[var(--mt-surface-alt)] shadow-[var(--mt-shadow)]">
      <div style={{ height }} className="w-full relative isolate">
        <div ref={mapContainerRef} style={{ height, width: '100%' }} className="w-full h-full z-0" />
      </div>

      <MapLegendFooter />
    </div>
  );
};

function MapLegendFooter() {
  return (
    <div className="bg-[#FFFFFF] dark:bg-[var(--mt-surface-solid)] border-t border-[var(--mt-border)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[11px] text-[var(--mt-text-muted)]">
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
        OpenStreetMap Standard (OSM Streets) · Eastern India Focus
      </div>
    </div>
  );
}
