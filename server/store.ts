import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  AlertRecord,
  DeviceRecord,
  DigitalEvidencePassport,
  DriverIssueReport,
  EvidenceDocumentRecord,
  ExcursionRecord,
  GpsPosition,
  GpsTrailPoint,
  MedicineProfile,
  OrganizationRecord,
  PassportAiSummary,
  PassportAnomalyItem,
  PassportAuditEventType,
  PassportAuditRecord,
  PassportDocumentType,
  PassportEvidenceSnapshot,
  PassportJourneyEvent,
  PassportSummaryItem,
  PassportTemperatureGap,
  PassportVerificationStatus,
  PublicSafePassportView,
  SafetyStatus,
  ShipmentRecord,
  ShipmentTimelineEvent,
  SystemSettings,
  TemperatureReading,
  ThemePreference,
  UserRole,
  evaluateTemperatureSafety,
  isAuthorityRole,
  isTimestampStale,
} from '../shared/safety.js';
import { EASTERN_INDIA_STATES, NORTHEAST_HUBS, findHubByName, haversineKm } from '../shared/northeast.js';
import { AuthSession, hashPassword, verifyPassword } from './auth.js';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  organization_id: string;
  phone: string;
  assigned_state?: string;
  password_hash?: string | null;
  must_change_password?: boolean;
  theme_preference?: ThemePreference;
  created_at: string;
}

export interface SetupTokenRecord {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: string;
  used_at: string | null;
  created_by: string;
  created_at: string;
}

export interface PersistedDatabase {
  organizations: OrganizationRecord[];
  users: UserProfile[];
  medicines: MedicineProfile[];
  devices: (DeviceRecord & { device_token_hash: string | null })[];
  shipments: ShipmentRecord[];
  readings: TemperatureReading[];
  gps_trails: GpsTrailPoint[];
  alerts: AlertRecord[];
  excursions: ExcursionRecord[];
  driver_issues: DriverIssueReport[];
  timeline: ShipmentTimelineEvent[];
  settings: SystemSettings;
  active_shipment_id: string;
  pending_commands: Record<string, string[]>;
  setup_tokens?: SetupTokenRecord[];
  passports?: DigitalEvidencePassport[];
  passport_documents?: EvidenceDocumentRecord[];
  passport_audit_logs?: PassportAuditRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const PASSPORT_DOCS_DIR = path.resolve(DATA_DIR, 'passport-docs');
const DB_FILE = path.join(DATA_DIR, 'meditemp-db.json');

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function safeCompareHex(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

export function safeCompareSecret(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function createInitialSeed(): PersistedDatabase {
  const now = Date.now();
  const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString();

  const orgId = 'org-ne-pharma-01';
  const insulinId = 'med-insulin-demo';
  const vaccineId = 'med-vaccine-demo';
  const biologicId = 'med-biologic-demo';
  const cryoId = 'med-cryo-demo';
  const hepBId = 'med-hepb';

  const device1Id = 'MTG-ESP32-001';
  const device2Id = 'MTG-ESP32-002';
  const device3Id = 'MTG-ESP32-003';
  const device4Id = 'MTG-ESP32-004';
  const device5Id = 'MTG-ESP32-005';
  const device6Id = 'MTG-ESP32-006';

  const driver1Id = 'usr-driver-01';
  const driver2Id = 'usr-driver-02';
  const driver3Id = 'usr-driver-03';
  const driverAtmanId = 'usr-driver-atman';
  const driverSoumyaId = 'usr-driver-soumya';
  const demoDriverId = 'usr-demo-driver';
  const authorityId = 'usr-authority-01';
  const authorityAnkitaId = 'usr-auth-ankita';
  const authorityArpitaId = 'usr-auth-arpita';
  const authorityRohitId = 'usr-auth-rohit';
  const adminId = 'usr-admin-01';
  const adminShuvamId = 'usr-admin-shuvam';
  const demoAdminId = 'usr-demo-admin';

  const activeShipmentId = 'shp-408';
  const shipment2Id = 'shp-410';
  const shipment3Id = 'shp-411';
  const shipmentOdishaId = 'shp-415';
  const shipmentDemoDriverId = 'shp-416';
  const scheduledShipmentId = 'shp-409';
  const completedShipmentId = 'shp-401';

  const envToken = process.env.ESP32_DEFAULT_DEVICE_TOKEN?.trim();
  const initialTokenHash = envToken ? hashToken(envToken) : null;

  const envAdminPass = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
  const adminHash = envAdminPass
    ? hashPassword(envAdminPass)
    : '512786f3332223a9a269e0383e7fcae7:5ec025c4caf7d3f7bbce88c4fb128f20334d173c93ab395710d632a47cd0d3a25aa3f333a22d516d715dc5383c755444b9a2cdbfffe04b597cfbfc7ae0463d57';

  const envDemoAdminPass = process.env.DEMO_ADMIN_PASSWORD?.trim();
  const demoAdminHash = envDemoAdminPass
    ? hashPassword(envDemoAdminPass)
    : 'a53198998f002c622867ded96c6c6076:1404a8399e9cd211e76b50dd8c67afc7c80ebef677398971d98a3f3ae707ecb97d947c3865daa4c69050b95c42355f21cbbb4d77185f21a40d1de45389e10d3a';

  const envDemoDriverPass = process.env.DEMO_DRIVER_PASSWORD?.trim();
  const demoDriverHash = envDemoDriverPass
    ? hashPassword(envDemoDriverPass)
    : '29ec9d41ca69399efd05adfef4af8746:4e14482d399c86dc4d014b7c214cfc3a11b7d1ee832e4f5fdedced5af2f58226986508c3f6c50df30d1d354f4f8b65340a4f5ebdc7c05cadca0af18ab99b5d74';

  const envDriverPass = process.env.INITIAL_DRIVER_PASSWORD?.trim();
  const envAuth1Pass = process.env.INITIAL_AUTHORITY1_PASSWORD?.trim();
  const envAuth2Pass = process.env.INITIAL_AUTHORITY2_PASSWORD?.trim();

  // 40 historical readings for active shipment SHP-2026-408 (Kolkata -> Durgapur)
  const activeReadings: TemperatureReading[] = [];
  for (let i = 39; i >= 0; i--) {
    const offset = -i * 180_000;
    const wave = Math.sin(i * 0.45) * 0.35 + Math.cos(i * 0.2) * 0.15;
    const temp = Number((4.8 + wave).toFixed(1));
    activeReadings.push({
      id: `rd-init-${i}`,
      device_id: device1Id,
      shipment_id: activeShipmentId,
      medicine_id: insulinId,
      temperature: temp,
      status: 'SAFE',
      sensor_connected: true,
      is_simulated: true,
      recorded_at: iso(offset),
    });
  }

  // Readings for SHP-2026-410 (Patna -> Gaya, warning range approaching upper threshold)
  const shp410Readings: TemperatureReading[] = [
    { id: 'rd-410-1', device_id: device3Id, shipment_id: shipment2Id, medicine_id: vaccineId, temperature: 5.2, status: 'SAFE', sensor_connected: true, is_simulated: true, recorded_at: iso(-1_800_000) },
    { id: 'rd-410-2', device_id: device3Id, shipment_id: shipment2Id, medicine_id: vaccineId, temperature: 6.4, status: 'SAFE', sensor_connected: true, is_simulated: true, recorded_at: iso(-900_000) },
    { id: 'rd-410-3', device_id: device3Id, shipment_id: shipment2Id, medicine_id: vaccineId, temperature: 7.5, status: 'WARNING', sensor_connected: true, is_simulated: true, recorded_at: iso(-120_000) },
  ];

  // Readings for SHP-2026-411 (Ranchi -> Jamshedpur)
  const shp411Readings: TemperatureReading[] = [
    { id: 'rd-411-1', device_id: device4Id, shipment_id: shipment3Id, medicine_id: biologicId, temperature: 3.9, status: 'SAFE', sensor_connected: true, is_simulated: true, recorded_at: iso(-2_400_000) },
    { id: 'rd-411-2', device_id: device4Id, shipment_id: shipment3Id, medicine_id: biologicId, temperature: 4.1, status: 'SAFE', sensor_connected: true, is_simulated: true, recorded_at: iso(-600_000) },
  ];

  // Readings for SHP-2026-415 (Bhubaneswar -> Cuttack, Odisha)
  const shp415Readings: TemperatureReading[] = [
    { id: 'rd-415-1', device_id: device5Id, shipment_id: shipmentOdishaId, medicine_id: hepBId, temperature: 4.4, status: 'SAFE', sensor_connected: true, is_simulated: true, recorded_at: iso(-1_500_000) },
    { id: 'rd-415-2', device_id: device5Id, shipment_id: shipmentOdishaId, medicine_id: hepBId, temperature: 4.6, status: 'SAFE', sensor_connected: true, is_simulated: true, recorded_at: iso(-300_000) },
  ];

  // Readings for SHP-2026-416 (Kolkata -> Kharagpur, Demo Driver Portal)
  const shp416Readings: TemperatureReading[] = [
    { id: 'rd-416-1', device_id: device6Id, shipment_id: shipmentDemoDriverId, medicine_id: insulinId, temperature: 4.3, status: 'SAFE', sensor_connected: true, is_simulated: true, recorded_at: iso(-1_200_000) },
    { id: 'rd-416-2', device_id: device6Id, shipment_id: shipmentDemoDriverId, medicine_id: insulinId, temperature: 4.5, status: 'SAFE', sensor_connected: true, is_simulated: true, recorded_at: iso(-180_000) },
  ];

  // Historical readings for completed shipment SHP-2026-401 (Bhubaneswar -> Sambalpur)
  const completedReadings: TemperatureReading[] = [
    { id: 'rd-401-1', device_id: device2Id, shipment_id: completedShipmentId, medicine_id: biologicId, temperature: 3.8, status: 'SAFE', sensor_connected: true, is_simulated: false, recorded_at: iso(-86_400_000) },
    { id: 'rd-401-2', device_id: device2Id, shipment_id: completedShipmentId, medicine_id: biologicId, temperature: 4.5, status: 'SAFE', sensor_connected: true, is_simulated: false, recorded_at: iso(-84_600_000) },
    { id: 'rd-401-3', device_id: device2Id, shipment_id: completedShipmentId, medicine_id: biologicId, temperature: 5.7, status: 'WARNING', sensor_connected: true, is_simulated: false, recorded_at: iso(-82_800_000) },
    { id: 'rd-401-4', device_id: device2Id, shipment_id: completedShipmentId, medicine_id: biologicId, temperature: 6.9, status: 'CRITICAL', sensor_connected: true, is_simulated: false, recorded_at: iso(-82_200_000) },
    { id: 'rd-401-5', device_id: device2Id, shipment_id: completedShipmentId, medicine_id: biologicId, temperature: 6.4, status: 'CRITICAL', sensor_connected: true, is_simulated: false, recorded_at: iso(-81_900_000) },
    { id: 'rd-401-6', device_id: device2Id, shipment_id: completedShipmentId, medicine_id: biologicId, temperature: 4.9, status: 'SAFE', sensor_connected: true, is_simulated: false, recorded_at: iso(-80_400_000) },
    { id: 'rd-401-7', device_id: device2Id, shipment_id: completedShipmentId, medicine_id: biologicId, temperature: 4.2, status: 'SAFE', sensor_connected: true, is_simulated: false, recorded_at: iso(-78_000_000) },
  ];

  // GPS Trails for active Eastern India routes (Odisha, West Bengal, Bihar, Jharkhand)
  const gpsTrails: GpsTrailPoint[] = [
    // SHP-408: Kolkata -> Durgapur (NH-19 West Bengal Corridor)
    { id: 'gps-408-1', shipment_id: activeShipmentId, device_id: device1Id, latitude: 22.5726, longitude: 88.3639, accuracy_m: 6, speed_kmh: 42, heading: 315, gps_fix: true, is_simulated: true, recorded_at: iso(-5_400_000) },
    { id: 'gps-408-2', shipment_id: activeShipmentId, device_id: device1Id, latitude: 22.921, longitude: 88.015, accuracy_m: 8, speed_kmh: 46, heading: 318, gps_fix: true, is_simulated: true, recorded_at: iso(-3_600_000) },
    { id: 'gps-408-3', shipment_id: activeShipmentId, device_id: device1Id, latitude: 23.2324, longitude: 87.8615, accuracy_m: 9, speed_kmh: 44, heading: 310, gps_fix: true, is_simulated: true, recorded_at: iso(-1_800_000) },
    { id: 'gps-408-4', shipment_id: activeShipmentId, device_id: device1Id, latitude: 23.385, longitude: 87.542, accuracy_m: 7, speed_kmh: 40, heading: 305, gps_fix: true, is_simulated: true, recorded_at: iso(-60_000) },
    // SHP-410: Patna -> Gaya (NH-22 Bihar Corridor)
    { id: 'gps-410-1', shipment_id: shipment2Id, device_id: device3Id, latitude: 25.5941, longitude: 85.1376, accuracy_m: 8, speed_kmh: 36, heading: 190, gps_fix: true, is_simulated: true, recorded_at: iso(-3_600_000) },
    { id: 'gps-410-2', shipment_id: shipment2Id, device_id: device3Id, latitude: 25.213, longitude: 85.012, accuracy_m: 11, speed_kmh: 30, heading: 186, gps_fix: true, is_simulated: true, recorded_at: iso(-120_000) },
    // SHP-411: Ranchi -> Jamshedpur (NH-43 / NH-18 Jharkhand Corridor)
    { id: 'gps-411-1', shipment_id: shipment3Id, device_id: device4Id, latitude: 23.3441, longitude: 85.3096, accuracy_m: 7, speed_kmh: 40, heading: 122, gps_fix: true, is_simulated: true, recorded_at: iso(-4_200_000) },
    { id: 'gps-411-2', shipment_id: shipment3Id, device_id: device4Id, latitude: 23.081, longitude: 85.792, accuracy_m: 10, speed_kmh: 34, heading: 124, gps_fix: true, is_simulated: true, recorded_at: iso(-600_000) },
    // SHP-415: Bhubaneswar -> Cuttack (NH-16 Odisha Corridor)
    { id: 'gps-415-1', shipment_id: shipmentOdishaId, device_id: device5Id, latitude: 20.2961, longitude: 85.8245, accuracy_m: 6, speed_kmh: 44, heading: 22, gps_fix: true, is_simulated: true, recorded_at: iso(-1_800_000) },
    { id: 'gps-415-2', shipment_id: shipmentOdishaId, device_id: device5Id, latitude: 20.382, longitude: 85.854, accuracy_m: 7, speed_kmh: 41, heading: 18, gps_fix: true, is_simulated: true, recorded_at: iso(-120_000) },
    // SHP-416: Kolkata -> Kharagpur (NH-16 Demo Driver Corridor)
    { id: 'gps-416-1', shipment_id: shipmentDemoDriverId, device_id: device6Id, latitude: 22.5726, longitude: 88.3639, accuracy_m: 6, speed_kmh: 44, heading: 245, gps_fix: true, is_simulated: true, recorded_at: iso(-1_800_000) },
    { id: 'gps-416-2', shipment_id: shipmentDemoDriverId, device_id: device6Id, latitude: 22.435, longitude: 87.845, accuracy_m: 8, speed_kmh: 42, heading: 248, gps_fix: true, is_simulated: true, recorded_at: iso(-120_000) },
  ];

  return {
    organizations: [
      {
        id: orgId,
        name: 'Eastern India Pharma Cold-Chain Logistics',
        code: 'EIPCL-04',
        primary_state: 'Odisha',
        emergency_hotline: '+91 674 223 4500',
        contact_email: 'control@eastpharma.in',
      },
    ],
    users: [
      {
        id: driver1Id,
        name: 'Bikash Das',
        email: 'b.das@nepharma.in',
        role: 'driver',
        organization_id: orgId,
        phone: '+91 98300 21455',
        assigned_state: 'West Bengal',
        password_hash: '7de917867520d5eb1bf4e3f7205c1075:25ce102ce3728fc9ee348f5d99a7364f463df466a8f0cdcf91e01b65a45b404ca1c6f44425101df26cb347cf081a8ae6e6b89d5082c976f3716cc449c2dc0c1b',
        must_change_password: false,
        theme_preference: 'dark',
        created_at: iso(-604_800_000),
      },
      {
        id: driver2Id,
        name: 'Theja Ngullie',
        email: 't.ngullie@nepharma.in',
        role: 'driver',
        organization_id: orgId,
        phone: '+91 94310 55812',
        assigned_state: 'Bihar',
        password_hash: 'c3517ea7b398fb82b9ff44aa43e766a8:76b82f11a54d650c0f6b7357ddbe68c0d9dc02d9151d8f621ea9bc2d2780b1e08acd4396d1ef3d6f21a27404c5880e6286969ba4de3cf281d2f9eddab60eb9c1',
        must_change_password: false,
        theme_preference: 'dark',
        created_at: iso(-604_800_000),
      },
      {
        id: driver3Id,
        name: 'Lalrinmawia Sailo',
        email: 'l.sailo@nepharma.in',
        role: 'driver',
        organization_id: orgId,
        phone: '+91 98350 77319',
        assigned_state: 'Jharkhand',
        password_hash: '9405cb7076d0f0a11f35e62620712728:924184300302d3bdd2f2e037d2423c315e7cd152a3478118e4f10ca778f65b48c719896f330b6edc991c295292d650f3c36bb6c3144d36a310253f7ed3275324',
        must_change_password: false,
        theme_preference: 'dark',
        created_at: iso(-604_800_000),
      },
      {
        id: driverAtmanId,
        name: 'Atman Acharya',
        email: 'atmanacharya170@gmail.com',
        role: 'driver',
        organization_id: orgId,
        phone: '+91 99380 64555',
        assigned_state: 'Odisha',
        password_hash: envDriverPass
          ? hashPassword(envDriverPass)
          : 'bf8c27081acd65bb1c6241c3c2933d6f:f3b9c5546ab829b94a448c971df56d58029130bc5aa35448659d2ab88fb92aaa70a9916034d228fd12bf8c686c81da89585c3f89f18be5b0be5c5ebfee6016d5',
        must_change_password: false,
        theme_preference: 'system',
        created_at: iso(-432_000_000),
      },
      {
        id: driverSoumyaId,
        name: 'Soumya Mohanty',
        email: 'soumya.ranchi@nepharma.in',
        role: 'driver',
        organization_id: orgId,
        phone: '+91 98350 66412',
        assigned_state: 'Jharkhand',
        password_hash: '3568d4d447ade9d53583791cdc3f8f77:2c674b31d582235fee2712f8dd86a4aa5bac193f2b51af4008117af47b62d2c483c7f7814f173f01b1b7a164f602c6bc014bc7e7b06ca270e18d3502d5fed39a',
        must_change_password: false,
        theme_preference: 'system',
        created_at: iso(-350_000_000),
      },
      {
        id: authorityId,
        name: 'Dr. Ananya Sharma',
        email: 'authority@nepharma.in',
        role: 'authority',
        organization_id: orgId,
        phone: '+91 98300 11200',
        assigned_state: 'West Bengal',
        password_hash: 'c8c563ba1bdf0296c90aa20e1bd31374:151851ac871c4b58d6d0b5d9211d8645e455eaded906ba7042d584213ff403f322233ed763aca1cb25f0a7ab222a55a2386ced3d729a60ce6de579508282c573b',
        must_change_password: false,
        theme_preference: 'dark',
        created_at: iso(-1_209_600_000),
      },
      {
        id: authorityAnkitaId,
        name: 'Ankita',
        email: 'ankitaanki998@gmail.com',
        role: 'authority',
        organization_id: orgId,
        phone: '+91 89450 95934',
        assigned_state: 'Odisha',
        password_hash: envAuth1Pass
          ? hashPassword(envAuth1Pass)
          : '8a3a35ce5e8036db4c059e0f6f90de92:74e1b248e5d6b411edafeddb8c327f5957b4aba79b0ef7125da804fec930a01eec35f061ccb8ce701f7510b5a7fd1f46a1f7466845f57c036ac7f0216193c502',
        must_change_password: false,
        theme_preference: 'system',
        created_at: iso(-432_000_000),
      },
      {
        id: authorityArpitaId,
        name: 'Arpita Sahu',
        email: 'arpita.sahu067@gmail.com',
        role: 'authority',
        organization_id: orgId,
        phone: '+91 95562 66485',
        assigned_state: 'West Bengal',
        password_hash: envAuth2Pass
          ? hashPassword(envAuth2Pass)
          : 'b1f11a2e3fa06d98f15bb7859a7f4a59:1a2e03dcd74b06aa686802a1bdefe37b06c36ccd36af4f0da52813f2820625a929f3db23732b895030cf3ddf8ea4370e6c675734f1f8ec30e524847929517339',
        must_change_password: false,
        theme_preference: 'system',
        created_at: iso(-432_000_000),
      },
      {
        id: authorityRohitId,
        name: 'Rohit Verma',
        email: 'rohit.patna@nepharma.in',
        role: 'authority',
        organization_id: orgId,
        phone: '+91 94310 88210',
        assigned_state: 'Bihar',
        password_hash: 'fc50a380d2724e14b8a200eb57d79043:0a9c98c2effb3b488fcef4297411ed3a40da8898fe728154b15625b04480ace7f16023e30ff0f0cb15d0ee79f55cc85e7543b62fca8f31dbfef812ab1e8f4017',
        must_change_password: false,
        theme_preference: 'system',
        created_at: iso(-350_000_000),
      },
      {
        id: adminShuvamId,
        name: 'Shuvam Sourav',
        email: 'shuvamsouravs@gmail.com',
        role: 'admin',
        organization_id: orgId,
        phone: '+91 98610 11223',
        assigned_state: 'Odisha',
        password_hash: '1b71def07327a73335c50e37a0908648:424d26f5ff55bd63e086787e25e8687b7c4cc1e80541d4a27a2845ea44bb715fcd27571b29f40617d3a82626828f24d8819759709a56fa0c70ca6d9044f3e620',
        must_change_password: false,
        theme_preference: 'system',
        created_at: iso(-432_000_000),
      },
      {
        id: adminId,
        name: 'Rajiv Baruah',
        email: 'admin@nepharma.in',
        role: 'admin',
        organization_id: orgId,
        phone: '+91 99370 99001',
        assigned_state: 'Odisha',
        password_hash: adminHash,
        must_change_password: false,
        theme_preference: 'dark',
        created_at: iso(-1_209_600_000),
      },
      {
        id: demoAdminId,
        name: 'Demo Admin Operator',
        email: 'admin@meditempguardian.demo',
        role: 'admin',
        organization_id: orgId,
        phone: '+91 98300 90001',
        assigned_state: 'Odisha',
        password_hash: demoAdminHash,
        must_change_password: false,
        theme_preference: 'system',
        created_at: iso(-300_000_000),
      },
      {
        id: demoDriverId,
        name: 'Demo Fleet Driver',
        email: 'driver@meditempguardian.demo',
        role: 'driver',
        organization_id: orgId,
        phone: '+91 98300 90002',
        assigned_state: 'West Bengal',
        password_hash: demoDriverHash,
        must_change_password: false,
        theme_preference: 'system',
        created_at: iso(-300_000_000),
      },
    ],
    medicines: [
      {
        id: hepBId,
        medicine_name: 'Hepatitis B vaccine',
        category: 'Immunization / Recombinant Vaccine',
        recommended_range: '+2.0°C to +8.0°C',
        min_temperature: 2.0,
        max_temperature: 8.0,
        warning_margin: 0.5,
        freeze_sensitivity: true,
        heat_sensitivity: true,
        light_sensitivity: false,
        storage_notes: 'Store strictly between +2.0°C and +8.0°C on middle shelves of ILR/cold box. Never freeze.',
        transportation_instructions: 'Use conditioned ice packs (sweated to 0°C) with insulating barrier so vials never touch ice surfaces.',
        precautions: 'Highly freeze-sensitive adsorbed vaccine; irreversible potency loss occurs below 0°C. Perform Shake Test if freezing is suspected.',
        excursion_allowance_notes: 'Do not freeze under any circumstances. Verify VVM (Vaccine Vial Monitor) stage and QA release before administration after heat excursion.',
        reference_info: 'WHO / MoHFW Cold-Chain Reference Guidelines — verify batch-specific product insert before dispatch.',
        needs_verification_warning: true,
        is_demo_profile: false,
        created_at: iso(-1_000_000_000),
      },
      {
        id: 'med-opv',
        medicine_name: 'OPV (Oral Polio Vaccine)',
        category: 'Immunization / Live Attenuated Oral',
        recommended_range: '+2.0°C to +8.0°C (Transit/Clinic) | -25.0°C to -15.0°C (Bulk)',
        min_temperature: 2.0,
        max_temperature: 8.0,
        warning_margin: 0.5,
        freeze_sensitivity: false,
        heat_sensitivity: true,
        light_sensitivity: true,
        storage_notes: 'Maintain +2.0°C to +8.0°C in active cold-chain transport and clinic ILRs. Protect dropper vials from direct light.',
        transportation_instructions: 'Keep pre-chilled insulated carrier sealed during road stops; check VVM color square continuously in high ambient East India heat.',
        precautions: 'Most heat-sensitive EPI vaccine. Unlike freeze-sensitive vaccines, OPV withstands freezing in central bulk stores without adjuvant damage.',
        excursion_allowance_notes: 'Discard immediately if VVM reaches discard point (inner square matches or is darker than outer circle) or post-opening beyond session policy.',
        bulk_storage_notes: 'Central / Regional Bulk Deep-Freeze Storage: -25.0°C to -15.0°C. Once thawed to +2.0°C to +8.0°C for distribution, do not repeatedly freeze-thaw.',
        reference_info: 'WHO / MoHFW EPI Cold-Chain Reference — verify active transit vs bulk freezer protocol.',
        needs_verification_warning: true,
        is_demo_profile: false,
        created_at: iso(-990_000_000),
      },
      {
        id: insulinId,
        medicine_name: 'Insulin',
        category: 'Endocrinology / Biologic',
        recommended_range: '+2.0°C to +8.0°C',
        min_temperature: 2.0,
        max_temperature: 8.0,
        warning_margin: 0.5,
        freeze_sensitivity: true,
        heat_sensitivity: true,
        light_sensitivity: true,
        storage_notes: 'Keep unopened insulin vials and cartridges refrigerated between +2.0°C and +8.0°C. Protect from direct light and freezing.',
        transportation_instructions: 'Use conditioned coolants with separator trays; avoid cabin heaters or engine-bay thermal transfer during highway transit.',
        precautions: 'Never freeze. Freezing denatures insulin protein chains and leaves irreversible clumps/crystal precipitates even after thawing.',
        excursion_allowance_notes: 'Unopened frozen vials must be quarantined and discarded. Refer to manufacturer in-use room-temperature stability limits only after QA sign-off.',
        reference_info: 'Clinical Cold-Chain Reference — verify exact human/analogue insulin formulation label.',
        needs_verification_warning: true,
        is_demo_profile: false,
        created_at: iso(-980_000_000),
      },
      {
        id: vaccineId,
        medicine_name: 'DPT and Pentavalent vaccine',
        category: 'Immunization / Adsorbed Combination Vaccine',
        recommended_range: '+2.0°C to +8.0°C',
        min_temperature: 2.0,
        max_temperature: 8.0,
        warning_margin: 0.5,
        freeze_sensitivity: true,
        heat_sensitivity: true,
        light_sensitivity: false,
        storage_notes: 'Maintain strictly between +2.0°C and +8.0°C. Do not place near evaporator plates or unconditioned frozen packs.',
        transportation_instructions: 'Mandatory conditioned ice-pack spacing in insulated vaccine carriers across mountain and coastal corridors.',
        precautions: 'Freeze-sensitive aluminum-adjuvant vaccine (DPT-HepB-Hib). Freezing breaks adjuvant suspension and renders doses ineffective.',
        excursion_allowance_notes: 'Any exposure below 0°C requires immediate Shake Test and QA batch quarantine.',
        reference_info: 'WHO / MoHFW UIP Vaccine Storage Guidelines — verify manufacturer label prior to dispatch.',
        needs_verification_warning: true,
        is_demo_profile: false,
        created_at: iso(-970_000_000),
      },
      {
        id: 'med-je',
        medicine_name: 'Japanese Encephalitis vaccine',
        category: 'Immunization / Vector-Borne Prophylaxis',
        recommended_range: '+2.0°C to +8.0°C',
        min_temperature: 2.0,
        max_temperature: 8.0,
        warning_margin: 0.5,
        freeze_sensitivity: false,
        heat_sensitivity: true,
        light_sensitivity: true,
        storage_notes: 'Store lyophilized vaccine between +2.0°C and +8.0°C; protect vials from sunlight and fluorescent UV exposure.',
        transportation_instructions: 'Transport vaccine and matching diluent in clearly labeled thermal liners; chill diluent at +2.0°C to +8.0°C prior to reconstitution.',
        precautions: 'Diluent Precaution: Never freeze diluent ampoules (glass breakage/cracking risk) and only use manufacturer-matched diluent at matching cold temperature. Protect from light.',
        excursion_allowance_notes: 'Reconstituted vials degrade rapidly in heat/light and must be used within 6 hours or discarded at session end.',
        reference_info: 'WHO / MoHFW JE Immunization Reference — verify strain-specific (SA 14-14-2 vs inactivated) insert.',
        needs_verification_warning: true,
        is_demo_profile: false,
        created_at: iso(-960_000_000),
      },
      {
        id: 'med-influenza',
        medicine_name: 'Influenza vaccine',
        category: 'Immunization / Seasonal Viral Vaccine',
        recommended_range: '+2.0°C to +8.0°C',
        min_temperature: 2.0,
        max_temperature: 8.0,
        warning_margin: 0.5,
        freeze_sensitivity: true,
        heat_sensitivity: true,
        light_sensitivity: true,
        storage_notes: 'Keep refrigerated at +2.0°C to +8.0°C in original carton to shield pre-filled syringes/vials from light.',
        transportation_instructions: 'Avoid direct contact with frozen gel packs; confirm active PCM thermal buffering on long hill routes.',
        precautions: 'Do not freeze. Inspect for particulate discoloration prior to administration.',
        excursion_allowance_notes: 'Report any sub-zero or >8.0°C excursion to Authority QA with continuous telemetry log.',
        reference_info: 'WHO / CDC Seasonal Influenza Cold-Chain Standard — verify seasonal product insert.',
        needs_verification_warning: true,
        is_demo_profile: false,
        created_at: iso(-950_000_000),
      },
      {
        id: 'med-rotavirus',
        medicine_name: 'Rotavirus vaccine',
        category: 'Immunization / Pediatric Oral Vaccine',
        recommended_range: '+2.0°C to +8.0°C',
        min_temperature: 2.0,
        max_temperature: 8.0,
        warning_margin: 0.5,
        freeze_sensitivity: true,
        heat_sensitivity: true,
        light_sensitivity: true,
        storage_notes: 'Store refrigerated between +2.0°C and +8.0°C inside light-protective secondary cartons.',
        transportation_instructions: 'Maintain continuous +2.0°C to +8.0°C cold chain; protect oral applicators from freeze spikes and sunlight.',
        precautions: 'Freeze-sensitive & light-sensitive. Do not freeze; discard if frozen or if VVM indicates heat discard.',
        excursion_allowance_notes: 'Check liquid vs lyophilized product-specific stability window with QA before use.',
        reference_info: 'WHO / MoHFW UIP Rotavirus Reference — confirm formulation insert.',
        needs_verification_warning: true,
        is_demo_profile: false,
        created_at: iso(-940_000_000),
      },
      {
        id: 'med-measles-mr',
        medicine_name: 'Measles/MR vaccine',
        category: 'Immunization / Live Attenuated Lyophilized',
        recommended_range: '+2.0°C to +8.0°C',
        min_temperature: 2.0,
        max_temperature: 8.0,
        warning_margin: 0.5,
        freeze_sensitivity: false,
        heat_sensitivity: true,
        light_sensitivity: true,
        storage_notes: 'Store between +2.0°C and +8.0°C. Strictly protect both lyophilized powder and reconstituted vials from light.',
        transportation_instructions: 'Ship alongside matched sterile water diluent. Never freeze diluent; equalize diluent to +2.0°C to +8.0°C at least 24h before mixing.',
        precautions: 'Diluent & Light Precaution: Warm diluent causes thermal shock that rapidly inactivates live virus. Once reconstituted, keep in foam pad of cold carrier and discard after 6 hours.',
        excursion_allowance_notes: 'Heat- and UV-sensitive after reconstitution; verify VVM before opening.',
        reference_info: 'WHO / MoHFW Measles-Rubella Reference — confirm official batch label.',
        needs_verification_warning: true,
        is_demo_profile: false,
        created_at: iso(-930_000_000),
      },
      {
        id: 'med-bcg',
        medicine_name: 'BCG vaccine',
        category: 'Immunization / Live Bacterial Lyophilized',
        recommended_range: '+2.0°C to +8.0°C',
        min_temperature: 2.0,
        max_temperature: 8.0,
        warning_margin: 0.5,
        freeze_sensitivity: false,
        heat_sensitivity: true,
        light_sensitivity: true,
        storage_notes: 'Store strictly at +2.0°C to +8.0°C in amber vials/cartons away from UV and direct sunlight.',
        transportation_instructions: 'Keep matched BCG diluent at +2.0°C to +8.0°C during transit without freezing the diluent ampoules.',
        precautions: 'Strict Light & Diluent Precaution: Highly light-sensitive; use only supplied BCG saline diluent chilled to +2.0°C to +8.0°C. Discard reconstituted vaccine after 4–6 hours.',
        excursion_allowance_notes: 'Protect from sunlight at every loading/unloading checkpoint; confirm VVM before use.',
        reference_info: 'WHO / MoHFW EPI BCG Cold-Chain Reference — verify product label.',
        needs_verification_warning: true,
        is_demo_profile: false,
        created_at: iso(-920_000_000),
      },
      {
        id: 'med-novavax',
        medicine_name: 'Novavax/Nuvaxovid COVID-19 vaccine',
        category: 'Immunization / Protein Subunit Adjuvanted',
        recommended_range: '+2.0°C to +8.0°C',
        min_temperature: 2.0,
        max_temperature: 8.0,
        warning_margin: 0.5,
        freeze_sensitivity: true,
        heat_sensitivity: true,
        light_sensitivity: true,
        storage_notes: 'Store multidose/prefilled vials refrigerated at +2.0°C to +8.0°C in original outer carton to protect from light.',
        transportation_instructions: 'Keep upright in +2.0°C to +8.0°C validated cold shippers; avoid shaking and avoid dry-ice / sub-zero packs.',
        precautions: 'Do NOT freeze. Contains Matrix-M saponin adjuvant sensitive to freeze damage and bright light.',
        excursion_allowance_notes: 'Unopened vials: verify strict excursion allowance and post-puncture 6h/12h discard rules against current regulatory SmPC/EUA.',
        reference_info: 'Manufacturer SmPC / WHO EUL Cold-Chain Reference — verify exact batch lot label.',
        needs_verification_warning: true,
        is_demo_profile: false,
        created_at: iso(-910_000_000),
      },
      {
        id: 'med-hpv',
        medicine_name: 'HPV vaccine',
        category: 'Immunization / Recombinant VLP Adjuvanted',
        recommended_range: '+2.0°C to +8.0°C',
        min_temperature: 2.0,
        max_temperature: 8.0,
        warning_margin: 0.5,
        freeze_sensitivity: true,
        heat_sensitivity: true,
        light_sensitivity: true,
        storage_notes: 'Keep refrigerated at +2.0°C to +8.0°C inside original carton to protect from light. Do not freeze.',
        transportation_instructions: 'Use conditioned coolants with thermal separation; monitor hill-corridor min temperature alarms closely.',
        precautions: 'Freeze-sensitive aluminum-adjuvanted suspension; freezing destroys efficacy. Shake well prior to administration to keep white suspension uniform.',
        excursion_allowance_notes: 'Quarantine any shipment exposed below 0°C; consult manufacturer cumulative stability data for brief >8.0°C excursions.',
        reference_info: 'WHO / CDC HPV Vaccine Storage Reference — verify manufacturer label.',
        needs_verification_warning: true,
        is_demo_profile: false,
        created_at: iso(-905_000_000),
      },
      {
        id: biologicId,
        medicine_name: 'Temperature-Sensitive Biologic',
        category: 'Monoclonal Antibody / Specialty',
        recommended_range: '+2.0°C to +6.0°C',
        min_temperature: 2.0,
        max_temperature: 6.0,
        warning_margin: 0.4,
        freeze_sensitivity: true,
        heat_sensitivity: true,
        light_sensitivity: true,
        storage_notes: 'Tight thermal tolerance profile (+2.0°C to +6.0°C). Minimize cargo door openings on ghat roads and confirm active PCM liner cooling.',
        transportation_instructions: 'Maintain continuous telemetry logging with tight upper/lower buffer.',
        precautions: 'Do not freeze or agitate; protect vials from light.',
        excursion_allowance_notes: 'Immediate QA review required for any excursion outside +2.0°C to +6.0°C.',
        reference_info: 'Specialty biologic profile. Confirm exact tolerance window against QA batch sheet.',
        needs_verification_warning: true,
        is_demo_profile: true,
        created_at: iso(-900_000_000),
      },
      {
        id: cryoId,
        medicine_name: 'Frozen Cryo Formulation (Custom)',
        category: 'Cryogenic / Deep-Freeze Bulk',
        recommended_range: '-25.0°C to -15.0°C',
        min_temperature: -25.0,
        max_temperature: -15.0,
        warning_margin: 1.5,
        freeze_sensitivity: false,
        heat_sensitivity: true,
        light_sensitivity: false,
        storage_notes: 'Maintain deep-freeze compartment between -25.0°C and -15.0°C. Monitor compressor defrost cycles closely.',
        transportation_instructions: 'Active deep-freeze reefer unit or validated dry-ice/PCM shipper required.',
        precautions: 'Wear cryo PPE when handling; prevent thaw above -15.0°C.',
        excursion_allowance_notes: 'Above -15.0°C triggers critical excursion alarm.',
        reference_info: 'Deep-freeze profile for bulk OPV or cryo biologics. Always validate against official product insert.',
        needs_verification_warning: true,
        is_demo_profile: false,
        created_at: iso(-850_000_000),
      },
    ],
    devices: [
      {
        id: device1Id,
        device_name: 'Cargo Bay Probe Alpha (NH-19)',
        device_token_hash: initialTokenHash,
        firmware_version: 'v2.4.0-ESP32-GPS',
        connection_status: 'ONLINE',
        ip_address: '10.42.8.142',
        wifi_status: 'Simulated Cellular/Wi-Fi Link (Demo Mode)',
        wifi_rssi: -62,
        sensor_connected: true,
        buzzer_active: false,
        red_led_active: false,
        green_led_active: true,
        current_temperature: 4.8,
        last_seen: iso(0),
        last_command: null,
        last_command_at: null,
        created_at: iso(-1_200_000_000),
        gps_module_connected: true,
        last_gps: {
          latitude: 23.385,
          longitude: 87.542,
          accuracy_m: 7,
          speed_kmh: 40,
          heading: 305,
          gps_fix: true,
          gps_status: 'LIVE',
          is_simulated: true,
          recorded_at: iso(-5_000),
        },
        alarm_repeat_interval_seconds: 20,
        last_alarm_beep_at: null,
        alarm_repeat_count: 0,
        active_alarm_event_id: null,
        offline_queue_count: 0,
        last_heartbeat_at: iso(0),
      },
      {
        id: device2Id,
        device_name: 'Auxiliary Reefer Unit Beta',
        device_token_hash: initialTokenHash,
        firmware_version: 'v2.4.0-ESP32-GPS',
        connection_status: 'OFFLINE',
        ip_address: null,
        wifi_status: 'Standby at Sambalpur Depot',
        wifi_rssi: null,
        sensor_connected: false,
        buzzer_active: false,
        red_led_active: false,
        green_led_active: false,
        current_temperature: null,
        last_seen: iso(-78_000_000),
        last_command: null,
        last_command_at: null,
        created_at: iso(-1_100_000_000),
        gps_module_connected: false,
        last_gps: {
          latitude: 21.4669,
          longitude: 83.9812,
          accuracy_m: 12,
          speed_kmh: 0,
          heading: 0,
          gps_fix: false,
          gps_status: 'STALE',
          is_simulated: false,
          recorded_at: iso(-78_000_000),
        },
        alarm_repeat_interval_seconds: 20,
        last_alarm_beep_at: null,
        alarm_repeat_count: 0,
        active_alarm_event_id: null,
        offline_queue_count: 0,
        last_heartbeat_at: iso(-78_000_000),
      },
      {
        id: device3Id,
        device_name: 'Gaya Corridor Reefer Probe',
        device_token_hash: initialTokenHash,
        firmware_version: 'v2.4.0-ESP32-GPS',
        connection_status: 'ONLINE',
        ip_address: '10.42.19.88',
        wifi_status: 'Simulated 4G Hotspot (Demo Mode)',
        wifi_rssi: -79,
        sensor_connected: true,
        buzzer_active: false,
        red_led_active: false,
        green_led_active: true,
        current_temperature: 7.5,
        last_seen: iso(-5_000),
        last_command: null,
        last_command_at: null,
        created_at: iso(-900_000_000),
        gps_module_connected: true,
        last_gps: {
          latitude: 25.213,
          longitude: 85.012,
          accuracy_m: 11,
          speed_kmh: 30,
          heading: 186,
          gps_fix: true,
          gps_status: 'LIVE',
          is_simulated: true,
          recorded_at: iso(-120_000),
        },
        alarm_repeat_interval_seconds: 20,
        last_alarm_beep_at: null,
        alarm_repeat_count: 0,
        active_alarm_event_id: null,
        offline_queue_count: 0,
        last_heartbeat_at: iso(-5_000),
      },
      {
        id: device4Id,
        device_name: 'Jharkhand Plateau Cold Box',
        device_token_hash: initialTokenHash,
        firmware_version: 'v2.4.0-ESP32-GPS',
        connection_status: 'ONLINE',
        ip_address: '10.42.22.51',
        wifi_status: 'Simulated 4G Link (Demo Mode)',
        wifi_rssi: -71,
        sensor_connected: true,
        buzzer_active: false,
        red_led_active: false,
        green_led_active: true,
        current_temperature: 4.1,
        last_seen: iso(-6_000),
        last_command: null,
        last_command_at: null,
        created_at: iso(-800_000_000),
        gps_module_connected: true,
        last_gps: {
          latitude: 23.081,
          longitude: 85.792,
          accuracy_m: 10,
          speed_kmh: 34,
          heading: 124,
          gps_fix: true,
          gps_status: 'LIVE',
          is_simulated: true,
          recorded_at: iso(-600_000),
        },
        alarm_repeat_interval_seconds: 20,
        last_alarm_beep_at: null,
        alarm_repeat_count: 0,
        active_alarm_event_id: null,
        offline_queue_count: 0,
        last_heartbeat_at: iso(-6_000),
        oled_status: 'SSD1306 ACTIVE · 4.1C SAFE',
        network_status: '4G LTE READY',
      },
      {
        id: device5Id,
        device_name: 'Odisha Coastal Cold Probe (NH-16)',
        device_token_hash: initialTokenHash,
        firmware_version: 'v2.5.0-ESP32-OLED',
        connection_status: 'ONLINE',
        ip_address: '10.42.31.19',
        wifi_status: 'Simulated 4G Link (Demo Mode)',
        wifi_rssi: -64,
        sensor_connected: true,
        buzzer_active: false,
        red_led_active: false,
        green_led_active: true,
        current_temperature: 4.6,
        last_seen: iso(-4_000),
        last_command: null,
        last_command_at: null,
        created_at: iso(-500_000_000),
        gps_module_connected: true,
        last_gps: {
          latitude: 20.382,
          longitude: 85.854,
          accuracy_m: 7,
          speed_kmh: 41,
          heading: 18,
          gps_fix: true,
          gps_status: 'LIVE',
          is_simulated: true,
          recorded_at: iso(-120_000),
        },
        alarm_repeat_interval_seconds: 20,
        last_alarm_beep_at: null,
        alarm_repeat_count: 0,
        active_alarm_event_id: null,
        offline_queue_count: 0,
        last_heartbeat_at: iso(-4_000),
        oled_status: 'SSD1306 ACTIVE · 4.6C SAFE',
        network_status: '4G LTE READY',
      },
      {
        id: device6Id,
        device_name: 'Demo Cab Reefer Probe (NH-16)',
        device_token_hash: initialTokenHash,
        firmware_version: 'v2.5.0-ESP32-OLED',
        connection_status: 'ONLINE',
        ip_address: '10.42.35.42',
        wifi_status: 'Simulated 4G Link (Demo Mode)',
        wifi_rssi: -61,
        sensor_connected: true,
        buzzer_active: false,
        red_led_active: false,
        green_led_active: true,
        current_temperature: 4.5,
        last_seen: iso(-3_000),
        last_command: null,
        last_command_at: null,
        created_at: iso(-400_000_000),
        gps_module_connected: true,
        last_gps: {
          latitude: 22.435,
          longitude: 87.845,
          accuracy_m: 8,
          speed_kmh: 42,
          heading: 248,
          gps_fix: true,
          gps_status: 'LIVE',
          is_simulated: true,
          recorded_at: iso(-120_000),
        },
        alarm_repeat_interval_seconds: 20,
        last_alarm_beep_at: null,
        alarm_repeat_count: 0,
        active_alarm_event_id: null,
        offline_queue_count: 0,
        last_heartbeat_at: iso(-3_000),
        oled_status: 'SSD1306 ACTIVE · 4.5C SAFE',
        network_status: '4G LTE READY',
      },
    ],
    shipments: [
      {
        id: activeShipmentId,
        shipment_code: 'SHP-2026-408',
        medicine_id: insulinId,
        device_id: device1Id,
        organization_id: orgId,
        driver_id: driver1Id,
        driver_name: 'Bikash Das',
        driver_phone: '+91 98300 21455',
        vehicle_id: 'WB-02-RC-4412',
        origin: 'Kolkata Eastern Pharma Hub, West Bengal',
        destination: 'Durgapur Regional Pharma Warehouse, West Bengal',
        origin_state: 'West Bengal',
        origin_district: 'Kolkata',
        origin_city: 'Kolkata',
        destination_state: 'West Bengal',
        destination_district: 'Paschim Bardhaman',
        destination_city: 'Durgapur',
        origin_lat: 22.5726,
        origin_lng: 88.3639,
        destination_lat: 23.5204,
        destination_lng: 87.3119,
        route_corridor: 'NH-19 Kolkata → Bardhaman → Durgapur',
        terrain_type: 'Valley / Highway',
        progress_percent: 62,
        estimated_distance_km: 170,
        gps_update_interval_seconds: 10,
        units_count: 1400,
        status: 'In Transit',
        start_time: iso(-7_200_000),
        estimated_delivery: iso(5_400_000),
        end_time: null,
        created_at: iso(-10_800_000),
      },
      {
        id: shipment2Id,
        shipment_code: 'SHP-2026-410',
        medicine_id: vaccineId,
        device_id: device3Id,
        organization_id: orgId,
        driver_id: driver2Id,
        driver_name: 'Theja Ngullie',
        driver_phone: '+91 94310 55812',
        vehicle_id: 'BR-01-CD-1190',
        origin: 'Patna Bihar Regional Cold Depot, Bihar',
        destination: 'Gaya ANMMCH Vaccine Store, Bihar',
        origin_state: 'Bihar',
        origin_district: 'Patna',
        origin_city: 'Patna',
        destination_state: 'Bihar',
        destination_district: 'Gaya',
        destination_city: 'Gaya',
        origin_lat: 25.5941,
        origin_lng: 85.1376,
        destination_lat: 24.7914,
        destination_lng: 85.0002,
        route_corridor: 'NH-22 Patna → Jehanabad → Gaya',
        terrain_type: 'Valley / Highway',
        progress_percent: 54,
        estimated_distance_km: 105,
        gps_update_interval_seconds: 10,
        units_count: 2200,
        status: 'In Transit',
        start_time: iso(-4_200_000),
        estimated_delivery: iso(4_800_000),
        end_time: null,
        created_at: iso(-7_200_000),
      },
      {
        id: shipment3Id,
        shipment_code: 'SHP-2026-411',
        medicine_id: biologicId,
        device_id: device4Id,
        organization_id: orgId,
        driver_id: driver3Id,
        driver_name: 'Lalrinmawia Sailo',
        driver_phone: '+91 98350 77319',
        vehicle_id: 'JH-01-TR-2084',
        origin: 'Ranchi Jharkhand Medical Store, Jharkhand',
        destination: 'Jamshedpur Tata Main Cold Pharmacy, Jharkhand',
        origin_state: 'Jharkhand',
        origin_district: 'Ranchi',
        origin_city: 'Ranchi',
        destination_state: 'Jharkhand',
        destination_district: 'East Singhbhum',
        destination_city: 'Jamshedpur',
        origin_lat: 23.3441,
        origin_lng: 85.3096,
        destination_lat: 22.8046,
        destination_lng: 86.2029,
        route_corridor: 'NH-43 / NH-18 Ranchi → Bundu → Jamshedpur',
        terrain_type: 'Mountainous',
        progress_percent: 38,
        estimated_distance_km: 128,
        gps_update_interval_seconds: 15,
        units_count: 850,
        status: 'In Transit',
        start_time: iso(-5_400_000),
        estimated_delivery: iso(10_800_000),
        end_time: null,
        created_at: iso(-8_600_000),
      },
      {
        id: scheduledShipmentId,
        shipment_code: 'SHP-2026-409',
        medicine_id: vaccineId,
        device_id: device1Id,
        organization_id: orgId,
        driver_id: driver1Id,
        driver_name: 'Bikash Das',
        driver_phone: '+91 98300 21455',
        vehicle_id: 'BR-01-RC-4412',
        origin: 'Patna Bihar Regional Cold Depot, Bihar',
        destination: 'Muzaffarpur SKMCH Pharmacy Hub, Bihar',
        origin_state: 'Bihar',
        origin_district: 'Patna',
        origin_city: 'Patna',
        destination_state: 'Bihar',
        destination_district: 'Muzaffarpur',
        destination_city: 'Muzaffarpur',
        origin_lat: 25.5941,
        origin_lng: 85.1376,
        destination_lat: 26.1197,
        destination_lng: 85.391,
        route_corridor: 'NH-22 Patna → Hajipur → Muzaffarpur',
        terrain_type: 'Valley / Highway',
        progress_percent: 0,
        estimated_distance_km: 74,
        gps_update_interval_seconds: 15,
        units_count: 3000,
        status: 'Scheduled',
        start_time: null,
        estimated_delivery: iso(21_600_000),
        end_time: null,
        created_at: iso(-3_600_000),
      },
      {
        id: completedShipmentId,
        shipment_code: 'SHP-2026-401',
        medicine_id: biologicId,
        device_id: device2Id,
        organization_id: orgId,
        driver_id: driver2Id,
        driver_name: 'Theja Ngullie',
        driver_phone: '+91 94310 55812',
        vehicle_id: 'OD-02-CF-8821',
        origin: 'Bhubaneswar AIIMS Odisha Hub, Odisha',
        destination: 'Sambalpur VIMSAR District Depot, Odisha',
        origin_state: 'Odisha',
        origin_district: 'Khordha',
        origin_city: 'Bhubaneswar',
        destination_state: 'Odisha',
        destination_district: 'Sambalpur',
        destination_city: 'Sambalpur',
        origin_lat: 20.2961,
        origin_lng: 85.8245,
        destination_lat: 21.4669,
        destination_lng: 83.9812,
        route_corridor: 'NH-55 Bhubaneswar → Angul → Sambalpur',
        terrain_type: 'Valley / Highway',
        progress_percent: 100,
        estimated_distance_km: 274,
        gps_update_interval_seconds: 15,
        units_count: 950,
        status: 'Delivered',
        start_time: iso(-86_400_000),
        estimated_delivery: iso(-79_200_000),
        end_time: iso(-78_000_000),
        created_at: iso(-90_000_000),
      },
      {
        id: shipmentOdishaId,
        shipment_code: 'SHP-2026-415',
        medicine_id: hepBId,
        device_id: device5Id,
        organization_id: orgId,
        driver_id: driverAtmanId,
        driver_name: 'Atman Acharya',
        driver_phone: '+91 99380 64555',
        vehicle_id: 'OD-02-CC-3318',
        origin: 'Bhubaneswar AIIMS Odisha Hub, Odisha',
        destination: 'Cuttack SCB Medical Cold Store, Odisha',
        origin_state: 'Odisha',
        origin_district: 'Khordha',
        origin_city: 'Bhubaneswar',
        destination_state: 'Odisha',
        destination_district: 'Cuttack',
        destination_city: 'Cuttack',
        origin_lat: 20.2961,
        origin_lng: 85.8245,
        destination_lat: 20.4625,
        destination_lng: 85.883,
        route_corridor: 'NH-16 Bhubaneswar → Trisulia → Cuttack',
        terrain_type: 'Valley / Highway',
        progress_percent: 55,
        estimated_distance_km: 28,
        gps_update_interval_seconds: 10,
        units_count: 1800,
        status: 'In Transit',
        start_time: iso(-2_400_000),
        estimated_delivery: iso(2_400_000),
        end_time: null,
        created_at: iso(-3_600_000),
      },
      {
        id: 'shp-kol-slg',
        shipment_code: 'SHP-2026-412',
        medicine_id: vaccineId,
        device_id: device2Id,
        organization_id: orgId,
        driver_id: driver2Id,
        driver_name: 'Theja Ngullie',
        driver_phone: '+91 94310 55812',
        vehicle_id: 'WB-02-RC-7714',
        origin: 'Kolkata Eastern Pharma Hub, West Bengal',
        destination: 'Siliguri North Bengal Corridor Hub, West Bengal',
        origin_state: 'West Bengal',
        origin_district: 'Kolkata',
        origin_city: 'Kolkata',
        destination_state: 'West Bengal',
        destination_district: 'Darjeeling',
        destination_city: 'Siliguri',
        origin_lat: 22.5726,
        origin_lng: 88.3639,
        destination_lat: 26.7271,
        destination_lng: 88.3953,
        route_corridor: 'NH-12 Kolkata → Malda → Siliguri (North Bengal Corridor)',
        terrain_type: 'Valley / Highway',
        progress_percent: 0,
        estimated_distance_km: 562,
        gps_update_interval_seconds: 15,
        units_count: 2600,
        status: 'Scheduled',
        start_time: null,
        estimated_delivery: iso(28_800_000),
        end_time: null,
        created_at: iso(-2_400_000),
      },
      {
        id: shipmentDemoDriverId,
        shipment_code: 'SHP-2026-416',
        medicine_id: insulinId,
        device_id: device6Id,
        organization_id: orgId,
        driver_id: demoDriverId,
        driver_name: 'Demo Fleet Driver',
        driver_phone: '+91 98300 90002',
        vehicle_id: 'WB-06-MC-2026',
        origin: 'Kolkata Eastern Pharma Hub, West Bengal',
        destination: 'Kharagpur IIT Medical Cold Store, West Bengal',
        origin_state: 'West Bengal',
        origin_district: 'Kolkata',
        origin_city: 'Kolkata',
        destination_state: 'West Bengal',
        destination_district: 'Paschim Medinipur',
        destination_city: 'Kharagpur',
        origin_lat: 22.5726,
        origin_lng: 88.3639,
        destination_lat: 22.346,
        destination_lng: 87.232,
        route_corridor: 'NH-16 Kolkata → Kolaghat → Kharagpur',
        terrain_type: 'Valley / Highway',
        progress_percent: 48,
        estimated_distance_km: 126,
        gps_update_interval_seconds: 10,
        units_count: 1600,
        status: 'In Transit',
        start_time: iso(-3_600_000),
        estimated_delivery: iso(4_200_000),
        end_time: null,
        created_at: iso(-5_400_000),
      },
    ],
    readings: [...completedReadings, ...shp410Readings, ...shp411Readings, ...shp415Readings, ...shp416Readings, ...activeReadings],
    gps_trails: gpsTrails,
    alerts: [
      {
        id: 'alt-410-warn',
        device_id: device3Id,
        shipment_id: shipment2Id,
        medicine_id: vaccineId,
        alert_type: 'HIGH_TEMP_WARNING',
        severity: 'WARNING',
        temperature: 7.5,
        message: 'Measured 7.5°C approaching 8.0°C upper threshold on NH-22 corridor.',
        driver_guidance: 'Monitor refrigeration cycle on approach toward Gaya.',
        acknowledged: false,
        acknowledged_by: null,
        acknowledged_at: null,
        created_at: iso(-120_000),
        alarm_status: 'ACTIVE',
        repeat_interval_seconds: 20,
        repeat_count: 1,
        last_triggered_at: iso(-120_000),
        latitude: 25.213,
        longitude: 85.012,
      },
      {
        id: 'alt-hist-401',
        device_id: device2Id,
        shipment_id: completedShipmentId,
        medicine_id: biologicId,
        alert_type: 'HIGH_TEMP_EXCURSION',
        severity: 'CRITICAL',
        temperature: 6.9,
        message: 'Measured 6.9°C exceeded configured maximum of 6.0°C during Angul checkpoint transfer.',
        driver_guidance: 'Inspect cargo seal and restore active cooling immediately.',
        acknowledged: true,
        acknowledged_by: 'Theja Ngullie',
        acknowledged_driver_id: driver2Id,
        acknowledged_at: iso(-81_800_000),
        temperature_at_ack: 6.7,
        created_at: iso(-82_200_000),
        alarm_status: 'RESOLVED',
        repeat_interval_seconds: 20,
        repeat_count: 4,
        last_triggered_at: iso(-82_120_000),
        latitude: 20.84,
        longitude: 85.1,
        excursion_started_at: iso(-82_200_000),
      },
    ],
    excursions: [
      {
        id: 'exc-hist-401',
        shipment_id: completedShipmentId,
        device_id: device2Id,
        medicine_id: biologicId,
        direction: 'ABOVE_MAX',
        start_time: iso(-82_200_000),
        end_time: iso(-81_600_000),
        duration_seconds: 600,
        max_temperature: 6.9,
        min_temperature: 6.2,
      },
    ],
    driver_issues: [],
    timeline: [
      {
        id: 'tl-408-1',
        shipment_id: activeShipmentId,
        event_type: 'CREATED',
        title: 'Dispatch Manifest Created',
        detail: '1,400 units Insulin assigned to Bikash Das (WB-02-RC-4412).',
        actor_name: 'Dr. Ananya Sharma',
        created_at: iso(-10_800_000),
      },
      {
        id: 'tl-408-2',
        shipment_id: activeShipmentId,
        event_type: 'STARTED',
        title: 'Departed Kolkata Eastern Pharma Hub',
        detail: 'Pre-chilled cargo bay verified at 4.6°C on NH-19 corridor.',
        actor_name: 'Bikash Das',
        created_at: iso(-7_200_000),
      },
      {
        id: 'tl-401-1',
        shipment_id: completedShipmentId,
        event_type: 'TEMP_ALERT',
        title: 'Critical Excursion Detected (6.9°C)',
        detail: 'Above 6.0°C maximum near Angul checkpoint.',
        actor_name: 'MTG-ESP32-002',
        created_at: iso(-82_200_000),
      },
      {
        id: 'tl-401-2',
        shipment_id: completedShipmentId,
        event_type: 'ALARM_ACK',
        title: 'Driver Acknowledged Alarm',
        detail: 'Buzzer silenced by Theja Ngullie at 6.7°C; cargo seal inspected.',
        actor_name: 'Theja Ngullie',
        created_at: iso(-81_800_000),
      },
      {
        id: 'tl-401-3',
        shipment_id: completedShipmentId,
        event_type: 'DELIVERED',
        title: 'Delivered to Sambalpur VIMSAR District Depot',
        detail: 'Cold-chain audit log archived.',
        actor_name: 'Theja Ngullie',
        created_at: iso(-78_000_000),
      },
    ],
    settings: {
      operation_mode: 'DEMO',
      stale_timeout_seconds: 20,
      auto_alarm_on_critical: true,
      sound_alerts_enabled: true,
      esp32_endpoint_path: '/api/esp32/telemetry',
      local_network_url: 'http://192.168.1.100:3000',
      demo_scenario: 'SCENARIO_1_NORMAL',
      demo_auto_drift: false,
      gps_update_interval_seconds: 10,
      gps_simulation_enabled: true,
      alarm_repeat_interval_seconds: 20,
      region_focus: 'Eastern India',
      theme_preference: 'dark',
    },
    active_shipment_id: activeShipmentId,
    pending_commands: {},
    setup_tokens: [],
    passports: [],
    passport_documents: [],
    passport_audit_logs: [],
  };
}

export class MediTempStore {
  private db: PersistedDatabase;
  private onBroadcast: (event: string, payload?: unknown) => void;
  private readonly dbFile: string;
  private lastAlertStateByDevice: Record<string, SafetyStatus> = {};
  private lastGpsSimTickMs = 0;

  constructor(onBroadcast: (event: string, payload?: unknown) => void, dbFilePath: string = DB_FILE) {
    this.onBroadcast = onBroadcast;
    this.dbFile = dbFilePath;
    this.db = this.loadOrSeed();
  }

  private loadOrSeed(): PersistedDatabase {
    try {
      const dir = path.dirname(this.dbFile);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      if (fs.existsSync(this.dbFile)) {
        const raw = fs.readFileSync(this.dbFile, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
        if (parsed && Array.isArray(parsed.medicines) && Array.isArray(parsed.shipments)) {
          return this.migrateLegacyDatabase(parsed);
        }
      }
    } catch {
      // Fallback to fresh seed if corrupted
    }
    const seed = createInitialSeed();
    this.ensureAllShipmentPassportsInDb(seed, 'SYSTEM', 'MediTemp Passport Engine', 'SYSTEM');
    this.persistSync(seed);
    return seed;
  }

  /**
   * Non-destructive upgrade if an older data/meditemp-db.json exists on disk.
   */
  private migrateLegacyDatabase(parsed: Partial<PersistedDatabase>): PersistedDatabase {
    const seed = createInitialSeed();
    const envToken = process.env.ESP32_DEFAULT_DEVICE_TOKEN?.trim();
    const envTokenHash = envToken ? hashToken(envToken) : null;
    const easternStateSet = new Set<string>(EASTERN_INDIA_STATES);

    const db: PersistedDatabase = {
      organizations: parsed.organizations?.length ? parsed.organizations : seed.organizations,
      users: parsed.users?.length ? (parsed.users as UserProfile[]) : seed.users,
      medicines: parsed.medicines?.length ? parsed.medicines : seed.medicines,
      devices: (parsed.devices || seed.devices).map((d) => ({
        ...d,
        device_token_hash: d.device_token_hash || envTokenHash,
        alarm_repeat_interval_seconds: Math.max(20, Math.min(120, Math.round(d.alarm_repeat_interval_seconds ?? 20))),
        gps_module_connected: d.gps_module_connected ?? true,
      })),
      shipments: parsed.shipments || seed.shipments,
      readings: parsed.readings || seed.readings,
      gps_trails: parsed.gps_trails || seed.gps_trails,
      alerts: parsed.alerts || seed.alerts,
      excursions: parsed.excursions || seed.excursions,
      driver_issues: parsed.driver_issues || seed.driver_issues,
      timeline: parsed.timeline || seed.timeline,
      settings: {
        ...seed.settings,
        ...(parsed.settings || {}),
        alarm_repeat_interval_seconds: Math.max(
          20,
          Math.min(120, Math.round(parsed.settings?.alarm_repeat_interval_seconds ?? 20))
        ),
        gps_update_interval_seconds: parsed.settings?.gps_update_interval_seconds ?? 10,
        gps_simulation_enabled: parsed.settings?.gps_simulation_enabled ?? true,
        region_focus: 'Eastern India',
        theme_preference: parsed.settings?.theme_preference ?? 'dark',
      },
      active_shipment_id: parsed.active_shipment_id || seed.active_shipment_id,
      pending_commands: parsed.pending_commands || {},
      setup_tokens: Array.isArray(parsed.setup_tokens) ? parsed.setup_tokens : [],
      passports: Array.isArray(parsed.passports) ? parsed.passports : [],
      passport_documents: Array.isArray(parsed.passport_documents) ? parsed.passport_documents : [],
      passport_audit_logs: Array.isArray(parsed.passport_audit_logs) ? parsed.passport_audit_logs : [],
    };

    const dedupeById = <T extends { id: string }>(items: T[]): T[] => {
      const map = new Map<string, T>();
      for (const item of items) {
        if (item?.id) map.set(item.id, item);
      }
      return Array.from(map.values());
    };

    // Upgrade organization metadata from legacy East & Northeast India to Eastern India
    for (const org of db.organizations) {
      if (
        !easternStateSet.has(org.primary_state) ||
        org.name.toLowerCase().includes('northeast') ||
        org.code === 'ENEPCL-12'
      ) {
        org.name = seed.organizations[0].name;
        org.code = seed.organizations[0].code;
        org.primary_state = seed.organizations[0].primary_state;
        org.emergency_hotline = seed.organizations[0].emergency_hotline;
        org.contact_email = seed.organizations[0].contact_email;
      }
    }

    // Reconcile any legacy '-ei' suffixed IDs back to canonical user IDs and remap references
    const canonicalRemap = new Map<string, string>();
    for (const u of db.users) {
      if (u?.id?.endsWith('-ei')) {
        const baseId = u.id.slice(0, -3);
        if (seed.users.some((su) => su.id === baseId)) {
          canonicalRemap.set(u.id, baseId);
          u.id = baseId;
        }
      }
    }
    if (canonicalRemap.size > 0) {
      for (const shp of db.shipments) {
        const remapped = shp.driver_id ? canonicalRemap.get(shp.driver_id) : undefined;
        if (remapped) {
          shp.driver_id = remapped;
        }
      }
      for (const alt of db.alerts) {
        const remapped = alt.acknowledged_driver_id ? canonicalRemap.get(alt.acknowledged_driver_id) : undefined;
        if (remapped) {
          alt.acknowledged_driver_id = remapped;
        }
      }
      for (const iss of db.driver_issues) {
        const remapped = iss.driver_id ? canonicalRemap.get(iss.driver_id) : undefined;
        if (remapped) {
          iss.driver_id = remapped;
        }
      }
      for (const st of db.setup_tokens || []) {
        const remapped = st.user_id ? canonicalRemap.get(st.user_id) : undefined;
        if (remapped) {
          st.user_id = remapped;
        }
      }
    }

    // Upgrade legacy @meditemp.local placeholder accounts in-place & deduplicate user IDs
    const userById = new Map<string, UserProfile>();
    for (const u of db.users) {
      if (!u?.id) continue;
      const existing = userById.get(u.id);
      const seedUser = seed.users.find((su) => su.id === u.id);
      const normalizedState =
        u.assigned_state && easternStateSet.has(u.assigned_state)
          ? u.assigned_state
          : seedUser?.assigned_state || 'Odisha';
      if (!existing || existing.email.endsWith('@meditemp.local')) {
        userById.set(u.id, {
          ...u,
          assigned_state: normalizedState,
          password_hash: u.password_hash ?? existing?.password_hash ?? null,
          must_change_password: u.must_change_password ?? false,
          theme_preference: u.theme_preference ?? 'system',
        });
      } else if (!existing.password_hash && u.password_hash) {
        existing.password_hash = u.password_hash;
        existing.must_change_password = u.must_change_password ?? existing.must_change_password;
      }
    }
    db.users = Array.from(userById.values());

    // Ensure Eastern India role accounts exist with strictly unique canonical IDs and emails
    for (const seedUser of seed.users) {
      const idxById = db.users.findIndex((u) => u.id === seedUser.id);
      const idxByEmail = db.users.findIndex((u) => u.email.toLowerCase() === seedUser.email.toLowerCase());
      if (idxById !== -1 && db.users[idxById].email.endsWith('@meditemp.local')) {
        db.users[idxById] = {
          ...seedUser,
          password_hash: db.users[idxById].password_hash ?? seedUser.password_hash ?? null,
        };
      } else if (idxByEmail !== -1) {
        const existingByEmail = db.users[idxByEmail];
        if (existingByEmail.id !== seedUser.id && idxById === -1) {
          const oldId = existingByEmail.id;
          existingByEmail.id = seedUser.id;
          for (const shp of db.shipments) {
            if (shp.driver_id === oldId) shp.driver_id = seedUser.id;
          }
        }
        if (!existingByEmail.password_hash && seedUser.password_hash) {
          existingByEmail.password_hash = seedUser.password_hash;
          existingByEmail.must_change_password = seedUser.must_change_password ?? true;
        }
        if (!existingByEmail.assigned_state || !easternStateSet.has(existingByEmail.assigned_state)) {
          existingByEmail.assigned_state = seedUser.assigned_state;
        }
      } else if (idxById === -1) {
        db.users.push(seedUser);
      } else {
        // Canonical ID exists with an outdated/non-seed email: preserve credentials while aligning canonical ID/email
        db.users[idxById] = {
          ...seedUser,
          password_hash: db.users[idxById].password_hash ?? seedUser.password_hash ?? null,
          must_change_password: db.users[idxById].password_hash
            ? db.users[idxById].must_change_password ?? false
            : seedUser.must_change_password ?? false,
        };
      }
    }

    // Repair missing or stale driver_id references on shipments by matching driver_name to canonical users
    for (const shp of db.shipments) {
      if (!shp.driver_id || !db.users.some((u) => u.id === shp.driver_id)) {
        const matchedDriver = db.users.find(
          (u) => u.role === 'driver' && u.name.toLowerCase() === shp.driver_name.toLowerCase()
        );
        if (matchedDriver) {
          shp.driver_id = matchedDriver.id;
        }
      }
    }

    // Non-destructively enrich existing medicines & add all 11 required vaccine profiles
    for (const seedMed of seed.medicines) {
      const existingMed = db.medicines.find((m) => m.id === seedMed.id);
      if (existingMed) {
        const isLegacyDemoName =
          existingMed.medicine_name === 'Insulin Glargine (Demo Profile)' ||
          existingMed.medicine_name === 'Pentavalent Vaccine (Editable Demo)';
        db.medicines[db.medicines.indexOf(existingMed)] = {
          ...seedMed,
          ...existingMed,
          medicine_name: isLegacyDemoName ? seedMed.medicine_name : existingMed.medicine_name,
          category: isLegacyDemoName ? seedMed.category : existingMed.category,
          recommended_range: existingMed.recommended_range ?? seedMed.recommended_range,
          freeze_sensitivity: existingMed.freeze_sensitivity ?? seedMed.freeze_sensitivity,
          heat_sensitivity: existingMed.heat_sensitivity ?? seedMed.heat_sensitivity,
          light_sensitivity: existingMed.light_sensitivity ?? seedMed.light_sensitivity,
          transportation_instructions: existingMed.transportation_instructions ?? seedMed.transportation_instructions,
          precautions: existingMed.precautions ?? seedMed.precautions,
          excursion_allowance_notes: existingMed.excursion_allowance_notes ?? seedMed.excursion_allowance_notes,
          bulk_storage_notes: existingMed.bulk_storage_notes ?? seedMed.bulk_storage_notes,
          needs_verification_warning: existingMed.needs_verification_warning ?? true,
        };
      } else {
        db.medicines.push(seedMed);
      }
    }

    // Ensure devices 1..5 exist and migrate any legacy Northeast device names/GPS to Eastern India
    for (const seedDev of seed.devices) {
      const existingDev = db.devices.find((d) => d.id === seedDev.id);
      if (!existingDev) {
        db.devices.push(seedDev);
      } else if (
        (existingDev.last_gps && existingDev.last_gps.longitude > 89.9) ||
        /nh-6|tezpur|kohima|mizoram/i.test(`${existingDev.device_name} ${existingDev.wifi_status}`)
      ) {
        existingDev.device_name = seedDev.device_name;
        if (existingDev.wifi_status.includes('Tezpur')) {
          existingDev.wifi_status = seedDev.wifi_status;
        }
        existingDev.last_gps = seedDev.last_gps;
      }
    }

    // Migrate any legacy Northeast India shipments to Eastern India equivalents
    const migratedShipmentIds = new Set<string>();
    for (let i = 0; i < db.shipments.length; i++) {
      const shp = db.shipments[i];
      const seedMatch = seed.shipments.find((s) => s.id === shp.id);
      const hasNonEasternOrigin = !shp.origin_state || !easternStateSet.has(shp.origin_state);
      const hasNonEasternDest = !shp.destination_state || !easternStateSet.has(shp.destination_state);
      const hasLegacyNeGateway = shp.route_corridor?.includes('(NE Gateway)');
      if (seedMatch && (hasNonEasternOrigin || hasNonEasternDest || hasLegacyNeGateway)) {
        db.shipments[i] = {
          ...seedMatch,
          medicine_id: shp.medicine_id || seedMatch.medicine_id,
          status: shp.status || seedMatch.status,
        };
        migratedShipmentIds.add(shp.id);
      }
    }
    for (const seedShp of seed.shipments) {
      if (!db.shipments.some((s) => s.id === seedShp.id)) {
        db.shipments.push(seedShp);
      }
    }

    // Replace stale Northeast GPS trails, alerts, and timeline entries for migrated seed shipments
    if (migratedShipmentIds.size > 0) {
      db.gps_trails = db.gps_trails.filter(
        (t) => !migratedShipmentIds.has(t.shipment_id) && t.longitude <= 89.9
      );
      db.alerts = db.alerts.filter(
        (a) => !['alt-410-warn', 'alt-hist-401'].includes(a.id)
      );
      db.timeline = db.timeline.filter(
        (tl) => !['tl-408-1', 'tl-408-2', 'tl-401-1', 'tl-401-2', 'tl-401-3'].includes(tl.id)
      );
      for (const al of seed.alerts) {
        if (!db.alerts.some((a) => a.id === al.id)) db.alerts.push(al);
      }
      for (const tl of seed.timeline) {
        if (!db.timeline.some((t) => t.id === tl.id)) db.timeline.push(tl);
      }
    }
    for (const trail of seed.gps_trails) {
      if (!db.gps_trails.some((t) => t.id === trail.id)) {
        db.gps_trails.push(trail);
      }
    }

    // Ensure seeded readings exist for newly added demo shipment SHP-2026-416
    for (const rd of seed.readings) {
      if (rd.shipment_id === 'shp-416' && !db.readings.some((r) => r.id === rd.id)) {
        db.readings.push(rd);
      }
    }

    db.organizations = dedupeById(db.organizations);
    db.users = dedupeById(db.users);
    db.medicines = dedupeById(db.medicines);
    db.devices = dedupeById(db.devices);
    db.shipments = dedupeById(db.shipments);
    db.readings = dedupeById(db.readings);
    db.gps_trails = dedupeById(db.gps_trails);
    db.alerts = dedupeById(db.alerts);
    db.excursions = dedupeById(db.excursions);
    db.driver_issues = dedupeById(db.driver_issues);
    db.timeline = dedupeById(db.timeline);
    db.passports = dedupeById(db.passports || []);
    db.passport_documents = dedupeById(db.passport_documents || []);
    db.passport_audit_logs = dedupeById(db.passport_audit_logs || []);

    // Ensure every shipment has a unique Digital Evidence Passport (no duplicates)
    this.ensureAllShipmentPassportsInDb(db, 'SYSTEM', 'MediTemp Passport Engine', 'SYSTEM');

    this.persistSync(db);
    return db;
  }

  private persistSync(target: PersistedDatabase = this.db): void {
    try {
      const dir = path.dirname(this.dbFile);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmp = `${this.dbFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(target, null, 2), 'utf-8');
      fs.renameSync(tmp, this.dbFile);
    } catch (err) {
      console.error('Failed to persist database:', err);
    }
  }

  public getLoginCatalog() {
    const adminUser = this.db.users.find((u) => u.role === 'admin');
    const adminHasPassword = Boolean(adminUser?.password_hash) || Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim());
    const org = this.db.organizations[0];
    return {
      organization: org ? { id: org.id, name: org.name, code: org.code, primary_state: org.primary_state } : undefined,
      operation_mode: this.db.settings.operation_mode,
      admin_claimed: adminHasPassword,
      accounts: [],
    };
  }

  private getEnvInitialPasswordForUser(user: UserProfile): string | null {
    if (user.id === 'usr-demo-admin') {
      return process.env.DEMO_ADMIN_PASSWORD?.trim() || null;
    }
    if (user.id === 'usr-demo-driver') {
      return process.env.DEMO_DRIVER_PASSWORD?.trim() || null;
    }
    if (user.id === 'usr-auth-ankita') {
      return process.env.INITIAL_AUTHORITY1_PASSWORD?.trim() || null;
    }
    if (user.id === 'usr-auth-arpita') {
      return process.env.INITIAL_AUTHORITY2_PASSWORD?.trim() || null;
    }
    if (user.id === 'usr-authority-01') {
      return (
        process.env.INITIAL_AUTHORITY1_PASSWORD?.trim() ||
        process.env.INITIAL_AUTHORITY2_PASSWORD?.trim() ||
        null
      );
    }
    if (user.role === 'driver') {
      return process.env.INITIAL_DRIVER_PASSWORD?.trim() || null;
    }
    return null;
  }

  public getUserByIdentifier(identifier: string): UserProfile | undefined {
    const norm = identifier.trim().toLowerCase();
    if (!norm) return undefined;
    return this.db.users.find(
      (u) => u.email.toLowerCase() === norm || u.id.toLowerCase() === norm
    );
  }

  public authenticateUser(identifier: string, password: string): UserProfile | null {
    const user = this.getUserByIdentifier(identifier);
    if (!user) return null;

    // Configured ADMIN_BOOTSTRAP_PASSCODE always overrides any claimed fallback hash (constant-time comparison)
    const envAdminPass = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
    if (user.id === 'usr-admin-01' && envAdminPass && safeCompareSecret(password, envAdminPass)) {
      return user;
    }

    // Configured DEMO_ADMIN_PASSWORD / DEMO_DRIVER_PASSWORD override demo credentials if set in env
    const envDemoAdminPass = process.env.DEMO_ADMIN_PASSWORD?.trim();
    if (user.id === 'usr-demo-admin' && envDemoAdminPass && safeCompareSecret(password, envDemoAdminPass)) {
      return user;
    }
    const envDemoDriverPass = process.env.DEMO_DRIVER_PASSWORD?.trim();
    if (user.id === 'usr-demo-driver' && envDemoDriverPass && safeCompareSecret(password, envDemoDriverPass)) {
      return user;
    }

    if (user.password_hash && verifyPassword(password, user.password_hash)) {
      return user;
    }

    // Fallback to configured initial env password only when account has no personal password hash yet
    if (!user.password_hash) {
      const envInitialPass = this.getEnvInitialPasswordForUser(user);
      if (envInitialPass && safeCompareSecret(password, envInitialPass)) {
        user.must_change_password = true;
        return user;
      }
    }

    return null;
  }

  public authenticateForPortal(
    identifier: string,
    password: string,
    portal?: 'admin' | 'driver'
  ): { ok: true; user: UserProfile } | { ok: false; status: 401 | 403; error: string } {
    const user = this.authenticateUser(identifier, password);
    if (!user) {
      return {
        ok: false,
        status: 401,
        error: 'Invalid email, user ID, or password',
      };
    }

    if (portal === 'admin' && !isAuthorityRole(user.role)) {
      return {
        ok: false,
        status: 403,
        error: 'Driver credentials cannot access the Admin Portal. Please sign in through the Driver Portal.',
      };
    }

    if (portal === 'driver' && isAuthorityRole(user.role)) {
      return {
        ok: false,
        status: 403,
        error: 'Admin or Authority credentials cannot access the Driver Portal. Please sign in through the Admin Portal.',
      };
    }

    return { ok: true, user };
  }

  public claimAdminPassword(password: string): UserProfile | null {
    const adminUser = this.db.users.find((u) => u.role === 'admin');
    if (!adminUser) return null;
    if (adminUser.password_hash || process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim()) {
      return null;
    }
    adminUser.password_hash = hashPassword(password);
    adminUser.must_change_password = false;
    this.persistSync();
    return adminUser;
  }

  public getUserById(userId: string): UserProfile | undefined {
    return this.db.users.find((u) => u.id === userId);
  }

  public getUserByEmail(email: string): UserProfile | undefined {
    return this.db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
  }

  public createUser(params: {
    name: string;
    email: string;
    role: UserRole;
    phone: string;
    assigned_state?: string;
    password?: string;
    require_change?: boolean;
  }): UserProfile {
    const user: UserProfile = {
      id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: params.name.trim(),
      email: params.email.trim().toLowerCase(),
      role: params.role,
      organization_id: this.db.organizations[0]?.id || 'org-ne-pharma-01',
      phone: params.phone.trim() || '+91 98640 00000',
      assigned_state: params.assigned_state || 'Odisha',
      password_hash: params.password ? hashPassword(params.password) : null,
      must_change_password: params.password ? params.require_change !== false : false,
      theme_preference: 'system',
      created_at: new Date().toISOString(),
    };
    this.db.users.push(user);
    this.persistSync();
    this.broadcastFullSync();
    return user;
  }

  public setUserPassword(userId: string, password: string, requireChange = true): UserProfile | null {
    const user = this.db.users.find((u) => u.id === userId);
    if (!user) return null;
    user.password_hash = hashPassword(password);
    user.must_change_password = requireChange;
    this.persistSync();
    this.broadcastFullSync();
    return user;
  }

  public changeUserPassword(userId: string, currentPassword: string | null, newPassword: string): { ok: boolean; error?: string; user?: UserProfile } {
    const user = this.db.users.find((u) => u.id === userId);
    if (!user) return { ok: false, error: 'Account not found' };
    if (!user.must_change_password) {
      const envAdminPass = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
      const matchesAdminEnv = Boolean(
        user.role === 'admin' && envAdminPass && currentPassword && safeCompareSecret(currentPassword, envAdminPass)
      );
      const matchesHash = Boolean(
        user.password_hash && currentPassword && verifyPassword(currentPassword, user.password_hash)
      );
      const envInit = !user.password_hash ? this.getEnvInitialPasswordForUser(user) : null;
      const matchesInitEnv = Boolean(envInit && currentPassword && safeCompareSecret(currentPassword, envInit));
      if (!matchesHash && !matchesAdminEnv && !matchesInitEnv) {
        return { ok: false, error: 'Current password is incorrect' };
      }
    }
    user.password_hash = hashPassword(newPassword);
    user.must_change_password = false;
    this.persistSync();
    this.broadcastFullSync();
    return { ok: true, user };
  }

  public issueSetupToken(userId: string, createdBy: string, ttlHours = 24): { rawToken: string; expiresAt: string; user: UserProfile } | null {
    const user = this.db.users.find((u) => u.id === userId);
    if (!user) return null;
    const rawToken = `mtg_setup_${crypto.randomBytes(24).toString('hex')}`;
    const nowMs = Date.now();
    const expiresAt = new Date(nowMs + ttlHours * 3600_000).toISOString();
    this.db.setup_tokens = (this.db.setup_tokens || []).filter((t) => t.user_id !== userId || t.used_at !== null);
    this.db.setup_tokens.unshift({
      id: `stp-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      user_id: userId,
      token_hash: hashToken(rawToken),
      expires_at: expiresAt,
      used_at: null,
      created_by: createdBy,
      created_at: new Date(nowMs).toISOString(),
    });
    if (this.db.setup_tokens.length > 100) {
      this.db.setup_tokens = this.db.setup_tokens.slice(0, 100);
    }
    this.persistSync();
    return { rawToken, expiresAt, user };
  }

  public completeSetupWithToken(rawToken: string, newPassword: string): { ok: boolean; error?: string; user?: UserProfile } {
    const candidateHash = hashToken(rawToken.trim());
    const record = (this.db.setup_tokens || []).find((t) => safeCompareHex(t.token_hash, candidateHash));
    if (!record) return { ok: false, error: 'Invalid setup or password-reset token' };
    if (record.used_at) return { ok: false, error: 'This setup link has already been used' };
    if (Date.now() > Date.parse(record.expires_at)) return { ok: false, error: 'This setup link has expired' };
    const user = this.db.users.find((u) => u.id === record.user_id);
    if (!user) return { ok: false, error: 'Target account no longer exists' };

    record.used_at = new Date().toISOString();
    user.password_hash = hashPassword(newPassword);
    user.must_change_password = false;
    this.persistSync();
    this.broadcastFullSync();
    return { ok: true, user };
  }

  public setUserThemePreference(userId: string, pref: ThemePreference): UserProfile | null {
    const user = this.db.users.find((u) => u.id === userId);
    if (!user) return null;
    user.theme_preference = pref;
    this.persistSync();
    return user;
  }

  public getPublicState() {
    const sanitizedDevices = this.db.devices.map(({ device_token_hash, ...rest }) => ({
      ...rest,
      has_token_configured: Boolean(device_token_hash),
    }));

    const sanitizedUsers = this.db.users.map(({ password_hash, ...rest }) => ({
      ...rest,
      has_password: Boolean(password_hash),
    }));

    return {
      organizations: this.db.organizations,
      users: sanitizedUsers,
      medicines: this.db.medicines,
      devices: sanitizedDevices,
      shipments: this.db.shipments,
      readings: this.db.readings.slice(-1500),
      gps_trails: this.db.gps_trails.slice(-1500),
      alerts: this.db.alerts.slice(0, 300),
      excursions: this.db.excursions,
      driver_issues: this.db.driver_issues.slice(0, 200),
      timeline: this.db.timeline.slice(0, 400),
      settings: this.db.settings,
      active_shipment_id: this.db.active_shipment_id,
      passport_summaries: this.buildPassportSummariesFromDb(this.db),
    };
  }

  /**
   * Role-based projection:
   * - Drivers ONLY receive their assigned shipments, devices, readings, alerts, excursions, passports, and GPS trails.
   * - Authority / Admin receive the complete organization fleet view.
   */
  public getPublicStateForSession(session: AuthSession) {
    const full = this.getPublicState();
    if (isAuthorityRole(session.role)) {
      return full;
    }

    const assignedShipments = full.shipments.filter(
      (s) => s.driver_id === session.userId || s.driver_name.toLowerCase() === session.name.toLowerCase()
    );
    const assignedShipmentIds = new Set(assignedShipments.map((s) => s.id));
    const assignedDeviceIds = new Set(assignedShipments.map((s) => s.device_id));
    const assignedMedicineIds = new Set(assignedShipments.map((s) => s.medicine_id));

    const driverActiveShipment =
      assignedShipments.find((s) => s.id === full.active_shipment_id) ||
      assignedShipments.find((s) => s.status === 'In Transit' || s.status === 'Alert') ||
      assignedShipments[0];

    return {
      organizations: full.organizations,
      users: full.users.filter((u) => u.id === session.userId),
      medicines: full.medicines.filter((m) => assignedMedicineIds.has(m.id)),
      devices: full.devices.filter((d) => assignedDeviceIds.has(d.id)),
      shipments: assignedShipments,
      readings: full.readings.filter((r) => assignedShipmentIds.has(r.shipment_id)),
      gps_trails: full.gps_trails.filter((g) => assignedShipmentIds.has(g.shipment_id)),
      alerts: full.alerts.filter((a) => assignedShipmentIds.has(a.shipment_id)),
      excursions: full.excursions.filter((e) => assignedShipmentIds.has(e.shipment_id)),
      driver_issues: full.driver_issues.filter((i) => assignedShipmentIds.has(i.shipment_id)),
      timeline: full.timeline.filter((t) => assignedShipmentIds.has(t.shipment_id)),
      settings: full.settings,
      active_shipment_id: driverActiveShipment?.id || '',
      passport_summaries: full.passport_summaries.filter((p) =>
        assignedShipmentIds.has(p.passport.shipment_id)
      ),
    };
  }

  public isShipmentAssignedToDriver(shipmentId: string, session: AuthSession): boolean {
    if (isAuthorityRole(session.role)) return true;
    const shp = this.db.shipments.find((s) => s.id === shipmentId);
    if (!shp) return false;
    return shp.driver_id === session.userId || shp.driver_name.toLowerCase() === session.name.toLowerCase();
  }

  public isDeviceAssignedToDriver(deviceId: string, session: AuthSession): boolean {
    if (isAuthorityRole(session.role)) return true;
    return this.db.shipments.some(
      (s) =>
        s.device_id === deviceId &&
        (s.driver_id === session.userId || s.driver_name.toLowerCase() === session.name.toLowerCase())
    );
  }

  public getActiveShipment(): ShipmentRecord | undefined {
    return (
      this.db.shipments.find((s) => s.id === this.db.active_shipment_id) ||
      this.db.shipments.find((s) => s.status === 'In Transit' || s.status === 'Alert') ||
      this.db.shipments[0]
    );
  }

  public getMedicine(id: string): MedicineProfile | undefined {
    return this.db.medicines.find((m) => m.id === id);
  }

  public getDevice(id: string) {
    return this.db.devices.find((d) => d.id === id);
  }

  public getShipment(id: string) {
    return this.db.shipments.find((s) => s.id === id);
  }

  public getAlert(id: string) {
    return this.db.alerts.find((a) => a.id === id);
  }

  public verifyDeviceToken(deviceId: string, token: string): boolean {
    const dev = this.getDevice(deviceId);
    if (!dev || !dev.device_token_hash) return false;
    const candidateHash = hashToken(token);
    return safeCompareHex(dev.device_token_hash, candidateHash);
  }

  public rotateDeviceToken(deviceId: string): { rawToken: string } | null {
    const dev = this.getDevice(deviceId);
    if (!dev) return null;
    const rawToken = `mtg_${crypto.randomBytes(20).toString('hex')}`;
    dev.device_token_hash = hashToken(rawToken);
    this.persistSync();
    this.broadcastFullSync();
    return { rawToken };
  }

  private addTimelineEvent(event: Omit<ShipmentTimelineEvent, 'id' | 'created_at'> & { created_at?: string }) {
    this.db.timeline.unshift({
      id: `tl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      shipment_id: event.shipment_id,
      event_type: event.event_type,
      title: event.title,
      detail: event.detail,
      actor_name: event.actor_name,
      created_at: event.created_at || new Date().toISOString(),
    });
    if (this.db.timeline.length > 600) {
      this.db.timeline = this.db.timeline.slice(0, 600);
    }
  }

  public ingestTelemetry(params: {
    deviceId: string;
    shipmentId?: string | null;
    medicineId?: string | null;
    temperature: number | null;
    sensorConnected: boolean;
    isSimulated: boolean;
    ipAddress?: string | null;
    wifiStatus?: string;
    wifiRssi?: number | null;
    firmwareVersion?: string;
    oledStatus?: string;
    networkStatus?: string;
    gpsTimestamp?: string;
    timestamp?: string;
    gpsConnected?: boolean;
    gps?: {
      latitude?: number;
      longitude?: number;
      accuracy_m?: number;
      speed_kmh?: number;
      heading?: number | null;
      gps_fix?: boolean;
      is_simulated?: boolean;
    } | null;
    alarmAckFromDevice?: boolean;
    offlineQueued?: boolean;
  }) {
    const nowIso =
      params.timestamp && Number.isFinite(Date.parse(params.timestamp))
        ? new Date(params.timestamp).toISOString()
        : new Date().toISOString();

    const dev = this.getDevice(params.deviceId);
    if (!dev) {
      throw new Error(`Unknown device_id: ${params.deviceId}`);
    }

    const shipment =
      (params.shipmentId
        ? this.db.shipments.find((s) => s.id === params.shipmentId || s.shipment_code === params.shipmentId)
        : undefined) ||
      this.db.shipments.find(
        (s) => s.device_id === dev.id && (s.status === 'In Transit' || s.status === 'Alert')
      ) ||
      this.db.shipments.find((s) => s.device_id === dev.id) ||
      this.getActiveShipment();

    const medicine =
      (params.medicineId ? this.getMedicine(params.medicineId) : undefined) ||
      (shipment ? this.getMedicine(shipment.medicine_id) : undefined) ||
      this.db.medicines[0];

    dev.last_seen = nowIso;
    dev.last_heartbeat_at = nowIso;
    dev.sensor_connected = params.sensorConnected;
    dev.current_temperature = params.sensorConnected ? params.temperature : null;
    if (params.ipAddress !== undefined) dev.ip_address = params.ipAddress;
    if (params.wifiStatus) dev.wifi_status = params.wifiStatus;
    if (params.wifiRssi !== undefined) dev.wifi_rssi = params.wifiRssi;
    if (params.firmwareVersion) dev.firmware_version = params.firmwareVersion;
    if (params.oledStatus) dev.oled_status = params.oledStatus;
    if (params.networkStatus) dev.network_status = params.networkStatus;
    if (params.gpsTimestamp) dev.last_gps_timestamp = params.gpsTimestamp;
    dev.connection_status = params.sensorConnected ? 'ONLINE' : 'SENSOR_DISCONNECTED';

    // Handle optional GPS packet
    if (params.gps !== undefined && params.gps !== null) {
      const hasValidCoords =
        params.gps.gps_fix !== false &&
        typeof params.gps.latitude === 'number' &&
        typeof params.gps.longitude === 'number' &&
        Number.isFinite(params.gps.latitude) &&
        Number.isFinite(params.gps.longitude) &&
        Math.abs(params.gps.latitude) <= 90 &&
        Math.abs(params.gps.longitude) <= 180;

      if (hasValidCoords && params.gps.latitude !== undefined && params.gps.longitude !== undefined) {
        const gpsPos: GpsPosition = {
          latitude: Number(params.gps.latitude.toFixed(6)),
          longitude: Number(params.gps.longitude.toFixed(6)),
          accuracy_m: Number((params.gps.accuracy_m ?? 10).toFixed(1)),
          speed_kmh: Number((params.gps.speed_kmh ?? 0).toFixed(1)),
          heading: params.gps.heading !== undefined && params.gps.heading !== null ? Number(params.gps.heading.toFixed(0)) : null,
          gps_fix: true,
          gps_status: 'LIVE',
          is_simulated: params.gps.is_simulated ?? params.isSimulated,
          recorded_at: nowIso,
        };
        dev.gps_module_connected = true;
        dev.last_gps = gpsPos;

        if (shipment) {
          this.recordGpsPoint(shipment, dev.id, gpsPos);
        }
      } else {
        // GPS fix lost: do NOT invent coordinates! Preserve last known coordinates & mark UNAVAILABLE.
        dev.gps_module_connected = false;
        if (dev.last_gps) {
          dev.last_gps = {
            ...dev.last_gps,
            gps_fix: false,
            gps_status: 'UNAVAILABLE',
          };
        }
        if (shipment && medicine) {
          this.maybeCreateGpsLossAlert(shipment, medicine, dev.id, nowIso);
        }
      }
    } else if (params.gpsConnected === false) {
      dev.gps_module_connected = false;
      if (dev.last_gps) {
        dev.last_gps = {
          ...dev.last_gps,
          gps_fix: false,
          gps_status: 'UNAVAILABLE',
        };
      }
    }

    const evaluation = evaluateTemperatureSafety({
      temperature: params.temperature,
      sensorConnected: params.sensorConnected,
      lastTimestamp: nowIso,
      staleTimeoutSeconds: this.db.settings.stale_timeout_seconds,
      profile: medicine,
      deviceConnectionStatus: dev.connection_status,
      nowMs: Date.now(),
    });

    // Determine if there is currently an unacknowledged critical alert for this shipment/device
    const activeUnackCritical = shipment
      ? this.db.alerts.find(
          (a) =>
            a.shipment_id === shipment.id &&
            a.device_id === dev.id &&
            a.severity === 'CRITICAL' &&
            !a.acknowledged &&
            a.alarm_status === 'ACTIVE'
        )
      : undefined;

    // Hardware LED & Buzzer state: respect acknowledgment silencing if already acknowledged for the current critical event!
    if (evaluation.status === 'SAFE') {
      dev.green_led_active = true;
      dev.red_led_active = false;
      dev.buzzer_active = false;
      dev.active_alarm_event_id = null;
      // Mark active/acknowledged critical alerts as temperature-recovered (RESOLVED) while preserving acknowledgment audit state!
      if (shipment) {
        let recoveredAny = false;
        for (const a of this.db.alerts) {
          if (
            a.shipment_id === shipment.id &&
            a.device_id === dev.id &&
            a.severity === 'CRITICAL' &&
            a.alarm_status !== 'RESOLVED'
          ) {
            a.alarm_status = 'RESOLVED';
            recoveredAny = true;
          }
        }
        if (shipment.status === 'Alert') {
          shipment.status = 'In Transit';
        }
        if (recoveredAny) {
          this.addTimelineEvent({
            shipment_id: shipment.id,
            event_type: 'TEMP_RECOVERED',
            title: 'Temperature Returned Within Safe Range',
            detail: `Measured ${params.temperature?.toFixed(1)}°C inside ${medicine?.min_temperature.toFixed(1)}°C–${medicine?.max_temperature.toFixed(1)}°C.`,
            actor_name: dev.id,
            created_at: nowIso,
          });
        }
      }
    } else if (evaluation.status === 'WARNING') {
      dev.green_led_active = true;
      dev.red_led_active = false;
      dev.buzzer_active = Boolean(activeUnackCritical);
    } else if (evaluation.status === 'CRITICAL') {
      dev.green_led_active = false;
      dev.red_led_active = true;
    } else {
      dev.green_led_active = false;
      dev.red_led_active = true;
      dev.buzzer_active = this.db.settings.auto_alarm_on_critical && Boolean(activeUnackCritical);
    }

    const reading: TemperatureReading = {
      id: `rd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      device_id: dev.id,
      shipment_id: shipment?.id ?? 'unassigned',
      medicine_id: medicine?.id,
      temperature: params.sensorConnected ? params.temperature : null,
      status: evaluation.status,
      sensor_connected: params.sensorConnected,
      is_simulated: params.isSimulated,
      source_type: params.isSimulated ? 'SENSOR_SIMULATED' : 'SENSOR_LIVE',
      recorded_at: nowIso,
    };

    this.db.readings.push(reading);
    if (this.db.readings.length > 2500) {
      this.db.readings = this.db.readings.slice(-2000);
    }

    if (shipment && medicine) {
      this.updateExcursions(shipment, medicine, dev.id, params.temperature, evaluation.status, nowIso);
      this.maybeCreateAlert(shipment, medicine, dev, params.temperature, evaluation, nowIso);
    }

    // If ESP32 hardware button acknowledged locally
    if (params.alarmAckFromDevice && activeUnackCritical) {
      this.acknowledgeAlert(activeUnackCritical.id, shipment?.driver_name || `Device ${dev.id}`, shipment?.driver_id);
    }

    const pendingCommands = this.db.pending_commands[dev.id] || [];
    this.db.pending_commands[dev.id] = [];

    this.persistSync();
    this.broadcastFullSync();

    return {
      reading,
      evaluation,
      thresholds: medicine
        ? {
            medicine_name: medicine.medicine_name,
            min_temperature: medicine.min_temperature,
            max_temperature: medicine.max_temperature,
            warning_margin: medicine.warning_margin,
          }
        : null,
      alarm: {
        active: dev.buzzer_active,
        acknowledged: !activeUnackCritical,
        buzzer: dev.buzzer_active,
        red_led: dev.red_led_active,
        green_led: dev.green_led_active,
        repeat_interval_seconds: Math.max(
          20,
          Math.min(120, Math.round(this.db.settings.alarm_repeat_interval_seconds ?? 20))
        ),
      },
      pending_commands: pendingCommands,
    };
  }

  private recordGpsPoint(shipment: ShipmentRecord, deviceId: string, gps: GpsPosition) {
    // Avoid spamming identical stationary points within 4 seconds
    const last = this.db.gps_trails
      .filter((t) => t.shipment_id === shipment.id)
      .slice(-1)[0];
    if (last) {
      const timeDiff = Math.abs(Date.parse(gps.recorded_at) - Date.parse(last.recorded_at));
      const samePos =
        Math.abs(last.latitude - gps.latitude) < 0.0001 &&
        Math.abs(last.longitude - gps.longitude) < 0.0001;
      if (samePos && timeDiff < 4000) {
        return;
      }
    }

    this.db.gps_trails.push({
      id: `gps-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      shipment_id: shipment.id,
      device_id: deviceId,
      latitude: gps.latitude,
      longitude: gps.longitude,
      accuracy_m: gps.accuracy_m,
      speed_kmh: gps.speed_kmh,
      heading: gps.heading,
      gps_fix: gps.gps_fix,
      is_simulated: gps.is_simulated,
      recorded_at: gps.recorded_at,
    });
    if (this.db.gps_trails.length > 3000) {
      this.db.gps_trails = this.db.gps_trails.slice(-2200);
    }

    // Update shipment progress based on remaining distance to destination
    if (
      typeof shipment.origin_lat === 'number' &&
      typeof shipment.origin_lng === 'number' &&
      typeof shipment.destination_lat === 'number' &&
      typeof shipment.destination_lng === 'number'
    ) {
      const totalKm = Math.max(
        1,
        haversineKm(shipment.origin_lat, shipment.origin_lng, shipment.destination_lat, shipment.destination_lng)
      );
      const remainingKm = haversineKm(gps.latitude, gps.longitude, shipment.destination_lat, shipment.destination_lng);
      const pct = Math.max(2, Math.min(99, Math.round(((totalKm - remainingKm) / totalKm) * 100)));
      shipment.progress_percent = pct;
    }
  }

  private maybeCreateGpsLossAlert(
    shipment: ShipmentRecord,
    medicine: MedicineProfile,
    deviceId: string,
    nowIso: string
  ) {
    const recentGpsAlert = this.db.alerts.find(
      (a) =>
        a.shipment_id === shipment.id &&
        a.alert_type === 'GPS_LOSS' &&
        !a.acknowledged &&
        Date.now() - Date.parse(a.created_at) < 60_000
    );
    if (recentGpsAlert) return;

    const dev = this.getDevice(deviceId);
    const alert: AlertRecord = {
      id: `alt-gps-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      device_id: deviceId,
      shipment_id: shipment.id,
      medicine_id: medicine.id,
      alert_type: 'GPS_LOSS',
      severity: 'WARNING',
      temperature: dev?.current_temperature ?? null,
      message: `GPS satellite fix lost on ${deviceId}. Displaying last known coordinates only.`,
      driver_guidance: 'Verify external UART GPS antenna connection on roof/windshield mount.',
      acknowledged: false,
      acknowledged_by: null,
      acknowledged_at: null,
      created_at: nowIso,
      alarm_status: 'ACTIVE',
      latitude: dev?.last_gps?.latitude ?? null,
      longitude: dev?.last_gps?.longitude ?? null,
    };

    this.db.alerts.unshift(alert);
    this.addTimelineEvent({
      shipment_id: shipment.id,
      event_type: 'GPS_LOSS',
      title: 'GPS Signal Lost',
      detail: 'No live satellite fix; holding last known coordinates.',
      actor_name: deviceId,
      created_at: nowIso,
    });
    this.onBroadcast('alert:created', alert);
  }

  private updateExcursions(
    shipment: ShipmentRecord,
    medicine: MedicineProfile,
    deviceId: string,
    temperature: number | null,
    status: SafetyStatus,
    nowIso: string
  ) {
    const openExcursion = this.db.excursions.find(
      (e) => e.shipment_id === shipment.id && e.end_time === null
    );

    if (status === 'CRITICAL' && temperature !== null && Number.isFinite(temperature)) {
      const direction: 'ABOVE_MAX' | 'BELOW_MIN' =
        temperature > medicine.max_temperature ? 'ABOVE_MAX' : 'BELOW_MIN';

      if (shipment.status === 'In Transit') {
        shipment.status = 'Alert';
      }

      if (openExcursion) {
        if (openExcursion.direction === direction) {
          openExcursion.max_temperature = Math.max(openExcursion.max_temperature, temperature);
          openExcursion.min_temperature = Math.min(openExcursion.min_temperature, temperature);
          openExcursion.duration_seconds = Math.max(
            0,
            Math.floor((Date.parse(nowIso) - Date.parse(openExcursion.start_time)) / 1000)
          );
        } else {
          openExcursion.end_time = nowIso;
          openExcursion.duration_seconds = Math.max(
            1,
            Math.floor((Date.parse(nowIso) - Date.parse(openExcursion.start_time)) / 1000)
          );
          this.db.excursions.unshift({
            id: `exc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            shipment_id: shipment.id,
            device_id: deviceId,
            medicine_id: medicine.id,
            direction,
            start_time: nowIso,
            end_time: null,
            duration_seconds: 0,
            max_temperature: temperature,
            min_temperature: temperature,
          });
        }
      } else {
        this.db.excursions.unshift({
          id: `exc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          shipment_id: shipment.id,
          device_id: deviceId,
          medicine_id: medicine.id,
          direction,
          start_time: nowIso,
          end_time: null,
          duration_seconds: 0,
          max_temperature: temperature,
          min_temperature: temperature,
        });
      }
    } else if (openExcursion && (status === 'SAFE' || status === 'WARNING')) {
      openExcursion.end_time = nowIso;
      openExcursion.duration_seconds = Math.max(
        1,
        Math.floor((Date.parse(nowIso) - Date.parse(openExcursion.start_time)) / 1000)
      );
    }
  }

  private maybeCreateAlert(
    shipment: ShipmentRecord,
    medicine: MedicineProfile,
    dev: DeviceRecord & { device_token_hash: string | null },
    temperature: number | null,
    evaluation: ReturnType<typeof evaluateTemperatureSafety>,
    nowIso: string
  ) {
    const prevStatus = this.lastAlertStateByDevice[dev.id] || 'SAFE';
    this.lastAlertStateByDevice[dev.id] = evaluation.status;

    if (evaluation.status === 'SAFE') return;

    const repeatInterval = Math.max(
      20,
      Math.min(120, Math.round(this.db.settings.alarm_repeat_interval_seconds ?? 20))
    );

    // For CRITICAL temperature events:
    // If an unacknowledged CRITICAL alert already exists for this ongoing excursion, keep repeating that single event on repeatInterval rather than duplicating it.
    // If the previous critical alert was acknowledged AND temperature remained critical, do NOT spawn a new buzzer event until temperature recovers to SAFE and a NEW independent event occurs!
    if (evaluation.status === 'CRITICAL') {
      const existingUnackCritical = this.db.alerts.find(
        (a) =>
          a.shipment_id === shipment.id &&
          a.severity === 'CRITICAL' &&
          !a.acknowledged &&
          a.alarm_status === 'ACTIVE'
      );
      if (existingUnackCritical) {
        dev.buzzer_active = this.db.settings.auto_alarm_on_critical;
        dev.active_alarm_event_id = existingUnackCritical.id;
        return;
      }

      // Check if an already-acknowledged critical alert exists for an ongoing unrecovered excursion
      const openExcursion = this.db.excursions.find(
        (e) => e.shipment_id === shipment.id && e.end_time === null
      );
      const ackedForSameExcursion = this.db.alerts.find(
        (a) =>
          a.shipment_id === shipment.id &&
          a.severity === 'CRITICAL' &&
          a.acknowledged &&
          a.alarm_status === 'ACKNOWLEDGED' &&
          (!openExcursion || Date.parse(a.created_at) >= Date.parse(openExcursion.start_time) - 5000)
      );

      if (ackedForSameExcursion) {
        // Keep buzzer silenced while maintaining visual critical state
        dev.buzzer_active = false;
        return;
      }
    } else {
      // WARNING / ERROR deduplication using configured warning interval (20s - 2m)
      const recentSame = this.db.alerts.find(
        (a) =>
          a.shipment_id === shipment.id &&
          a.severity === (evaluation.status === 'SENSOR_ERROR' ? 'ERROR' : evaluation.status) &&
          !a.acknowledged &&
          Date.now() - Date.parse(a.created_at) < repeatInterval * 1000
      );
      if (prevStatus === evaluation.status && recentSame) return;
    }

    let alertType: AlertRecord['alert_type'] = 'SENSOR_FAILURE';
    let severity: AlertRecord['severity'] = 'ERROR';

    if (evaluation.status === 'CRITICAL' && temperature !== null) {
      alertType = temperature > medicine.max_temperature ? 'HIGH_TEMP_EXCURSION' : 'LOW_TEMP_EXCURSION';
      severity = 'CRITICAL';
    } else if (evaluation.status === 'WARNING' && temperature !== null) {
      alertType = temperature >= evaluation.highWarningThreshold ? 'HIGH_TEMP_WARNING' : 'LOW_TEMP_WARNING';
      severity = 'WARNING';
    }

    const alert: AlertRecord = {
      id: `alt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      device_id: dev.id,
      shipment_id: shipment.id,
      medicine_id: medicine.id,
      alert_type: alertType,
      severity,
      temperature,
      message: evaluation.detail,
      driver_guidance: evaluation.driverAction,
      acknowledged: false,
      acknowledged_by: null,
      acknowledged_at: null,
      created_at: nowIso,
      alarm_status: 'ACTIVE',
      repeat_interval_seconds: severity === 'CRITICAL' ? repeatInterval : undefined,
      repeat_count: 1,
      last_triggered_at: nowIso,
      acknowledged_driver_id: null,
      temperature_at_ack: null,
      latitude: dev.last_gps?.latitude ?? null,
      longitude: dev.last_gps?.longitude ?? null,
      excursion_started_at: nowIso,
    };

    this.db.alerts.unshift(alert);
    if (this.db.alerts.length > 500) {
      this.db.alerts = this.db.alerts.slice(0, 500);
    }

    if (severity === 'CRITICAL') {
      dev.buzzer_active = this.db.settings.auto_alarm_on_critical;
      dev.red_led_active = true;
      dev.active_alarm_event_id = alert.id;
      dev.last_alarm_beep_at = nowIso;
      dev.alarm_repeat_count = 1;
      this.addTimelineEvent({
        shipment_id: shipment.id,
        event_type: 'TEMP_ALERT',
        title: `Critical ${alertType === 'HIGH_TEMP_EXCURSION' ? 'High' : 'Low'} Temperature Excursion`,
        detail: `${temperature?.toFixed(1)}°C recorded. Repeating ${repeatInterval}s alarm activated until driver acknowledgment.`,
        actor_name: dev.id,
        created_at: nowIso,
      });
      this.onBroadcast('alarm:beep', {
        alert_id: alert.id,
        shipment_id: shipment.id,
        device_id: dev.id,
        repeat_count: 1,
        repeat_interval_seconds: repeatInterval,
        temperature,
      });
    }

    this.onBroadcast('alert:created', alert);
  }

  /**
   * Non-blocking repeating alarm scheduler (20s to 120s).
   * Runs every 2 seconds on the server and re-triggers any unacknowledged CRITICAL alert on the configured interval.
   */
  public processRepeatingAlarms() {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const repeatIntervalSec = Math.max(
      20,
      Math.min(120, Math.round(this.db.settings.alarm_repeat_interval_seconds ?? 20))
    );
    const intervalMs = repeatIntervalSec * 1000;
    let updated = false;

    for (const alert of this.db.alerts) {
      if (alert.severity !== 'CRITICAL' || alert.acknowledged || alert.alarm_status !== 'ACTIVE') {
        continue;
      }

      const lastMs = alert.last_triggered_at ? Date.parse(alert.last_triggered_at) : Date.parse(alert.created_at);
      if (nowMs - lastMs >= intervalMs) {
        alert.repeat_count = (alert.repeat_count ?? 1) + 1;
        alert.repeat_interval_seconds = repeatIntervalSec;
        alert.last_triggered_at = nowIso;
        updated = true;

        const dev = this.getDevice(alert.device_id);
        if (dev) {
          dev.buzzer_active = this.db.settings.auto_alarm_on_critical;
          dev.last_alarm_beep_at = nowIso;
          dev.alarm_repeat_count = alert.repeat_count;
          this.db.pending_commands[dev.id] = this.db.pending_commands[dev.id] || [];
          this.db.pending_commands[dev.id].push('BUZZ_REPEAT');
        }

        this.onBroadcast('alarm:beep', {
          alert_id: alert.id,
          shipment_id: alert.shipment_id,
          device_id: alert.device_id,
          repeat_count: alert.repeat_count,
          repeat_interval_seconds: repeatIntervalSec,
          temperature: dev?.current_temperature ?? alert.temperature,
        });
      }
    }

    if (updated) {
      this.persistSync();
      this.broadcastFullSync();
    }
  }

  public checkStaleDevices() {
    const nowMs = Date.now();
    let changed = false;

    for (const dev of this.db.devices) {
      if (dev.connection_status === 'OFFLINE') continue;

      if (isTimestampStale(dev.last_seen, this.db.settings.stale_timeout_seconds, nowMs)) {
        if (dev.connection_status !== 'DATA_STALE') {
          dev.connection_status = 'DATA_STALE';
          dev.red_led_active = true;
          dev.green_led_active = false;
          if (dev.last_gps && dev.last_gps.gps_status === 'LIVE') {
            dev.last_gps = { ...dev.last_gps, gps_status: 'STALE' };
          }
          changed = true;

          const shipment =
            this.db.shipments.find((s) => s.device_id === dev.id && (s.status === 'In Transit' || s.status === 'Alert')) ||
            this.db.shipments.find((s) => s.device_id === dev.id) ||
            this.getActiveShipment();
          const medicine = shipment ? this.getMedicine(shipment.medicine_id) : this.db.medicines[0];
          if (shipment && medicine) {
            const evalRes = evaluateTemperatureSafety({
              temperature: dev.current_temperature,
              sensorConnected: dev.sensor_connected,
              lastTimestamp: dev.last_seen,
              staleTimeoutSeconds: this.db.settings.stale_timeout_seconds,
              profile: medicine,
              deviceConnectionStatus: 'DATA_STALE',
              nowMs,
            });
            this.maybeCreateAlert(shipment, medicine, dev, null, evalRes, new Date(nowMs).toISOString());
          }
        }
      }
    }

    if (changed) {
      this.persistSync();
      this.broadcastFullSync();
    }
  }

  public runDemoTick() {
    if (this.db.settings.operation_mode !== 'DEMO') return;
    const activeShipments = this.db.shipments.filter(
      (s) => s.status === 'In Transit' || s.status === 'Alert'
    );
    const primaryShipment = this.getActiveShipment();
    if (!primaryShipment) return;

    const dev = this.getDevice(primaryShipment.device_id) || this.db.devices[0];
    if (!dev || dev.connection_status === 'OFFLINE') return;

    const scenario = this.db.settings.demo_scenario;
    const nowMs = Date.now();
    const gpsIntervalMs = (this.db.settings.gps_update_interval_seconds ?? 10) * 1000;
    const shouldMoveGps =
      Boolean(this.db.settings.gps_simulation_enabled) &&
      nowMs - this.lastGpsSimTickMs >= gpsIntervalMs;

    if (shouldMoveGps) {
      this.lastGpsSimTickMs = nowMs;
    }

    // Advance secondary active shipments gently so the Authority Eastern India map shows multi-shipment telemetry
    for (const shp of activeShipments) {
      if (shp.id === primaryShipment.id) continue;
      const sDev = this.getDevice(shp.device_id);
      if (!sDev || sDev.connection_status === 'OFFLINE') continue;

      const sMed = this.getMedicine(shp.medicine_id);
      const currTemp = sDev.current_temperature ?? 5.0;
      const drift = Number((currTemp + (Math.random() - 0.5) * 0.14).toFixed(1));
      const nextGps = shouldMoveGps ? this.computeNextSimulatedGps(shp, sDev) : undefined;

      this.ingestTelemetry({
        deviceId: sDev.id,
        shipmentId: shp.id,
        temperature: drift,
        sensorConnected: sDev.sensor_connected,
        isSimulated: true,
        wifiStatus: sDev.wifi_status,
        gps: nextGps,
      });
      // Prevent unused lint on sMed
      void sMed;
    }

    if (scenario === 'SCENARIO_5_SENSOR_ERROR' || dev.connection_status === 'SENSOR_DISCONNECTED') {
      this.ingestTelemetry({
        deviceId: dev.id,
        shipmentId: primaryShipment.id,
        temperature: null,
        sensorConnected: false,
        isSimulated: true,
        wifiStatus: 'Simulated Link (Demo Mode)',
        gps: shouldMoveGps && dev.gps_module_connected ? this.computeNextSimulatedGps(primaryShipment, dev) : undefined,
      });
      return;
    }

    const medicine = this.getMedicine(primaryShipment.medicine_id);
    const baseTemp = dev.current_temperature ?? 5.0;
    let nextTemp = baseTemp;

    if (this.db.settings.demo_auto_drift) {
      const jitter = (Math.random() - 0.45) * 0.25;
      nextTemp = Number((baseTemp + jitter).toFixed(1));
    } else {
      const micro = (Math.random() - 0.5) * 0.14;
      nextTemp = Number((baseTemp + micro).toFixed(1));
      if (medicine && scenario === 'SCENARIO_1_NORMAL') {
        const mid = (medicine.min_temperature + medicine.max_temperature) / 2;
        nextTemp = Number((mid + (Math.random() - 0.5) * 0.3).toFixed(1));
      }
    }

    const nextGps =
      shouldMoveGps && dev.gps_module_connected && scenario !== 'SCENARIO_GPS_LOST'
        ? this.computeNextSimulatedGps(primaryShipment, dev)
        : undefined;

    this.ingestTelemetry({
      deviceId: dev.id,
      shipmentId: primaryShipment.id,
      temperature: nextTemp,
      sensorConnected: true,
      isSimulated: true,
      wifiStatus: 'Simulated Link (Demo Mode)',
      ipAddress: dev.ip_address || '10.42.8.142',
      gps: nextGps,
    });
  }

  private computeNextSimulatedGps(
    shipment: ShipmentRecord,
    dev: DeviceRecord
  ): {
    latitude: number;
    longitude: number;
    accuracy_m: number;
    speed_kmh: number;
    heading: number;
    gps_fix: boolean;
    is_simulated: boolean;
  } | null {
    if (!dev.gps_module_connected) return null;

    const origLat = shipment.origin_lat ?? 22.5726;
    const origLng = shipment.origin_lng ?? 88.3639;
    const destLat = shipment.destination_lat ?? 23.5204;
    const destLng = shipment.destination_lng ?? 87.3119;

    const currLat = dev.last_gps?.latitude ?? origLat;
    const currLng = dev.last_gps?.longitude ?? origLng;

    // Move 3% closer toward destination each GPS step, looping back near 94% if still active for demo continuity
    const distToDest = Math.hypot(destLat - currLat, destLng - currLng);
    let nextLat: number;
    let nextLng: number;
    if (distToDest < 0.025) {
      nextLat = origLat + (destLat - origLat) * 0.2;
      nextLng = origLng + (destLng - origLng) * 0.2;
    } else {
      const step = 0.045;
      nextLat = currLat + (destLat - currLat) * step + (Math.random() - 0.5) * 0.002;
      nextLng = currLng + (destLng - currLng) * step + (Math.random() - 0.5) * 0.002;
    }

    const angleRad = Math.atan2(destLng - currLng, destLat - currLat);
    const heading = Math.round(((angleRad * 180) / Math.PI + 360) % 360);

    return {
      latitude: Number(nextLat.toFixed(6)),
      longitude: Number(nextLng.toFixed(6)),
      accuracy_m: Number((6 + Math.random() * 5).toFixed(1)),
      speed_kmh: Number((28 + Math.random() * 14).toFixed(1)),
      heading,
      gps_fix: true,
      is_simulated: true,
    };
  }

  public triggerDemoScenario(scenario: string, targetShipmentId?: string) {
    this.db.settings.operation_mode = 'DEMO';
    this.db.settings.demo_scenario = scenario;
    this.db.settings.demo_auto_drift = false;

    const shipment =
      (targetShipmentId ? this.getShipment(targetShipmentId) : undefined) || this.getActiveShipment();
    const dev = (shipment ? this.getDevice(shipment.device_id) : null) || this.db.devices[0];
    const medicine = shipment ? this.getMedicine(shipment.medicine_id) : this.db.medicines[0];

    if (!dev || !medicine) return;

    const mid = Number(((medicine.min_temperature + medicine.max_temperature) / 2).toFixed(1));

    switch (scenario) {
      case 'SCENARIO_1_NORMAL':
        dev.connection_status = 'ONLINE';
        dev.gps_module_connected = true;
        this.ingestTelemetry({
          deviceId: dev.id,
          shipmentId: shipment?.id,
          temperature: medicine.min_temperature === 2 && medicine.max_temperature === 8 ? 5.0 : mid,
          sensorConnected: true,
          isSimulated: true,
          gps: dev.last_gps
            ? { ...dev.last_gps, gps_fix: true, is_simulated: true }
            : undefined,
        });
        break;
      case 'SCENARIO_2_WARNING':
        dev.connection_status = 'ONLINE';
        this.ingestTelemetry({
          deviceId: dev.id,
          shipmentId: shipment?.id,
          temperature:
            medicine.max_temperature === 8
              ? 7.7
              : Number((medicine.max_temperature - medicine.warning_margin * 0.5).toFixed(1)),
          sensorConnected: true,
          isSimulated: true,
        });
        break;
      case 'SCENARIO_3_CRITICAL_HIGH':
        dev.connection_status = 'ONLINE';
        this.ingestTelemetry({
          deviceId: dev.id,
          shipmentId: shipment?.id,
          temperature:
            medicine.max_temperature === 8 ? 9.5 : Number((medicine.max_temperature + 1.5).toFixed(1)),
          sensorConnected: true,
          isSimulated: true,
        });
        break;
      case 'SCENARIO_4_CRITICAL_LOW':
        dev.connection_status = 'ONLINE';
        this.ingestTelemetry({
          deviceId: dev.id,
          shipmentId: shipment?.id,
          temperature:
            medicine.min_temperature === 2 ? 0.5 : Number((medicine.min_temperature - 1.5).toFixed(1)),
          sensorConnected: true,
          isSimulated: true,
        });
        break;
      case 'SCENARIO_5_SENSOR_ERROR':
        dev.connection_status = 'SENSOR_DISCONNECTED';
        this.ingestTelemetry({
          deviceId: dev.id,
          shipmentId: shipment?.id,
          temperature: null,
          sensorConnected: false,
          isSimulated: true,
        });
        break;
      case 'SCENARIO_GPS_LOST':
        dev.gps_module_connected = false;
        this.ingestTelemetry({
          deviceId: dev.id,
          shipmentId: shipment?.id,
          temperature: dev.current_temperature ?? mid,
          sensorConnected: dev.sensor_connected,
          isSimulated: true,
          gps: { gps_fix: false, is_simulated: true },
        });
        break;
      case 'SCENARIO_GPS_RESTORE':
        dev.gps_module_connected = true;
        this.ingestTelemetry({
          deviceId: dev.id,
          shipmentId: shipment?.id,
          temperature: dev.current_temperature ?? mid,
          sensorConnected: dev.sensor_connected,
          isSimulated: true,
          gps: (shipment ? this.computeNextSimulatedGps(shipment, dev) : null) ?? {
            latitude: shipment?.origin_lat ?? 22.5726,
            longitude: shipment?.origin_lng ?? 88.3639,
            accuracy_m: 8,
            speed_kmh: 32,
            heading: 145,
            gps_fix: true,
            is_simulated: true,
          },
        });
        break;
      case 'RISE':
        dev.connection_status = 'ONLINE';
        this.ingestTelemetry({
          deviceId: dev.id,
          shipmentId: shipment?.id,
          temperature: Number(((dev.current_temperature ?? mid) + 0.8).toFixed(1)),
          sensorConnected: true,
          isSimulated: true,
        });
        break;
      case 'FALL':
        dev.connection_status = 'ONLINE';
        this.ingestTelemetry({
          deviceId: dev.id,
          shipmentId: shipment?.id,
          temperature: Number(((dev.current_temperature ?? mid) - 0.8).toFixed(1)),
          sensorConnected: true,
          isSimulated: true,
        });
        break;
      default:
        break;
    }
  }

  public setDemoTemperature(temperature: number, targetShipmentId?: string) {
    this.db.settings.operation_mode = 'DEMO';
    this.db.settings.demo_scenario = 'CUSTOM_SLIDER';
    const shipment =
      (targetShipmentId ? this.getShipment(targetShipmentId) : undefined) || this.getActiveShipment();
    const dev = (shipment ? this.getDevice(shipment.device_id) : null) || this.db.devices[0];
    if (!dev) return;
    dev.connection_status = 'ONLINE';
    this.ingestTelemetry({
      deviceId: dev.id,
      shipmentId: shipment?.id,
      temperature: Number(temperature.toFixed(1)),
      sensorConnected: true,
      isSimulated: true,
    });
  }

  public syncOfflineBatch(params: {
    deviceId: string;
    shipmentId?: string;
    readings?: Array<{
      temperature: number | null;
      sensor_connected?: boolean;
      recorded_at: string;
      gps?: {
        latitude: number;
        longitude: number;
        accuracy_m?: number;
        speed_kmh?: number;
        heading?: number | null;
        gps_fix?: boolean;
      };
    }>;
    acknowledgments?: Array<{
      alert_id: string;
      acknowledged_by: string;
      acknowledged_driver_id?: string;
      acknowledged_at: string;
      temperature_at_ack?: number | null;
    }>;
  }) {
    const dev = this.getDevice(params.deviceId);
    if (!dev) throw new Error('Unknown device');

    let syncedReadings = 0;
    let syncedAcks = 0;

    if (Array.isArray(params.readings)) {
      const sorted = [...params.readings].sort(
        (a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at)
      );
      for (const item of sorted) {
        this.ingestTelemetry({
          deviceId: dev.id,
          shipmentId: params.shipmentId,
          temperature: item.temperature,
          sensorConnected: item.sensor_connected !== false,
          isSimulated: false,
          timestamp: item.recorded_at,
          gps: item.gps,
          offlineQueued: true,
        });
        syncedReadings += 1;
      }
    }

    if (Array.isArray(params.acknowledgments)) {
      for (const ack of params.acknowledgments) {
        const res = this.acknowledgeAlert(
          ack.alert_id,
          ack.acknowledged_by,
          ack.acknowledged_driver_id,
          ack.acknowledged_at,
          ack.temperature_at_ack
        );
        if (res) syncedAcks += 1;
      }
    }

    dev.offline_queue_count = 0;
    this.persistSync();
    this.broadcastFullSync();
    return { syncedReadings, syncedAcks };
  }

  public addMedicine(input: Omit<MedicineProfile, 'id' | 'created_at'>): MedicineProfile {
    const profile: MedicineProfile = {
      ...input,
      id: `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      created_at: new Date().toISOString(),
    };
    this.db.medicines.push(profile);
    this.persistSync();
    this.broadcastFullSync();
    return profile;
  }

  public updateMedicine(id: string, patch: Partial<MedicineProfile>): MedicineProfile | null {
    const idx = this.db.medicines.findIndex((m) => m.id === id);
    if (idx === -1) return null;
    this.db.medicines[idx] = { ...this.db.medicines[idx], ...patch, id };
    this.persistSync();
    this.broadcastFullSync();
    return this.db.medicines[idx];
  }

  public deleteMedicine(id: string): { ok: boolean; error?: string } {
    const inUse = this.db.shipments.some((s) => s.medicine_id === id);
    if (inUse) {
      return { ok: false, error: 'Cannot delete medicine profile assigned to an existing shipment.' };
    }
    this.db.medicines = this.db.medicines.filter((m) => m.id !== id);
    this.persistSync();
    this.broadcastFullSync();
    return { ok: true };
  }

  public createShipment(
    input: Omit<ShipmentRecord, 'id' | 'created_at'> & { start_immediately?: boolean },
    actorName = 'Authority Dispatcher'
  ): ShipmentRecord {
    const originHub = findHubByName(input.origin);
    const destHub = findHubByName(input.destination);

    const originLat = input.origin_lat ?? originHub?.lat ?? 20.2961;
    const originLng = input.origin_lng ?? originHub?.lng ?? 85.8245;
    const destLat = input.destination_lat ?? destHub?.lat ?? 20.4625;
    const destLng = input.destination_lng ?? destHub?.lng ?? 85.883;

    const matchedDriver =
      (input.driver_id ? this.db.users.find((u) => u.id === input.driver_id) : undefined) ||
      this.db.users.find((u) => u.name.toLowerCase() === input.driver_name.toLowerCase() && u.role === 'driver');

    const { start_immediately: _unused, ...cleanInput } = input;
    void _unused;

    const shipment: ShipmentRecord = {
      ...cleanInput,
      id: `shp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      batch_number:
        typeof input.batch_number === 'string' && input.batch_number.trim()
          ? input.batch_number.trim().slice(0, 64)
          : `BATCH-${input.shipment_code.replace(/[^A-Z0-9]/gi, '').slice(-6).toUpperCase() || '2026'}`,
      dispatch_date: input.dispatch_date || input.start_time || new Date().toISOString(),
      organization_id: input.organization_id || this.db.organizations[0]?.id || 'org-ne-pharma-01',
      driver_id: matchedDriver?.id || input.driver_id,
      driver_phone: input.driver_phone || matchedDriver?.phone || '+91 99380 00000',
      origin_state: input.origin_state || originHub?.state || 'Odisha',
      origin_district: input.origin_district || originHub?.district || 'Khordha',
      origin_city: input.origin_city || originHub?.city || input.origin,
      destination_state: input.destination_state || destHub?.state || 'Odisha',
      destination_district: input.destination_district || destHub?.district || 'Cuttack',
      destination_city: input.destination_city || destHub?.city || input.destination,
      origin_lat: originLat,
      origin_lng: originLng,
      destination_lat: destLat,
      destination_lng: destLng,
      route_corridor: input.route_corridor || `${input.origin} → ${input.destination}`,
      terrain_type: input.terrain_type || 'Mountainous',
      progress_percent: input.status === 'In Transit' ? 5 : 0,
      estimated_distance_km: input.estimated_distance_km || haversineKm(originLat, originLng, destLat, destLng),
      gps_update_interval_seconds: input.gps_update_interval_seconds || 10,
      units_count: input.units_count || 1000,
      created_at: new Date().toISOString(),
    };

    this.db.shipments.unshift(shipment);
    if (shipment.status === 'In Transit') {
      this.db.active_shipment_id = shipment.id;
    }

    this.addTimelineEvent({
      shipment_id: shipment.id,
      event_type: 'CREATED',
      title: `Shipment ${shipment.shipment_code} Scheduled`,
      detail: `${shipment.origin} → ${shipment.destination} (${shipment.driver_name} · ${shipment.vehicle_id})`,
      actor_name: actorName,
      source: 'Dispatch Manifest',
    });

    this.ensurePassportForShipmentInternal(this.db, shipment, 'SYSTEM', actorName, 'authority');

    this.persistSync();
    this.broadcastFullSync();
    return shipment;
  }

  public updateShipment(id: string, patch: Partial<ShipmentRecord>): ShipmentRecord | null {
    const idx = this.db.shipments.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    this.db.shipments[idx] = { ...this.db.shipments[idx], ...patch, id };
    this.persistSync();
    this.broadcastFullSync();
    return this.db.shipments[idx];
  }

  public setActiveShipment(id: string): ShipmentRecord | null {
    const shp = this.db.shipments.find((s) => s.id === id);
    if (!shp) return null;
    this.db.active_shipment_id = shp.id;
    this.persistSync();
    this.broadcastFullSync();
    return shp;
  }

  public startShipment(id: string, actorName = 'Driver'): ShipmentRecord | null {
    const shp = this.db.shipments.find((s) => s.id === id);
    if (!shp) return null;
    const nowIso = new Date().toISOString();
    shp.status = 'In Transit';
    shp.start_time = shp.start_time || nowIso;
    shp.end_time = null;
    shp.progress_percent = Math.max(shp.progress_percent ?? 0, 5);
    this.db.active_shipment_id = shp.id;

    // Seed initial GPS coordinate at origin if device has no recent fix
    const dev = this.getDevice(shp.device_id);
    if (dev && shp.origin_lat && shp.origin_lng) {
      dev.connection_status = 'ONLINE';
      dev.last_seen = nowIso;
      if (dev.gps_module_connected !== false) {
        dev.gps_module_connected = true;
        dev.last_gps = {
          latitude: shp.origin_lat,
          longitude: shp.origin_lng,
          accuracy_m: 8,
          speed_kmh: 18,
          heading: 120,
          gps_fix: true,
          gps_status: 'LIVE',
          is_simulated: this.db.settings.operation_mode === 'DEMO',
          recorded_at: nowIso,
        };
        this.recordGpsPoint(shp, dev.id, dev.last_gps);
      }
    }

    this.addTimelineEvent({
      shipment_id: shp.id,
      event_type: 'STARTED',
      title: 'Transit Started',
      detail: `Departed ${shp.origin} toward ${shp.destination}.`,
      actor_name: actorName,
      created_at: nowIso,
    });

    this.persistSync();
    this.broadcastFullSync();
    return shp;
  }

  public endShipment(
    id: string,
    finalStatus: 'Delivered' | 'Completed' = 'Delivered',
    actorName = 'Driver'
  ): ShipmentRecord | null {
    const shp = this.db.shipments.find((s) => s.id === id);
    if (!shp) return null;
    const nowIso = new Date().toISOString();
    shp.status = finalStatus;
    shp.end_time = nowIso;
    shp.progress_percent = 100;

    for (const exc of this.db.excursions) {
      if (exc.shipment_id === shp.id && exc.end_time === null) {
        exc.end_time = nowIso;
        exc.duration_seconds = Math.max(
          1,
          Math.floor((Date.parse(nowIso) - Date.parse(exc.start_time)) / 1000)
        );
      }
    }

    const dev = this.getDevice(shp.device_id);
    if (dev) {
      const otherActiveUnack = this.db.alerts.some((a) => {
        if (a.device_id !== dev.id || a.severity !== 'CRITICAL' || a.acknowledged || a.alarm_status !== 'ACTIVE') {
          return false;
        }
        const linkedShp = this.db.shipments.find((s) => s.id === a.shipment_id);
        return Boolean(linkedShp && linkedShp.id !== shp.id && (linkedShp.status === 'In Transit' || linkedShp.status === 'Alert'));
      });
      if (!otherActiveUnack) {
        dev.buzzer_active = false;
      }
    }

    this.addTimelineEvent({
      shipment_id: shp.id,
      event_type: 'DELIVERED',
      title: `Shipment Marked ${finalStatus}`,
      detail: `Arrived at ${shp.destination}. Cold-chain log sealed.`,
      actor_name: actorName,
      created_at: nowIso,
    });

    this.persistSync();
    this.broadcastFullSync();
    return shp;
  }

  public acknowledgeAlert(
    id: string,
    by: string = 'Driver',
    driverId?: string | null,
    ackAtIso?: string,
    tempAtAck?: number | null
  ): AlertRecord | null {
    const alert = this.db.alerts.find((a) => a.id === id);
    if (!alert) return null;

    const nowIso = ackAtIso || new Date().toISOString();
    const dev = this.getDevice(alert.device_id);
    const ackTemp = tempAtAck !== undefined ? tempAtAck : dev?.current_temperature ?? alert.temperature;

    alert.acknowledged = true;
    alert.alarm_status = 'ACKNOWLEDGED';
    alert.acknowledged_by = by;
    alert.acknowledged_driver_id = driverId ?? null;
    alert.acknowledged_at = nowIso;
    alert.temperature_at_ack = ackTemp;

    if (dev) {
      dev.buzzer_active = false;
      dev.active_alarm_event_id = null;
      this.db.pending_commands[dev.id] = this.db.pending_commands[dev.id] || [];
      this.db.pending_commands[dev.id].push('SILENCE_BUZZER');
    }

    this.addTimelineEvent({
      shipment_id: alert.shipment_id,
      event_type: 'ALARM_ACK',
      title: 'Driver Acknowledged Temperature Alarm',
      detail: `Acknowledged by ${by} at ${ackTemp !== null && ackTemp !== undefined ? `${ackTemp.toFixed(1)}°C` : 'N/A'}. Repeating buzzer stopped; excursion monitoring continues.`,
      actor_name: by,
      created_at: nowIso,
    });

    this.onBroadcast('alarm:acknowledged', {
      alert_id: alert.id,
      shipment_id: alert.shipment_id,
      acknowledged_by: by,
      acknowledged_at: nowIso,
      temperature_at_ack: ackTemp,
    });

    this.persistSync();
    this.broadcastFullSync();
    return alert;
  }

  public reportDriverIssue(params: {
    shipmentId: string;
    driverId: string;
    driverName: string;
    category: DriverIssueReport['category'];
    message: string;
    latitude?: number | null;
    longitude?: number | null;
  }): DriverIssueReport {
    const nowIso = new Date().toISOString();
    const issue: DriverIssueReport = {
      id: `iss-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      shipment_id: params.shipmentId,
      driver_id: params.driverId,
      driver_name: params.driverName,
      category: params.category,
      message: params.message.trim().slice(0, 500),
      latitude: params.latitude ?? null,
      longitude: params.longitude ?? null,
      status: 'OPEN',
      created_at: nowIso,
    };

    this.db.driver_issues.unshift(issue);
    this.addTimelineEvent({
      shipment_id: params.shipmentId,
      event_type: 'ISSUE_REPORTED',
      title: `Driver Reported ${params.category.replaceAll('_', ' ')}`,
      detail: issue.message,
      actor_name: params.driverName,
      created_at: nowIso,
    });

    this.onBroadcast('issue:created', issue);
    this.persistSync();
    this.broadcastFullSync();
    return issue;
  }

  public resolveDriverIssue(issueId: string): DriverIssueReport | null {
    const issue = this.db.driver_issues.find((i) => i.id === issueId);
    if (!issue) return null;
    issue.status = 'RESOLVED';
    this.persistSync();
    this.broadcastFullSync();
    return issue;
  }

  public clearResolvedAlerts(): number {
    const before = this.db.alerts.length;
    this.db.alerts = this.db.alerts.filter(
      (a) => !a.acknowledged || a.severity === 'CRITICAL'
    );
    const removed = before - this.db.alerts.length;
    this.persistSync();
    this.broadcastFullSync();
    return removed;
  }

  public sendDeviceCommand(deviceId: string, command: string) {
    const dev = this.getDevice(deviceId);
    if (!dev) return null;
    const nowIso = new Date().toISOString();
    dev.last_command = command;
    dev.last_command_at = nowIso;

    this.db.pending_commands[dev.id] = this.db.pending_commands[dev.id] || [];
    this.db.pending_commands[dev.id].push(command);

    switch (command) {
      case 'CONNECT':
        dev.connection_status = 'ONLINE';
        dev.sensor_connected = true;
        dev.last_seen = nowIso;
        dev.wifi_status =
          this.db.settings.operation_mode === 'DEMO'
            ? 'Simulated Link (Demo Mode)'
            : 'Awaiting ESP32 HTTP Heartbeat';
        break;
      case 'DISCONNECT':
        dev.connection_status = 'OFFLINE';
        dev.sensor_connected = false;
        dev.buzzer_active = false;
        dev.red_led_active = false;
        dev.green_led_active = false;
        dev.wifi_status = 'Disconnected';
        break;
      case 'TEST_BUZZER':
        dev.buzzer_active = !dev.buzzer_active;
        break;
      case 'SILENCE_BUZZER':
        dev.buzzer_active = false;
        break;
      case 'TEST_RED_LED':
        dev.red_led_active = !dev.red_led_active;
        break;
      case 'TEST_GREEN_LED':
        dev.green_led_active = !dev.green_led_active;
        break;
      case 'TEST_SENSOR':
        if (dev.connection_status !== 'OFFLINE') {
          dev.sensor_connected = true;
          dev.last_seen = nowIso;
        }
        break;
      case 'TOGGLE_GPS':
        dev.gps_module_connected = !dev.gps_module_connected;
        if (dev.last_gps) {
          dev.last_gps = {
            ...dev.last_gps,
            gps_fix: Boolean(dev.gps_module_connected),
            gps_status: dev.gps_module_connected ? 'LIVE' : 'UNAVAILABLE',
          };
        }
        break;
      case 'REFRESH':
        if (dev.connection_status !== 'OFFLINE' && this.db.settings.operation_mode === 'DEMO') {
          dev.last_seen = nowIso;
          dev.connection_status = dev.sensor_connected ? 'ONLINE' : 'SENSOR_DISCONNECTED';
        }
        break;
      default:
        break;
    }

    this.persistSync();
    this.broadcastFullSync();
    return dev;
  }

  public consumePendingCommands(deviceId: string): string[] {
    const cmds = this.db.pending_commands[deviceId] || [];
    this.db.pending_commands[deviceId] = [];
    if (cmds.length > 0) {
      this.persistSync();
    }
    return cmds;
  }

  public updateDevice(deviceId: string, patch: Partial<DeviceRecord>) {
    const dev = this.getDevice(deviceId);
    if (!dev) return null;
    Object.assign(dev, patch, { id: deviceId });
    this.persistSync();
    this.broadcastFullSync();
    return dev;
  }

  public updateSettings(patch: Partial<SystemSettings>) {
    const nextPatch = { ...patch };
    if (nextPatch.alarm_repeat_interval_seconds !== undefined) {
      const clampedAlarm = Math.max(20, Math.min(120, Math.round(Number(nextPatch.alarm_repeat_interval_seconds) || 20)));
      nextPatch.alarm_repeat_interval_seconds = clampedAlarm;
      for (const dev of this.db.devices) {
        dev.alarm_repeat_interval_seconds = clampedAlarm;
      }
    }
    this.db.settings = { ...this.db.settings, ...nextPatch };
    if (nextPatch.operation_mode === 'LIVE_IOT') {
      this.db.settings.demo_auto_drift = false;
      for (const dev of this.db.devices) {
        if (dev.wifi_status.includes('Simulated')) {
          dev.wifi_status = 'Awaiting ESP32 Wi-Fi HTTP POST';
        }
      }
    } else if (nextPatch.operation_mode === 'DEMO') {
      const dev = this.db.devices[0];
      if (dev) {
        dev.connection_status = 'ONLINE';
        dev.sensor_connected = true;
        dev.wifi_status = 'Simulated Link (Demo Mode)';
        dev.last_seen = new Date().toISOString();
      }
    }
    this.persistSync();
    this.broadcastFullSync();
    return this.db.settings;
  }

  public broadcastFullSync() {
    this.onBroadcast('state:sync');
  }

  // ==========================================================================
  // Digital Evidence Passport Module
  // ==========================================================================

  private generateUniquePassportId(db: PersistedDatabase): string {
    const year = new Date().getFullYear();
    for (let i = 0; i < 20; i++) {
      const candidate = `DEP-${year}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      if (!(db.passports || []).some((p) => p.id === candidate)) {
        return candidate;
      }
    }
    return `DEP-${year}-${Date.now().toString(36).toUpperCase()}`;
  }

  private deriveBatchNumber(shipment: ShipmentRecord): string {
    if (shipment.batch_number && shipment.batch_number.trim()) {
      return shipment.batch_number.trim();
    }
    const clean = shipment.shipment_code.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    return `LOT-${clean || shipment.id.toUpperCase()}`;
  }

  private appendPassportAuditInternal(
    db: PersistedDatabase,
    entry: Omit<PassportAuditRecord, 'id' | 'created_at'> & { created_at?: string }
  ): PassportAuditRecord {
    db.passport_audit_logs = db.passport_audit_logs || [];
    const record: PassportAuditRecord = {
      id: `paud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      passport_id: entry.passport_id,
      shipment_id: entry.shipment_id,
      event_type: entry.event_type,
      actor_id: entry.actor_id,
      actor_name: entry.actor_name,
      actor_role: entry.actor_role,
      summary: entry.summary,
      previous_value: entry.previous_value,
      new_value: entry.new_value,
      created_at: entry.created_at || new Date().toISOString(),
    };
    db.passport_audit_logs.push(record);
    return record;
  }

  private computeEvidenceSnapshotFromDb(
    db: PersistedDatabase,
    shipment: ShipmentRecord
  ): PassportEvidenceSnapshot {
    const medicine = db.medicines.find((m) => m.id === shipment.medicine_id) || null;
    const minT = medicine?.min_temperature ?? 2.0;
    const maxT = medicine?.max_temperature ?? 8.0;
    const margin = medicine?.warning_margin ?? 0.5;
    const rangeLabel = medicine?.recommended_range || `${minT.toFixed(1)}°C to ${maxT.toFixed(1)}°C`;

    const readings = db.readings
      .filter((r) => r.shipment_id === shipment.id)
      .sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at));

    let measuredLive = 0;
    let simulated = 0;
    let manual = 0;
    let missingOrError = 0;
    const validTemps: number[] = [];

    for (const r of readings) {
      if (!r.sensor_connected || r.temperature === null || !Number.isFinite(r.temperature)) {
        missingOrError += 1;
        continue;
      }
      validTemps.push(r.temperature);
      if (r.source_type === 'MANUAL_ENTRY') {
        manual += 1;
      } else if (r.source_type === 'SENSOR_SIMULATED' || r.is_simulated) {
        simulated += 1;
      } else {
        measuredLive += 1;
      }
    }

    const staleTimeout = db.settings.stale_timeout_seconds ?? 20;
    const gapThresholdSec = Math.max(staleTimeout * 3, 600);
    const dataGaps: PassportTemperatureGap[] = [];
    for (let i = 1; i < readings.length; i++) {
      const prevMs = Date.parse(readings[i - 1].recorded_at);
      const currMs = Date.parse(readings[i].recorded_at);
      if (!Number.isFinite(prevMs) || !Number.isFinite(currMs)) continue;
      const diffSec = Math.floor((currMs - prevMs) / 1000);
      if (diffSec > gapThresholdSec) {
        dataGaps.push({
          start_at: readings[i - 1].recorded_at,
          end_at: readings[i].recorded_at,
          gap_seconds: diffSec,
          reason: `Telemetry interval gap of ${Math.round(diffSec / 60)} min exceeded ${Math.round(gapThresholdSec / 60)} min threshold`,
        });
      }
    }

    const anomalies: PassportAnomalyItem[] = [];
    for (const exc of db.excursions.filter((e) => e.shipment_id === shipment.id)) {
      anomalies.push({
        id: `anom-exc-${exc.id}`,
        type: 'EXCURSION',
        severity: 'CRITICAL',
        title:
          exc.direction === 'ABOVE_MAX'
            ? `Temperature Above ${maxT.toFixed(1)}°C Limit`
            : `Temperature Below ${minT.toFixed(1)}°C Limit`,
        detail: `Peak ${exc.max_temperature.toFixed(1)}°C / Low ${exc.min_temperature.toFixed(1)}°C for ${exc.duration_seconds}s`,
        temperature: exc.direction === 'ABOVE_MAX' ? exc.max_temperature : exc.min_temperature,
        recorded_at: exc.start_time,
      });
    }

    for (const alt of db.alerts.filter((a) => a.shipment_id === shipment.id)) {
      if (alt.severity === 'CRITICAL' && anomalies.some((x) => x.recorded_at === alt.created_at)) {
        continue;
      }
      anomalies.push({
        id: `anom-alt-${alt.id}`,
        type:
          alt.severity === 'ERROR'
            ? 'SENSOR_ERROR'
            : alt.severity === 'CRITICAL'
            ? 'EXCURSION'
            : 'WARNING',
        severity: alt.severity,
        title: alt.alert_type.replaceAll('_', ' '),
        detail: alt.message,
        temperature: alt.temperature,
        recorded_at: alt.created_at,
      });
    }

    for (const gap of dataGaps) {
      anomalies.push({
        id: `anom-gap-${gap.start_at}`,
        type: 'SENSOR_GAP',
        severity: 'WARNING',
        title: 'Sensor Telemetry Gap Detected',
        detail: gap.reason,
        temperature: null,
        recorded_at: gap.start_at,
      });
    }

    anomalies.sort((a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at));

    const totalReadings = readings.length;
    let completeness = 0;
    if (totalReadings > 0) {
      const validRatio = validTemps.length / totalReadings;
      const gapPenalty = Math.min(35, dataGaps.length * 10);
      const countBonus = totalReadings >= 15 ? 1 : totalReadings / 15;
      completeness = Math.max(0, Math.min(100, Math.round(validRatio * countBonus * 100 - gapPenalty)));
    }

    const avgTemp =
      validTemps.length > 0
        ? Number((validTemps.reduce((acc, v) => acc + v, 0) / validTemps.length).toFixed(2))
        : null;

    return {
      min_recorded_temp: validTemps.length > 0 ? Number(Math.min(...validTemps).toFixed(1)) : null,
      max_recorded_temp: validTemps.length > 0 ? Number(Math.max(...validTemps).toFixed(1)) : null,
      avg_recorded_temp: avgTemp,
      total_readings: totalReadings,
      measured_live_count: measuredLive,
      simulated_count: simulated,
      manual_entry_count: manual,
      missing_or_error_count: missingOrError,
      data_completeness_percent: completeness,
      data_gaps: dataGaps,
      anomalies,
      product_min_temp: minT,
      product_max_temp: maxT,
      product_warning_margin: margin,
      product_range_label: rangeLabel,
    };
  }

  private ensurePassportForShipmentInternal(
    db: PersistedDatabase,
    shipment: ShipmentRecord,
    actorId: string,
    actorName: string,
    actorRole: UserRole | 'SYSTEM'
  ): { passport: DigitalEvidencePassport; created: boolean } {
    db.passports = db.passports || [];
    const existing = db.passports.find((p) => p.shipment_id === shipment.id);
    if (existing) {
      // Keep non-verification reference fields synchronized with shipment updates
      const med = db.medicines.find((m) => m.id === shipment.medicine_id);
      existing.shipment_code = shipment.shipment_code;
      existing.product_id = shipment.medicine_id;
      existing.product_name = med?.medicine_name ?? existing.product_name;
      existing.batch_number = shipment.batch_number || existing.batch_number;
      existing.origin = shipment.origin;
      existing.destination = shipment.destination;
      existing.dispatch_date = shipment.dispatch_date || shipment.start_time || existing.dispatch_date;
      existing.expected_delivery_date = shipment.estimated_delivery || existing.expected_delivery_date;
      return { passport: existing, created: false };
    }

    const med = db.medicines.find((m) => m.id === shipment.medicine_id);
    const evidence = this.computeEvidenceSnapshotFromDb(db, shipment);
    const docsCount = (db.passport_documents || []).filter((d) => d.shipment_id === shipment.id).length;

    let initialStatus: PassportVerificationStatus = 'PENDING_REVIEW';
    if (evidence.total_readings === 0 && docsCount === 0) {
      initialStatus = 'INCOMPLETE_DATA';
    } else if (evidence.data_completeness_percent < 50 || evidence.missing_or_error_count > 0) {
      initialStatus = 'PARTIALLY_VERIFIED';
    }

    const nowIso = new Date().toISOString();
    const passport: DigitalEvidencePassport = {
      id: this.generateUniquePassportId(db),
      shipment_id: shipment.id,
      shipment_code: shipment.shipment_code,
      product_id: shipment.medicine_id,
      product_name: med?.medicine_name ?? 'Pharmaceutical Cold-Chain Cargo',
      batch_number: this.deriveBatchNumber(shipment),
      origin: shipment.origin,
      destination: shipment.destination,
      dispatch_date: shipment.dispatch_date || shipment.start_time || shipment.created_at,
      expected_delivery_date: shipment.estimated_delivery,
      verification_status: initialStatus,
      verified_by_id: null,
      verified_by_name: null,
      verified_at: null,
      verification_notes: null,
      ai_summary: null,
      qr_token: crypto.randomBytes(18).toString('base64url'),
      created_at: shipment.created_at || nowIso,
      updated_at: nowIso,
      created_by: actorName,
    };

    db.passports.unshift(passport);
    this.appendPassportAuditInternal(db, {
      passport_id: passport.id,
      shipment_id: shipment.id,
      event_type: 'PASSPORT_CREATED',
      actor_id: actorId,
      actor_name: actorName,
      actor_role: actorRole,
      summary: `Digital Evidence Passport ${passport.id} generated for shipment ${shipment.shipment_code}`,
      previous_value: null,
      new_value: initialStatus,
      created_at: passport.created_at,
    });

    return { passport, created: true };
  }

  private ensureAllShipmentPassportsInDb(
    db: PersistedDatabase,
    actorId: string,
    actorName: string,
    actorRole: UserRole | 'SYSTEM'
  ) {
    for (const shipment of db.shipments) {
      this.ensurePassportForShipmentInternal(db, shipment, actorId, actorName, actorRole);
    }
  }

  public ensurePassportForShipment(
    shipmentId: string,
    actorId: string,
    actorName: string,
    actorRole: UserRole
  ): { passport: DigitalEvidencePassport; created: boolean } | null {
    const shipment = this.getShipment(shipmentId);
    if (!shipment) return null;
    const res = this.ensurePassportForShipmentInternal(this.db, shipment, actorId, actorName, actorRole);
    if (res.created) {
      this.persistSync();
      this.broadcastFullSync();
    }
    return res;
  }

  private buildPassportSummariesFromDb(db: PersistedDatabase): PassportSummaryItem[] {
    return (db.passports || []).map((passport) => {
      const shipment = db.shipments.find((s) => s.id === passport.shipment_id);
      const evidence = shipment
        ? this.computeEvidenceSnapshotFromDb(db, shipment)
        : {
            min_recorded_temp: null,
            max_recorded_temp: null,
            avg_recorded_temp: null,
            total_readings: 0,
            measured_live_count: 0,
            simulated_count: 0,
            manual_entry_count: 0,
            missing_or_error_count: 0,
            data_completeness_percent: 0,
            data_gaps: [],
            anomalies: [],
            product_min_temp: 2,
            product_max_temp: 8,
            product_warning_margin: 0.5,
            product_range_label: '2.0°C to 8.0°C',
          };
      const documentsCount = (db.passport_documents || []).filter((d) => d.passport_id === passport.id).length;
      const auditCount = (db.passport_audit_logs || []).filter((a) => a.passport_id === passport.id).length;
      return {
        passport,
        shipment_status: shipment?.status ?? 'Scheduled',
        device_id: shipment?.device_id ?? 'UNASSIGNED',
        evidence,
        documents_count: documentsCount,
        audit_count: auditCount,
      };
    });
  }

  public listPassportSummariesForSession(session: AuthSession): PassportSummaryItem[] {
    const all = this.buildPassportSummariesFromDb(this.db);
    if (isAuthorityRole(session.role)) {
      return all;
    }
    return all.filter((item) => this.isShipmentAssignedToDriver(item.passport.shipment_id, session));
  }

  public findPassportByIdOrShipment(idOrCode: string): DigitalEvidencePassport | undefined {
    const norm = idOrCode.trim().toLowerCase();
    return (this.db.passports || []).find(
      (p) =>
        p.id.toLowerCase() === norm ||
        p.shipment_id.toLowerCase() === norm ||
        p.shipment_code.toLowerCase() === norm
    );
  }

  private buildPassportJourney(passport: DigitalEvidencePassport): PassportJourneyEvent[] {
    const events: PassportJourneyEvent[] = [];
    const shipment = this.getShipment(passport.shipment_id);

    for (const tl of this.db.timeline.filter((t) => t.shipment_id === passport.shipment_id)) {
      events.push({
        id: tl.id,
        event_type: tl.event_type,
        title: tl.title,
        detail: tl.detail,
        timestamp: tl.created_at,
        source: tl.source || (tl.actor_name.startsWith('MTG-') ? 'IoT Sensor Telemetry' : 'Operations Log'),
        actor: tl.actor_name,
        is_verified_observation: true,
      });
    }

    // Include temperature telemetry reception summary if readings exist
    const readings = this.db.readings
      .filter((r) => r.shipment_id === passport.shipment_id)
      .sort((a, b) => Date.parse(a.recorded_at) - Date.parse(b.recorded_at));
    if (readings.length > 0) {
      const first = readings[0];
      const last = readings[readings.length - 1];
      events.push({
        id: `jrn-readings-${passport.shipment_id}`,
        event_type: 'TEMPERATURE_READINGS_RECEIVED',
        title: `Temperature Telemetry Window (${readings.length} readings)`,
        detail: `Recorded from ${first.recorded_at} to ${last.recorded_at} via ${first.device_id}.`,
        timestamp: first.recorded_at,
        source: first.is_simulated ? 'Demo Telemetry Engine' : 'ESP32 Hardware Probe',
        actor: first.device_id,
        is_verified_observation: !first.is_simulated,
      });
    }

    // Include driver field reports (delays, roadblocks, reefer issues)
    for (const iss of this.db.driver_issues.filter((i) => i.shipment_id === passport.shipment_id)) {
      events.push({
        id: `jrn-iss-${iss.id}`,
        event_type: iss.category === 'ROAD_LANDSLIDE' ? 'DELAY_EVENT' : 'RISK_ALERT',
        title: `Driver Field Event: ${iss.category.replaceAll('_', ' ')}`,
        detail: iss.message,
        timestamp: iss.created_at,
        source: 'Driver Mobile Portal',
        actor: iss.driver_name,
        is_verified_observation: true,
      });
    }

    // Include passport audit events for creation, evidence uploads, and human verification
    for (const aud of (this.db.passport_audit_logs || []).filter((a) => a.passport_id === passport.id)) {
      if (['EVIDENCE_UPLOADED', 'VERIFICATION_ACTION', 'REVIEW_DECISION', 'PASSPORT_CREATED'].includes(aud.event_type)) {
        events.push({
          id: `jrn-aud-${aud.id}`,
          event_type: aud.event_type,
          title: aud.event_type.replaceAll('_', ' '),
          detail: aud.summary,
          timestamp: aud.created_at,
          source: 'Digital Evidence Passport Audit',
          actor: aud.actor_name,
          is_verified_observation: true,
        });
      }
    }

    // Sort strictly chronologically (oldest -> newest)
    events.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

    if (events.length === 0 && shipment) {
      events.push({
        id: `jrn-fallback-${shipment.id}`,
        event_type: 'CREATED',
        title: `Shipment ${shipment.shipment_code} Registered`,
        detail: `${shipment.origin} → ${shipment.destination}`,
        timestamp: shipment.created_at,
        source: 'MediTemp Registry',
        actor: passport.created_by,
        is_verified_observation: true,
      });
    }

    return events;
  }

  public getPassportDetailForSession(
    idOrShipment: string,
    session: AuthSession,
    originBaseUrl: string
  ): { ok: true; detail: ReturnType<MediTempStore['composePassportDetail']> } | { ok: false; status: 403 | 404; error: string } {
    const passport = this.findPassportByIdOrShipment(idOrShipment);
    if (!passport) {
      return { ok: false, status: 404, error: 'Digital Evidence Passport not found' };
    }
    if (!this.isShipmentAssignedToDriver(passport.shipment_id, session)) {
      return { ok: false, status: 403, error: 'Access denied for this shipment passport' };
    }
    return {
      ok: true,
      detail: this.composePassportDetail(passport, originBaseUrl),
    };
  }

  private composePassportDetail(passport: DigitalEvidencePassport, originBaseUrl: string) {
    const shipment = this.getShipment(passport.shipment_id)!;
    const medicine = this.getMedicine(shipment.medicine_id) || null;
    const rawDev = this.getDevice(shipment.device_id);
    const device = rawDev
      ? (() => {
          const { device_token_hash: _tok, ...rest } = rawDev;
          void _tok;
          return rest;
        })()
      : null;

    const readings = this.db.readings
      .filter((r) => r.shipment_id === shipment.id)
      .sort((a, b) => Date.parse(b.recorded_at) - Date.parse(a.recorded_at));
    const excursions = this.db.excursions.filter((e) => e.shipment_id === shipment.id);
    const alerts = this.db.alerts.filter((a) => a.shipment_id === shipment.id);
    const evidence = this.computeEvidenceSnapshotFromDb(this.db, shipment);
    const journey = this.buildPassportJourney(passport);
    const documents = (this.db.passport_documents || [])
      .filter((d) => d.passport_id === passport.id)
      .map(({ storage_key: _sk, ...rest }) => {
        void _sk;
        return rest;
      });
    const auditLogs = (this.db.passport_audit_logs || [])
      .filter((a) => a.passport_id === passport.id)
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));

    const cleanOrigin = originBaseUrl.replace(/\/+$/, '');
    const verificationUrl = `${cleanOrigin}/passport/verify/${encodeURIComponent(passport.id)}?t=${encodeURIComponent(passport.qr_token)}`;

    return {
      passport,
      shipment,
      medicine,
      device,
      readings,
      excursions,
      alerts,
      evidence,
      journey,
      documents,
      audit_logs: auditLogs,
      verification_url: verificationUrl,
    };
  }

  /**
   * Strictly server-side projected public-safe QR verification view.
   * Never exposes product name, batch number, shipment code, driver PII, GPS coordinates, documents, or audit actors.
   */
  public getPublicPassportProjection(
    passportId: string,
    qrToken: string
  ): { ok: true; view: PublicSafePassportView } | { ok: false; status: 403 | 404; error: string } {
    const passport = (this.db.passports || []).find((p) => p.id.toLowerCase() === passportId.trim().toLowerCase());
    if (!passport) {
      return { ok: false, status: 404, error: 'Passport not found' };
    }
    if (!qrToken || !safeCompareSecret(qrToken.trim(), passport.qr_token)) {
      return { ok: false, status: 403, error: 'Valid QR verification token is required' };
    }

    const shipment = this.getShipment(passport.shipment_id);
    if (!shipment) {
      return { ok: false, status: 404, error: 'Linked shipment unavailable' };
    }

    const evidence = this.computeEvidenceSnapshotFromDb(this.db, shipment);
    const docsCount = (this.db.passport_documents || []).filter((d) => d.passport_id === passport.id).length;

    const statusMeta: Record<PassportVerificationStatus, { label: string; description: string }> = {
      VERIFIED: {
        label: 'Verified',
        description: 'Supporting cold-chain evidence has been checked by an authorized QA reviewer.',
      },
      PARTIALLY_VERIFIED: {
        label: 'Partially Verified',
        description: 'Some cold-chain evidence is recorded, but telemetry gaps or review items remain.',
      },
      PENDING_REVIEW: {
        label: 'Pending Review',
        description: 'Telemetry and journey records are awaiting authorized human QA review.',
      },
      INCOMPLETE_DATA: {
        label: 'Incomplete Data',
        description: 'Insufficient evidence currently available to establish complete shipment history.',
      },
    };

    const tempStatus: PublicSafePassportView['temperature_evidence_status'] =
      evidence.total_readings === 0 || evidence.data_completeness_percent < 40
        ? 'INCOMPLETE_DATA'
        : evidence.anomalies.some((a) => a.severity === 'CRITICAL')
        ? 'ANOMALY_DETECTED'
        : 'WITHIN_RANGE';

    return {
      ok: true,
      view: {
        passport_id: passport.id,
        verification_status: passport.verification_status,
        status_label: statusMeta[passport.verification_status].label,
        status_description: statusMeta[passport.verification_status].description,
        transit_status: shipment.status,
        origin_region: shipment.origin_state || 'Eastern India',
        destination_region: shipment.destination_state || 'Eastern India',
        dispatch_date: passport.dispatch_date,
        expected_delivery_date: passport.expected_delivery_date,
        verified_at: passport.verified_at ?? null,
        temperature_evidence_status: tempStatus,
        data_completeness_percent: evidence.data_completeness_percent,
        total_readings_logged: evidence.total_readings,
        anomalies_detected_count: evidence.anomalies.length,
        documents_attached_count: docsCount,
        requires_authentication_for_full_passport: true,
        public_notice:
          'Public QR summary intentionally omits confidential product, batch, shipment, route, and operator details. Sign in as an authorized MediTemp Guardian user to inspect full records.',
      },
    };
  }

  public recordPassportMilestone(params: {
    passportId: string;
    eventType: 'PACKED' | 'DISPATCH_CONFIRMED' | 'ROUTE_CHANGE' | 'DELAY_EVENT';
    title: string;
    detail: string;
    actorId: string;
    actorName: string;
    actorRole: UserRole;
  }): { ok: true; passport: DigitalEvidencePassport } | { ok: false; status: 404; error: string } {
    const passport = (this.db.passports || []).find((p) => p.id === params.passportId);
    if (!passport) return { ok: false, status: 404, error: 'Passport not found' };

    const nowIso = new Date().toISOString();
    this.addTimelineEvent({
      shipment_id: passport.shipment_id,
      event_type: params.eventType,
      title: params.title.trim().slice(0, 120),
      detail: params.detail.trim().slice(0, 500),
      actor_name: params.actorName,
      actor_role: params.actorRole,
      source: 'Authorized Operations Entry',
      created_at: nowIso,
    });

    if (params.eventType === 'DISPATCH_CONFIRMED') {
      passport.dispatch_date = passport.dispatch_date || nowIso;
    }
    passport.updated_at = nowIso;

    this.appendPassportAuditInternal(this.db, {
      passport_id: passport.id,
      shipment_id: passport.shipment_id,
      event_type: 'MILESTONE_RECORDED',
      actor_id: params.actorId,
      actor_name: params.actorName,
      actor_role: params.actorRole,
      summary: `${params.eventType.replaceAll('_', ' ')}: ${params.title.trim().slice(0, 120)}`,
      previous_value: null,
      new_value: params.eventType,
      created_at: nowIso,
    });

    this.persistSync();
    this.broadcastFullSync();
    return { ok: true, passport };
  }

  public recordManualTemperatureEvidence(params: {
    passportId: string;
    temperature: number;
    recordedAt?: string;
    notes?: string;
    actorId: string;
    actorName: string;
    actorRole: UserRole;
  }): { ok: true; reading: TemperatureReading } | { ok: false; status: 400 | 404; error: string } {
    const passport = (this.db.passports || []).find((p) => p.id === params.passportId);
    if (!passport) return { ok: false, status: 404, error: 'Passport not found' };
    const shipment = this.getShipment(passport.shipment_id);
    if (!shipment) return { ok: false, status: 404, error: 'Shipment not found' };
    const medicine = this.getMedicine(shipment.medicine_id) || null;

    const ts =
      params.recordedAt && Number.isFinite(Date.parse(params.recordedAt))
        ? new Date(params.recordedAt).toISOString()
        : new Date().toISOString();

    const evalRes = evaluateTemperatureSafety({
      temperature: params.temperature,
      sensorConnected: true,
      lastTimestamp: ts,
      staleTimeoutSeconds: 86400 * 365,
      profile: medicine,
      deviceConnectionStatus: 'ONLINE',
      nowMs: Date.parse(ts),
    });

    const reading: TemperatureReading = {
      id: `rd-man-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      device_id: `MANUAL-${params.actorId}`,
      shipment_id: shipment.id,
      medicine_id: medicine?.id,
      temperature: Number(params.temperature.toFixed(1)),
      status: evalRes.status,
      sensor_connected: true,
      is_simulated: false,
      source_type: 'MANUAL_ENTRY',
      recorded_at: ts,
    };

    this.db.readings.push(reading);
    passport.updated_at = new Date().toISOString();

    this.appendPassportAuditInternal(this.db, {
      passport_id: passport.id,
      shipment_id: shipment.id,
      event_type: 'PASSPORT_UPDATED',
      actor_id: params.actorId,
      actor_name: params.actorName,
      actor_role: params.actorRole,
      summary: `Manual temperature log recorded: ${reading.temperature}°C (${params.notes?.trim() || 'Calibration / backup probe check'})`,
      previous_value: null,
      new_value: `${reading.temperature}°C @ ${ts}`,
    });

    this.persistSync();
    this.broadcastFullSync();
    return { ok: true, reading };
  }

  public attachPassportDocument(params: {
    passportId: string;
    documentType: PassportDocumentType;
    originalFileName: string;
    mimeType: string;
    buffer: Buffer;
    notes?: string;
    actorId: string;
    actorName: string;
    actorRole: UserRole;
  }): { ok: true; document: Omit<EvidenceDocumentRecord, 'storage_key'> } | { ok: false; status: 400 | 404; error: string } {
    const passport = (this.db.passports || []).find((p) => p.id === params.passportId);
    if (!passport) return { ok: false, status: 404, error: 'Passport not found' };

    if (!fs.existsSync(PASSPORT_DOCS_DIR)) {
      fs.mkdirSync(PASSPORT_DOCS_DIR, { recursive: true });
    }

    const safeExtMap: Record<string, string> = {
      'application/pdf': '.pdf',
      'image/png': '.png',
      'image/jpeg': '.jpg',
      'text/plain': '.txt',
      'text/csv': '.csv',
      'application/json': '.json',
    };
    const ext = safeExtMap[params.mimeType] || '.bin';
    const docId = `doc-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const storageKey = `${docId}${ext}`;
    const resolvedTarget = path.resolve(PASSPORT_DOCS_DIR, storageKey);
    if (!resolvedTarget.startsWith(PASSPORT_DOCS_DIR + path.sep)) {
      return { ok: false, status: 400, error: 'Invalid storage path' };
    }

    fs.writeFileSync(resolvedTarget, params.buffer);
    const checksum = crypto.createHash('sha256').update(params.buffer).digest('hex');
    const sanitizedName = params.originalFileName
      .replace(/[^a-zA-Z0-9._\- ]+/g, '_')
      .trim()
      .slice(0, 120) || `evidence${ext}`;

    const nowIso = new Date().toISOString();
    const record: EvidenceDocumentRecord = {
      id: docId,
      passport_id: passport.id,
      shipment_id: passport.shipment_id,
      document_type: params.documentType,
      file_name: sanitizedName,
      mime_type: params.mimeType,
      file_size_bytes: params.buffer.length,
      storage_key: storageKey,
      sha256_checksum: checksum,
      notes: params.notes?.trim().slice(0, 300),
      uploaded_by_id: params.actorId,
      uploaded_by_name: params.actorName,
      uploaded_at: nowIso,
    };

    this.db.passport_documents = this.db.passport_documents || [];
    this.db.passport_documents.unshift(record);
    passport.updated_at = nowIso;

    this.appendPassportAuditInternal(this.db, {
      passport_id: passport.id,
      shipment_id: passport.shipment_id,
      event_type: 'EVIDENCE_UPLOADED',
      actor_id: params.actorId,
      actor_name: params.actorName,
      actor_role: params.actorRole,
      summary: `Uploaded ${params.documentType.replaceAll('_', ' ')}: ${sanitizedName} (${checksum.slice(0, 12)}…)`,
      previous_value: null,
      new_value: `${sanitizedName} [${params.documentType}]`,
      created_at: nowIso,
    });

    this.persistSync();
    this.broadcastFullSync();
    const { storage_key: _sk, ...publicDoc } = record;
    void _sk;
    return { ok: true, document: publicDoc };
  }

  public getPassportDocumentForDownload(
    passportId: string,
    docId: string,
    session: AuthSession
  ):
    | { ok: true; filePath: string; document: EvidenceDocumentRecord }
    | { ok: false; status: 403 | 404; error: string } {
    const passport = (this.db.passports || []).find((p) => p.id === passportId);
    if (!passport) return { ok: false, status: 404, error: 'Passport not found' };
    if (!this.isShipmentAssignedToDriver(passport.shipment_id, session)) {
      return { ok: false, status: 403, error: 'Unauthorized document access' };
    }
    const doc = (this.db.passport_documents || []).find(
      (d) => d.id === docId && d.passport_id === passport.id
    );
    if (!doc) return { ok: false, status: 404, error: 'Document not found' };

    const resolvedPath = path.resolve(PASSPORT_DOCS_DIR, doc.storage_key);
    if (!resolvedPath.startsWith(PASSPORT_DOCS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      return { ok: false, status: 404, error: 'Document file missing on server storage' };
    }
    return { ok: true, filePath: resolvedPath, document: doc };
  }

  public submitPassportVerification(params: {
    passportId: string;
    status: PassportVerificationStatus;
    notes: string;
    actorId: string;
    actorName: string;
    actorRole: UserRole;
  }): { ok: true; passport: DigitalEvidencePassport } | { ok: false; status: 400 | 404; error: string } {
    const passport = (this.db.passports || []).find((p) => p.id === params.passportId);
    if (!passport) return { ok: false, status: 404, error: 'Passport not found' };
    const shipment = this.getShipment(passport.shipment_id);
    if (!shipment) return { ok: false, status: 404, error: 'Shipment not found' };

    const evidence = this.computeEvidenceSnapshotFromDb(this.db, shipment);
    const docsCount = (this.db.passport_documents || []).filter((d) => d.passport_id === passport.id).length;

    if (params.status === 'VERIFIED' && evidence.total_readings === 0 && docsCount === 0) {
      return {
        ok: false,
        status: 400,
        error: 'Cannot mark passport as Verified without recorded temperature telemetry or attached supporting documents.',
      };
    }

    const nowIso = new Date().toISOString();
    const prevStatus = passport.verification_status;
    passport.verification_status = params.status;
    passport.verified_by_id = params.actorId;
    passport.verified_by_name = params.actorName;
    passport.verified_at = nowIso;
    passport.verification_notes = params.notes.trim().slice(0, 600);
    passport.updated_at = nowIso;

    this.addTimelineEvent({
      shipment_id: passport.shipment_id,
      event_type: 'VERIFICATION_ACTION',
      title: `QA Review Decision: ${params.status.replaceAll('_', ' ')}`,
      detail: passport.verification_notes || `Updated status from ${prevStatus} to ${params.status}.`,
      actor_name: params.actorName,
      actor_role: params.actorRole,
      source: 'Authorized QA Verification',
      created_at: nowIso,
    });

    this.appendPassportAuditInternal(this.db, {
      passport_id: passport.id,
      shipment_id: passport.shipment_id,
      event_type: 'REVIEW_DECISION',
      actor_id: params.actorId,
      actor_name: params.actorName,
      actor_role: params.actorRole,
      summary: `Verification status changed from ${prevStatus} to ${params.status}${passport.verification_notes ? ` — ${passport.verification_notes}` : ''}`,
      previous_value: prevStatus,
      new_value: params.status,
      created_at: nowIso,
    });

    this.persistSync();
    this.broadcastFullSync();
    return { ok: true, passport };
  }

  public savePassportAiSummary(params: {
    passportId: string;
    summary: PassportAiSummary;
    actorId: string;
    actorName: string;
    actorRole: UserRole;
  }): DigitalEvidencePassport | null {
    const passport = (this.db.passports || []).find((p) => p.id === params.passportId);
    if (!passport) return null;
    const prevModel = passport.ai_summary
      ? `${passport.ai_summary.predicted_risk_level} (${passport.ai_summary.predicted_risk_score}/100)`
      : null;
    passport.ai_summary = params.summary;
    passport.updated_at = params.summary.generated_at;

    this.appendPassportAuditInternal(this.db, {
      passport_id: passport.id,
      shipment_id: passport.shipment_id,
      event_type: 'AI_RISK_ASSESSED',
      actor_id: params.actorId,
      actor_name: params.actorName,
      actor_role: params.actorRole,
      summary: `Advisory AI assessment (${params.summary.model_version}): ${params.summary.predicted_risk_level} risk (${params.summary.predicted_risk_score}/100, confidence ${params.summary.prediction_confidence}%)`,
      previous_value: prevModel,
      new_value: `${params.summary.predicted_risk_level} (${params.summary.predicted_risk_score}/100)`,
      created_at: params.summary.generated_at,
    });

    this.persistSync();
    this.broadcastFullSync();
    return passport;
  }
}
