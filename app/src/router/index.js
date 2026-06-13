import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'
import DetailView from '../views/DetailView.vue'
import FormView from '../views/FormView.vue'
import LoginView from '../views/LoginView.vue'
import AdminView from '../views/AdminView.vue'
import NotFoundView from '../views/NotFoundView.vue'
import { getToken, useAuth } from '../services/authStore'

const routes = [
  { path: '/', name: 'home', component: HomeView },
  { path: '/incidents/:id', name: 'incident-detail', component: DetailView, props: true, meta: { requiresAuth: true } },
  { path: '/incidents/new', name: 'incident-new', component: FormView, meta: { requiresAuth: true } },
  { path: '/admin', name: 'admin', component: AdminView, meta: { requiresAuth: true, requiresAdmin: true } },
  { path: '/login', name: 'login', component: LoginView },
  { path: '/:pathMatch(.*)*', name: 'not-found', component: NotFoundView },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior() {
    return { top: 0 }
  },
})

router.beforeEach((to) => {
  const token = getToken()
  const { user } = useAuth()
  if (to.meta.requiresAuth && !token) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }
  if (to.meta.requiresAdmin && user.value?.role !== 'ADMIN') return { name: 'home' }
  if (to.name === 'login' && token) return { name: 'home' }
  return true
})

export default router
