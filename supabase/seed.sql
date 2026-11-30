-- Demonstration seed profiles (Verify all real product storage ranges against manufacturer labels)
INSERT INTO public.medicines (medicine_name, category, min_temperature, max_temperature, warning_margin, storage_notes, reference_info)
VALUES
  (
    'Insulin (Demo Profile)',
    'Endocrinology / Biologic',
    2.0,
    8.0,
    0.5,
    'Refrigerated unopened vials/pens. Do not freeze. Discard if frozen or exposed to excessive heat.',
    'Demonstration profile only. Verify specific insulin brand storage rules on manufacturer package insert.'
  ),
  (
    'Vaccine (Editable Demo Profile)',
    'Immunization / Cold Chain',
    2.0,
    8.0,
    0.6,
    'Standard 2°C to 8°C vaccine cold-chain demonstration profile. Adjust limits for ultra-cold or frozen formulations.',
    'Demonstration profile only. Different vaccines require distinct ranges (e.g. 2–8°C vs -20°C vs -70°C).'
  ),
  (
    'Temperature-Sensitive Biologic',
    'Monoclonal Antibody / Specialty',
    2.0,
    6.0,
    0.4,
    'Narrow thermal band biologic profile. Minimize door openings and verify insulated liner integrity.',
    'Custom biologic demonstration profile. Always confirm exact tolerance window with QA release documentation.'
  )
ON CONFLICT DO NOTHING;

-- Default ESP32 telemetry unit (token hash corresponds to 'mtg-dev-esp32-token-change-in-prod')
INSERT INTO public.devices (id, device_name, device_token_hash, firmware_version, connection_status, wifi_status, sensor_connected)
VALUES (
  'MTG-ESP32-001',
  'Cargo Bay Probe Alpha',
  encode(digest('mtg-dev-esp32-token-change-in-prod', 'sha256'), 'hex'),
  'v2.1.4-ESP32',
  'OFFLINE',
  'Standby',
  false
)
ON CONFLICT (id) DO NOTHING;
