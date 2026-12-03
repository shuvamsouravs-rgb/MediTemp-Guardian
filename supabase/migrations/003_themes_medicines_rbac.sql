-- Non-destructive upgrade for Dual Themes, 11 Medicine Profiles, First-Login Password Enforcement, and Setup Tokens

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS theme_preference TEXT NOT NULL DEFAULT 'system';

CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  issued_by TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user
  ON public.password_reset_tokens(user_id, expires_at DESC);

ALTER TABLE public.medicines
  ADD COLUMN IF NOT EXISTS recommended_range TEXT,
  ADD COLUMN IF NOT EXISTS freeze_sensitivity BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS heat_sensitivity BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS light_sensitivity BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS transportation_instructions TEXT,
  ADD COLUMN IF NOT EXISTS precautions TEXT,
  ADD COLUMN IF NOT EXISTS excursion_allowance_notes TEXT,
  ADD COLUMN IF NOT EXISTS bulk_storage_notes TEXT,
  ADD COLUMN IF NOT EXISTS needs_verification_warning BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.devices
  ADD COLUMN IF NOT EXISTS oled_status TEXT,
  ADD COLUMN IF NOT EXISTS network_status TEXT;

ALTER TABLE public.temperature_readings
  ADD COLUMN IF NOT EXISTS medicine_id TEXT;
