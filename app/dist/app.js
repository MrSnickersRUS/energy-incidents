const tokenKey = 'energy_incidents_token'
const state = { token: localStorage.getItem(tokenKey), user: null, incidents: [], objects: [], selectedIncident: null }

const nodes = {
  loginPanel: document.querySelector('#loginPanel'),
  appPanel: document.querySelector('#appPanel'),
  adminPanel: document.querySelector('#adminPanel'),
  loginForm: document.querySelector('#loginForm'),
  incidentForm: document.querySelector('#incidentForm'),
  incidentRows: document.querySelector('#incidentRows'),
  detailPanel: document.querySelector('#detailPanel'),
  incidentDetail: document.querySelector('#incidentDetail'),
  closeDetailButton: document.querySelector('#closeDetailButton'),
  commentForm: document.querySelector('#commentForm'),
  commentRows: document.querySelector('#commentRows'),
  statusForm: document.querySelector('#statusForm'),
  auditRows: document.querySelector('#auditRows'),
  objectSelect: document.querySelector('#objectSelect'),
  stats: document.querySelector('#stats'),
  userBadge: document.querySelector('#userBadge'),
  logoutButton: document.querySelector('#logoutButton'),
  searchInput: document.querySelector('#searchInput'),
  statusFilter: document.querySelector('#statusFilter'),
  toast: document.querySelector('#toast'),
}

function showToast(message, type = 'info') {
  nodes.toast.textContent = message
  nodes.toast.className = `toast ${type}`
  setTimeout(() => nodes.toast.classList.add('hidden'), 3500)
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
      ...options.headers,
    },
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => ({ error: 'Request failed' }))
    throw new Error(payload.error || 'Request failed')
  }
  return response.status === 204 ? null : response.json()
}

function renderShell() {
  const loggedIn = Boolean(state.user)
  nodes.loginPanel.classList.toggle('hidden', loggedIn)
  nodes.appPanel.classList.toggle('hidden', !loggedIn)
  nodes.logoutButton.classList.toggle('hidden', !loggedIn)
  nodes.userBadge.textContent = loggedIn ? `${state.user.fullName} (${state.user.role})` : 'Не авторизован'
  nodes.adminPanel.classList.toggle('hidden', state.user?.role !== 'ADMIN')
}

function renderObjects() {
  nodes.objectSelect.innerHTML = state.objects
    .map((object) => `<option value="${object.id}">${object.name} - ${object.criticality}</option>`)
    .join('')
}

function renderIncidents() {
  nodes.incidentRows.innerHTML = state.incidents.map((incident) => `
    <tr data-incident-id="${incident.id}">
      <td>${incident.id}</td>
      <td>${escapeHtml(incident.title)}</td>
      <td>${escapeHtml(incident.object_name)}</td>
      <td><span class="pill ${incident.severity.toLowerCase()}">${incident.severity}</span></td>
      <td>${incident.status}</td>
      <td>${escapeHtml(incident.assignee_name || 'Не назначен')}</td>
    </tr>
  `).join('')

  const total = state.incidents.length
  const critical = state.incidents.filter((item) => item.severity === 'CRITICAL').length
  const active = state.incidents.filter((item) => !['RESOLVED', 'CLOSED'].includes(item.status)).length
  nodes.stats.innerHTML = `<b>${total}</b><span>Всего</span><b>${critical}</b><span>Критичных</span><b>${active}</b><span>Активных</span>`
}

function renderDetail() {
  const incident = state.selectedIncident
  nodes.detailPanel.classList.toggle('hidden', !incident)
  if (!incident) return

  nodes.incidentDetail.innerHTML = `
    <dl>
      <dt>Название</dt><dd>${escapeHtml(incident.title)}</dd>
      <dt>Объект</dt><dd>${escapeHtml(incident.object_name)}</dd>
      <dt>Тип</dt><dd>${incident.incident_type}</dd>
      <dt>Критичность</dt><dd><span class="pill ${incident.severity.toLowerCase()}">${incident.severity}</span></dd>
      <dt>Статус</dt><dd>${incident.status}</dd>
      <dt>Создал</dt><dd>${escapeHtml(incident.creator_name)}</dd>
      <dt>Ответственный</dt><dd>${escapeHtml(incident.assignee_name || 'Не назначен')}</dd>
      <dt>Описание</dt><dd>${escapeHtml(incident.description)}</dd>
    </dl>
  `
  nodes.statusForm.classList.toggle('hidden', !['ANALYST', 'ADMIN'].includes(state.user.role))
  nodes.commentRows.innerHTML = (incident.comments || []).map((comment) => `
    <article>
      <b>${escapeHtml(comment.author_name)}</b>
      <span>${new Date(comment.created_at).toLocaleString('ru-RU')}</span>
      <p>${escapeHtml(comment.comment_text)}</p>
    </article>
  `).join('') || '<p class="hint">Комментариев пока нет.</p>'
}

function renderAudit(rows) {
  nodes.auditRows.innerHTML = rows.map((row) => `
    <article>
      <b>${row.action}</b>
      <span>${escapeHtml(row.user_name || 'system')} - ${new Date(row.created_at).toLocaleString('ru-RU')}</span>
    </article>
  `).join('')
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[char])
}

async function loadData() {
  const params = new URLSearchParams()
  if (nodes.searchInput.value) params.set('search', nodes.searchInput.value)
  if (nodes.statusFilter.value) params.set('status', nodes.statusFilter.value)

  const [objects, incidents] = await Promise.all([
    request('/api/objects'),
    request(`/api/incidents?${params}`),
  ])
  state.objects = objects.data
  state.incidents = incidents.data
  renderObjects()
  renderIncidents()

  if (state.user.role === 'ADMIN') {
    const audit = await request('/api/audit-log')
    renderAudit(audit.data)
  }
}

nodes.loginForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  const data = Object.fromEntries(new FormData(nodes.loginForm))
  try {
    const payload = await request('/api/auth/login', { method: 'POST', body: JSON.stringify(data) })
    state.token = payload.token
    state.user = payload.user
    localStorage.setItem(tokenKey, state.token)
    renderShell()
    await loadData()
    showToast('Вход выполнен', 'success')
  } catch (error) {
    showToast(error.message, 'error')
  }
})

nodes.incidentForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  const data = Object.fromEntries(new FormData(nodes.incidentForm))
  data.energyObjectId = Number(data.energyObjectId)
  data.detectedAt = new Date(data.detectedAt).toISOString()

  try {
    await request('/api/incidents', { method: 'POST', body: JSON.stringify(data) })
    nodes.incidentForm.reset()
    await loadData()
    showToast('Инцидент зарегистрирован', 'success')
  } catch (error) {
    showToast(error.message, 'error')
  }
})

nodes.incidentRows.addEventListener('click', async (event) => {
  const row = event.target.closest('tr[data-incident-id]')
  if (!row) return
  try {
    const payload = await request(`/api/incidents/${row.dataset.incidentId}`)
    state.selectedIncident = payload.data
    renderDetail()
  } catch (error) {
    showToast(error.message, 'error')
  }
})

nodes.closeDetailButton.addEventListener('click', () => {
  state.selectedIncident = null
  renderDetail()
})

nodes.statusForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (!state.selectedIncident) return
  const data = Object.fromEntries(new FormData(nodes.statusForm))
  try {
    await request(`/api/incidents/${state.selectedIncident.id}`, { method: 'PATCH', body: JSON.stringify(data) })
    const payload = await request(`/api/incidents/${state.selectedIncident.id}`)
    state.selectedIncident = payload.data
    await loadData()
    renderDetail()
    showToast('Статус обновлен', 'success')
  } catch (error) {
    showToast(error.message, 'error')
  }
})

nodes.commentForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (!state.selectedIncident) return
  const data = Object.fromEntries(new FormData(nodes.commentForm))
  try {
    await request(`/api/incidents/${state.selectedIncident.id}/comments`, { method: 'POST', body: JSON.stringify(data) })
    const payload = await request(`/api/incidents/${state.selectedIncident.id}`)
    state.selectedIncident = payload.data
    nodes.commentForm.reset()
    renderDetail()
    showToast('Комментарий добавлен', 'success')
  } catch (error) {
    showToast(error.message, 'error')
  }
})

nodes.logoutButton.addEventListener('click', () => {
  localStorage.removeItem(tokenKey)
  state.token = null
  state.user = null
  state.incidents = []
  state.selectedIncident = null
  renderShell()
  renderDetail()
})

nodes.searchInput.addEventListener('input', () => loadData().catch((error) => showToast(error.message, 'error')))
nodes.statusFilter.addEventListener('change', () => loadData().catch((error) => showToast(error.message, 'error')))

async function boot() {
  if (!state.token) {
    renderShell()
    return
  }
  try {
    const payload = await request('/api/auth/me')
    state.user = payload.user
    renderShell()
    await loadData()
  } catch {
    localStorage.removeItem(tokenKey)
    state.token = null
    renderShell()
  }
}

document.querySelector('input[name="detectedAt"]').value = new Date().toISOString().slice(0, 16)
boot()
