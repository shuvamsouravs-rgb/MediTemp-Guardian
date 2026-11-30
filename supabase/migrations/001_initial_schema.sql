-- MediTemp Guardian — Smart Medicine Cold Chain Monitoring System
-- Initial PostgreSQL / Supabase Migration Schema

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users table (mirrors auth.users profiles & RBAC roles)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'driver' CHECK (role IN ('driver', 'dispatcher', 'admin', 'qa_auditor')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. ESP32 Devices table (stores SHA-256 hash of device token, never plaintext secrets)
CREATE TABLE IF NOT EXISTS public.devices (
  id TEXT PRIMARY KEY,
  device_name TEXT NOT NULL,
  device_token_hash TEXT NOT NULL,
  firmware_version TEXT NOT NULL DEFAULT 'v1.4.2',
  connection_status TEXT NOT NULL DEFAULT 'OFFLINE' CHECK (connection_status IN ('ONLINE', 'OFFLINE', 'SENSOR_DISCONNECTED', 'DATA_STALE')),
  ip_address TEXT,
  wifi_status TEXT DEFAULT 'Disconnected',
  wifi_rssi INTEGER,
  sensor_connected BOOLEAN NOT NULL DEFAULT FALSE,
  buzzer_active BOOLEAN NOT NULL DEFAULT FALSE,
  red_led_active BOOLEAN NOT NULL DEFAULT FALSE,
  green_led_active BOOLEAN NOT NULL DEFAULT FALSE,
  current_temperature DOUBLE PRECISION,
  last_seen TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Medicine Profiles table
CREATE TABLE IF NOT EXISTS public.medicines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  medicine_name TEXT NOT NULL,
  category TEXT NOT NULL,
  min_temperature DOUBLE PRECISION NOT NULL,
  max_temperature DOUBLE PRECISION NOT NULL,
  warning_margin DOUBLE PRECISION NOT NULL DEFAULT 0.5 CHECK (warning_margin >= 0),
  storage_notes TEXT NOT NULL DEFAULT '',
  reference_info TEXT NOT NULL DEFAULT 'Verify exact storage thresholds against manufacturer product insert and package label.',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_temp_bounds CHECK (min_temperature < max_temperature)
);

-- 4. Shipments table
CREATE TABLE IF NOT EXISTS public.shipments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_code TEXT UNIQUE NOT NULL,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE RESTRICT,
  device_id TEXT NOT NULL REFERENCES public.devices(id) ON DELETE RESTRICT,
  driver_name TEXT NOT NULL,
  vehicle_id TEXT NOT NULL,
  origin TEXT NOT NULL,
  destination TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Scheduled', 'In Transit', 'Delivered', 'Alert', 'Completed')),
  start_time TIMESTAMPTZ,
  estimated_delivery TIMESTAMPTZ,
  end_time TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Temperature Readings time-series table
CREATE TABLE IF NOT EXISTS public.temperature_readings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id TEXT NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  shipment_id UUID NOT NULL REFERENCES public.shipments(id) ON DELETE CASCADE,
  temperature DOUBLE PRECISION,
  status TEXT NOT NULL CHECK (status IN ('SAFE', 'WARNING', 'CRITICAL', 'SENSOR_ERROR')),
  sensor_connected BOOLEAN NOT NULL DEFAULT TRUE,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Alerts table
CREATE TABLE IF NOT EXISTS public.alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id TEXT NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  shipment_id UUID NOT NULL REFERENCES public.shipments(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE RESTRICT,
  alert_type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('WARNING', 'CRITICAL', 'ERROR')),
  temperature DOUBLE PRECISION,
  message TEXT NOT NULL,
  acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  acknowledged_by TEXT,
  acknowledged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Excursions table (permanent audit trail of out-of-range exposure)
CREATE TABLE IF NOT EXISTS public.excursions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id UUID NOT NULL REFERENCES public.shipments(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  medicine_id UUID NOT NULL REFERENCES public.medicines(id) ON DELETE RESTRICT,
  direction TEXT NOT NULL CHECK (direction IN ('ABOVE_MAX', 'BELOW_MIN')),
  start_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  end_time TIMESTAMPTZ,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  max_temperature DOUBLE PRECISION NOT NULL,
  min_temperature DOUBLE PRECISION NOT NULL
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_readings_shipment_time ON public.temperature_readings (shipment_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_readings_device_time ON public.temperature_readings (device_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_shipment_ack ON public.alerts (shipment_id, acknowledged, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_excursions_shipment ON public.excursions (shipment_id, start_time DESC);
CREATE INDEX IF NOT EXISTS idx_shipments_status ON public.shipments (status);

-- Row Level Security (RLS)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.temperature_readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.excursions ENABLE ROW LEVEL SECURITY;

-- Policies for authenticated operators/drivers (service role bypasses RLS for ESP32 ingestion)
CREATE POLICY "Authenticated users read profiles" ON public.users
  FOR SELECT TO authenticated USING (auth.uid() = id OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin', 'dispatcher', 'qa_auditor')));

CREATE POLICY "Authenticated users read medicines" ON public.medicines
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Dispatchers and admins manage medicines" ON public.medicines
  FOR ALL TO authenticated USING (
    EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role IN ('admin', 'dispatcher'))
  );

CREATE POLICY "Authenticated users read devices" ON public.devices
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Authenticated users read shipments" ON public.shipments
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Authenticated users update shipments" ON public.shipments
  FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Authenticated users read readings" ON public.temperature_readings
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Authenticated users read alerts" ON public.alerts
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Authenticated users acknowledge alerts" ON public.alerts
  FOR UPDATE TO authenticated USING (true);

CREATE POLICY "Authenticated users read excursions" ON public.excursions
  FOR SELECT TO authenticated USING (true);

-- Enable Supabase Realtime publications for live telemetry
ALTER PUBLICATION supabase_realtime ADD TABLE public.temperature_readings;
ALTER PUBLICATION supabase_realtime ADD TABLE public.alerts;
ALTER PUBLICATION supabase_realtime ADD TABLE public.devices;
ALTER PUBLICATION supabase_realtime ADD TABLE public.excursions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.shipments;
