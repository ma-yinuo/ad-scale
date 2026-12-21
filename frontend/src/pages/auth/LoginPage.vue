<script setup lang="ts">
import { ref } from 'vue'
import { errorMessage } from '../../api/client'
import { signIn } from '../../api/session'

defineProps<{ expired?: boolean }>()
const emit = defineEmits<{ signedIn: [] }>()
const username = ref('')
const password = ref('')
const visible = ref(false)
const busy = ref(false)
const error = ref('')

async function submit() {
  if (busy.value) return
  error.value = ''
  busy.value = true
  try {
    await signIn(username.value.trim(), password.value)
    emit('signedIn')
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    password.value = ''
    busy.value = false
  }
}
</script>

<template>
  <div class="login-page">
    <div class="login-masthead">
      <span class="brand-mark" aria-hidden="true"></span> AD 量表
    </div>
    <div class="login-layout">
      <header class="login-intro">
        <h1>AD 量表<br />录入与复核系统</h1>
        <p>查看患者档案，填写认知评估量表。</p>
      </header>
      <section class="login-form" aria-labelledby="login-heading">
        <h2 id="login-heading">{{ expired ? '重新登录' : '登录工作台' }}</h2>
        <p class="muted">
          {{
            expired
              ? '会话已过期。使用原账号登录可继续当前填写。'
              : '使用医院分配的账号登录。'
          }}
        </p>
        <form class="stack" @submit.prevent="submit">
          <label
            >账号<input
              v-model="username"
              required
              autocomplete="username"
              placeholder="请输入账号"
          /></label>
          <label
            >密码
            <span class="password-control">
              <input
                v-model="password"
                required
                :type="visible ? 'text' : 'password'"
                autocomplete="current-password"
                placeholder="请输入密码"
              />
              <button
                type="button"
                class="text-button"
                :aria-pressed="visible"
                @click="visible = !visible"
              >
                {{ visible ? '隐藏' : '显示' }}
              </button>
            </span>
          </label>
          <p v-if="error" class="error" role="alert">{{ error }}</p>
          <button class="button primary" :disabled="busy">
            {{ busy ? '正在登录…' : '登录工作台' }}
          </button>
        </form>
      </section>
    </div>
  </div>
</template>
