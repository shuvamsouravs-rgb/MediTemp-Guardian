import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { MapPin, Navigation, Radio } from 'lucide-react';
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
  NortheastState,
  formatISTDateTime,
} from '@/shared/northeast';

export interface MapShipmentEntry {
  shipment: ShipmentRecord;
  device: DeviceRecord | undefined;
  medicine: MedicineProfile | undefined;
  status: SafetyStatus;
  gpsTrail: GpsTrailPoint[];
}

interface NortheastMapProps {
  entries: MapShipmentEntry[];
  selectedState?: NortheastState | 'ALL';
  focusedShipmentId?: string | null;
  height?: number;
  nowMs?: number;
  staleTimeoutSeconds?: number;
  onSelectShipment?: (shipmentId: string) => void;
  showHubs?: boolean;
}

interface CachedMarkerState {
  marker: L.Marker;
  lat: number;
  lng: number;
  iconKey: string;
  popupEl: HTMLDivElement;
  statusSpan: HTMLSpanElement;
  driverEl: HTMLDivElement;
  medEl: HTMLDivElement;
  tempEl: HTMLDivElement;
  limitsEl: HTMLDivElement;
  gpsEl: HTMLDivElement;
  updatedEl: HTMLDivElement;
  progEl: HTMLDivElement;
  inspectBtn: HTMLButtonElement | null;
}

function getMarkerColors(status: SafetyStatus, gpsStatus?: string): { fill: string; border: string; label: string } {
  if (gpsStatus === 'UNAVAILABLE' || gpsStatus === 'STALE' || status === 'SENSOR_ERROR') {
    return { fill: '#64748B', border: '#CBD5E1', label: 'DISCONNECTED / STALE' };
  }
  if (status === 'CRITICAL') {
    return { fill: '#EF4444', border: '#FCA5A5', label: 'CRITICAL' };
  }
  if (status === 'WARNING') {
    return { fill: '#F59E0B', border: '#FDE68A', label: 'WARNING' };
  }
  return { fill: '#10B981', border: '#6EE7B7', label: 'SAFE' };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildMarkerIcon(code: string, fill: string, border: string): L.DivIcon {
  const iconHtml = `
    <div style="
      width: 22px;
      height: 22px;
      border-radius: 9999px;
      background: ${fill};
      border: 2.5px solid ${border};
      box-shadow: 0 0 14px ${fill}99;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #060D1A;
      font-weight: 800;
      font-size: 10px;
      font-family: 'JetBrains Mono', monospace;
    ">
      ${escapeHtml(code.slice(-2))}
    </div>
  `;
  return L.divIcon({
    html: iconHtml,
    className: '',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const hubsLayerRef = useRef<L.LayerGroup | null>(null);
  const routesLayerRef = useRef<L.LayerGroup | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const cachedMarkersRef = useRef<Map<string, CachedMarkerState>>(new Map());
  const lastRoutesSignatureRef = useRef<string>('');
  const entriesRef = useRef<MapShipmentEntry[]>(entries);
  const onSelectShipmentRef = useRef(onSelectShipment);
  const [tilesOffline, setTilesOffline] = useState(false);

  entriesRef.current = entries;
  onSelectShipmentRef.current = onSelectShipment;

  // Initialize Leaflet map once + observe container resize (for modals/tabs)
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [25.2, 89.9],
      zoom: 6,
      minZoom: 5,
      maxZoom: 16,
      zoomControl: true,
    });

    const tileLayer = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      subdomains: 'abcd',
      maxZoom: 19,
    });

    tileLayer.on('tileerror', () => {
      setTilesOffline(true);
    });

    tileLayer.addTo(map);
    const hubsLayer = L.layerGroup().addTo(map);
    const routesLayer = L.layerGroup().addTo(map);
    const markersLayer = L.layerGroup().addTo(map);

    mapRef.current = map;
    hubsLayerRef.current = hubsLayer;
    routesLayerRef.current = routesLayer;
    markersLayerRef.current = markersLayer;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    resizeObserver.observe(el);

    const initTimer = setTimeout(() => {
      map.invalidateSize({ animate: false });
    }, 150);

    const cachedMarkers = cachedMarkersRef.current;

    return () => {
      clearTimeout(initTimer);
      resizeObserver.disconnect();
      cachedMarkers.clear();
      lastRoutesSignatureRef.current = '';
      map.remove();
      mapRef.current = null;
      hubsLayerRef.current = null;
      routesLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Re-center map ONLY when state filter or focused shipment explicitly changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (focusedShipmentId) {
      const target = entriesRef.current.find((e) => e.shipment.id === focusedShipmentId);
      const gps = target?.device?.last_gps;
      if (gps) {
        map.setView([gps.latitude, gps.longitude], 9, { animate: true });
        return;
      }
      if (target?.shipment.origin_lat && target?.shipment.origin_lng) {
        map.setView([target.shipment.origin_lat, target.shipment.origin_lng], 8, { animate: true });
        return;
      }
    }

    if (selectedState !== 'ALL') {
      const center = NORTHEAST_STATE_CENTERS[selectedState];
      if (center) {
        map.setView([center.lat, center.lng], 8, { animate: true });
      }
    } else {
      map.setView([25.2, 89.9], 6, { animate: true });
    }
  }, [selectedState, focusedShipmentId]);

  // Render Regional Hubs layer (only when state filter or showHubs changes)
  useEffect(() => {
    const hubsLayer = hubsLayerRef.current;
    if (!hubsLayer) return;
    hubsLayer.clearLayers();

    if (showHubs) {
      for (const hub of NORTHEAST_HUBS) {
        if (selectedState !== 'ALL' && hub.state !== selectedState) continue;
        const hubMarker = L.circleMarker([hub.lat, hub.lng], {
          radius: 4.5,
          color: '#38BDF8',
          weight: 1.5,
          fillColor: '#0B162B',
          fillOpacity: 0.9,
        });
        hubMarker.bindTooltip(`${hub.name} (${hub.state})`, { direction: 'top', opacity: 0.92 });
        hubMarker.addTo(hubsLayer);
      }
    }
  }, [selectedState, showHubs]);

  // Update routes & markers in-place without closing open popups
  useEffect(() => {
    const routesLayer = routesLayerRef.current;
    const markersLayer = markersLayerRef.current;
    if (!routesLayer || !markersLayer) return;

    const evaluatedEntries = entries.map((entry) => {
      const { shipment, device, medicine } = entry;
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
      return { entry, visual, gpsAgeStale };
    });

    // 1. Rebuild routes/trails only if route coordinates, trail points, or colors changed
    const routesSig = evaluatedEntries
      .map(({ entry, visual }) => {
        const s = entry.shipment;
        const lastPt = entry.gpsTrail[entry.gpsTrail.length - 1];
        return `${s.id}:${s.origin_lat},${s.origin_lng}->${s.destination_lat},${s.destination_lng}|${entry.gpsTrail.length}:${lastPt?.latitude ?? ''},${lastPt?.longitude ?? ''}|${visual.fill}`;
      })
      .join(';');

    if (routesSig !== lastRoutesSignatureRef.current) {
      lastRoutesSignatureRef.current = routesSig;
      routesLayer.clearLayers();

      for (const { entry, visual } of evaluatedEntries) {
        const { shipment, gpsTrail } = entry;
        if (
          typeof shipment.origin_lat === 'number' &&
          typeof shipment.origin_lng === 'number' &&
          typeof shipment.destination_lat === 'number' &&
          typeof shipment.destination_lng === 'number'
        ) {
          L.polyline(
            [
              [shipment.origin_lat, shipment.origin_lng],
              [shipment.destination_lat, shipment.destination_lng],
            ],
            {
              color: '#334155',
              weight: 2,
              dashArray: '6 6',
              opacity: 0.7,
            }
          ).addTo(routesLayer);

          L.circleMarker([shipment.origin_lat, shipment.origin_lng], {
            radius: 5,
            color: '#22D3EE',
            weight: 2,
            fillColor: '#060D1A',
            fillOpacity: 1,
          })
            .bindTooltip(`Origin: ${shipment.origin}`, { direction: 'top' })
            .addTo(routesLayer);

          L.circleMarker([shipment.destination_lat, shipment.destination_lng], {
            radius: 5,
            color: '#14B8A6',
            weight: 2,
            fillColor: '#060D1A',
            fillOpacity: 1,
          })
            .bindTooltip(`Destination: ${shipment.destination}`, { direction: 'top' })
            .addTo(routesLayer);
        }

        if (gpsTrail.length > 1) {
          const trailCoords: [number, number][] = gpsTrail.map((p) => [p.latitude, p.longitude]);
          L.polyline(trailCoords, {
            color: visual.fill,
            weight: 3.5,
            opacity: 0.85,
          }).addTo(routesLayer);
        }
      }
    }

    // 2. Sync persistent vehicle markers in-place (preserving open popups)
    const activeIds = new Set<string>();

    for (const { entry, visual, gpsAgeStale } of evaluatedEntries) {
      const { shipment, device, medicine } = entry;
      const gps = device?.last_gps;
      const lat = gps?.latitude ?? shipment.origin_lat;
      const lng = gps?.longitude ?? shipment.origin_lng;
      if (typeof lat !== 'number' || typeof lng !== 'number') continue;

      activeIds.add(shipment.id);

      const tempText =
        device?.sensor_connected && device.current_temperature !== null
          ? `${device.current_temperature.toFixed(1)} °C`
          : 'Sensor Error';
      const limitsText = medicine
        ? `${medicine.min_temperature.toFixed(1)}°C – ${medicine.max_temperature.toFixed(1)}°C`
        : '—';
      const gpsLabel = gps
        ? gpsAgeStale
          ? `STALE / LAST KNOWN (${gps.latitude.toFixed(4)}, ${gps.longitude.toFixed(4)})`
          : `${gps.is_simulated ? 'SIMULATED GPS' : 'LIVE GPS'} (${gps.latitude.toFixed(4)}, ${gps.longitude.toFixed(4)})`
        : 'GPS Unavailable';
      const updatedText = `Updated: ${formatISTDateTime(gps?.recorded_at ?? device?.last_seen)}`;
      const progressText = `Status: ${shipment.status} (${shipment.progress_percent ?? 0}%)`;
      const iconKey = `${shipment.shipment_code.slice(-2)}|${visual.fill}|${visual.border}`;

      let cached = cachedMarkersRef.current.get(shipment.id);
      if (!cached) {
        const popupEl = document.createElement('div');
        popupEl.className = 'text-xs space-y-1.5 min-w-[220px]';

        const headerRow = document.createElement('div');
        headerRow.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;';
        const codeSpan = document.createElement('span');
        codeSpan.style.cssText = 'font-family:JetBrains Mono,monospace;font-weight:700;color:#22D3EE;';
        codeSpan.textContent = shipment.shipment_code;
        const statusSpan = document.createElement('span');
        statusSpan.style.cssText = `font-weight:700;color:${visual.fill};`;
        statusSpan.textContent = visual.label;
        headerRow.append(codeSpan, statusSpan);

        const driverEl = document.createElement('div');
        driverEl.style.cssText = 'color:#E2E8F0;font-weight:600;';
        driverEl.textContent = `${shipment.driver_name} · ${shipment.vehicle_id}`;

        const medEl = document.createElement('div');
        medEl.style.cssText = 'color:#94A3B8;';
        medEl.textContent = medicine?.medicine_name ?? 'Medicine';

        const gridEl = document.createElement('div');
        gridEl.style.cssText =
          'border-top:1px solid #1E3356;padding-top:6px;margin-top:4px;display:grid;grid-template-columns:1fr 1fr;gap:4px;';

        const tempCol = document.createElement('div');
        const tempHdr = document.createElement('div');
        tempHdr.style.cssText = 'color:#64748B;font-size:10px;';
        tempHdr.textContent = 'Temp';
        const tempEl = document.createElement('div');
        tempEl.style.cssText = 'font-family:JetBrains Mono,monospace;font-weight:700;color:#FFF;';
        tempEl.textContent = tempText;
        tempCol.append(tempHdr, tempEl);

        const limCol = document.createElement('div');
        const limHdr = document.createElement('div');
        limHdr.style.cssText = 'color:#64748B;font-size:10px;';
        limHdr.textContent = 'Safe Range';
        const limitsEl = document.createElement('div');
        limitsEl.style.cssText = 'font-family:JetBrains Mono,monospace;color:#CBD5E1;';
        limitsEl.textContent = limitsText;
        limCol.append(limHdr, limitsEl);

        gridEl.append(tempCol, limCol);

        const metaEl = document.createElement('div');
        metaEl.style.cssText = 'color:#94A3B8;font-size:11px;';
        const gpsEl = document.createElement('div');
        gpsEl.textContent = gpsLabel;
        const updatedEl = document.createElement('div');
        updatedEl.textContent = updatedText;
        const progEl = document.createElement('div');
        progEl.textContent = progressText;
        metaEl.append(gpsEl, updatedEl, progEl);

        popupEl.append(headerRow, driverEl, medEl, gridEl, metaEl);

        let inspectBtn: HTMLButtonElement | null = null;
        if (onSelectShipmentRef.current) {
          inspectBtn = document.createElement('button');
          inspectBtn.type = 'button';
          inspectBtn.textContent = 'Inspect Shipment Details';
          inspectBtn.style.cssText =
            'margin-top:6px;width:100%;padding:6px 10px;border-radius:6px;background:#0891B2;color:#FFF;font-weight:600;cursor:pointer;border:none;font-size:11px;';
          const shpId = shipment.id;
          inspectBtn.onclick = () => onSelectShipmentRef.current?.(shpId);
          popupEl.appendChild(inspectBtn);
        }

        const marker = L.marker([lat, lng], {
          icon: buildMarkerIcon(shipment.shipment_code, visual.fill, visual.border),
        });
        marker.bindPopup(popupEl);
        marker.addTo(markersLayer);

        cached = {
          marker,
          lat,
          lng,
          iconKey,
          popupEl,
          statusSpan,
          driverEl,
          medEl,
          tempEl,
          limitsEl,
          gpsEl,
          updatedEl,
          progEl,
          inspectBtn,
        };
        cachedMarkersRef.current.set(shipment.id, cached);
      } else {
        if (cached.lat !== lat || cached.lng !== lng) {
          cached.marker.setLatLng([lat, lng]);
          cached.lat = lat;
          cached.lng = lng;
        }
        if (cached.iconKey !== iconKey) {
          cached.marker.setIcon(buildMarkerIcon(shipment.shipment_code, visual.fill, visual.border));
          cached.iconKey = iconKey;
        }
        cached.statusSpan.style.color = visual.fill;
        cached.statusSpan.textContent = visual.label;
        cached.driverEl.textContent = `${shipment.driver_name} · ${shipment.vehicle_id}`;
        cached.medEl.textContent = medicine?.medicine_name ?? 'Medicine';
        cached.tempEl.textContent = tempText;
        cached.limitsEl.textContent = limitsText;
        cached.gpsEl.textContent = gpsLabel;
        cached.updatedEl.textContent = updatedText;
        cached.progEl.textContent = progressText;
      }
    }

    for (const [id, cached] of cachedMarkersRef.current.entries()) {
      if (!activeIds.has(id)) {
        markersLayer.removeLayer(cached.marker);
        cachedMarkersRef.current.delete(id);
      }
    }
  }, [entries, nowMs, staleTimeoutSeconds]);

  return (
    <div className="relative rounded-xl overflow-hidden border border-[#1E3356] bg-[#071021]">
      <div ref={containerRef} style={{ height }} className="w-full z-0" />

      {/* Map Legend & State Coverage Overlay */}
      <div className="bg-[#081224]/95 border-t border-[#1E3356] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-300">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            Safe
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            Warning
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
            Critical Excursion
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-500" />
            Disconnected / Stale GPS
          </span>
          <span className="inline-flex items-center gap-1.5 text-cyan-300">
            <MapPin className="h-3 w-3" />
            Regional Medical Hubs ({NORTHEAST_STATES.length} East & NE States)
          </span>
        </div>

        <div className="flex items-center gap-2 font-mono text-slate-400">
          {tilesOffline ? (
            <span className="text-amber-300 flex items-center gap-1">
              <Radio className="h-3 w-3" /> Vector Overlay Mode (Tiles Offline)
            </span>
          ) : (
            <span className="flex items-center gap-1">
              <Navigation className="h-3 w-3 text-teal-400" /> OpenStreetMap · East & NE India
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
