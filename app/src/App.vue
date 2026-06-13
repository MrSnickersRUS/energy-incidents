<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { clearSession, useAuth } from './services/authStore'

const router = useRouter()
const { user, isAuthenticated, isAdmin } = useAuth()
const userLabel = computed(() => user.value ? `${user.value.fullName} · ${user.value.role}` : '')

function handleLogout() {
  clearSession()
  router.push('/login')
}
</script>

<template>
  <div class="app-shell">
    <header class="app-header">
      <div>
        <p class="eyebrow">РГР · объект энергетики</p>
        <h1>Energy IS Incidents</h1>
      </div>

      <nav class="nav">
        <RouterLink to="/">Инциденты</RouterLink>
        <RouterLink v-if="isAuthenticated" to="/incidents/new">Создать</RouterLink>
        <RouterLink v-if="isAdmin" to="/admin">Администрирование</RouterLink>
      </nav>

      <div class="auth-nav">
        <template v-if="isAuthenticated">
          <span class="auth-user">{{ userLabel }}</span>
          <span v-if="isAdmin" class="badge badge--info">Журнал аудита доступен</span>
          <button class="button button--ghost" type="button" @click="handleLogout">Выйти</button>
        </template>
        <RouterLink v-else class="button button--primary" to="/login">Вход</RouterLink>
      </div>
    </header>

    <main class="app-main">
      <RouterView />
    </main>
  </div>
</template>
