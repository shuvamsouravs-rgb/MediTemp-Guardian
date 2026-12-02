# MediTemp Guardian — Complete Project Documentation

**MediTemp Guardian** is an IoT-enabled pharmaceutical cold-chain temperature monitoring and GPS fleet-tracking platform designed for transporting temperature-sensitive medicines across **East and Northeast India (12 states)**. It combines a full-stack Node.js/Express + WebSocket backend, a role-scoped React/TypeScript web application, a dedicated mobile-first Driver Portal, an Organization Authority Command Center, and authenticated ESP32 + NEO-6M GPS hardware APIs.

---

## Table of Contents

1. [Project Overview & Problem Context](#1-project-overview--problem-context)
2. [Implemented vs. Future / Optional Capabilities](#2-implemented-vs-future--optional-capabilities)
3. [Regional Scope & India Localization](#3-regional-scope--india-localization)
4. [System Architecture](#4-system-architecture)
5. [Authentication, Security & Role-Based Access Control (RBAC)](#5-authentication-security--role-based-access-control-rbac)
6. [User Portals & Feature Breakdown](#6-user-portals--feature-breakdown)
7. [Core Technical Workflows & State Machines](#7-core-technical-workflows--state-machines)
8. [Database & Persistence Structure](#8-database--persistence-structure)
9. [REST API & WebSocket Reference](#9-rest-api--websocket-reference)
10. [Hardware Integration (ESP32 + NEO-6M GPS)](#10-hardware-integration-esp32--neo-6m-gps)
11. [Stabilization, Bug Fixes & Hardening History](#11-stabilization-bug-fixes--hardening-history)
12. [Setup, Environment Variables & Commands](#12-setup-environment-variables--commands)

---

## 1. Project Overview & Problem Context

Transporting vaccines, insulin, biologics, and cryogenic formulations across East and Northeast India presents distinct operational challenges:
- **Mountainous and Remote Terrain**: Steep climbs (e.g., NH-6 Guwahati–Shillong, NH-29 Dimapur–Kohima, NH-306 Silchar–Aizawl) increase refrigeration load and transit variability.
- **Intermittent Cellular Connectivity**: Hill corridors frequently experience weak signal or blind spots where cloud dashboards cannot be relied upon alone.
- **Strict Thermal Windows**: Short excursions outside a medicine's permitted `°C` range compromise potency unless drivers receive immediate local audible/visual feedback and authorities get auditable excursion records.

MediTemp Guardian addresses these constraints with:
- Server-authoritative threshold evaluation and excursion tracking (`°C`, `IST`, `DD/MM/YYYY`).
- Two strictly separated, role-gated portals (**Portal A: Driver Portal** and **Portal B: Organization Authority Portal**).
- A **20-second repeating critical excursion alarm** (ESP32 cabin buzzer/LED + browser Web Audio alert) that persists until a driver or operator explicitly acknowledges it.
- **Dual-layer offline resilience**: browser-side queueing for weak-network driver actions and hardware-side batch synchronization (`POST /api/esp32/sync-batch`) for ESP32 ring buffers.

---

## 2. Implemented vs. Future / Optional Capabilities

To keep evaluation transparent and accurate, implemented capabilities are separated from optional cloud migration assets and planned physical-deployment extensions:

| Capability | Status | Details |
| --- | --- | --- |
| Mandatory Credential Sign-In & RBAC | **Implemented** | Scrypt password hashing, HMAC-SHA256 12h session tokens, strict `/api/*` and `/ws` gating. |
| Portal A — Mobile-First Driver Portal | **Implemented** | Scoped to assigned shipments; live `°C` gauge, 4-color safety states, 20s alarm ack, route map, authority call, issue reporting, start/complete trip. |
| Portal B — Authority & Admin Portal | **Implemented** | 10-view command suite: Fleet overview, 12-state Leaflet GPS map, 13-column filterable/sortable table, alert queue, live monitoring, shipments, medicine CRUD, CSV/print reports, devices, settings & user admin. |
| 12-State East & Northeast India Coverage | **Implemented** | 8 NE states + 4 East states, regional cold hubs, terrain tags, `+91` phones, `DD/MM/YYYY`, `IST` (`Asia/Kolkata`). |
| 20-Second Repeating Alarm Engine | **Implemented** | Server ticker (`2s` cadence) re-triggers unacknowledged `CRITICAL` alerts every `20s` (configurable `10–120s`) and broadcasts `alarm:beep` + `BUZZ_REPEAT`. |
| Dual Operation Modes (`DEMO` & `LIVE_IOT`) | **Implemented** | Mode A simulates thermal & NE highway GPS telemetry (`SIMULATED DATA`); Mode B ingests signed ESP32 JSON over HTTP. |
| Offline Resilience (`offline/sync` & `sync-batch`) | **Implemented** | Browser offline queue + simulated weak-network toggle + local 20s audio fallback + ESP32 batch upload endpoint. |
| Atomic Local JSON Persistence (`data/meditemp-db.json`) | **Implemented** | Active default backend storage with non-destructive legacy migration. |
| Supabase PostgreSQL + Realtime SQL Schemas | **Optional / Ready** | Migrations `001_initial_schema.sql` and `002_northeast_gps_alarms.sql` + `seed.sql` are provided for Supabase deployment; the running Express server currently persists to `data/meditemp-db.json` while exposing Supabase client status in Settings. |
| Physical ESP32 + NEO-6M Field Hardware | **Firmware Ready / External** | Arduino/TinyGPS++ firmware sketch and authenticated HTTP endpoints are built in; physical field deployment requires flashing actual ESP32 hardware and provisioning tokens. |
| Automated SMS / WhatsApp Carrier Dispatch | **Future Enhancement** | Authority emergency hotline (`tel:`) and email metadata are integrated in UI; external telecom SMS gateway webhooks are not yet wired. |

---

## 3. Regional Scope & India Localization

### Supported States (12 Total)
Defined in `shared/northeast.ts` (`NORTHEAST_STATES`):
- **Northeast India (8 States)**: Assam, Arunachal Pradesh, Manipur, Meghalaya, Mizoram, Nagaland, Tripura, Sikkim
- **East India (4 States)**: West Bengal, Bihar, Jharkhand, Odisha

### Pre-Configured Regional Hubs & Corridors
`NORTHEAST_HUBS` models cold hubs, hospitals, district vaccine stores, and railhead depots across the region, including:
- Guwahati Central Cold Hub (Assam) & Silchar Medical College Cold Hub (Assam)
- Shillong NEIGRIHMS Cold Store (Meghalaya)
- Itanagar State Vaccine Depot (Arunachal Pradesh)
- Imphal RIMS Medical Hub (Manipur)
- Aizawl Civil Hospital Store (Mizoram)
- Dimapur Railhead Pharma Depot & Kohima Naga Hospital Depot (Nagaland)
- Agartala GBP Hospital Cold Chain (Tripura)
- Gangtok STNM Hospital Store (Sikkim)
- Siliguri Regional Pharma Hub & Kolkata Eastern Cold Depot (West Bengal)
- Patna Medical Cold Hub (Bihar)
- Ranchi RIMS Cold Depot (Jharkhand)
- Bhubaneswar AIIMS Vaccine Hub (Odisha)

### Localization Standards
- **Temperature**: Degrees Celsius (`°C`, 0.1°C precision in UI, 0.01°C precision on ingestion)
- **Date Format**: `DD/MM/YYYY` (`en-IN`, `Asia/Kolkata`)
- **Time Format**: 24-hour `IST` (`Asia/Kolkata`) across live clocks, Recharts tooltips/axes, report filters, GPS timestamps, and alerts
- **Phone Format**: Indian `+91` numbers with `tel:` deep links for driver-to-authority emergency calling
- **Terrain Classification**: `Valley / Highway`, `Mountainous`, `Remote Hill Route`

---

## 4. System Architecture

### Technology Stack
- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Radix UI primitives (`dialog`, `select`, `slider`, `switch`, `tabs`, `tooltip`), Lucide icons, Leaflet (interactive regional GPS maps with OpenStreetMap/CartoDB Dark Matter tiles), Recharts (live thermal streaming chart), Sonner (toasts), Web Audio API (audible buzzer fallback).
- **Backend**: Node.js + Express 4 (`server.ts`), `ws` WebSocket server (`/ws`), native `crypto` (scrypt + HMAC-SHA256 + SHA-256), `tsx` TypeScript runtime, atomic file persistence (`data/meditemp-db.json`).
- **Shared Domain Logic**: `shared/safety.ts` and `shared/northeast.ts` shared across frontend and backend so safety threshold evaluation, excursion summaries, Haversine distance progress, and IST formatting stay identical on both sides.

```mermaid
flowchart TB
    subgraph Hardware["Field IoT Layer (Mode B: LIVE_IOT)"]
        ESP["ESP32 + DS18B20/DHT22 + NEO-6M GPS\nBuzzer / Red & Green LEDs / Cabin Ack Button"]
    end

    subgraph Backend["Express + WebSocket Server (Port 3000)"]
        API["REST API (/api/*)\nAuth Gate, RBAC, ESP32 Ingest"]
        WSS["WebSocket Server (/ws)\nSession-Scoped State Sync & Alarm Events"]
        ENG["MediTempStore Engine\nDemo Ticker (2.5s) | Alarm Repeat (2s) | Stale Watchdog (3s)"]
        DB[("data/meditemp-db.json\nAtomic JSON Store")]
        SUPA[("Optional Supabase\nSQL Schemas 001 + 002")]
    end

    subgraph Frontend["React 19 + Vite Client"]
        AUTH["LoginPortalPage\nMandatory Credential Sign-In"]
        PORTALA["Portal A: DriverPortalPage\nAssigned Shipment Only + Offline Queue"]
        PORTALB["Portal B: AuthorityPortalPage & AppShell\n10 Views, 12-State Leaflet Map, Reports, Admin"]
    end

    ESP -- "HTTPS JSON + X-Device-Token" --> API
    API --> ENG
    ENG --> DB
    ENG -. "Optional Migration Parity" .-> SUPA
    ENG --> WSS
    WSS -- "Role-Scoped state:sync / alarm:beep" --> PORTALA
    WSS -- "Full Fleet state:sync / issue:created" --> PORTALB
    AUTH -- "Bearer JWT-like HMAC Token" --> API
    PORTALA -- "REST + Offline Sync" --> API
    PORTALB -- "REST Commands & CRUD" --> API
```

---

## 5. Authentication, Security & Role-Based Access Control (RBAC)

### Mandatory Sign-In & Session Lifecycle
- **Zero Unauthenticated Access**: Every operational REST endpoint (`/api/*` excluding `/api/health` and `/api/auth/*`) is guarded by `requireAuth` (`401 Unauthorized` when missing/invalid). Unmatched `/api/*` paths hit a catch-all guard that returns `401` if unauthenticated or `404 JSON` if authenticated, preventing SPA HTML fallback leaks.
- **No Demo Bypass**: `POST /api/auth/demo-login` explicitly returns `403 Forbidden`, and `GET /api/auth/catalog` returns an empty `accounts: []` array so user identities and roles are never leaked before sign-in.
- **Password Storage**: Passwords are hashed using Node `crypto.scryptSync` with a random 16-byte per-user salt (`salt:hexDerivedKey`) and verified with `crypto.timingSafeEqual`.
- **Signed Session Tokens**: `signSessionToken` creates a Base64URL payload signed with HMAC-SHA256 (`12h` TTL). `SESSION_SECRET` env var is used when provided (`>=16` chars); otherwise, an ephemeral runtime random secret is generated.
- **WebSocket Authentication**: New `/ws` connections receive `auth:required` and receive zero telemetry until they transmit `{ event: "auth", token }`. Invalid tokens trigger `auth:invalid`, prompting the client to clear session state and return to `LoginPortalPage`.
- **ESP32 Device Authentication**: Device endpoints verify `X-Device-Token` against SHA-256 hashes (`device_token_hash`) using `crypto.timingSafeEqual`. Plaintext device tokens are shown only once upon rotation.

### Role Matrix

| Role | Portal Routed | Capabilities & Restrictions |
| --- | --- | --- |
| **`driver`** | Portal A (`DriverPortalPage`) | Server filters `state` to only the driver's assigned shipments, related devices, readings, alerts, and issues. Can start/complete assigned shipments, acknowledge own alerts, report issues, sync offline queue, and trigger demo scenarios on own shipment. Cannot access Authority views, other drivers' data, medicine CRUD, or user management. |
| **`authority`** (`dispatcher`, `qa_auditor`) | Portal B (`AppShell` + 10 views) | Monitors all 12 states, all drivers/vehicles/devices, creates & updates shipments, resolves driver field issues, clears resolved warning logs, acknowledges alerts, exports CSV/print compliance reports, toggles Demo/Live IoT mode & operational settings, and sends device test commands. |
| **`admin`** | Portal B (`AppShell` + Admin privileges) | Inherits all `authority` capabilities plus Medicine Profile CRUD (`POST`/`PUT`/`DELETE /api/medicines`), User registration & password reset (`POST /api/users`, `PUT /api/users/:id/password`), Device metadata editing (`PUT /api/devices/:id`), and Device token rotation (`POST /api/devices/:id/rotate-token`). |

### First-Run Admin Claim & Seeded Accounts
- Seeded accounts in `server/store.ts` include three regional drivers (`b.das@nepharma.in`, `t.ngullie@nepharma.in`, `l.sailo@nepharma.in`), an authority account (`authority@nepharma.in`), and an admin account (`admin@nepharma.in`).
- On a fresh database without a configured admin password (`ADMIN_BOOTSTRAP_PASSCODE` unset), the Sign-In UI offers **"Claim Admin Passcode"** (`POST /api/auth/claim-admin`) to configure the initial admin credentials; once claimed, that endpoint locks with `409 Conflict`. Administrators can set or reset passwords for any user in **Settings & Users**.

```mermaid
sequenceDiagram
    actor User
    participant Client as React Client
    participant API as Express Auth & API
    participant WS as WebSocket Server

    User->>Client: Open App
    Client->>API: GET /api/auth/catalog
    API-->>Client: { operation_mode, admin_claimed, accounts: [] }
    Client-->>User: Render LoginPortalPage (No telemetry exposed)

    User->>Client: Submit Email + Password
    Client->>API: POST /api/auth/login
    API->>API: Verify scrypt hash + timingSafeEqual
    API-->>Client: 200 { token, user (role) }

    Client->>API: GET /api/state (Bearer token)
    API-->>Client: Role-scoped state (Driver subset OR Full fleet)

    Client->>WS: Connect /ws -> receive auth:required
    Client->>WS: Send { event: "auth", token }
    alt Valid Token
        WS-->>Client: state:sync (Role-scoped payload)
    else Invalid/Expired Token
        WS-->>Client: auth:invalid -> Client logs out to LoginPortalPage
    end
```

---

## 6. User Portals & Feature Breakdown

### Portal A — Driver Portal (`DriverPortalPage`)
Engineered for mobile and cab-mounted screens with minimal clutter and large high-contrast typography:
- **Sticky Compact Header**: Driver name, active shipment code, Desktop/Mobile navigation (`Monitor`, `Route & GPS`, `Report Issue`), and Sign Out.
- **Driver Home (`Monitor`)**:
  - Assigned shipment summary: Shipment ID, Vehicle number, Selected medicine & safe range, Origin → Destination, Route corridor, Terrain badge, and progress `%`.
  - Oversized live temperature gauge (`°C`) and 4-state status banner:
    - **GREEN (`SAFE`)**: Within configured limits
    - **ORANGE (`WARNING`)**: Approaching configured limits (within `warning_margin`)
    - **RED (`CRITICAL`)**: Temperature excursion detected (above `max` or below `min`)
    - **GRAY (`SENSOR_ERROR` / stale / offline)**: Sensor unavailable or stale beyond timeout
  - **Active 20s Repeating Alarm Banner**: Shows repeat count, live countdown timer to the next 20s alarm beep, and a prominent **Acknowledge Alarm & Silence Buzzer** button.
  - **Driver Action Controls**: **Start Shipment**, **Acknowledge Alarm**, **View Route**, **Contact Authority** (modal with organization hotline `tel:` link & email), **Report Issue**, and **Mark Delivery Completed** (with confirmation dialog).
  - **Connectivity & GPS Cards**: Shows GPS fix status (`LIVE GPS`, `SIMULATED GPS`, `STALE`, `UNAVAILABLE`), coordinates, speed (`km/h`), accuracy (`±m`), and online/offline sync badge.
- **Route & GPS Tab**: Embedded Leaflet `NortheastMap` plotting origin, destination, live vehicle marker, and historical GPS breadcrumb trail.
- **Report Issue Tab**: Structured categories (`REEFER_FAULT`, `ROAD_LANDSLIDE`, `WEAK_NETWORK`, `DOOR_SEAL`, `OTHER`) automatically tagged with current GPS coordinates.
- **Demo Simulation Drawer**: Allows drivers (when enabled in Demo Mode) to test thermal/GPS/offline scenarios strictly on their own assigned shipment.

### Portal B — Organization Authority Portal (`AppShell` + 10 Views)
1. **Authority Command (`AuthorityPortalPage`)**:
   - **8 Fleet KPI Cards**: Active Shipments, Safe Shipments, Warnings, Critical Excursions, Offline/Stale Units, Active Drivers, Delivered, and Total Doses/Units in Transit.
   - **12-State Filter Bar** + **Interactive `NortheastMap`**: Plots color-coded markers, route corridors, and regional cold hubs; clicking any marker opens `ShipmentDetailModal`.
   - **Authority Alert Queue**: Sorted by unacknowledged critical priority; displays driver acknowledgment status, ongoing vs. recovered excursion state, `tel:` call driver link, and one-click `Ack` / `Open`.
   - **Live Regional Shipment Monitoring Table**: Searchable, multi-filterable (medicine, driver, temp status, device status), sortable table across 13 data columns (Shipment ID, Driver, Vehicle, Medicine, Temp, Safe Range, Origin, Destination, Current GPS Location, Last GPS IST, Device Status, Temp Status, Progress %) plus Inspect/Focus actions.
   - **Open Driver Field Reports Panel**: Displays `OPEN` issues with one-click **Mark Resolved**.
2. **NE India GPS Map (`FullMapPage`)**: Dedicated expanded fleet map across all 12 East & NE states.
3. **Thermal Overview (`DashboardPage`)**: Active-shipment deep dive with gauge, threshold summary, excursion exposure timer, recent alerts, and Demo Control Panel.
4. **Live Monitoring (`LiveMonitoringPage`)**: High-density telemetry stream with `TemperatureGauge`, real-time `TemperatureChart` (Recharts), continuous excursion timer, hardware buzzer/LED indicator controls, and Escape-safe fullscreen monitoring overlay.
5. **Shipments (`ShipmentsPage`)**: Filter by status (`Scheduled`, `In Transit`, `Alert`, `Delivered`, `Completed`), create new East/NE shipments with auto-resolved hub coordinates and Haversine distance, activate monitoring target, start/complete trips, and inspect timeline/chart logs.
6. **Medicine Profiles (`MedicineProfilesPage`)**: Pre-seeded Insulin, Pentavalent Vaccine, Biologic, and Frozen Cryo profiles; Admin CRUD for custom storage limits and warning margins; quick-assign to active shipment.
7. **Alert Queue (`AlertsPage`)**: Full alert log with severity/acknowledgment filtering, acknowledgment action, and clearing of resolved non-critical warning/sensor logs (preserving critical excursion records).
8. **Compliance Reports (`ReportsPage`)**: IST date-range filters (`+05:30`), excursion exposure breakdown (total excursion seconds, time above max, time below min, peak/low temps), sanitized CSV export, and print-ready audit view.
9. **ESP32 & GPS Devices (`DevicesPage`)**: Per-device status cards (`ONLINE`, `DATA_STALE`, `SENSOR_DISCONNECTED`, `OFFLINE`), NEO-6M UART GPS readout, hardware test toggles (Connect/Disconnect, Refresh, Test Sensor, Simulate/Restore GPS, Buzzer, Red/Green LED), Admin token rotation, and copyable HTTP JSON & Arduino/TinyGPS++ integration snippets.
10. **Settings & Users (`SettingsPage`)**: Mode A (`DEMO`) vs. Mode B (`LIVE_IOT`) switcher, stale timeout (`5–600s`), GPS interval (`5–300s`), alarm repeat interval (`10–120s`), LAN base URL, active session card, persistence status, and Admin user registration & password reset tools.

---

## 7. Core Technical Workflows & State Machines

### Temperature Safety Evaluation (`shared/safety.ts`)
Given `temperature`, `sensorConnected`, `lastTimestamp`, `staleTimeoutSeconds`, and `MedicineProfile` (`min_temperature`, `max_temperature`, `warning_margin`):
- **`SENSOR_ERROR` (Gray)**: `deviceConnectionStatus` is `OFFLINE` or `SENSOR_DISCONNECTED`, `!sensorConnected`, `temperature` is null/non-finite/outside `[-80, 125]°C`, or `nowMs - lastTimestamp > staleTimeoutSeconds * 1000`.
- **`CRITICAL` (Red)**: `temperature > max_temperature` or `temperature < min_temperature`.
- **`WARNING` (Orange)**: `temperature >= max_temperature - warning_margin` or `temperature <= min_temperature + warning_margin`.
- **`SAFE` (Green)**: Strictly inside `(min + warning_margin, max - warning_margin)`.

### 20-Second Repeating Alarm & Recovery Workflow

```mermaid
flowchart TD
    T["Incoming Telemetry\n(Demo Tick or ESP32 HTTP)"] --> EVAL{"evaluateTemperatureSafety()"}
    EVAL -- "SAFE" --> REC["Green LED ON, Red LED OFF, Buzzer OFF\nClose Open Excursion\nMark Acked CRITICAL Alerts -> RESOLVED"]
    EVAL -- "WARNING" --> WARN["Green LED ON, Red LED OFF\nLog WARNING Alert (45s dedup)"]
    EVAL -- "SENSOR_ERROR" --> ERR["Red LED ON, Green LED OFF\nLog SENSOR_FAILURE Alert"]
    EVAL -- "CRITICAL" --> EXC["Open or Update Excursion Window\nSet Shipment Status -> Alert"]

    EXC --> CHK{"Existing Unack ACTIVE\nor Acked Same Excursion?"}
    CHK -- "Acked Same Excursion" --> SIL["Keep Buzzer OFF\nPreserve Visual CRITICAL State"]
    CHK -- "Existing Unack ACTIVE" --> BEEP["Keep Buzzer Active\nWait for 20s Ticker"]
    CHK -- "New Critical Excursion" --> NEW["Create CRITICAL Alert (alarm_status: ACTIVE)\nRed LED ON + Buzzer ON\nBroadcast alert:created + alarm:beep"]

    NEW --> LOOP["Server processRepeatingAlarms() (every 2s)"]
    BEEP --> LOOP
    LOOP -- "Elapsed >= alarm_repeat_interval_seconds (20s)" --> REP["Increment repeat_count\nQueue BUZZ_REPEAT for ESP32\nBroadcast alarm:beep"]
    REP --> ACK{"Driver / Authority / Cabin Button\nAcknowledges?"}
    ACK -- "No" --> LOOP
    ACK -- "Yes" --> MUTE["alarm_status = ACKNOWLEDGED\nRecord actor, IST time & temperature_at_ack\nBuzzer OFF + Broadcast alarm:acknowledged"]
```

### Weak-Network & Offline Synchronization Workflow

```mermaid
flowchart LR
    subgraph DriverOffline["Driver Browser (Weak/Lost Cellular)"]
        ACT["Driver Clicks Acknowledge Alarm\nor Submits Field Issue"]
        NET{"isOnline?\n(navigator.onLine && !simOffline)"}
        LOC["Local 20s Web Audio Safety Fallback\nContinues if CRITICAL Alert Unacked"]
        Q["Push to browser offlineQueue\nOptimistically Silence Local Buzzer"]
        SYNC["Auto-trigger POST /api/offline/sync\nWhen Online Restored"]
    end

    subgraph ESP32Offline["ESP32 Hardware (Blind Spot)"]
        RING["Buffer Readings + Cabin Ack\nin Local Ring Buffer"]
        BATCH["Flush via POST /api/esp32/sync-batch\nSorted Chronologically"]
    end

    ACT --> NET
    NET -- "Online" --> DIRECT["Immediate POST /api/alerts/:id/acknowledge\nor POST /api/issues"]
    NET -- "Offline" --> Q
    Q --> SYNC
    RING --> BATCH
```

---

## 8. Database & Persistence Structure

### Primary Runtime Store (`data/meditemp-db.json`)
The server maintains an in-memory `PersistedDatabase` synchronized atomically via temporary file write + rename (`meditemp-db.json.tmp` → `meditemp-db.json`), covering 13 top-level collections/fields:
- `organizations`, `users`, `medicines`, `devices`, `shipments`, `readings` (capped at latest 2,000–2,500), `gps_trails` (capped at latest 2,200–3,000), `alerts` (capped at 500), `excursions`, `driver_issues`, `timeline`, `settings`, `active_shipment_id`, and `pending_commands`.

### Supabase PostgreSQL Schema (`supabase/migrations/001_initial_schema.sql` & `002_northeast_gps_alarms.sql`)
Two non-destructive SQL migrations mirror and extend the relational model with Row-Level Security (RLS) policies, performance indexes, and `supabase_realtime` publications:

```mermaid
erDiagram
    ORGANIZATIONS ||--o{ USERS : "employs"
    ORGANIZATIONS ||--o{ SHIPMENTS : "manages"
    MEDICINES ||--o{ SHIPMENTS : "governs thresholds"
    DEVICES ||--o{ SHIPMENTS : "monitors"
    USERS ||--o{ SHIPMENTS : "assigned driver"
    SHIPMENTS ||--o{ TEMPERATURE_READINGS : "logs"
    SHIPMENTS ||--o{ GPS_LOCATIONS : "tracks trail"
    SHIPMENTS ||--o{ ALERTS : "triggers"
    SHIPMENTS ||--o{ EXCURSIONS : "records exposure"
    SHIPMENTS ||--o{ DRIVER_ISSUES : "receives reports"
    SHIPMENTS ||--o{ SHIPMENT_TIMELINE : "audits events"
```

| Table | Key Columns & Purpose |
| --- | --- |
| `organizations` | `id`, `name`, `code`, `primary_state`, `emergency_hotline`, `contact_email` |
| `users` | `id`, `name`, `email` (unique), `role` (`driver`, `authority`, `dispatcher`, `admin`, `qa_auditor`), `organization_id`, `phone`, `assigned_state`, `password_hash` |
| `devices` | `id`, `device_name`, `device_token_hash`, `firmware_version`, `connection_status`, `sensor_connected`, `buzzer_active`, `red_led_active`, `green_led_active`, `current_temperature`, `gps_module_connected`, `last_lat/lng`, `gps_status`, `alarm_repeat_interval_seconds`, `offline_queue_count` |
| `medicines` | `id`, `medicine_name`, `category`, `min_temperature`, `max_temperature`, `warning_margin`, `storage_notes`, `reference_info` (`chk_temp_bounds`: `min < max`) |
| `shipments` | `id`, `shipment_code`, `medicine_id`, `device_id`, `driver_id`, `driver_name`, `driver_phone`, `vehicle_id`, `origin_*` / `destination_*` (state, district, city, lat, lng), `route_corridor`, `terrain_type`, `progress_percent`, `status`, `start_time`, `estimated_delivery`, `end_time` |
| `temperature_readings` | `id`, `device_id`, `shipment_id`, `temperature`, `status`, `sensor_connected`, `is_simulated`, `recorded_at` |
| `gps_locations` | `id`, `shipment_id`, `device_id`, `latitude`, `longitude`, `accuracy_m`, `speed_kmh`, `heading`, `gps_fix`, `is_simulated`, `recorded_at` |
| `alerts` | `id`, `device_id`, `shipment_id`, `medicine_id`, `alert_type`, `severity`, `temperature`, `message`, `acknowledged`, `acknowledged_by`, `acknowledged_at`, `alarm_status`, `repeat_interval_seconds`, `repeat_count`, `last_triggered_at`, `acknowledged_driver_id`, `temperature_at_ack`, `latitude`, `longitude` |
| `excursions` | `id`, `shipment_id`, `device_id`, `medicine_id`, `direction` (`ABOVE_MAX`/`BELOW_MIN`), `start_time`, `end_time`, `duration_seconds`, `max_temperature`, `min_temperature` |
| `driver_issues` | `id`, `shipment_id`, `driver_id`, `driver_name`, `category`, `message`, `latitude`, `longitude`, `status` (`OPEN`/`RESOLVED`), `created_at` |
| `shipment_timeline` | `id`, `shipment_id`, `event_type`, `title`, `detail`, `actor_name`, `created_at` |

---

## 9. REST API & WebSocket Reference

### Public & Authentication Endpoints
| Method & Path | Auth | Description |
| --- | --- | --- |
| `GET /api/health` | Public | Server operational health check. |
| `GET /api/auth/catalog` | Public | Organization metadata, operation mode, `admin_claimed` flag (`accounts: []`). |
| `POST /api/auth/login` | Public | Verifies email + scrypt password; returns signed session `token` & `user`. |
| `POST /api/auth/claim-admin` | One-time | Sets initial Admin passcode if not yet configured (`409` once set). |
| `POST /api/auth/demo-login` | Disabled | Always returns `403` (enforces credential sign-in). |
| `GET /api/auth/me` | Bearer | Returns active authenticated user profile. |

### ESP32 Hardware Endpoints (`X-Device-Token` Header)
| Method & Path | Description |
| --- | --- |
| `POST /api/esp32/telemetry` | Ingests temperature, sensor state, NEO-6M GPS fix/coordinates, and optional cabin alarm acknowledgment; switches mode to `LIVE_IOT` if in `DEMO`; returns `evaluated_status`, `thresholds`, `alarm`, and `pending_commands`. |
| `POST /api/esp32/sync-batch` | Synchronizes arrays of offline-buffered `readings` (chronologically sorted) and `acknowledgments`. |
| `POST /api/esp32/heartbeat` | Updates `last_seen`, Wi-Fi/4G RSSI, firmware version, and `offline_queue_count`; returns LED/buzzer state. |
| `GET /api/esp32/config?device_id=...` | Fetches assigned medicine thresholds, `stale_timeout_seconds`, GPS interval, `alarm_repeat_interval_seconds`, and alarm flags. |
| `POST /api/esp32/alert` | Direct alert telemetry submission shortcut. |
| `POST /api/esp32/ack` | Hardware cabin button alarm acknowledgment (by `alert_id` or latest unacknowledged alert for the device). |

### Role-Protected Portal Endpoints (`Authorization: Bearer <token>`)
| Method & Path | Minimum Role | Description |
| --- | --- | --- |
| `GET /api/state` | `driver` | Returns role-scoped state (assigned shipments/alerts/issues for drivers; full fleet for authority/admin). |
| `POST /api/demo/scenario` | `driver` (scoped) | Triggers simulation scenario (`SCENARIO_1_SAFE` through `SCENARIO_GPS_RESTORE`, `RISE`, `FALL`). |
| `POST /api/demo/slider` | `driver` (scoped) | Sets simulated temperature (`-80` to `100°C`). |
| `POST /api/offline/sync` | `driver` (scoped) | Flushes queued offline driver acknowledgments and issue reports. |
| `POST /api/shipments/:id/activate` | `driver` (assigned) | Switches active monitoring focus to shipment `:id`. |
| `POST /api/shipments/:id/start` | `driver` (assigned) | Starts transit, seeds origin GPS fix, logs `STARTED` timeline event. |
| `POST /api/shipments/:id/end` | `driver` (assigned) | Marks `Delivered` or `Completed`, closes open excursions, clears buzzer if no other active unacked critical alert on device. |
| `POST /api/alerts/:id/acknowledge` | `driver` (assigned) | Acknowledges alert, silences buzzer, records actor & `temperature_at_ack`. |
| `POST /api/issues` | `driver` (assigned) | Creates a driver field issue report (`OPEN`). |
| `POST /api/shipments` / `PUT /api/shipments/:id` | `authority` | Creates or updates regional shipments. |
| `POST /api/issues/:id/resolve` | `authority` | Marks driver field issue as `RESOLVED`. |
| `POST /api/alerts/clear-resolved` | `authority` | Clears resolved non-critical warning/sensor alerts while preserving critical excursion history. |
| `PUT /api/settings` | `authority` | Updates `operation_mode`, `stale_timeout_seconds`, `gps_update_interval_seconds`, `alarm_repeat_interval_seconds`, alarm/GPS toggles, and LAN URL. |
| `POST /api/devices/:id/command` | `driver` (limited) / `authority` | Sends hardware commands (`CONNECT`, `DISCONNECT`, `REFRESH`, `TEST_SENSOR`, `TOGGLE_GPS`, `TEST_BUZZER`, `SILENCE_BUZZER`, `TEST_RED_LED`, `TEST_GREEN_LED`). Drivers limited to `SILENCE_BUZZER`, `TOGGLE_GPS`, `REFRESH` on assigned devices. |
| `POST` / `PUT` / `DELETE /api/medicines` | `admin` | Creates, updates, or deletes medicine profiles (blocks deletion if assigned to a shipment). |
| `POST /api/users` / `PUT /api/users/:id/password` | `admin` | Creates driver/authority/admin accounts and sets/resets scrypt passwords. |
| `POST /api/devices/:id/rotate-token` / `PUT /api/devices/:id` | `admin` | Generates a new SHA-256 device token (returned once) or updates device name/firmware. |

### WebSocket Events (`/ws`)
- **Server → Client**: `auth:required`, `auth:invalid`, `state:sync`, `alert:created`, `alarm:beep`, `alarm:acknowledged`, `issue:created`
- **Client → Server**: `{ event: "auth", token: "<session_token>" }`

---

## 10. Hardware Integration (ESP32 + NEO-6M GPS)

`DevicesPage` embeds a ready-to-adapt Arduino C++ sketch targeting:
- **Temperature Sensor**: DS18B20 / DHT22 probe on cargo compartment.
- **GPS Receiver**: NEO-6M UART module on `HardwareSerial(2)` (`RX=16`, `TX=17`, `9600 baud`) parsed with `TinyGPSPlus`.
- **Cabin Indicators & Controls**:
  - `BUZZER_PIN = 25` (non-blocking `millis()` 20-second repeating tone `ALARM_REPEAT_MS = 20000UL`)
  - `RED_LED_PIN = 26` / `GREEN_LED_PIN = 27`
  - `ACK_BTN_PIN = 14` (`INPUT_PULLUP` physical cabin acknowledge button)
- **Offline Ring Buffer**: `offlineRing[40]` stores `{ tempC, lat, lng, gpsFix }` locally during cellular blackouts for batch replay via `/api/esp32/sync-batch`.

---

## 11. Stabilization, Bug Fixes & Hardening History

The following issues identified across development and code audits have been resolved and verified:

1. **Duplicate React Key Warning (`usr-driver-01`, `usr-admin-01`)**: Deduplicated users and collections by `id` during legacy JSON database migration (`server/store.ts`) and in client state/catalog setters (`MediTempContext.tsx`).
2. **Mandatory Sign-In Enforcement & API Isolation**: Disabled passwordless demo login (`403`), emptied pre-login account catalog (`accounts: []`), guarded WebSocket `state:sync` behind `{ event: "auth", token }`, and added an `/api` catch-all middleware in `server.ts` so unmatched `/api/*` paths return `401`/`404 JSON` instead of falling through to the Vite SPA HTML shell.
3. **Interactive Map Viewport & Popup Stability (`NortheastMap.tsx`)**: Decoupled `map.setView` from the 1-second `nowMs` clock tick so user pan/zoom no longer snaps back every second; refactored markers and popups to update in-place by `shipment.id` instead of calling `clearLayers()` every tick; added `ResizeObserver` + `invalidateSize()` for clean rendering inside tabs and modals.
4. **Gauge, Chart & Report Precision**: Replaced static SVG filter IDs (`#gaugeGlow`) with React `useId()` and clamped warning margins in `TemperatureGauge.tsx`; enforced `Asia/Kolkata` (`IST`) formatting on Recharts tooltips/axes (`TemperatureChart.tsx`) and explicit `+05:30` IST date boundaries in `ReportsPage.tsx`.
5. **Fullscreen & Buzzer UX Fixes (`LiveMonitoringPage.tsx`, `ShipmentDetailModal.tsx`, `MedicineProfilesPage.tsx`)**: Added a `fullscreenchange` listener so pressing `Escape` exits fullscreen overlay cleanly; changed **Silence Buzzer** to acknowledge active critical alerts rather than toggling `TEST_BUZZER`; resolved `ShipmentDetailModal` dynamically from live `state.shipments`; guarded `Select for Active Shipment` when no active shipment exists.
6. **Session Expiry & Async Error Handling (`MediTempContext.tsx`, `SettingsPage.tsx`, `DevicesPage.tsx`)**: Cleared stale session tokens on HTTP `401` and WebSocket `auth:invalid`; synced Settings form inputs when `state.settings` updates; wrapped action helpers in `try/catch` with error toasts and awaited device commands before displaying confirmation toasts.
7. **Server Alarm & Device Lookup Reliability (`server/store.ts`, `server.ts`)**:
   - Prevented server restarts from re-triggering already-acknowledged ongoing critical excursions (`ackedForSameExcursion` check no longer relies solely on volatile `prevStatus`).
   - Added device-matched shipment fallback before `getActiveShipment()` in `ingestTelemetry`, `checkStaleDevices`, and `/api/esp32/config`.
   - Added null-safety in `SCENARIO_GPS_RESTORE` when no shipment is present.
   - Silenced device buzzers in `endShipment` when no other active unacknowledged critical alert remains on that device.
   - Aligned UI headers across `AuthorityPortalPage`, `ShipmentsPage`, and `App` to consistently reflect all **12 East & Northeast Indian states**.

---

## 12. Setup, Environment Variables & Commands

### Environment Variables (`.env.example`)
- `GEMINI_API_KEY` — Optional server-side Gemini API key (if AI features are configured).
- `APP_URL` — Hosted application URL.
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` — Optional Supabase credentials (leave blank to use the built-in persistent Express + WebSocket engine).
- `ESP32_DEFAULT_DEVICE_TOKEN` — Server-side fallback raw device token for initial ESP32 provisioning (never prefix with `VITE_`).
- `SESSION_SECRET` *(optional)* — HMAC signing secret (`>=16` chars) for persistent session survival across server restarts.
- `ADMIN_BOOTSTRAP_PASSCODE` *(optional)* — Pre-seeds or overrides the Organization Admin password via environment variable.

### NPM Scripts
```bash
npm install      # Install runtime & dev dependencies
npm run dev      # Start Express + WebSocket + Vite dev server on port 3000
npm run lint     # Run TypeScript typecheck (tsc --noEmit)
npm run build    # Build production frontend bundle into dist/
npm start        # Run production Node server (NODE_ENV=production tsx server.ts)
```
