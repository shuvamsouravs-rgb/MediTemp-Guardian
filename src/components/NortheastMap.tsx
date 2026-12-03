import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Layers, MapPin, Navigation } from 'lucide-react';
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

const DEFAULT_EAST_NE_CENTER: [number, number] = [24.4, 89.2];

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

function createVehicleMarkerIcon(codeSuffix: string, visual: MarkerVisual, isCritical: boolean): L.DivIcon {
  const wrapper = document.createElement('div');
  wrapper.style.position = 'relative';
  wrapper.style.width = '36px';
  wrapper.style.height = '36px';
  wrapper.style.display = 'flex';
  wrapper.style.alignItems = 'center';
  wrapper.style.justifyContent = 'center';

  if (isCritical) {
    const ring = document.createElement('span');
    ring.style.position = 'absolute';
    ring.style.inset = '0';
    ring.style.borderRadius = '9999px';
    ring.style.backgroundColor = 'rgba(239, 68, 68, 0.35)';
    ring.style.animation = 'ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite';
    wrapper.appendChild(ring);
  }

  const badge = document.createElement('div');
  badge.style.position = 'relative';
  badge.style.width = '30px';
  badge.style.height = '30px';
  badge.style.borderRadius = '9999px';
  badge.style.backgroundColor = visual.fill;
  badge.style.border = `2.5px solid ${visual.border}`;
  badge.style.color = visual.glyphColor;
  badge.style.fontFamily = 'var(--font-mono)';
  badge.style.fontSize = '11px';
  badge.style.fontWeight = '700';
  badge.style.display = 'flex';
  badge.style.alignItems = 'center';
  badge.style.justifyContent = 'center';
  badge.style.boxShadow = '0 6px 16px rgba(15, 23, 42, 0.38)';
  badge.textContent = codeSuffix;
  wrapper.appendChild(badge);

  return L.divIcon({
    html: wrapper,
    className: '',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -16],
  });
}

function createEndpointIcon(color: string): L.DivIcon {
  const dot = document.createElement('div');
  dot.style.width = '12px';
  dot.style.height = '12px';
  dot.style.borderRadius = '9999px';
  dot.style.backgroundColor = color;
  dot.style.border = '2px solid #ffffff';
  dot.style.boxShadow = '0 2px 6px rgba(15, 23, 42, 0.45)';
  return L.divIcon({
    html: dot,
    className: '',
    iconSize: [12, 12],
    iconAnchor: [6, 6],
  });
}

function createHubIcon(isDark: boolean): L.DivIcon {
  const pin = document.createElement('div');
  pin.style.width = '11px';
  pin.style.height = '11px';
  pin.style.borderRadius = '3px';
  pin.style.transform = 'rotate(45deg)';
  pin.style.backgroundColor = isDark ? '#1E1B4B' : '#E0F2FE';
  pin.style.border = `2px solid ${isDark ? '#8B5CF6' : '#0284C7'}`;
  pin.style.boxShadow = '0 2px 6px rgba(2, 132, 199, 0.35)';
  return L.divIcon({
    html: pin,
    className: '',
    iconSize: [11, 11],
    iconAnchor: [5, 5],
    popupAnchor: [0, -8],
  });
}

function createLine(className: string, text: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className;
  el.textContent = text;
  return el;
}

function buildHubPopupElement(hub: NortheastHub): HTMLElement {
  const root = document.createElement('div');
  root.className = 'text-xs space-y-1 p-0.5 min-w-[190px]';
  root.appendChild(createLine('font-bold text-[var(--mt-accent-text)]', hub.name));
  root.appendChild(createLine('text-[var(--mt-text-muted)]', `${hub.city}, ${hub.district} · ${hub.state}`));
  root.appendChild(
    createLine(
      'text-[10px] font-mono text-[var(--mt-text-subtle)]',
      `${hub.facilityType} · ${hub.lat.toFixed(4)}, ${hub.lng.toFixed(4)}`
    )
  );
  return root;
}

function buildVehiclePopupElement(params: {
  entry: MapShipmentEntry;
  visual: MarkerVisual;
  gpsAgeStale: boolean;
  routeMeta?: ComputedRouteInfo;
  onInspect?: () => void;
}): HTMLElement {
  const { entry, visual, gpsAgeStale, routeMeta, onInspect } = params;
  const { shipment, device, medicine } = entry;
  const gps = device?.last_gps;

  const root = document.createElement('div');
  root.className = 'text-xs space-y-1.5 min-w-[235px] p-0.5';

  const header = document.createElement('div');
  header.className = 'flex items-center justify-between gap-2';
  const codeSpan = document.createElement('span');
  codeSpan.className = 'font-mono font-bold text-[var(--mt-accent-text)]';
  codeSpan.textContent = shipment.shipment_code;
  const badgeSpan = document.createElement('span');
  badgeSpan.className = 'px-1.5 py-0.5 rounded text-[10px] font-bold text-white';
  badgeSpan.style.backgroundColor = visual.fill;
  badgeSpan.textContent = visual.label;
  header.appendChild(codeSpan);
  header.appendChild(badgeSpan);
  root.appendChild(header);

  root.appendChild(createLine('font-semibold text-[var(--mt-text)]', `${shipment.driver_name} · ${shipment.vehicle_id}`));
  root.appendChild(createLine('text-[var(--mt-text-muted)]', medicine?.medicine_name ?? 'Medicine Payload'));
  root.appendChild(createLine('text-[11px] text-[var(--mt-text)]', `${shipment.origin} → ${shipment.destination}`));

  const statsGrid = document.createElement('div');
  statsGrid.className = 'grid grid-cols-2 gap-2 border-t border-[var(--mt-border)] pt-1.5';

  const tempBox = document.createElement('div');
  tempBox.appendChild(createLine('text-[10px] text-[var(--mt-text-subtle)]', 'Temperature'));
  tempBox.appendChild(
    createLine(
      'font-mono font-bold text-[var(--mt-text)]',
      device?.sensor_connected && device.current_temperature !== null
        ? `${device.current_temperature.toFixed(1)} °C`
        : 'Sensor Error'
    )
  );

  const limitsBox = document.createElement('div');
  limitsBox.appendChild(createLine('text-[10px] text-[var(--mt-text-subtle)]', 'Safe Limits'));
  limitsBox.appendChild(
    createLine(
      'font-mono text-[var(--mt-text)]',
      medicine ? `${medicine.min_temperature.toFixed(1)}°C – ${medicine.max_temperature.toFixed(1)}°C` : '—'
    )
  );

  statsGrid.appendChild(tempBox);
  statsGrid.appendChild(limitsBox);
  root.appendChild(statsGrid);

  const metaBox = document.createElement('div');
  metaBox.className = 'text-[11px] text-[var(--mt-text-muted)] space-y-0.5 border-t border-[var(--mt-border)] pt-1.5';
  metaBox.appendChild(
    createLine(
      '',
      `GPS: ${gps ? `${gps.latitude.toFixed(4)}, ${gps.longitude.toFixed(4)} (±${gps.accuracy_m}m)` : 'Unavailable'}`
    )
  );
  metaBox.appendChild(
    createLine(
      '',
      `Signal: ${gpsAgeStale ? 'Last Known / Stale' : gps?.is_simulated ? 'Simulated GPS' : 'Live Hardware GPS'} · ${
        device?.connection_status ?? 'OFFLINE'
      }`
    )
  );
  metaBox.appendChild(createLine('', `Last Update: ${formatISTDateTime(gps?.recorded_at ?? device?.last_seen)}`));
  if (routeMeta?.distanceKm) {
    const dur = routeMeta.durationMinutes
      ? ` · ${Math.round(routeMeta.durationMinutes / 60)}h ${routeMeta.durationMinutes % 60}m`
      : '';
    metaBox.appendChild(createLine('', `Route Est: ${routeMeta.distanceKm} km${dur}`));
  }
  root.appendChild(metaBox);

  if (onInspect) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
      'mt-1.5 w-full py-1.5 px-2.5 rounded-md bg-[var(--mt-accent-cta)] hover:bg-[var(--mt-accent-cta-hover)] text-white font-semibold text-[11px] cursor-pointer';
    btn.textContent = 'Inspect Shipment & History';
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onInspect();
    });
    root.appendChild(btn);
  }

  return root;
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
  const [basemapStyle, setBasemapStyle] = useState<'clean' | 'osm'>('clean');
  const [routeMetaMap, setRouteMetaMap] = useState<Record<string, ComputedRouteInfo>>({});

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const hubsLayerRef = useRef<L.LayerGroup | null>(null);
  const routesLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const requestedRoutesRef = useRef<Set<string>>(new Set());
  const lastCameraKeyRef = useRef<string>('');
  const onSelectShipmentRef = useRef(onSelectShipment);
  onSelectShipmentRef.current = onSelectShipment;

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

  // 1. Initialize Leaflet Map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: DEFAULT_EAST_NE_CENTER,
      zoom: 6,
      zoomControl: true,
      scrollWheelZoom: true,
    });

    hubsLayerRef.current = L.layerGroup().addTo(map);
    routesLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    const observer = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    observer.observe(mapContainerRef.current);

    return () => {
      observer.disconnect();
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      hubsLayerRef.current = null;
      routesLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // 2. Theme & Basemap Tile Layer (Free CARTO / OpenStreetMap — Zero License Keys)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const tileUrl =
      basemapStyle === 'osm'
        ? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
        : resolvedTheme === 'dark'
        ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
        : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';

    const attribution =
      basemapStyle === 'osm'
        ? '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>'
        : '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a>';

    tileLayerRef.current = L.tileLayer(tileUrl, {
      maxZoom: 18,
      attribution,
    }).addTo(map);
  }, [resolvedTheme, basemapStyle]);

  // 3. Camera Focus Controller (only re-centers when filter or focused shipment changes)
  useEffect(() => {
    const map = mapInstanceRef.current;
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

    map.setView(DEFAULT_EAST_NE_CENTER, 6, { animate: true });
  }, [selectedState, focusedShipmentId, entries]);

  // 4. Fetch Road Routes via Free OSRM Backend Proxy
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
      if (requestedRoutesRef.current.has(routeKey)) continue;
      requestedRoutesRef.current.add(routeKey);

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

  // 5. Render Regional Medical Hubs
  useEffect(() => {
    const hubsLayer = hubsLayerRef.current;
    if (!hubsLayer) return;
    hubsLayer.clearLayers();

    const isDark = resolvedTheme === 'dark';
    const icon = createHubIcon(isDark);

    for (const hub of visibleHubs) {
      const marker = L.marker([hub.lat, hub.lng], { icon, title: `${hub.name} (${hub.state})` });
      marker.bindPopup(buildHubPopupElement(hub));
      hubsLayer.addLayer(marker);
    }
  }, [visibleHubs, resolvedTheme]);

  // 6. Render Planned Routes, Live GPS Breadcrumb Trails, Endpoints & Vehicle Markers
  useEffect(() => {
    const routesLayer = routesLayerRef.current;
    const markersLayer = markersLayerRef.current;
    const map = mapInstanceRef.current;
    if (!routesLayer || !markersLayer || !map) return;

    routesLayer.clearLayers();
    markersLayer.clearLayers();

    const plannedStroke = resolvedTheme === 'dark' ? '#6366F1' : '#0284C7';
    const originIcon = createEndpointIcon('#06B6D4');
    const destIcon = createEndpointIcon('#14B8A6');

    for (const { entry, evaluation, visual, gpsAgeStale } of evaluatedEntries) {
      const s = entry.shipment;
      const hasEndpoints =
        typeof s.origin_lat === 'number' &&
        typeof s.origin_lng === 'number' &&
        typeof s.destination_lat === 'number' &&
        typeof s.destination_lng === 'number';

      const computed = routeMetaMap[s.id];
      const plannedPoints: L.LatLngExpression[] | null = computed?.path?.length
        ? computed.path.map((p) => [p.lat, p.lng])
        : hasEndpoints
        ? [
            [s.origin_lat!, s.origin_lng!],
            [s.destination_lat!, s.destination_lng!],
          ]
        : null;

      if (plannedPoints) {
        L.polyline(plannedPoints, {
          color: plannedStroke,
          opacity: computed?.source === 'osrm_public' ? 0.65 : 0.42,
          weight: computed?.source === 'osrm_public' ? 3.5 : 2,
          dashArray: computed?.source === 'osrm_public' ? undefined : '6 6',
        }).addTo(routesLayer);
      }

      if (entry.gpsTrail.length > 1) {
        const trailPoints: L.LatLngExpression[] = entry.gpsTrail.map((p) => [p.latitude, p.longitude]);
        L.polyline(trailPoints, {
          color: visual.fill,
          opacity: 0.92,
          weight: 4,
        }).addTo(routesLayer);
      }

      if (typeof s.origin_lat === 'number' && typeof s.origin_lng === 'number') {
        L.marker([s.origin_lat, s.origin_lng], {
          icon: originIcon,
          title: `Origin: ${s.origin}`,
        }).addTo(markersLayer);
      }

      if (typeof s.destination_lat === 'number' && typeof s.destination_lng === 'number') {
        L.marker([s.destination_lat, s.destination_lng], {
          icon: destIcon,
          title: `Destination: ${s.destination}`,
        }).addTo(markersLayer);
      }

      const gps = entry.device?.last_gps;
      const lat = gps?.latitude ?? s.origin_lat;
      const lng = gps?.longitude ?? s.origin_lng;
      if (typeof lat === 'number' && typeof lng === 'number') {
        const vehicleMarker = L.marker([lat, lng], {
          icon: createVehicleMarkerIcon(s.shipment_code.slice(-2), visual, evaluation.status === 'CRITICAL'),
          title: `${s.shipment_code} — ${s.driver_name} (${visual.label})`,
          zIndexOffset: 500,
        });

        vehicleMarker.bindPopup(() =>
          buildVehiclePopupElement({
            entry,
            visual,
            gpsAgeStale,
            routeMeta: computed,
            onInspect: onSelectShipmentRef.current
              ? () => {
                  map.closePopup();
                  onSelectShipmentRef.current?.(s.id);
                }
              : undefined,
          })
        );
        vehicleMarker.addTo(markersLayer);
      }
    }
  }, [evaluatedEntries, routeMetaMap, resolvedTheme]);

  return (
    <div className="relative rounded-xl overflow-hidden border border-[var(--mt-border)] bg-[var(--mt-surface-alt)] shadow-[var(--mt-shadow)]">
      <div style={{ height }} className="w-full relative isolate">
        <div ref={mapContainerRef} className="w-full h-full" />

        {/* Basemap Switcher (Free OpenStreetMap & CARTO Themes) */}
        <div className="absolute top-3 right-3 z-[400] flex items-center gap-1 rounded-lg border border-[var(--mt-border)] bg-[var(--mt-surface-solid)]/90 backdrop-blur-md p-1 shadow-sm text-[11px]">
          <Layers className="h-3.5 w-3.5 text-[var(--mt-accent-text)] ml-1.5 mr-0.5" />
          <button
            type="button"
            onClick={() => setBasemapStyle('clean')}
            className={`px-2 py-1 rounded-md font-medium transition-colors cursor-pointer ${
              basemapStyle === 'clean'
                ? 'bg-[var(--mt-accent-soft)] text-[var(--mt-accent-text)]'
                : 'text-[var(--mt-text-muted)] hover:text-[var(--mt-text)]'
            }`}
          >
            Clean
          </button>
          <button
            type="button"
            onClick={() => setBasemapStyle('osm')}
            className={`px-2 py-1 rounded-md font-medium transition-colors cursor-pointer ${
              basemapStyle === 'osm'
                ? 'bg-[var(--mt-accent-soft)] text-[var(--mt-accent-text)]'
                : 'text-[var(--mt-text-muted)] hover:text-[var(--mt-text)]'
            }`}
          >
            OSM Streets
          </button>
        </div>
      </div>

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
          Medical Hubs ({NORTHEAST_STATES.length} East &amp; NE States)
        </span>
      </div>
      <div className="flex items-center gap-1.5 font-mono text-[var(--mt-text-muted)]">
        <Navigation className="h-3 w-3 text-emerald-500" />
        OpenStreetMap · Leaflet + OSRM (Free Open Stack)
      </div>
    </div>
  );
}
