<script setup>
import { onMounted, reactive, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { createIncident, getEnergyObjects } from '../services/incidentApi'

const router = useRouter()
const objects = ref([])
const loading = ref(false)
const pageError = ref('')
const form = reactive({
  title: '',
  description: '',
  incidentType: 'UNAUTHORIZED_ACCESS',
  severity: 'HIGH',
  energyObjectId: '',
  detectedAt: new Date().toISOString().slice(0, 16),
})

async function loadObjects() {
  try {
    objects.value = await getEnergyObjects()
    form.energyObjectId = objects.value[0]?.id || ''
  } catch (requestError) {
    pageError.value = 'Не удалось загрузить энергетические объекты.'
    console.error(requestError)
  }
}

function validate() {
  if (form.title.trim().length < 5) return 'Название должно быть не короче 5 символов.'
  if (form.description.trim().length < 10) return 'Описание должно быть не короче 10 символов.'
  if (!form.energyObjectId) return 'Выберите энергетический объект.'
  if (!form.detectedAt) return 'Укажите время обнаружения.'
  return ''
}

async function handleSubmit() {
  pageError.value = validate()
  if (pageError.value) return

  loading.value = true
  try {
    const saved = await createIncident({
      title: form.title.trim(),
      description: form.description.trim(),
      incidentType: form.incidentType,
      severity: form.severity,
      energyObjectId: Number(form.energyObjectId),
      detectedAt: new Date(form.detectedAt).toISOString(),
    })
    router.push(`/incidents/${saved.id}`)
  } catch (requestError) {
    pageError.value = 'Не удалось создать инцидент.'
    console.error(requestError)
  } finally {
    loading.value = false
  }
}

onMounted(loadObjects)
</script>

<template>
  <section class="page">
    <div class="page__heading">
      <div>
        <p class="eyebrow">Регистрация события</p>
        <h1>Новый инцидент ИБ</h1>
      </div>
      <RouterLink class="button button--ghost" to="/">К списку</RouterLink>
    </div>

    <p v-if="pageError" class="state state--error">{{ pageError }}</p>

    <form class="form" @submit.prevent="handleSubmit">
      <label class="form__full"><span>Название</span><input v-model="form.title" type="text" required /></label>
      <label class="form__full"><span>Описание</span><textarea v-model="form.description" rows="5" required></textarea></label>
      <label>
        <span>Тип</span>
        <select v-model="form.incidentType">
          <option>UNAUTHORIZED_ACCESS</option>
          <option>SCADA_ANOMALY</option>
          <option>NETWORK_ATTACK</option>
          <option>MALWARE</option>
          <option>POLICY_VIOLATION</option>
          <option>OTHER</option>
        </select>
      </label>
      <label>
        <span>Критичность</span>
        <select v-model="form.severity"><option>LOW</option><option>MEDIUM</option><option>HIGH</option><option>CRITICAL</option></select>
      </label>
      <label>
        <span>Энергетический объект</span>
        <select v-model="form.energyObjectId">
          <option v-for="object in objects" :key="object.id" :value="object.id">
            {{ object.name }} · {{ object.criticality }}
          </option>
        </select>
      </label>
      <label><span>Время обнаружения</span><input v-model="form.detectedAt" type="datetime-local" required /></label>
      <div class="form__actions form__full">
        <button class="button button--primary" type="submit" :disabled="loading">
          {{ loading ? 'Сохраняем...' : 'Создать инцидент' }}
        </button>
      </div>
    </form>
  </section>
</template>
