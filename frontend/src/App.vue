<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { errorMessage, sessionExpired } from './api/client'
import {
  canExportRecords,
  identity,
  importHospitals,
  reportGrants,
  restoreSession,
  signOut,
  writableHospitals,
} from './api/session'
import {
  clinicServicesAvailable,
  inboxThreads,
  refreshInbox,
} from './api/clinic'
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
const activeSection = computed(() => {
  if (route.name === 'encounter') return 'home'
  if (route.name === 'follow-up') return 'care'
  if (
    route.name === 'scale' ||
    route.name === 'scales' ||
    (route.name === 'patient' && route.query.view === 'records')
  )
    return 'scales'
  return route.name === 'patient' ? 'patients' : route.name
})
const unread = computed(
  () => inboxThreads.value.filter((thread) => thread.unread).length,
)
const doctorMenu = [
  { name: 'home', label: '工作台', glyph: 'clock' },
  { name: 'patients', label: '患者档案', glyph: 'document' },
  { name: 'scales', label: '量表记录', glyph: 'edit' },
  { name: 'care', label: '就诊摘要与随访', glyph: 'check' },
  { name: 'inbox', label: '消息', glyph: 'message' },
  { name: 'help', label: '帮助', glyph: 'help' },
]
watch(
  () => identity.value?.accountId,
  () => {
    inboxThreads.value = []
    if (medicalStaff.value && clinicServicesAvailable)
      void refreshInbox().catch(() => {})
  },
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
            <template v-if="medicalStaff">
              <RouterLink
                v-for="entry in doctorMenu"
                :key="entry.name"
                :to="{ name: entry.name }"
                :class="{ 'nav-current': activeSection === entry.name }"
              >
                <span
                  class="workspace-glyph"
                  :data-glyph="entry.glyph"
                  aria-hidden="true"
                ></span>
                <span>{{ entry.label }}</span>
                <span
                  v-if="entry.name === 'inbox' && unread"
                  class="unread-count"
                  :aria-label="unread + ' 条未读会话'"
                  >{{ unread }}</span
                >
              </RouterLink>
            </template>
            <RouterLink
              v-else
              :to="{ name: 'patients' }"
              :class="{ 'nav-current': activeSection === 'patients' }"
            >
              {{ isFamily ? '评估协助' : '患者档案' }}
            </RouterLink>
            <RouterLink
              v-if="!medicalStaff && reportGrants.length"
              :to="{ name: 'scales', query: { by: 'scale' } }"
              :class="{ 'nav-current': activeSection === 'scales' }"
            >
              查询与统计
            </RouterLink>
            <RouterLink
              v-if="importHospitals.length || canExportRecords"
              :to="{ name: 'exchange' }"
              :class="{ 'nav-current': activeSection === 'exchange' }"
            >
              数据交换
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
        <RouterView
          v-if="!route.meta.staffOnly || medicalStaff"
          :key="route.path"
        />
        <p v-else class="error" role="alert">此入口仅对医务人员开放。</p>
      </main>
    </div>
  </template>
</template>
