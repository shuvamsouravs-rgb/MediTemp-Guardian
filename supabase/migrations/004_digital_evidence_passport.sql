-- Non-destructive migration for Digital Evidence Passport module
-- Adds batch/dispatch metadata, passports, encrypted-path evidence documents, AI advisory summaries, and append-only audit logs.

ALTER TABLE public.shipments
  ADD COLUMN IF NOT EXISTS batch_number TEXT,
  ADD COLUMN IF NOT EXISTS dispatch_date TIMESTAMPTZ;

ALTER TABLE public.shipment_timeline
  ADD COLUMN IF NOT EXISTS actor_role TEXT,
  ADD COLUMN IF NOT EXISTS source TEXT;

ALTER TABLE public.temperature_readings
  ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'SENSOR_LIVE';

CREATE TABLE IF NOT EXISTS public.digital_evidence_passports (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL UNIQUE REFERENCES public.shipments(id) ON DELETE CASCADE,
  shipment_code TEXT NOT NULL,
  product_id TEXT NOT NULL REFERENCES public.medicines(id),
  product_name TEXT NOT NULL,
  batch_number TEXT NOT NULL,
  origin TEXT NOT NULL,
  destination TEXT NOT NULL,
  dispatch_date TIMESTAMPTZ,
  expected_delivery_date TIMESTAMPTZ,
  verification_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW'
    CHECK (verification_status IN ('VERIFIED', 'PARTIALLY_VERIFIED', 'PENDING_REVIEW', 'INCOMPLETE_DATA')),
  verified_by_id TEXT REFERENCES public.users(id),
  verified_by_name TEXT,
  verified_at TIMESTAMPTZ,
  verification_notes TEXT,
  qr_token TEXT NOT NULL UNIQUE,
  ai_summary JSONB,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dep_shipment ON public.digital_evidence_passports(shipment_id);
CREATE INDEX IF NOT EXISTS idx_dep_status ON public.digital_evidence_passports(verification_status);
CREATE INDEX IF NOT EXISTS idx_dep_batch ON public.digital_evidence_passports(batch_number);

CREATE TABLE IF NOT EXISTS public.passport_documents (
  id TEXT PRIMARY KEY,
  passport_id TEXT NOT NULL REFERENCES public.digital_evidence_passports(id) ON DELETE CASCADE,
  shipment_id TEXT NOT NULL REFERENCES public.shipments(id) ON DELETE CASCADE,
  document_type TEXT NOT NULL
    CHECK (document_type IN ('TEMPERATURE_REPORT', 'PACKAGING_VERIFICATION', 'DISPATCH_RECORD', 'DELIVERY_CONFIRMATION', 'INSPECTION_REPORT')),
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL,
  storage_key TEXT NOT NULL,
  sha256_checksum TEXT NOT NULL,
  notes TEXT,
  uploaded_by_id TEXT NOT NULL REFERENCES public.users(id),
  uploaded_by_name TEXT NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_passport_docs_passport ON public.passport_documents(passport_id, uploaded_at DESC);

-- Append-only audit trail (application layer forbids UPDATE / DELETE)
CREATE TABLE IF NOT EXISTS public.passport_audit_logs (
  id TEXT PRIMARY KEY,
  passport_id TEXT NOT NULL REFERENCES public.digital_evidence_passports(id) ON DELETE CASCADE,
  shipment_id TEXT NOT NULL REFERENCES public.shipments(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  summary TEXT NOT NULL,
  previous_value TEXT,
  new_value TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_passport_audit_passport ON public.passport_audit_logs(passport_id, created_at ASC);
