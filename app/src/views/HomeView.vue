<script setup>
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { deleteIncident, getAuditLog, getIncidents } from '../services/incidentApi'
import { useAuth } from '../services/authStore'

const router = useRouter()
const { isAuthenticated, isAdmin } = useAuth()
const incidents = ref([])
const auditLog = ref([])
const loading = ref(true)
const error = ref('')
const search = ref('')
const status = ref('')

const filteredIncidents = computed(() => incidents.value)
const totalCount = computed(() => incidents.value.length)
const criticalCount = computed(() => incidents.value.filter((item) => item.severity === 'CRITICAL').length)
const activeCount = computed(() => incidents.value.filter((item) => !['RESOLVED', 'CLOSED'].includes(item.status)).length)

async function loadIncidents() {
  loading.value = true
  error.value = ''
  try {
    incidents.value = await getIncidents({ search: search.value, status: status.value })
    if (isAdmin.value) auditLog.value = await getAuditLog()
  } catch (requestError) {
    error.value = 'Не удалось загрузить список инцидентов.'
    console.error(requestError)
  } finally {
    loading.value = false
  }
}

async function handleDelete(id) {
  if (!isAdmin.value) return
  if (!window.confirm('Удалить инцидент и связанные комментарии?')) return
  try {
    await deleteIncident(id)
    incidents.value = incidents.value.filter((item) => item.id !== id)
  } catch (requestError) {
    error.value = 'Не удалось удалить инцидент.'
    console.error(requestError)
  }
}

function requireLogin() {
  router.push('/login')
}

onMounted(loadIncidents)
</script>

<template>
  <section class="page">
    <div class="page__heading">
      <div>
        <p class="eyebrow">Главная страница</p>
        <h1>Инциденты информационной безопасности</h1>
        <p class="muted">
          Реестр событий на подстанциях, диспетчерских центрах, сегментах АСУ ТП и сетях телемеханики.
        </p>
      </div>

      <RouterLink v-if="isAuthenticated" class="button button--primary" to="/incidents/new">
        Создать инцидент
      </RouterLink>
      <button v-else class="button button--ghost" type="button" @click="requireLogin">Войти для работы</button>
    </div>

    <div class="stats">
      <article class="stat-card"><span class="stat-card__label">Всего</span><strong>{{ totalCount }}</strong></article>
      <article class="stat-card"><span class="stat-card__label">Критичных</span><strong>{{ criticalCount }}</strong></article>
      <article class="stat-card"><span class="stat-card__label">Активных</span><strong>{{ activeCount }}</strong></article>
    </div>

    <div class="filters">
      <label class="search">
        <span>Поиск</span>
        <input v-model="search" type="search" placeholder="Название, описание, объект" @input="loadIncidents" />
      </label>
      <label class="search">
        <span>Статус</span>
        <select v-model="status" @change="loadIncidents">
          <option value="">Все статусы</option>
          <option>NEW</option>
          <option>IN_PROGRESS</option>
          <option>CONTAINED</option>
          <option>RESOLVED</option>
          <option>CLOSED</option>
        </select>
      </label>
    </div>

    <div v-if="loading" class="state state--info">Загрузка списка...</div>
    <p v-else-if="error" class="state state--error">{{ error }}</p>

    <div v-else-if="filteredIncidents.length" class="table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th>ID</th>
            <th>Инцидент</th>
            <th>Объект</th>
            <th>Критичность</th>
            <th>Статус</th>
            <th>Ответственный</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in filteredIncidents" :key="item.id">
            <td>{{ item.id }}</td>
            <td><RouterLink class="link" :to="`/incidents/${item.id}`">{{ item.title }}</RouterLink></td>
            <td>{{ item.object_name }}</td>
            <td><span class="badge" :class="`badge--${item.severity.toLowerCase()}`">{{ item.severity }}</span></td>
            <td>{{ item.status }}</td>
            <td>{{ item.assignee_name || 'Не назначен' }}</td>
            <td class="actions">
              <RouterLink class="button button--ghost" :to="`/incidents/${item.id}`">Открыть</RouterLink>
              <button v-if="isAdmin" class="button button--danger" type="button" @click="handleDelete(item.id)">Удалить</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p v-else class="state state--empty">Инциденты не найдены.</p>

    <section v-if="isAdmin" class="audit-panel">
      <div class="page__heading">
        <div>
          <p class="eyebrow">Администрирование</p>
          <h2>Журнал действий</h2>
        </div>
      </div>
      <div class="audit-list">
        <article v-for="entry in auditLog" :key="entry.id" class="audit-entry">
          <strong>{{ entry.action }}</strong>
          <span>{{ entry.user_name || 'system' }} · {{ new Date(entry.created_at).toLocaleString('ru-RU') }}</span>
        </article>
      </div>
    </section>
  </section>
</template>
