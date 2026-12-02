-- MediTemp Guardian — Non-Destructive Northeast India, GPS & Repeating Alarm Migration
-- Preserves all existing tables and data from 001_initial_schema.sql

-- 1. Organizations table
CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT UNIQUE NOT NULL,
  primary_state TEXT NOT NULL DEFAULT 'Assam',
  emergency_hotline TEXT NOT NULL DEFAULT '+91-361-2234500',
  contact_email TEXT NOT NULL DEFAULT 'control@nepharma.in',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Extend Users table for Northeast India RBAC & Driver profiles
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS assigned_state TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS password_hash TEXT;

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE public.users ADD CONSTRAINT users_role_check
  CHECK (role IN ('driver', 'authority', 'dispatcher', 'admin', 'qa_auditor'));

-- 3. Extend Devices table for UART GPS & 20s repeating alarm state
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS gps_module_connected BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS last_lat DOUBLE PRECISION;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS last_lng DOUBLE PRECISION;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS last_gps_accuracy_m DOUBLE PRECISION;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS last_speed_kmh DOUBLE PRECISION;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS last_heading DOUBLE PRECISION;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS gps_fix BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS gps_status TEXT NOT NULL DEFAULT 'UNAVAILABLE';
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS gps_updated_at TIMESTAMPTZ;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS alarm_repeat_interval_seconds INTEGER NOT NULL DEFAULT 20;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS last_alarm_beep_at TIMESTAMPTZ;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS alarm_repeat_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS offline_queue_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.devices ADD COLUMN IF NOT EXISTS last_heartbeat_at TIMESTAMPTZ;

-- 4. Extend Shipments table with Northeast India regional route & driver assignment
ALTER TABLE public.shipments ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL;
ALTER TABLE public.shipments ADD COLUMN IF NOT EXISTS driver_id UUID REFERENCES public.users(id) ON DELETE SET NULL;
ALTER TABLE public.shipments ADD COLUMN IF NOT EXISTS driver_phone TEXT;
ALTER TABLE public.shipments ADD COLUMN IF NOT EXISTS origin_state TEXT;
ALTER TABLE public.shipments ADD COLUMN IF NOT EXISTS origin_district TEXT;
ALTER TABLE public.shipments ADD COLUMN IF NOT EXISTS origin_city TEXT;
ALTER TABLE public.shipments ADD COLUMN IF NOT EXISTS destination_state TEXT;
ALTER TABLE public.shipments ADD COLUMN IF NOT EXISTS destination_district TEXT;
ALTER TABLE public.shipments ADD COLUMN IF NOT EXISTS destination_city TEXT;
ALTER TABLE public.shipments ADD COLUMN IF NOT EXISTS origin_lat DOUBLE PRECISION;
ALTER TABLE public.shipments ADD COLUMN IF NOT EXISTS origin_lng DOUBLE PRECISION;
ALTER TABLE public.shipments ADD COLUMN IF NOT EXISTS destination_lat DOUBLE PRECISION;
ALTER TABLE public.shipments ADD COLUMN IF NOT EXISTS destination_lng DOUBLE PRECISION;
ALTER TABLE public.shipments ADD COLUMN IF NOT EXISTS route_corridor TEXT;
ALTER TABLE public.shipments ADD COLUMN IF NOT EXISTS terrain_type TEXT;
ALTER TABLE public.shipments ADD COLUMN IF NOT EXISTS progress_percent INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.shipments ADD COLUMN IF NOT EXISTS gps_update_interval_seconds INTEGER NOT NULL DEFAULT 10;

-- 5. GPS Location History table
CREATE TABLE IF NOT EXISTS public.gps_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id UUID NOT NULL REFERENCES public.shipments(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL REFERENCES public.devices(id) ON DELETE CASCADE,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  accuracy_m DOUBLE PRECISION NOT NULL DEFAULT 10,
  speed_kmh DOUBLE PRECISION NOT NULL DEFAULT 0,
  heading DOUBLE PRECISION,
  gps_fix BOOLEAN NOT NULL DEFAULT TRUE,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gps_shipment_time ON public.gps_locations (shipment_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_gps_device_time ON public.gps_locations (device_id, recorded_at DESC);

-- 6. Extend Alerts table for 20-second repeating alarms & driver acknowledgment tracking
ALTER TABLE public.alerts ADD COLUMN IF NOT EXISTS alarm_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (alarm_status IN ('ACTIVE', 'ACKNOWLEDGED', 'RESOLVED'));
ALTER TABLE public.alerts ADD COLUMN IF NOT EXISTS repeat_interval_seconds INTEGER NOT NULL DEFAULT 20;
ALTER TABLE public.alerts ADD COLUMN IF NOT EXISTS repeat_count INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.alerts ADD COLUMN IF NOT EXISTS last_triggered_at TIMESTAMPTZ;
ALTER TABLE public.alerts ADD COLUMN IF NOT EXISTS acknowledged_driver_id UUID REFERENCES public.users(id) ON DELETE SET NULL;
ALTER TABLE public.alerts ADD COLUMN IF NOT EXISTS temperature_at_ack DOUBLE PRECISION;
ALTER TABLE public.alerts ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;
ALTER TABLE public.alerts ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;

-- 7. Driver Issue Reports table
CREATE TABLE IF NOT EXISTS public.driver_issues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id UUID NOT NULL REFERENCES public.shipments(id) ON DELETE CASCADE,
  driver_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  driver_name TEXT NOT NULL,
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Shipment Timeline Events table
CREATE TABLE IF NOT EXISTS public.shipment_timeline (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id UUID NOT NULL REFERENCES public.shipments(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_timeline_shipment ON public.shipment_timeline (shipment_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_issues_shipment ON public.driver_issues (shipment_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_shipments_driver ON public.shipments (driver_id);

-- Row Level Security for new tables
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gps_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipment_timeline ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users read organizations" ON public.organizations
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Authenticated users read gps_locations" ON public.gps_locations
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Authenticated users read driver_issues" ON public.driver_issues
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Authenticated users insert driver_issues" ON public.driver_issues
  FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Authenticated users read shipment_timeline" ON public.shipment_timeline
  FOR SELECT TO authenticated USING (true);

-- Realtime publications
ALTER PUBLICATION supabase_realtime ADD TABLE public.gps_locations;
ALTER PUBLICATION supabase_realtime ADD TABLE public.driver_issues;
ALTER PUBLICATION supabase_realtime ADD TABLE public.shipment_timeline;
