<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { errorMessage } from '../../api/client'
import {
  clinicDemo,
  clinicServicesAvailable,
  inboxThreads,
  refreshInbox,
  updateThread,
} from '../../api/clinic'
import ClinicDemoNote from '../../components/ClinicDemoNote.vue'

const route = useRoute()
const router = useRouter()
const onlyUnread = ref(route.query.filter === 'unread')
const selected = computed(() =>
  inboxThreads.value.find((item) => item.id === route.query.thread),
)
const items = computed(() =>
  onlyUnread.value
    ? inboxThreads.value.filter((item) => item.unread)
    : inboxThreads.value,
)
const drafts = ref<Record<string, string>>({})
const loading = ref(false)
const busy = ref(false)
const error = ref('')
const notice = ref('')
const log = ref<HTMLOListElement>()

async function load() {
  loading.value = true
  error.value = ''
  try {
    await refreshInbox()
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    loading.value = false
  }
}

function filter(value: boolean) {
  onlyUnread.value = value
  void router.replace({
    name: 'inbox',
    query: { ...route.query, filter: value ? 'unread' : undefined },
  })
}

async function change(body: { unread: boolean } | { reply: string }) {
  const thread = selected.value
  if (!thread || busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    await updateThread(thread.id, body)
    if ('reply' in body) {
      delete drafts.value[thread.id]
      notice.value = clinicDemo ? '回复已保存到演示会话。' : '回复已发送。'
      await nextTick()
      if (log.value) log.value.scrollTop = log.value.scrollHeight
    }
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}

function reply() {
  const thread = selected.value
  const text = thread && drafts.value[thread.id]?.trim()
  if (text) void change({ reply: text })
}

watch(selected, (thread, prior) => {
  if (thread?.id !== prior?.id) notice.value = ''
})
onMounted(() => {
  if (clinicServicesAvailable) void load()
})
</script>

<template>
  <header class="page-heading">
    <h1>消息</h1>
    <ClinicDemoNote />
  </header>
  <p v-if="error" role="alert" class="error">
    {{ error }}
    <button v-if="!loading" class="text-button" @click="load">重试</button>
  </p>
  <p v-if="loading" role="status" class="muted">正在读取会话…</p>
  <section v-if="!clinicServicesAvailable" class="panel">
    <p>当前环境暂未开放消息服务。</p>
  </section>
  <div v-else class="clinic-inbox">
    <section class="panel" aria-labelledby="threads-heading">
      <h2 id="threads-heading">会话列表</h2>
      <div class="actions report-tabs" aria-label="筛选会话">
        <button
          class="button"
          :aria-pressed="!onlyUnread"
          @click="filter(false)"
        >
          全部
        </button>
        <button class="button" :aria-pressed="onlyUnread" @click="filter(true)">
          未读
        </button>
      </div>
      <p v-if="!loading && !items.length" class="muted">
        {{ onlyUnread ? '当前没有未读会话。' : '暂无会话。' }}
      </p>
      <ul class="thread-list">
        <li v-for="thread in items" :key="thread.id">
          <RouterLink
            class="thread-link"
            :class="{ 'thread-current': selected?.id === thread.id }"
            :to="{
              name: 'inbox',
              query: { ...route.query, thread: thread.id },
            }"
          >
            <span class="section-heading"
              ><strong>{{ thread.sender }}</strong
              ><span class="muted"
                >{{ thread.role }}{{ thread.unread ? ' · 未读' : '' }}</span
              ></span
            >
            <span class="thread-preview">{{
              thread.messages.at(-1)?.text
            }}</span>
            <time class="muted">{{ thread.messages.at(-1)?.time }}</time>
          </RouterLink>
        </li>
      </ul>
    </section>
    <section
      v-if="selected"
      class="panel stack"
      aria-labelledby="message-detail"
    >
      <div class="section-heading">
        <div>
          <h2 id="message-detail">{{ selected.sender }}</h2>
          <p class="muted">
            {{ selected.role }}留言 · {{ selected.patientName }}
          </p>
        </div>
        <button
          class="button"
          :disabled="busy"
          @click="change({ unread: !selected.unread })"
        >
          {{ selected.unread ? '标为已读' : '标为未读' }}
        </button>
      </div>
      <div class="actions" aria-label="关联记录">
        <RouterLink
          :to="{
            name: 'patient',
            params: { patientId: selected.patientId },
            query: { thread: selected.id },
          }"
          >查看患者档案</RouterLink
        >
        <RouterLink
          v-if="selected.recordId"
          :to="{
            name: 'scale',
            params: {
              patientId: selected.patientId,
              recordId: selected.recordId,
            },
            query: { thread: selected.id },
          }"
          >查看关联评估</RouterLink
        >
      </div>
      <ol ref="log" class="clinic-chat" aria-label="会话记录" tabindex="0">
        <li
          v-for="item in selected.messages"
          :key="item.id"
          :class="{ outgoing: item.from === 'doctor' }"
        >
          <p class="muted">
            {{ item.from === 'doctor' ? '我' : selected.sender }} ·
            <time>{{ item.time }}</time>
          </p>
          <p>{{ item.text }}</p>
        </li>
      </ol>
      <form class="stack" @submit.prevent="reply">
        <label
          >回复<textarea
            v-model="drafts[selected.id]"
            maxlength="500"
            required
          />
        </label>
        <div class="actions">
          <button
            class="button primary"
            :disabled="busy || !drafts[selected.id]?.trim()"
          >
            发送回复</button
          ><span role="status" class="muted">{{ notice }}</span>
        </div>
      </form>
    </section>
    <section v-else class="panel">
      <h2>留言详情</h2>
      <p class="muted">选择会话查看和回复留言。</p>
    </section>
  </div>
</template>
