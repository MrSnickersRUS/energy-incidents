import assert from 'node:assert/strict'
import { test } from 'node:test'

const baseUrl = process.env.API_BASE_URL || 'http://localhost:3001'
const defaultPassword = process.env.TEST_PASSWORD || 'Password123!'

async function api(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })
  const text = await response.text()
  const body = text ? JSON.parse(text) : null
  return { response, body }
}

async function login(email) {
  const { response, body } = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: defaultPassword }),
  })
  assert.equal(response.status, 200)
  assert.ok(body.token)
  return body
}

test('health endpoint is public', async () => {
  const { response, body } = await api('/api/health')
  assert.equal(response.status, 200)
  assert.equal(body.status, 'ok')
})

test('protected incidents endpoint rejects anonymous access', async () => {
  const { response, body } = await api('/api/incidents')
  assert.equal(response.status, 401)
  assert.equal(body.error.code, 'UNAUTHORIZED')
})

test('login returns JWT and role information', async () => {
  const { user, token } = await login('admin@energy.local')
  assert.equal(user.role, 'ADMIN')
  assert.match(token, /^[\w-]+\.[\w-]+\.[\w-]+$/)
})

test('reporter cannot read admin audit log', async () => {
  const { token } = await login('reporter@energy.local')
  const { response, body } = await api('/api/audit-log', {
    headers: { Authorization: `Bearer ${token}` },
  })
  assert.equal(response.status, 403)
  assert.equal(body.error.code, 'FORBIDDEN')
})

test('admin can read users, permissions and backups', async () => {
  const { token } = await login('admin@energy.local')
  const headers = { Authorization: `Bearer ${token}` }
  const users = await api('/api/admin/users', { headers })
  const permissions = await api('/api/admin/permissions', { headers })
  const backups = await api('/api/admin/backups', { headers })

  assert.equal(users.response.status, 200)
  assert.ok(users.body.data.some((user) => user.role === 'ADMIN'))
  assert.equal(permissions.response.status, 200)
  assert.ok(permissions.body.data.ADMIN.includes('USER_MANAGE'))
  assert.equal(backups.response.status, 200)
  assert.ok(Array.isArray(backups.body.data))
})

test('reporter can create incident and analyst can update it', async () => {
  const reporter = await login('reporter@energy.local')
  const analyst = await login('analyst@energy.local')

  const created = await api('/api/incidents', {
    method: 'POST',
    headers: { Authorization: `Bearer ${reporter.token}` },
    body: JSON.stringify({
      title: `Тестовый инцидент ${Date.now()}`,
      description: 'Проверка создания инцидента через API-тест.',
      incidentType: 'NETWORK_ATTACK',
      severity: 'HIGH',
      energyObjectId: 1,
      detectedAt: new Date().toISOString(),
    }),
  })
  assert.equal(created.response.status, 201)
  assert.equal(created.body.data.status, 'NEW')

  const updated = await api(`/api/incidents/${created.body.data.id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${analyst.token}` },
    body: JSON.stringify({ status: 'IN_PROGRESS' }),
  })
  assert.equal(updated.response.status, 200)
  assert.equal(updated.body.data.status, 'IN_PROGRESS')
})

test('invalid incident payload is rejected', async () => {
  const { token } = await login('reporter@energy.local')
  const { response, body } = await api('/api/incidents', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ title: 'bad' }),
  })
  assert.equal(response.status, 400)
  assert.equal(body.error.code, 'VALIDATION_ERROR')
})
