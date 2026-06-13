import path from 'path'
import { fileURLToPath } from 'url'
import { execFile } from 'child_process'
import { promisify } from 'util'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import rateLimit from 'express-rate-limit'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { pool, ensureSchema, seedDefaultData } from './db.js'

const execFileAsync = promisify(execFile)

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const app = express()
const port = Number(process.env.PORT || 3001)
const isProd = process.env.NODE_ENV === 'production'
const jwtSecret = process.env.JWT_SECRET || (isProd ? null : 'dev-secret')

if (!jwtSecret) {
  console.error('FATAL: JWT_SECRET is required in production')
  process.exit(1)
}

const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

app.set('trust proxy', 1)
app.use(helmet({ contentSecurityPolicy: false }))
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) return callback(null, true)
    return callback(new Error('Not allowed by CORS'))
  },
}))
app.use(express.json({ limit: '100kb' }))
app.use(morgan(isProd ? 'combined' : 'dev', { skip: (req) => req.path === '/api/health' }))
const staticDir = path.resolve(__dirname, '..', 'dist')
app.use(express.static(staticDir))

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Слишком много попыток. Повторите позже.' } },
})
const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Слишком много операций. Повторите позже.' } },
})

const transitions = {
  NEW: ['IN_PROGRESS'],
  IN_PROGRESS: ['CONTAINED', 'RESOLVED'],
  CONTAINED: ['RESOLVED'],
  RESOLVED: ['CLOSED'],
  CLOSED: [],
}

const roleRank = { REPORTER: 1, ANALYST: 2, ADMIN: 3 }

const permissions = {
  REPORTER: ['INCIDENT_CREATE', 'INCIDENT_READ_OWN', 'COMMENT_OWN'],
  ANALYST: ['INCIDENT_READ_ALL', 'INCIDENT_UPDATE', 'COMMENT_ALL'],
  ADMIN: ['INCIDENT_READ_ALL', 'INCIDENT_UPDATE', 'INCIDENT_DELETE', 'USER_MANAGE', 'AUDIT_READ', 'BACKUP_MANAGE'],
}

class AppError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

function errorBody(code, message, details = undefined) {
  return { error: { code, message, ...(details ? { details } : {}) } }
}

function fail(res, status, code, message, details = undefined) {
  res.status(status).json(errorBody(code, message, details))
}

function normalizeString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function publicUser(row) {
  return { id: row.id, fullName: row.full_name, email: row.email, role: row.role }
}

function signToken(user) {
  return jwt.sign(publicUser(user), jwtSecret, { expiresIn: '2h' })
}

async function logAction(req, action, entityType, entityId = null, details = {}) {
  await pool.query(
    `INSERT INTO audit_log (user_id, action, entity_type, entity_id, ip_address, details)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [req.user?.id || null, action, entityType, entityId, req.ip, details],
  )
}

function authenticate(req, res, next) {
  const token = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice('Bearer '.length)
    : null

  if (!token) {
    fail(res, 401, 'UNAUTHORIZED', 'Не выполнена аутентификация.')
    return
  }

  try {
    req.user = jwt.verify(token, jwtSecret)
    next()
  } catch {
    fail(res, 401, 'INVALID_TOKEN', 'Недействительный или истекший токен.')
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      fail(res, 403, 'FORBIDDEN', 'Недостаточно прав для выполнения операции.')
      return
    }
    next()
  }
}

function validateLogin(body) {
  const email = normalizeString(body?.email).toLowerCase()
  const password = normalizeString(body?.password)
  if (!email || !password) return { error: 'email and password are required' }
  return { value: { email, password } }
}

function validateIncident(body, partial = false) {
  const value = {
    title: normalizeString(body?.title),
    description: normalizeString(body?.description),
    incidentType: normalizeString(body?.incidentType),
    severity: normalizeString(body?.severity),
    status: normalizeString(body?.status),
    energyObjectId: Number(body?.energyObjectId),
    assignedTo: body?.assignedTo ? Number(body.assignedTo) : null,
    detectedAt: normalizeString(body?.detectedAt),
  }

  const errors = []
  if (!partial || value.title) {
    if (value.title.length < 5 || value.title.length > 160) errors.push('title must be 5..160 characters')
  }
  if (!partial || value.description) {
    if (value.description.length < 10 || value.description.length > 3000) errors.push('description must be 10..3000 characters')
  }
  if (!partial || value.incidentType) {
    if (!['MALWARE', 'UNAUTHORIZED_ACCESS', 'SCADA_ANOMALY', 'NETWORK_ATTACK', 'POLICY_VIOLATION', 'OTHER'].includes(value.incidentType)) errors.push('invalid incidentType')
  }
  if (!partial || value.severity) {
    if (!['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(value.severity)) errors.push('invalid severity')
  }
  if (!partial || value.status) {
    if (!['NEW', 'IN_PROGRESS', 'CONTAINED', 'RESOLVED', 'CLOSED'].includes(value.status)) errors.push('invalid status')
  }
  if (!partial || body?.energyObjectId !== undefined) {
    if (!Number.isInteger(value.energyObjectId) || value.energyObjectId < 1) errors.push('valid energyObjectId is required')
  }
  if (!partial || value.detectedAt) {
    if (!value.detectedAt || Number.isNaN(Date.parse(value.detectedAt))) errors.push('valid detectedAt is required')
  }

  return errors.length > 0 ? { error: errors.join(', ') } : { value }
}

async function canReadIncident(user, incidentId) {
  if (roleRank[user.role] >= roleRank.ANALYST) return true
  const { rows } = await pool.query('SELECT created_by FROM incidents WHERE id = $1', [incidentId])
  return rows[0]?.created_by === user.id
}

app.get('/api/health', (req, res) => res.json({ status: 'ok', uptime: process.uptime() }))

app.get('/api/ready', async (req, res) => {
  try {
    await pool.query('SELECT 1')
    res.json({ status: 'ready' })
  } catch {
    fail(res, 503, 'DB_UNAVAILABLE', 'База данных недоступна.')
  }
})

app.post('/api/auth/login', authLimiter, async (req, res, next) => {
  try {
    const { error, value } = validateLogin(req.body)
    if (error) {
      fail(res, 400, 'VALIDATION_ERROR', 'Некорректные данные входа.', { reason: error })
      return
    }

    const { rows } = await pool.query('SELECT * FROM users WHERE email = $1 AND is_active = TRUE', [value.email])
    const user = rows[0]
    const valid = user ? await bcrypt.compare(value.password, user.password_hash) : false

    if (!valid) {
      await logAction(req, 'LOGIN_FAILED', 'auth', null, { email: value.email })
      fail(res, 401, 'INVALID_CREDENTIALS', 'Неверный email или пароль.')
      return
    }

    req.user = publicUser(user)
    await logAction(req, 'LOGIN_SUCCESS', 'auth', user.id)
    res.json({ token: signToken(user), user: publicUser(user) })
  } catch (error) {
    next(error)
  }
})

app.get('/api/auth/me', authenticate, (req, res) => res.json({ user: req.user }))

app.get('/api/objects', authenticate, async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT * FROM energy_objects ORDER BY criticality DESC, name')
    res.json({ data: rows })
  } catch (error) {
    next(error)
  }
})

app.get('/api/users', authenticate, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT id, full_name, email, role, is_active, created_at FROM users ORDER BY id')
    res.json({ data: rows })
  } catch (error) {
    next(error)
  }
})

app.get('/api/admin/users', authenticate, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT id, full_name, email, role, is_active, created_at FROM users ORDER BY id')
    res.json({ data: rows })
  } catch (error) {
    next(error)
  }
})

app.patch('/api/admin/users/:id', authenticate, requireRole('ADMIN'), writeLimiter, async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    const role = normalizeString(req.body?.role)
    const isActive = typeof req.body?.isActive === 'boolean' ? req.body.isActive : undefined

    if (!Number.isInteger(id) || id < 1) {
      fail(res, 400, 'VALIDATION_ERROR', 'Некорректный идентификатор пользователя.')
      return
    }
    if (role && !['REPORTER', 'ANALYST', 'ADMIN'].includes(role)) {
      fail(res, 400, 'VALIDATION_ERROR', 'Некорректная роль пользователя.')
      return
    }
    if (id === req.user.id && isActive === false) {
      fail(res, 400, 'DANGEROUS_ACTION_BLOCKED', 'Администратор не может отключить собственную учетную запись.')
      return
    }

    const current = await pool.query('SELECT id, role, is_active FROM users WHERE id = $1', [id])
    if (!current.rows[0]) {
      fail(res, 404, 'NOT_FOUND', 'Пользователь не найден.')
      return
    }

    const { rows } = await pool.query(
      `UPDATE users SET role = COALESCE($1, role), is_active = COALESCE($2, is_active)
       WHERE id = $3 RETURNING id, full_name, email, role, is_active, created_at`,
      [role || null, isActive, id],
    )
    await logAction(req, 'USER_UPDATED', 'user', id, {
      oldRole: current.rows[0].role,
      newRole: rows[0].role,
      oldActive: current.rows[0].is_active,
      newActive: rows[0].is_active,
    })
    res.json({ data: rows[0] })
  } catch (error) {
    next(error)
  }
})

app.get('/api/admin/permissions', authenticate, requireRole('ADMIN'), (req, res) => {
  res.json({ data: permissions })
})

app.get('/api/incidents', authenticate, async (req, res, next) => {
  try {
    const status = normalizeString(req.query.status)
    const severity = normalizeString(req.query.severity)
    const search = normalizeString(req.query.search)
    const params = []
    const where = []

    if (req.user.role === 'REPORTER') {
      params.push(req.user.id)
      where.push(`i.created_by = $${params.length}`)
    }
    if (status) {
      params.push(status)
      where.push(`i.status = $${params.length}`)
    }
    if (severity) {
      params.push(severity)
      where.push(`i.severity = $${params.length}`)
    }
    if (search) {
      params.push(`%${search}%`)
      where.push(`(i.title ILIKE $${params.length} OR i.description ILIKE $${params.length})`)
    }

    const { rows } = await pool.query(
      `SELECT i.*, eo.name AS object_name, creator.full_name AS creator_name, assignee.full_name AS assignee_name
       FROM incidents i
       JOIN energy_objects eo ON eo.id = i.energy_object_id
       JOIN users creator ON creator.id = i.created_by
       LEFT JOIN users assignee ON assignee.id = i.assigned_to
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY i.detected_at DESC`,
      params,
    )
    res.json({ data: rows })
  } catch (error) {
    next(error)
  }
})

app.post('/api/incidents', authenticate, writeLimiter, async (req, res, next) => {
  try {
    const { error, value } = validateIncident({ ...req.body, status: req.body?.status || 'NEW' })
    if (error) {
      fail(res, 400, 'VALIDATION_ERROR', 'Некорректные данные инцидента.', { reason: error })
      return
    }

    if (req.user.role === 'REPORTER' && value.status !== 'NEW') {
      fail(res, 403, 'FORBIDDEN', 'Пользователь может создавать инциденты только со статусом NEW.')
      return
    }

    const { rows } = await pool.query(
      `INSERT INTO incidents (title, description, incident_type, severity, status, energy_object_id, created_by, assigned_to, detected_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [value.title, value.description, value.incidentType, value.severity, value.status, value.energyObjectId, req.user.id, value.assignedTo, value.detectedAt],
    )
    await logAction(req, 'INCIDENT_CREATED', 'incident', rows[0].id, { severity: value.severity })
    res.status(201).json({ data: rows[0] })
  } catch (error) {
    next(error)
  }
})

app.get('/api/incidents/:id', authenticate, async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) {
      fail(res, 400, 'VALIDATION_ERROR', 'Некорректный идентификатор инцидента.')
      return
    }
    if (!(await canReadIncident(req.user, id))) {
      fail(res, 403, 'FORBIDDEN', 'Нет доступа к этому инциденту.')
      return
    }

    const incident = await pool.query(
      `SELECT i.*, eo.name AS object_name, creator.full_name AS creator_name, assignee.full_name AS assignee_name
       FROM incidents i
       JOIN energy_objects eo ON eo.id = i.energy_object_id
       JOIN users creator ON creator.id = i.created_by
       LEFT JOIN users assignee ON assignee.id = i.assigned_to
       WHERE i.id = $1`,
      [id],
    )
    const comments = await pool.query(
      `SELECT c.*, u.full_name AS author_name FROM incident_comments c
       JOIN users u ON u.id = c.author_id WHERE c.incident_id = $1 ORDER BY c.created_at`,
      [id],
    )
    const history = await pool.query(
      `SELECT al.*, u.full_name AS user_name FROM audit_log al
       LEFT JOIN users u ON u.id = al.user_id
       WHERE al.entity_type = 'incident' AND al.entity_id = $1
       ORDER BY al.created_at DESC`,
      [id],
    )

    if (!incident.rows[0]) {
      fail(res, 404, 'NOT_FOUND', 'Инцидент не найден.')
      return
    }
    res.json({ data: { ...incident.rows[0], comments: comments.rows, history: history.rows } })
  } catch (error) {
    next(error)
  }
})

app.patch('/api/incidents/:id', authenticate, requireRole('ANALYST', 'ADMIN'), writeLimiter, async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    const { error, value } = validateIncident(req.body, true)
    if (!Number.isInteger(id) || error) {
      fail(res, 400, 'VALIDATION_ERROR', 'Некорректные данные обновления инцидента.', { reason: error || 'invalid incident id' })
      return
    }

    const current = await pool.query('SELECT * FROM incidents WHERE id = $1', [id])
    if (!current.rows[0]) {
      fail(res, 404, 'NOT_FOUND', 'Инцидент не найден.')
      return
    }
    if (value.status && value.status !== current.rows[0].status && !transitions[current.rows[0].status].includes(value.status)) {
      fail(res, 400, 'INVALID_STATUS_TRANSITION', 'Недопустимый переход статуса.')
      return
    }

    const updated = await pool.query(
      `UPDATE incidents SET
       title = COALESCE($1, title),
       description = COALESCE($2, description),
       incident_type = COALESCE($3, incident_type),
       severity = COALESCE($4, severity),
       status = COALESCE($5, status),
       energy_object_id = COALESCE($6, energy_object_id),
       assigned_to = COALESCE($7, assigned_to),
       detected_at = COALESCE($8, detected_at),
       closed_at = CASE WHEN $5 = 'CLOSED' THEN now() ELSE closed_at END,
       updated_at = now()
       WHERE id = $9 RETURNING *`,
      [value.title || null, value.description || null, value.incidentType || null, value.severity || null, value.status || null, value.energyObjectId || null, value.assignedTo, value.detectedAt || null, id],
    )
    await logAction(req, 'INCIDENT_UPDATED', 'incident', id, { oldStatus: current.rows[0].status, newStatus: value.status || current.rows[0].status })
    res.json({ data: updated.rows[0] })
  } catch (error) {
    next(error)
  }
})

app.post('/api/incidents/:id/comments', authenticate, writeLimiter, async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    const comment = normalizeString(req.body?.comment)
    if (!Number.isInteger(id) || comment.length < 3 || comment.length > 1000) {
      fail(res, 400, 'VALIDATION_ERROR', 'Комментарий должен быть длиной от 3 до 1000 символов.')
      return
    }
    if (!(await canReadIncident(req.user, id))) {
      fail(res, 403, 'FORBIDDEN', 'Нет доступа к этому инциденту.')
      return
    }

    const { rows } = await pool.query(
      `INSERT INTO incident_comments (incident_id, author_id, comment_text) VALUES ($1, $2, $3) RETURNING *`,
      [id, req.user.id, comment],
    )
    await logAction(req, 'COMMENT_ADDED', 'incident', id)
    res.status(201).json({ data: rows[0] })
  } catch (error) {
    next(error)
  }
})

app.delete('/api/incidents/:id', authenticate, requireRole('ADMIN'), writeLimiter, async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    if (!Number.isInteger(id)) {
      fail(res, 400, 'VALIDATION_ERROR', 'Некорректный идентификатор инцидента.')
      return
    }
    await pool.query('DELETE FROM incidents WHERE id = $1', [id])
    await logAction(req, 'INCIDENT_DELETED', 'incident', id)
    res.status(204).end()
  } catch (error) {
    next(error)
  }
})

app.get('/api/admin/backups', authenticate, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT * FROM backup_runs ORDER BY created_at DESC LIMIT 50')
    res.json({ data: rows })
  } catch (error) {
    next(error)
  }
})

app.post('/api/admin/backups', authenticate, requireRole('ADMIN'), writeLimiter, async (req, res, next) => {
  const backupDir = process.env.BACKUP_DIR || path.resolve(__dirname, '..', 'backups')
  const scriptPath = path.resolve(__dirname, '..', 'scripts', 'backup.sh')
  try {
    const { stdout } = await execFileAsync(scriptPath, [], {
      env: { ...process.env, BACKUP_DIR: backupDir },
      timeout: 60_000,
    })
    const storagePath = stdout.trim().split('\n').at(-1)
    const { rows } = await pool.query(
      `INSERT INTO backup_runs (backup_type, storage_path, status) VALUES ('FULL', $1, 'SUCCESS') RETURNING *`,
      [storagePath || backupDir],
    )
    await logAction(req, 'BACKUP_CREATED', 'backup', rows[0].id, { storagePath: rows[0].storage_path })
    res.status(201).json({ data: rows[0] })
  } catch (error) {
    const { rows } = await pool.query(
      `INSERT INTO backup_runs (backup_type, storage_path, status) VALUES ('FULL', $1, 'FAILED') RETURNING *`,
      [backupDir],
    )
    await logAction(req, 'BACKUP_FAILED', 'backup', rows[0].id, { reason: error.message })
    next(new AppError(500, 'BACKUP_FAILED', 'Не удалось выполнить резервное копирование.'))
  }
})

async function sendAuditLog(req, res, next) {
  try {
    const { rows } = await pool.query(
      `SELECT al.*, u.full_name AS user_name FROM audit_log al
       LEFT JOIN users u ON u.id = al.user_id ORDER BY al.created_at DESC LIMIT 100`,
    )
    res.json({ data: rows })
  } catch (error) {
    next(error)
  }
}

app.get('/api/audit-log', authenticate, requireRole('ADMIN'), sendAuditLog)
app.get('/api/admin/audit-log', authenticate, requireRole('ADMIN'), sendAuditLog)

app.use('/api', (req, res) => {
  fail(res, 404, 'NOT_FOUND', 'API-эндпоинт не найден.')
})

app.get(/^(?!\/api).*/, (req, res) => {
  res.sendFile(path.join(staticDir, 'index.html'))
})

app.use((error, req, res, next) => {
  console.error(error)
  if (error instanceof AppError) {
    res.status(error.status).json(errorBody(error.code, error.message, error.details))
    return
  }
  res.status(500).json(errorBody('INTERNAL_ERROR', 'Внутренняя ошибка сервера.'))
})

await ensureSchema()
await seedDefaultData()

app.listen(port, () => {
  console.log(`Energy incident manager API is listening on http://localhost:${port}`)
})
