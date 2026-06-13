import bcrypt from 'bcryptjs'
import { Pool } from 'pg'

const connectionString = (process.env.DATABASE_URL || '').trim() || null

const pool = new Pool(
  connectionString
    ? { connectionString, max: Number(process.env.DB_POOL_MAX || 10) }
    : {
        host: process.env.DB_HOST || '127.0.0.1',
        port: Number(process.env.DB_PORT || 5432),
        user: process.env.DB_USER || 'postgres',
        password: process.env.DB_PASSWORD || 'postgres',
        database: process.env.DB_NAME || 'energy_incidents',
        max: Number(process.env.DB_POOL_MAX || 10),
      },
)

pool.on('error', (error) => {
  console.error('[pg] idle client error:', error.message)
})

export async function ensureSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('REPORTER', 'ANALYST', 'ADMIN')),
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMP NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS energy_objects (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      object_type TEXT NOT NULL CHECK (object_type IN ('SUBSTATION', 'POWER_PLANT', 'DISPATCH_CENTER', 'NETWORK_SEGMENT')),
      location TEXT NOT NULL,
      criticality TEXT NOT NULL CHECK (criticality IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
      owner_unit TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS incidents (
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

    CREATE TABLE IF NOT EXISTS incident_comments (
      id SERIAL PRIMARY KEY,
      incident_id INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
      author_id INTEGER NOT NULL REFERENCES users(id),
      comment_text TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id),
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      ip_address TEXT,
      details JSONB,
      created_at TIMESTAMP NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS backup_runs (
      id SERIAL PRIMARY KEY,
      backup_type TEXT NOT NULL CHECK (backup_type IN ('FULL', 'INCREMENTAL')),
      storage_path TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('SUCCESS', 'FAILED')),
      created_at TIMESTAMP NOT NULL DEFAULT now()
    );

    CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents(status);
    CREATE INDEX IF NOT EXISTS idx_incidents_severity ON incidents(severity);
    CREATE INDEX IF NOT EXISTS idx_incidents_detected_at ON incidents(detected_at);
    CREATE INDEX IF NOT EXISTS idx_audit_log_created_at ON audit_log(created_at);
  `)
}

export async function seedDefaultData() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM users')
  if (rows[0].count > 0) return

  const passwordHash = await bcrypt.hash('Password123!', 12)

  await pool.query('BEGIN')
  try {
    await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role) VALUES
       ('Администратор ИБ', 'admin@energy.local', $1, 'ADMIN'),
       ('Аналитик SOC', 'analyst@energy.local', $1, 'ANALYST'),
       ('Диспетчер подстанции', 'reporter@energy.local', $1, 'REPORTER')`,
      [passwordHash],
    )

    await pool.query(`
      INSERT INTO energy_objects (name, object_type, location, criticality, owner_unit) VALUES
      ('ПС 220 кВ Северная', 'SUBSTATION', 'Новосибирская область', 'CRITICAL', 'Служба эксплуатации сетей'),
      ('Диспетчерский центр АСУ ТП', 'DISPATCH_CENTER', 'Новосибирск', 'CRITICAL', 'Оперативно-диспетчерская служба'),
      ('Сегмент телемеханики DMZ', 'NETWORK_SEGMENT', 'ЦОД энергопредприятия', 'HIGH', 'Служба ИТ и ИБ')
    `)

    await pool.query(`
      INSERT INTO incidents (title, description, incident_type, severity, status, energy_object_id, created_by, assigned_to, detected_at) VALUES
      ('Подозрительная авторизация в АРМ инженера', 'Зафиксирована серия неуспешных входов и успешный вход с нетипичного адреса.', 'UNAUTHORIZED_ACCESS', 'HIGH', 'IN_PROGRESS', 2, 3, 2, now() - interval '3 hours'),
      ('Аномалия Modbus-трафика', 'Система мониторинга выявила превышение частоты команд чтения регистров.', 'SCADA_ANOMALY', 'CRITICAL', 'NEW', 1, 3, 2, now() - interval '1 hour')
    `)

    await pool.query(
      `INSERT INTO backup_runs (backup_type, storage_path, status)
       VALUES ('FULL', '/var/backups/energy-incidents/full-latest.dump', 'SUCCESS')`,
    )

    await pool.query('COMMIT')
  } catch (error) {
    await pool.query('ROLLBACK')
    throw error
  }
}

export { pool }
