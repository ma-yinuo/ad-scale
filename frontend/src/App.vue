<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { errorMessage, sessionExpired } from './api/client'
import {
  identity,
  restoreSession,
  signOut,
  writableHospitals,
} from './api/session'
import LoginPage from './pages/auth/LoginPage.vue'

const router = useRouter()
const route = useRoute()
const checking = ref(true)
const sessionError = ref('')
const signingOut = ref(false)
const logoutError = ref('')
let activeAccount: string | undefined
const medicalStaff = computed(() => writableHospitals.value.length > 0)
const isFamily = computed(() =>
  identity.value?.hospitalRoles?.some(({ role }) => role === 'FAMILY'),
)
const hospitalName = computed(() => writableHospitals.value[0]?.hospitalName)
const workspaceTitle = computed(() =>
  medicalStaff.value
    ? 'AD 量表工作台'
    : isFamily.value
      ? 'AD 量表 · 家属端'
      : 'AD 量表',
)
const startPage = computed(() => (medicalStaff.value ? 'home' : 'patients'))
const activeSection = computed(() =>
  route.name === 'scale' ||
  route.name === 'scales' ||
  (route.name === 'patient' && route.query.view === 'records')
    ? 'scales'
    : route.name === 'patient'
      ? 'patients'
      : route.name,
)

async function checkSession() {
  checking.value = true
  sessionError.value = ''
  try {
    await restoreSession()
    activeAccount = identity.value?.accountId
    if (
      activeAccount &&
      (route.name === 'login' || (route.name === 'home' && !medicalStaff.value))
    )
      await router.replace({ name: startPage.value })
  } catch (error) {
    sessionError.value = errorMessage(error)
  } finally {
    checking.value = false
  }
}

async function signedIn() {
  const changed = activeAccount && activeAccount !== identity.value?.accountId
  activeAccount = identity.value?.accountId
  if (changed || route.name === 'login' || route.name === 'home') {
    await router.replace({ name: startPage.value })
  }
}

async function logout() {
  if (signingOut.value) return
  signingOut.value = true
  logoutError.value = ''
  try {
    await signOut()
    activeAccount = undefined
    await router.replace({ name: 'login' })
  } catch (error) {
    logoutError.value = errorMessage(error)
  } finally {
    signingOut.value = false
  }
}

onMounted(checkSession)
</script>

<template>
  <main
    v-if="checking || sessionError || (signingOut && !identity)"
    class="workspace"
  >
    <p v-if="checking || signingOut" role="status">
      {{ signingOut ? '正在退出…' : '正在检查会话…' }}
    </p>
    <template v-else>
      <p class="error" role="alert">{{ sessionError }}</p>
      <button class="button" @click="checkSession">重试</button>
    </template>
  </main>
  <template v-else>
    <main v-if="!identity || sessionExpired || route.name === 'login'">
      <LoginPage :expired="sessionExpired" @signed-in="signedIn" />
    </main>
    <div
      v-if="identity && route.name !== 'login'"
      v-show="!sessionExpired"
      class="signed-in-layout"
      :key="identity.accountId"
    >
      <header class="topbar">
        <div class="topbar-inner">
          <RouterLink class="brand" :to="{ name: startPage }">
            <span class="brand-mark" aria-hidden="true"></span
            >{{ workspaceTitle }}
          </RouterLink>
          <nav aria-label="主要导航">
            <RouterLink
              v-if="medicalStaff"
              :to="{ name: 'home' }"
              :class="{ 'nav-current': activeSection === 'home' }"
            >
              工作台
            </RouterLink>
            <RouterLink
              :to="{ name: 'patients' }"
              :class="{ 'nav-current': activeSection === 'patients' }"
            >
              {{ isFamily && !medicalStaff ? '评估协助' : '患者档案' }}
            </RouterLink>
            <RouterLink
              v-if="medicalStaff"
              :to="{ name: 'scales' }"
              :class="{ 'nav-current': activeSection === 'scales' }"
            >
              量表记录
            </RouterLink>
          </nav>
          <div class="account">
            <div class="account-details">
              <span>{{ identity.displayName }}</span>
              <span v-if="medicalStaff" class="account-role"
                >医务人员<template v-if="hospitalName">
                  · {{ hospitalName }}</template
                ></span
              >
            </div>
            <button class="text-button" :disabled="signingOut" @click="logout">
              退出当前用户
            </button>
          </div>
        </div>
      </header>
      <main class="workspace">
        <p v-if="logoutError" class="error" role="alert">{{ logoutError }}</p>
        <RouterView :key="route.path" />
      </main>
    </div>
  </template>
</template>
