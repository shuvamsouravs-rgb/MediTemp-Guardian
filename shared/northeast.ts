export const NORTHEAST_STATES = [
  'Assam',
  'Arunachal Pradesh',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Tripura',
  'Sikkim',
  'West Bengal',
  'Bihar',
  'Jharkhand',
  'Odisha',
] as const;

export type NortheastState = (typeof NORTHEAST_STATES)[number];

export type TerrainType = 'Valley / Highway' | 'Mountainous' | 'Remote Hill Route';

export interface NortheastHub {
  id: string;
  name: string;
  city: string;
  district: string;
  state: NortheastState;
  lat: number;
  lng: number;
  facilityType: 'Cold Hub' | 'Hospital' | 'District Store' | 'Railhead Depot';
}

export const NORTHEAST_HUBS: NortheastHub[] = [
  {
    id: 'hub-ghy',
    name: 'Guwahati Central Cold Hub',
    city: 'Guwahati',
    district: 'Kamrup Metropolitan',
    state: 'Assam',
    lat: 26.1445,
    lng: 91.7362,
    facilityType: 'Cold Hub',
  },
  {
    id: 'hub-shl',
    name: 'Shillong NEIGRIHMS Cold Store',
    city: 'Shillong',
    district: 'East Khasi Hills',
    state: 'Meghalaya',
    lat: 25.5788,
    lng: 91.8933,
    facilityType: 'Hospital',
  },
  {
    id: 'hub-itn',
    name: 'Itanagar State Vaccine Depot',
    city: 'Itanagar',
    district: 'Papum Pare',
    state: 'Arunachal Pradesh',
    lat: 27.0844,
    lng: 93.6053,
    facilityType: 'District Store',
  },
  {
    id: 'hub-imp',
    name: 'Imphal RIMS Medical Hub',
    city: 'Imphal',
    district: 'Imphal West',
    state: 'Manipur',
    lat: 24.817,
    lng: 93.9368,
    facilityType: 'Hospital',
  },
  {
    id: 'hub-aiz',
    name: 'Aizawl Civil Hospital Store',
    city: 'Aizawl',
    district: 'Aizawl',
    state: 'Mizoram',
    lat: 23.7271,
    lng: 92.7176,
    facilityType: 'Hospital',
  },
  {
    id: 'hub-koh',
    name: 'Kohima Naga Hospital Depot',
    city: 'Kohima',
    district: 'Kohima',
    state: 'Nagaland',
    lat: 25.6751,
    lng: 94.1086,
    facilityType: 'Hospital',
  },
  {
    id: 'hub-dmp',
    name: 'Dimapur Railhead Pharma Depot',
    city: 'Dimapur',
    district: 'Dimapur',
    state: 'Nagaland',
    lat: 25.9091,
    lng: 93.7266,
    facilityType: 'Railhead Depot',
  },
  {
    id: 'hub-agt',
    name: 'Agartala GBP Hospital Cold Chain',
    city: 'Agartala',
    district: 'West Tripura',
    state: 'Tripura',
    lat: 23.8315,
    lng: 91.2868,
    facilityType: 'Hospital',
  },
  {
    id: 'hub-gtk',
    name: 'Gangtok STNM Hospital Store',
    city: 'Gangtok',
    district: 'Gangtok',
    state: 'Sikkim',
    lat: 27.3314,
    lng: 88.6138,
    facilityType: 'Hospital',
  },
  {
    id: 'hub-slc',
    name: 'Silchar Medical College Cold Hub',
    city: 'Silchar',
    district: 'Cachar',
    state: 'Assam',
    lat: 24.8333,
    lng: 92.7789,
    facilityType: 'Cold Hub',
  },
  {
    id: 'hub-dbr',
    name: 'Dibrugarh AMCH Regional Store',
    city: 'Dibrugarh',
    district: 'Dibrugarh',
    state: 'Assam',
    lat: 27.4728,
    lng: 94.912,
    facilityType: 'Cold Hub',
  },
  {
    id: 'hub-tzp',
    name: 'Tezpur Medical Regional Depot',
    city: 'Tezpur',
    district: 'Sonitpur',
    state: 'Assam',
    lat: 26.6528,
    lng: 92.7926,
    facilityType: 'District Store',
  },
  {
    id: 'hub-twg',
    name: 'Tawang High-Altitude PHC',
    city: 'Tawang',
    district: 'Tawang',
    state: 'Arunachal Pradesh',
    lat: 27.586,
    lng: 91.8594,
    facilityType: 'District Store',
  },
  {
    id: 'hub-kol',
    name: 'Kolkata Eastern Pharma Hub',
    city: 'Kolkata',
    district: 'Kolkata',
    state: 'West Bengal',
    lat: 22.5726,
    lng: 88.3639,
    facilityType: 'Cold Hub',
  },
  {
    id: 'hub-slg',
    name: 'Siliguri North Bengal Corridor Hub',
    city: 'Siliguri',
    district: 'Darjeeling',
    state: 'West Bengal',
    lat: 26.7271,
    lng: 88.3953,
    facilityType: 'Railhead Depot',
  },
  {
    id: 'hub-pat',
    name: 'Patna Bihar Regional Cold Depot',
    city: 'Patna',
    district: 'Patna',
    state: 'Bihar',
    lat: 25.5941,
    lng: 85.1376,
    facilityType: 'Cold Hub',
  },
  {
    id: 'hub-rnc',
    name: 'Ranchi Jharkhand Medical Store',
    city: 'Ranchi',
    district: 'Ranchi',
    state: 'Jharkhand',
    lat: 23.3441,
    lng: 85.3096,
    facilityType: 'District Store',
  },
  {
    id: 'hub-bbi',
    name: 'Bhubaneswar AIIMS Odisha Hub',
    city: 'Bhubaneswar',
    district: 'Khordha',
    state: 'Odisha',
    lat: 20.2961,
    lng: 85.8245,
    facilityType: 'Hospital',
  },
];

export const NORTHEAST_STATE_CENTERS: Record<NortheastState, { lat: number; lng: number }> = {
  Assam: { lat: 26.2006, lng: 92.9376 },
  'Arunachal Pradesh': { lat: 27.1004, lng: 93.6167 },
  Manipur: { lat: 24.6637, lng: 93.9063 },
  Meghalaya: { lat: 25.467, lng: 91.3662 },
  Mizoram: { lat: 23.1645, lng: 92.9376 },
  Nagaland: { lat: 26.1584, lng: 94.5624 },
  Tripura: { lat: 23.9408, lng: 91.9882 },
  Sikkim: { lat: 27.533, lng: 88.5122 },
  'West Bengal': { lat: 24.6, lng: 88.15 },
  Bihar: { lat: 25.6, lng: 85.4 },
  Jharkhand: { lat: 23.61, lng: 85.28 },
  Odisha: { lat: 20.95, lng: 85.1 },
};

/**
 * Format timestamp in India Standard Time (Asia/Kolkata) using DD/MM/YYYY
 */
export function formatISTDateTime(iso: string | number | null | undefined): string {
  if (!iso) return '—';
  const d = typeof iso === 'number' ? new Date(iso) : new Date(iso);
  if (!Number.isFinite(d.getTime())) return '—';
  const datePart = d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timePart = d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  return `${datePart}, ${timePart} IST`;
}

export function formatISTDate(iso: string | number | null | undefined): string {
  if (!iso) return '—';
  const d = typeof iso === 'number' ? new Date(iso) : new Date(iso);
  if (!Number.isFinite(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatISTTime(iso: string | number | null | undefined): string {
  if (!iso) return '—';
  const d = typeof iso === 'number' ? new Date(iso) : new Date(iso);
  if (!Number.isFinite(d.getTime())) return '—';
  const timePart = d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  return `${timePart} IST`;
}

/**
 * Compute Haversine distance in kilometers between two lat/lng pairs.
 */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Find nearest hub for regional location matching
 */
export function findHubByName(query: string): NortheastHub | undefined {
  const q = query.toLowerCase();
  return NORTHEAST_HUBS.find(
    (h) =>
      q.includes(h.city.toLowerCase()) ||
      q.includes(h.name.toLowerCase()) ||
      q.includes(h.state.toLowerCase())
  );
}
