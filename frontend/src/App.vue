<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { errorMessage, sessionExpired } from './api/client'
import { identity, restoreSession, signOut } from './api/session'
import LoginPage from './pages/auth/LoginPage.vue'

const router = useRouter()
const route = useRoute()
const checking = ref(true)
const sessionError = ref('')
const signingOut = ref(false)
const logoutError = ref('')
let activeAccount: string | undefined

async function checkSession() {
  checking.value = true
  sessionError.value = ''
  try {
    await restoreSession()
    activeAccount = identity.value?.accountId
    if (activeAccount && route.name === 'login')
      await router.replace({ name: 'patients' })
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
    await router.replace({ name: 'patients' })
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
      :key="identity.accountId"
    >
      <header class="topbar">
        <div class="topbar-inner">
          <RouterLink class="brand" :to="{ name: 'patients' }">
            <span class="brand-mark" aria-hidden="true"></span> AD 量表
          </RouterLink>
          <nav aria-label="主导航">
            <RouterLink :to="{ name: 'patients' }">患者档案</RouterLink>
          </nav>
          <div class="account">
            <span>{{ identity.displayName }}</span>
            <button class="text-button" :disabled="signingOut" @click="logout">
              退出登录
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
