<script setup>
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { addComment, getIncidentById, updateIncident } from '../services/incidentApi'
import { useAuth } from '../services/authStore'

const route = useRoute()
const { isAnalyst } = useAuth()
const incident = ref(null)
const loading = ref(true)
const error = ref('')
const pageMessage = ref('')
const status = ref('')
const comment = ref('')

const statusOptions = computed(() => {
  if (!incident.value) return []
  const transitions = {
    NEW: ['IN_PROGRESS'],
    IN_PROGRESS: ['CONTAINED', 'RESOLVED'],
    CONTAINED: ['RESOLVED'],
    RESOLVED: ['CLOSED'],
    CLOSED: [],
  }
  return transitions[incident.value.status] || []
})

async function loadIncident() {
  loading.value = true
  error.value = ''
  try {
    incident.value = await getIncidentById(route.params.id)
    status.value = statusOptions.value[0] || ''
  } catch (requestError) {
    error.value = 'Не удалось загрузить карточку инцидента.'
    console.error(requestError)
  } finally {
    loading.value = false
  }
}

async function handleStatusUpdate() {
  if (!status.value || !incident.value) return
  pageMessage.value = ''
  try {
    await updateIncident(incident.value.id, { status: status.value })
    await loadIncident()
    pageMessage.value = 'Статус инцидента обновлен.'
  } catch (requestError) {
    error.value = 'Не удалось обновить статус.'
    console.error(requestError)
  }
}

async function handleAddComment() {
  const text = comment.value.trim()
  if (!text || !incident.value) return
  pageMessage.value = ''
  try {
    await addComment(incident.value.id, text)
    comment.value = ''
    await loadIncident()
    pageMessage.value = 'Комментарий добавлен.'
  } catch (requestError) {
    error.value = 'Не удалось добавить комментарий.'
    console.error(requestError)
  }
}

onMounted(loadIncident)
</script>

<template>
  <section class="page">
    <div class="page__heading">
      <div>
        <p class="eyebrow">Карточка инцидента</p>
        <h1>Детальная информация</h1>
      </div>
      <RouterLink class="button button--ghost" to="/">К списку</RouterLink>
    </div>

    <div v-if="loading" class="state state--info">Загрузка карточки...</div>
    <p v-else-if="error" class="state state--error">{{ error }}</p>

    <article v-else-if="incident" class="detail-card">
      <div class="detail-card__header">
        <div>
          <p class="eyebrow">{{ incident.incident_type }}</p>
          <h2>{{ incident.title }}</h2>
        </div>
        <span class="badge" :class="`badge--${incident.severity.toLowerCase()}`">{{ incident.severity }}</span>
      </div>

      <dl class="detail-grid">
        <div><dt>ID</dt><dd>{{ incident.id }}</dd></div>
        <div><dt>Статус</dt><dd>{{ incident.status }}</dd></div>
        <div><dt>Объект</dt><dd>{{ incident.object_name }}</dd></div>
        <div><dt>Создал</dt><dd>{{ incident.creator_name }}</dd></div>
        <div><dt>Ответственный</dt><dd>{{ incident.assignee_name || 'Не назначен' }}</dd></div>
        <div><dt>Обнаружен</dt><dd>{{ new Date(incident.detected_at).toLocaleString('ru-RU') }}</dd></div>
        <div class="detail-grid__wide"><dt>Описание</dt><dd>{{ incident.description }}</dd></div>
      </dl>

      <p v-if="pageMessage" class="state state--success">{{ pageMessage }}</p>

      <form v-if="isAnalyst && statusOptions.length" class="form form--compact" @submit.prevent="handleStatusUpdate">
        <label>
          <span>Следующий статус</span>
          <select v-model="status">
            <option v-for="option in statusOptions" :key="option" :value="option">{{ option }}</option>
          </select>
        </label>
        <div class="form__actions"><button class="button button--primary" type="submit">Обновить статус</button></div>
      </form>

      <section>
        <h3>Комментарии расследования</h3>
        <div class="comment-list">
          <article v-for="item in incident.comments" :key="item.id" class="comment-card">
            <strong>{{ item.author_name }}</strong>
            <span>{{ new Date(item.created_at).toLocaleString('ru-RU') }}</span>
            <p>{{ item.comment_text }}</p>
          </article>
          <p v-if="!incident.comments.length" class="muted">Комментариев пока нет.</p>
        </div>
      </section>

      <form class="form form--single" @submit.prevent="handleAddComment">
        <label class="form__full">
          <span>Новый комментарий</span>
          <textarea v-model="comment" rows="4" minlength="3" maxlength="1000" required></textarea>
        </label>
        <div class="form__actions form__full">
          <button class="button button--primary" type="submit">Добавить комментарий</button>
        </div>
      </form>

      <section>
        <h3>История изменений</h3>
        <div class="audit-list">
          <article v-for="entry in incident.history" :key="entry.id" class="audit-entry">
            <strong>{{ entry.action }}</strong>
            <span>{{ entry.user_name || 'system' }} · {{ new Date(entry.created_at).toLocaleString('ru-RU') }}</span>
            <code v-if="entry.details">{{ entry.details }}</code>
          </article>
          <p v-if="!incident.history?.length" class="muted">История изменений пока пуста.</p>
        </div>
      </section>
    </article>
  </section>
</template>
