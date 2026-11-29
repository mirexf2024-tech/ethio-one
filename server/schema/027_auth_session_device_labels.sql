-- Best-effort device labels for ETHIO ID session management.
ALTER TABLE auth_sessions
  ADD COLUMN IF NOT EXISTS device_label VARCHAR(100),
  ADD COLUMN IF NOT EXISTS browser_label VARCHAR(40);

UPDATE auth_sessions
SET device_label = COALESCE(device_label, 'Meeshaa duraanii'),
    browser_label = COALESCE(browser_label, 'Hin beekamne')
WHERE device_label IS NULL OR browser_label IS NULL;

INSERT INTO schema_migrations (version)
VALUES ('027_auth_session_device_labels')
ON CONFLICT (version) DO NOTHING;
