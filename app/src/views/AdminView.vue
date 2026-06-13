<script setup>
import { onMounted, ref } from 'vue'
import {
  createBackup,
  getAdminUsers,
  getAuditLog,
  getBackups,
  getPermissions,
  updateAdminUser,
} from '../services/incidentApi'

const users = ref([])
const permissions = ref({})
const auditLog = ref([])
const backups = ref([])
const loading = ref(true)
const backupLoading = ref(false)
const error = ref('')
const message = ref('')

async function loadAdminData() {
  loading.value = true
  error.value = ''
  try {
    const [userRows, permissionRows, auditRows, backupRows] = await Promise.all([
      getAdminUsers(),
      getPermissions(),
      getAuditLog(),
      getBackups(),
    ])
    users.value = userRows
    permissions.value = permissionRows
    auditLog.value = auditRows
    backups.value = backupRows
  } catch (requestError) {
    error.value = 'Не удалось загрузить раздел администратора.'
    console.error(requestError)
  } finally {
    loading.value = false
  }
}

async function handleRoleChange(user, role) {
  message.value = ''
  try {
    const updated = await updateAdminUser(user.id, { role })
    Object.assign(user, updated)
    auditLog.value = await getAuditLog()
    message.value = 'Роль пользователя обновлена.'
  } catch (requestError) {
    error.value = 'Не удалось изменить роль пользователя.'
    console.error(requestError)
  }
}

async function handleActiveChange(user) {
  message.value = ''
  try {
    const updated = await updateAdminUser(user.id, { isActive: !user.is_active })
    Object.assign(user, updated)
    auditLog.value = await getAuditLog()
    message.value = 'Статус учетной записи обновлен.'
  } catch (requestError) {
    error.value = 'Не удалось изменить статус учетной записи.'
    console.error(requestError)
  }
}

async function handleBackup() {
  backupLoading.value = true
  message.value = ''
  error.value = ''
  try {
    await createBackup()
    backups.value = await getBackups()
    auditLog.value = await getAuditLog()
    message.value = 'Резервная копия создана.'
  } catch (requestError) {
    error.value = 'Не удалось создать резервную копию. Проверьте доступность pg_dump.'
    console.error(requestError)
  } finally {
    backupLoading.value = false
  }
}

onMounted(loadAdminData)
</script>

<template>
  <section class="page">
    <div class="page__heading">
      <div>
        <p class="eyebrow">Раздел администратора</p>
        <h1>Пользователи, роли, права и журнал</h1>
        <p class="muted">Управление доступом, контроль действий и резервное копирование данных.</p>
      </div>
      <button class="button button--primary" type="button" :disabled="backupLoading" @click="handleBackup">
        {{ backupLoading ? 'Создаем backup...' : 'Создать backup' }}
      </button>
    </div>

    <div v-if="loading" class="state state--info">Загрузка админ-раздела...</div>
    <p v-if="error" class="state state--error">{{ error }}</p>
    <p v-if="message" class="state state--success">{{ message }}</p>

    <template v-if="!loading">
      <section class="admin-grid">
        <article class="admin-card admin-card--wide">
          <h2>Пользователи и роли</h2>
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>ID</th><th>ФИО</th><th>Email</th><th>Роль</th><th>Активен</th></tr></thead>
              <tbody>
                <tr v-for="user in users" :key="user.id">
                  <td>{{ user.id }}</td>
                  <td>{{ user.full_name }}</td>
                  <td>{{ user.email }}</td>
                  <td>
                    <select :value="user.role" @change="handleRoleChange(user, $event.target.value)">
                      <option>REPORTER</option><option>ANALYST</option><option>ADMIN</option>
                    </select>
                  </td>
                  <td><button class="button button--ghost" type="button" @click="handleActiveChange(user)">{{ user.is_active ? 'Да' : 'Нет' }}</button></td>
                </tr>
              </tbody>
            </table>
          </div>
        </article>

        <article class="admin-card">
          <h2>Права доступа</h2>
          <div class="permission-list">
            <section v-for="(items, role) in permissions" :key="role">
              <h3>{{ role }}</h3>
              <span v-for="item in items" :key="item" class="badge badge--info">{{ item }}</span>
            </section>
          </div>
        </article>

        <article class="admin-card">
          <h2>Резервные копии</h2>
          <div class="audit-list">
            <article v-for="backup in backups" :key="backup.id" class="audit-entry">
              <strong>{{ backup.status }} · {{ backup.backup_type }}</strong>
              <span>{{ backup.storage_path }}</span>
              <span>{{ new Date(backup.created_at).toLocaleString('ru-RU') }}</span>
            </article>
          </div>
        </article>

        <article class="admin-card admin-card--wide">
          <h2>Журнал действий</h2>
          <div class="audit-list">
            <article v-for="entry in auditLog" :key="entry.id" class="audit-entry">
              <strong>{{ entry.action }}</strong>
              <span>{{ entry.user_name || 'system' }} · {{ entry.entity_type }} #{{ entry.entity_id || '—' }}</span>
              <span>{{ new Date(entry.created_at).toLocaleString('ru-RU') }}</span>
            </article>
          </div>
        </article>
      </section>
    </template>
  </section>
</template>
