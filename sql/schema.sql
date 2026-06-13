-- РГР: система управления инцидентами информационной безопасности на объекте энергетики

DROP TABLE IF EXISTS backup_runs CASCADE;
DROP TABLE IF EXISTS audit_log CASCADE;
DROP TABLE IF EXISTS incident_comments CASCADE;
DROP TABLE IF EXISTS incidents CASCADE;
DROP TABLE IF EXISTS energy_objects CASCADE;
DROP TABLE IF EXISTS users CASCADE;

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('REPORTER', 'ANALYST', 'ADMIN')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE energy_objects (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  object_type TEXT NOT NULL CHECK (object_type IN ('SUBSTATION', 'POWER_PLANT', 'DISPATCH_CENTER', 'NETWORK_SEGMENT')),
  location TEXT NOT NULL,
  criticality TEXT NOT NULL CHECK (criticality IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  owner_unit TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE incidents (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  incident_type TEXT NOT NULL CHECK (incident_type IN ('MALWARE', 'UNAUTHORIZED_ACCESS', 'SCADA_ANOMALY', 'NETWORK_ATTACK', 'POLICY_VIOLATION', 'OTHER')),
  severity TEXT NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  status TEXT NOT NULL CHECK (status IN ('NEW', 'IN_PROGRESS', 'CONTAINED', 'RESOLVED', 'CLOSED')),
  energy_object_id INTEGER NOT NULL REFERENCES energy_objects(id),
  created_by INTEGER NOT NULL REFERENCES users(id),
  assigned_to INTEGER REFERENCES users(id),
  detected_at TIMESTAMP NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT now(),
  closed_at TIMESTAMP
);

CREATE TABLE incident_comments (
  id SERIAL PRIMARY KEY,
  incident_id INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id),
  comment_text TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id INTEGER,
  ip_address TEXT,
  details JSONB,
  created_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE backup_runs (
  id SERIAL PRIMARY KEY,
  backup_type TEXT NOT NULL CHECK (backup_type IN ('FULL', 'INCREMENTAL')),
  storage_path TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('SUCCESS', 'FAILED')),
  created_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE INDEX idx_incidents_status ON incidents(status);
CREATE INDEX idx_incidents_severity ON incidents(severity);
CREATE INDEX idx_incidents_detected_at ON incidents(detected_at);
CREATE INDEX idx_audit_log_created_at ON audit_log(created_at);
