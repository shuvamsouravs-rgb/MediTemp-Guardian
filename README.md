# MediTemp Guardian — Smart Medicine Cold Chain Monitoring System

MediTemp Guardian is an IoT-enabled pharmaceutical cold-chain monitoring platform built for real-time transport temperature tracking, configurable medicine storage thresholds, excursion exposure logging, and ESP32 hardware integration.

## Features

- **Driver-First Dashboard**: Instant visual clarity on selected medicine, permitted range, live temperature (°C), shipment health status (`Within configured storage limits`, `Approaching configured limits`, `Temperature excursion detected`, `Sensor signal unavailable`), and plain-language driver actions.
- **Live Monitoring & Full-Screen Mode**: Oversized thermal gauge, real-time Recharts stream, continuous excursion exposure timer, hardware buzzer/LED telemetry, and distraction-free full-screen view.
- **Configurable Medicine Profiles**: Includes editable demonstration presets (Insulin, Vaccine, Temperature-Sensitive Biologic, Frozen Cryo) plus custom profiles. Selecting a medicine dynamically updates thresholds across the dashboard, charts, alerts, and ESP32 config endpoint.
- **Shipment Management**: Full lifecycle (`Scheduled`, `In Transit`, `Alert`, `Delivered`, `Completed`) with shipment-level temperature charts and excursion audit trails.
- **Dual Operating Modes**:
  - **Mode A (Demo Mode)**: Server-authoritative simulated telemetry clearly labeled `SIMULATED DATA`, with instant scenario triggers (Normal 5.0°C, Warning 7.7°C, High Excursion 9.5°C, Cold Excursion 0.5°C, Sensor Disconnected), manual temperature slider, and thermal drift toggle.
  - **Mode B (Live IoT Mode)**: Authenticated HTTP API endpoints for ESP32 devices over Wi-Fi or local LAN, with SHA-256 device token verification and configurable stale-data watchdog.
- **Excursion Tracking & Compliance Reports**: Tracks start/end time, duration, peak/low temperatures, time above max, and time below min. Exports sanitized CSV files and print-ready reports.

## Local Quick Start

1. Install dependencies:
   ```bash
   npm install
   ```
2. Optional: Copy `.env.example` to `.env` and configure `ESP32_DEFAULT_DEVICE_TOKEN` or Supabase credentials.
3. Start the full-stack server (Express + WebSockets + Vite on port 3000):
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000` in your browser.

## Supabase Database Setup (Optional Cloud Persistence)

SQL migrations and seed data are included in:
- `supabase/migrations/001_initial_schema.sql`
- `supabase/seed.sql`

Run them in your Supabase SQL Editor and set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in `.env`. Without Supabase credentials, the app operates out of the box using the built-in persistent Express + WebSocket backend (`data/meditemp-db.json`).

## ESP32 HTTP API Endpoints

- `POST /api/esp32/telemetry` — Send `{ device_id, temperature, sensor_connected, ip_address, wifi_rssi, timestamp }` with `X-Device-Token` header.
- `GET /api/esp32/config?device_id=MTG-ESP32-001` — Fetch active medicine thresholds and alarm status.
- `POST /api/esp32/heartbeat` — Update device last-seen heartbeat.
- `POST /api/esp32/ack` — Acknowledge alarm from hardware button.
