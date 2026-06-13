import axios from 'axios'
import { clearSession, getToken } from './authStore'

const apiBase = import.meta.env.VITE_API_BASE_URL || '/api'

const api = axios.create({
  baseURL: apiBase,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => {
  const token = getToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401) clearSession()
    return Promise.reject(error)
  },
)

function unwrapList(response) {
  return response.data.data
}

export async function getIncidents(params = {}) {
  return unwrapList(await api.get('/incidents', { params }))
}

export async function getIncidentById(id) {
  const { data } = await api.get(`/incidents/${id}`)
  return data.data
}

export async function createIncident(payload) {
  const { data } = await api.post('/incidents', payload)
  return data.data
}

export async function updateIncident(id, payload) {
  const { data } = await api.patch(`/incidents/${id}`, payload)
  return data.data
}

export async function deleteIncident(id) {
  await api.delete(`/incidents/${id}`)
}

export async function addComment(id, comment) {
  const { data } = await api.post(`/incidents/${id}/comments`, { comment })
  return data.data
}

export async function getEnergyObjects() {
  return unwrapList(await api.get('/objects'))
}

export async function getAuditLog() {
  return unwrapList(await api.get('/audit-log'))
}

export async function getAdminUsers() {
  return unwrapList(await api.get('/admin/users'))
}

export async function updateAdminUser(id, payload) {
  const { data } = await api.patch(`/admin/users/${id}`, payload)
  return data.data
}

export async function getPermissions() {
  return unwrapList(await api.get('/admin/permissions'))
}

export async function getBackups() {
  return unwrapList(await api.get('/admin/backups'))
}

export async function createBackup() {
  const { data } = await api.post('/admin/backups')
  return data.data
}
