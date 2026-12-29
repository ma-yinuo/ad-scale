<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { recordStatus } from '../../api/assessment'
import { ApiError } from '../../api/client'
import {
  exchangeError,
  readConflicts,
  resolveConflict,
  type ConflictStatus,
  type Decision,
  type ExchangeConflict,
} from '../../api/exchange'
import { importHospitals } from '../../api/session'

const props = defineProps<{
  importCount: number
  opened?: { id: string; target: string }
}>()

const hospital = ref('')
const status = ref<ConflictStatus | ''>('OPEN')
const items = ref<ExchangeConflict[]>([])
const selected = ref('')
const detail = computed(() =>
  items.value.find(({ conflictId }) => conflictId === selected.value),
)
const heading = ref<HTMLElement>()
const refresh = ref(0)
const busy = ref(false)
const saving = ref(false)
const error = ref('')
const message = ref('')
const decisionError = ref('')
const reason = ref('')
const decision = ref<Decision | ''>('')
const canAdopt = computed(
  () =>
    detail.value?.recordType === 'scaleRecord' &&
    detail.value.revision != null &&
    ['DRAFT', 'RETURNED'].includes(detail.value.localStatus ?? ''),
)
const typeLabels = { patient: '患者', assessment: '评估', scaleRecord: '量表' }
const decisionLabels = {
  KEEP_EXISTING: '保留本地',
  ACCEPT_INCOMING: '采纳来件',
}

function select(id: string) {
  selected.value = id
  decision.value = ''
  reason.value = ''
  decisionError.value = ''
  message.value = ''
}

watch(
  () => props.opened,
  async (opened) => {
    if (!opened) return
    select(opened.id)
    hospital.value = opened.target
    status.value = ''
    refresh.value++
    await nextTick()
    heading.value?.focus()
  },
)

watch(
  [hospital, status, refresh, () => props.importCount],
  async (_, __, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    busy.value = true
    error.value = ''
    items.value = []
    decision.value = ''
    try {
      const result = await readConflicts(
        hospital.value,
        status.value,
        controller.signal,
      )
      if (controller.signal.aborted) return
      items.value = result
      if (selected.value && !detail.value) {
        selected.value = ''
        message.value = '当前筛选范围内没有这条冲突。'
      }
    } catch (cause) {
      if (!controller.signal.aborted) error.value = exchangeError(cause)
    } finally {
      if (!controller.signal.aborted) busy.value = false
    }
  },
  { immediate: true },
)

async function submit() {
  const conflict = detail.value
  if (
    !conflict ||
    conflict.status !== 'OPEN' ||
    busy.value ||
    saving.value ||
    !decision.value ||
    !reason.value.trim() ||
    (decision.value === 'ACCEPT_INCOMING' && !canAdopt.value)
  )
    return

  saving.value = true
  message.value = ''
  decisionError.value = ''
  try {
    await resolveConflict(conflict, decision.value, reason.value.trim())
    reason.value = ''
    message.value = '已保存决议。'
    status.value = ''
    refresh.value++
  } catch (cause) {
    if (cause instanceof ApiError && cause.status === 409) {
      decisionError.value =
        '冲突状态或修订号已更新。请核对刷新后的快照，再选择决议。'
      status.value = ''
      refresh.value++
    } else {
      decisionError.value = exchangeError(cause)
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="panel stack" aria-labelledby="conflict-heading">
    <h2 id="conflict-heading" ref="heading" tabindex="-1">导入冲突</h2>
    <fieldset :disabled="saving">
      <div class="fields">
        <label
          >接收医院
          <select v-model="hospital" @change="select('')">
            <option value="">全部授权接收医院</option>
            <option v-for="[id, name] in importHospitals" :key="id" :value="id">
              {{ name }}
            </option>
          </select>
        </label>
        <label
          >冲突状态
          <select v-model="status" @change="select('')">
            <option value="OPEN">待处理</option>
            <option value="RESOLVED">已处理</option>
            <option value="">全部</option>
          </select>
        </label>
      </div>
    </fieldset>
    <p v-if="busy" role="status">正在读取冲突…</p>
    <p v-else-if="error" class="error" role="alert">
      {{ error }} <button class="text-button" @click="refresh++">重试</button>
    </p>
    <p v-else-if="!items.length">没有符合条件的冲突。</p>
    <label v-else
      >选择冲突
      <select
        :value="selected"
        :disabled="saving"
        @change="select(($event.target as HTMLSelectElement).value)"
      >
        <option value="">请选择冲突</option>
        <option
          v-for="item in items"
          :key="item.conflictId"
          :value="item.conflictId"
        >
          {{ item.status === 'OPEN' ? '待处理' : '已处理' }} ·
          {{ typeLabels[item.recordType] }} · {{ item.sourceHospitalCode }} /
          {{ item.sourceId }} · {{ item.conflictId }}
        </option>
      </select>
    </label>
    <p v-if="message" role="status">{{ message }}</p>
    <p v-if="decisionError" class="error" role="alert">{{ decisionError }}</p>

    <template v-if="detail">
      <p>
        冲突 {{ detail.conflictId }} · 接收医院 {{ detail.targetHospitalId }}
        <template v-if="detail.localId">
          · 本地 ID {{ detail.localId }}</template
        >
        <template v-if="detail.localStatus">
          · {{ recordStatus(detail.localStatus) }}</template
        >
        <template v-if="detail.revision != null">
          · 修订号 {{ detail.revision }}</template
        >
      </p>
      <div class="exchange-snapshots">
        <div>
          <h3>本地快照</h3>
          <pre>{{ JSON.stringify(detail.existingContent, null, 2) }}</pre>
        </div>
        <div>
          <h3>来件快照</h3>
          <pre>{{ JSON.stringify(detail.incomingContent, null, 2) }}</pre>
        </div>
      </div>
      <form
        v-if="detail.status === 'OPEN'"
        class="stack"
        @submit.prevent="submit"
      >
        <fieldset :disabled="saving">
          <div class="fields">
            <label
              >决议
              <select v-model="decision" required>
                <option value="">请选择决议</option>
                <option value="KEEP_EXISTING">保留本地</option>
                <option v-if="canAdopt" value="ACCEPT_INCOMING">
                  采纳来件
                </option>
              </select>
            </label>
            <label
              >原因
              <textarea v-model="reason" required rows="3" maxlength="1000" />
            </label>
          </div>
        </fieldset>
        <div class="actions">
          <button
            class="button primary"
            :disabled="saving || !decision || !reason.trim()"
          >
            {{ saving ? '正在保存…' : '保存决议' }}
          </button>
        </div>
      </form>
      <div v-else class="stack">
        <p>
          决议 {{ detail.decision ? decisionLabels[detail.decision] : '—' }} ·
          操作账号 {{ detail.resolvedBy ?? '—' }}
        </p>
        <p>原因 {{ detail.reason ?? '—' }}</p>
        <p v-if="detail.resolvedAt">
          处理时间 {{ new Date(detail.resolvedAt).toLocaleString('zh-CN') }}
        </p>
      </div>
    </template>
  </section>
</template>

<style scoped>
.exchange-snapshots {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
  gap: 1rem;
}

.exchange-snapshots > div {
  min-width: 0;
}

.exchange-snapshots pre {
  max-height: 24rem;
  overflow: auto;
  padding: 0.75rem;
  border: 1px solid currentColor;
  border-radius: 0.375rem;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

fieldset {
  min-width: 0;
}
</style>
