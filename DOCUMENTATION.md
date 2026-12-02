# MediTemp Guardian — System Documentation

**MediTemp Guardian** is a real-time pharmaceutical cold-chain temperature and GPS monitoring platform engineered for medicine transportation across **East and Northeast India (12 states)**. It pairs an Express + WebSocket backend and React dashboard with ESP32 + NEO-6M GPS IoT hardware, role-scoped Driver and Organization Authority portals, a 20-second repeating excursion alarm, and offline-resilient synchronization.

---

## 1. Regional Coverage & Localization

- **Supported States (12)**:
  - **Northeast India (8)**: Assam, Arunachal Pradesh, Manipur, Meghalaya, Mizoram, Nagaland, Tripura, Sikkim
  - **East India (4)**: West Bengal, Bihar, Jharkhand, Odisha
- **Regional Telemetry Context**:
  - Terrain classifications (`Valley / Highway`, `Mountainous`, `Remote Hill Route`)
  - Corridor tracking across state, district, city/town, pickup hub, and delivery destination
  - Interactive Leaflet fleet map with regional cold hubs, live GPS trails, and state filters
- **India-Standard Formats**:
  - Temperature in `°C`
  - Dates in `DD/MM/YYYY`
  - Timestamps in `IST` (`Asia/Kolkata`)
  - Indian mobile formatting (`+91`)

---

## 2. Role-Based Authentication & Portals

The platform requires sign-in before accessing any portal, telemetry stream, or API endpoint (`401 Unauthorized` for unauthenticated API calls; session-authenticated WebSocket handshake).

### Roles
- **`driver`**: Restricted to Portal A (**Driver Portal**). Receives server-scoped state containing only shipments, telemetry, alerts, and issues assigned to that driver.
- **`authority`**: Access to Portal B (**Organization Authority Portal**) for multi-shipment monitoring, fleet GPS maps, medicine profile management, alert acknowledgment, issue resolution, and operational settings.
- **`admin`**: Full Organization Authority access plus user registration, password resets, device configuration, and ESP32 device token rotation.

### Portal A — Driver Portal
Mobile-first interface designed for safe roadside operation:
- Displays assigned shipment ID, vehicle number, selected medicine & configured safe limits, pickup/delivery hubs, progress %, live temperature (`°C`), GPS status, and connectivity state.
- Color-coded thermal status (`SAFE` / Green, `WARNING` / Amber, `CRITICAL` / Red, `SENSOR_ERROR` or stale / Gray).
- Direct driver actions: **Start Shipment**, **Acknowledge Alarm**, **View Route**, **Contact Authority**, **Report Issue**, and **Mark Delivery Completed**.
- **Weak-Network / Offline Queue**: When connectivity drops in hill blind spots, alarm acknowledgments and field issue reports queue locally in the browser and sync automatically once connectivity returns (`POST /api/offline/sync`), while a local 20-second audible safety alarm continues if an unacknowledged critical excursion is active.

### Portal B — Organization Authority Portal
Multi-view command interface for dispatchers, cold-chain supervisors, and administrators:
- **Authority Command**: Fleet-wide KPIs, state filter bar, interactive East & Northeast India GPS map, live 13-column searchable/sortable shipment table, priority alert queue, and driver issue resolution.
- **NE India GPS Map**: Full-screen regional fleet map with live markers, route corridors, and shipment inspection modals.
- **Thermal Overview & Live Monitoring**: Oversized thermal gauge, real-time Recharts stream, continuous excursion exposure timer, hardware LED/buzzer status, and Escape-safe fullscreen monitoring mode.
- **Shipments & Medicine Profiles**: Create/schedule/activate shipments and configure medicine storage profiles (min/max °C, warning margin, max excursion minutes).
- **Alert Queue & Compliance Reports**: Filterable excursion and sensor audit logs with IST date filtering, CSV export, and print-ready reports.
- **ESP32 & GPS Devices**: Hardware diagnostics, remote buzzer/LED/GPS toggles, Arduino + TinyGPS++ integration snippets, and SHA-256 device token provisioning.
- **Settings & Users**: Switch between **Mode A (Demo Simulation)** and **Mode B (Live ESP32 IoT)**, configure stale-data watchdog timeout, GPS interval, 20-second alarm repeat cadence, and manage organization accounts.

---

## 3. Alerting & 20-Second Repeating Alarm Lifecycle

1. **Threshold Evaluation** (`shared/safety.ts`): Evaluates incoming readings against the assigned medicine's `min_temperature`, `max_temperature`, `warning_margin`, and `stale_timeout_seconds`.
2. **Critical Excursion Trigger**: Activates the ESP32 buzzer and red LED, logs an excursion window, records an alert, and broadcasts an `alarm:beep` WebSocket event.
3. **20-Second Non-Blocking Repeat**: Every `alarm_repeat_interval_seconds` (default `20s`), the server re-triggers unacknowledged `CRITICAL` alerts and sends `BUZZ_REPEAT` commands to the device until acknowledged.
4. **Acknowledgment vs. Recovery**:
   - **Acknowledged** (via Driver Portal, Authority Portal, or ESP32 cabin button): Immediately silences the buzzer and records operator, timestamp, and temperature at acknowledgment without creating duplicate alerts on the same ongoing excursion.
   - **Recovered**: When temperature returns within safe bounds, open excursions close and acknowledged critical alerts transition to `RESOLVED`.

---

## 4. Operating Modes & Hardware APIs

### Mode A — Demo Simulation (`DEMO`)
Server-authoritative telemetry simulation labeled `SIMULATED DATA` / `SIMULATED GPS`, including scenario triggers (Safe, Warning, Critical High, Critical Low, Sensor Disconnect, Stale Data, GPS Loss/Restore) and a manual temperature slider.

### Mode B — Live ESP32 IoT (`LIVE_IOT`)
Hardware endpoints authenticated with `X-Device-Token` (SHA-256 hashed server-side):
- `POST /api/esp32/telemetry` — Ingests temperature, sensor state, NEO-6M GPS coordinates, and cabin button acknowledgment; returns active thresholds, alarm state, and pending commands.
- `POST /api/esp32/sync-batch` — Flushes buffered offline readings and hardware acknowledgments collected during cellular dead zones.
- `GET /api/esp32/config?device_id=<id>` — Returns assigned medicine thresholds, GPS interval, alarm repeat interval, and LED/buzzer state.
- `POST /api/esp32/heartbeat` — Updates device connectivity heartbeat.
- `POST /api/esp32/ack` — Records physical cabin button alarm acknowledgment.
- `POST /api/esp32/alert` — Direct hardware alert report endpoint.

---

## 5. Persistence & Deployment

- **Built-in Backend**: Express + `ws` WebSocket server on port `3000` with atomic JSON persistence in `data/meditemp-db.json` and scrypt-salted password hashes.
- **Optional Supabase Cloud Schema**: SQL migrations are available in `supabase/migrations/001_initial_schema.sql` and `supabase/migrations/002_northeast_gps_alarms.sql` alongside `supabase/seed.sql`.
- **Commands**:
  - `npm install` — Install dependencies
  - `npm run dev` — Start development server (Express + WebSockets + Vite on port 3000)
  - `npm run lint` — TypeScript check (`tsc --noEmit`)
  - `npm run build` — Production frontend build (`vite build`)
  - `npm start` — Run production Node server (`tsx server.ts`)
