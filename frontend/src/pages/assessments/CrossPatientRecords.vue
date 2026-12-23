<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ordinaryScales, recordStatus, type Page } from '../../api/assessment'
import { ApiError, errorMessage } from '../../api/client'
import {
  findCrossPatientRecords,
  recordStatuses,
  type RecordRow,
} from '../../api/recordDirectory'
import RecordResultsTable from '../../components/RecordResultsTable.vue'

const { mode } = defineProps<{ mode: 'scale' | 'status' }>()
const route = useRoute()
const router = useRouter()
const selected = ref({ scaleCode: '', status: '' })
const result = ref<Page<RecordRow>>()
const busy = ref(false)
const error = ref('')
const refresh = ref(0)
const scaleCodes = new Set(ordinaryScales.map(({ code }) => code))
const statuses = new Set<string>(recordStatuses)
const applied = computed(() => {
  const scale = route.query.scale
  const status = route.query.status
  return {
    scaleCode: typeof scale === 'string' && scaleCodes.has(scale) ? scale : '',
    status: typeof status === 'string' && statuses.has(status) ? status : '',
  }
})
const ready = computed(() =>
  mode === 'scale'
    ? Boolean(applied.value.scaleCode)
    : Boolean(applied.value.status),
)
const page = computed(() => {
  const value = Number(route.query.page)
  return Number.isSafeInteger(value) && value > 0 ? value : 1
})
const resultQuery = computed(() => ({
  by: mode,
  scale: applied.value.scaleCode || undefined,
  status: applied.value.status || undefined,
  page: page.value === 1 ? undefined : String(page.value),
}))

watch(
  [applied, page, refresh],
  ([filters, currentPage], _, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    selected.value = { ...filters }
    error.value = ''
    result.value = undefined
    busy.value = ready.value
    if (!ready.value) return
    findCrossPatientRecords(filters, currentPage, controller.signal)
      .then((pageResult) => {
        if (!controller.signal.aborted) result.value = pageResult
      })
      .catch((cause) => {
        if (controller.signal.aborted) return
        error.value =
          cause instanceof ApiError && cause.status === 404
            ? '当前服务尚未接入跨患者的量表记录查询。'
            : errorMessage(cause)
      })
      .finally(() => {
        if (!controller.signal.aborted) busy.value = false
      })
  },
  { immediate: true },
)

function query() {
  const next = {
    by: mode,
    scale: selected.value.scaleCode || undefined,
    status: selected.value.status || undefined,
    page: undefined,
  }
  if (JSON.stringify(next) === JSON.stringify(resultQuery.value)) {
    refresh.value++
    return
  }
  void router.replace({ name: 'scales', query: next })
}

function move(nextPage: number) {
  void router.replace({
    name: 'scales',
    query: {
      ...resultQuery.value,
      page: nextPage === 1 ? undefined : String(nextPage),
    },
  })
}

function reset() {
  selected.value = { scaleCode: '', status: '' }
  query()
}
</script>

<template>
  <section class="panel record-report" aria-labelledby="cross-result-heading">
    <form class="stack" aria-label="筛选量表记录" @submit.prevent="query()">
      <div class="fields">
        <label
          >量表类型
          <select v-model="selected.scaleCode" :required="mode === 'scale'">
            <option value="">
              {{ mode === 'scale' ? '请选择量表' : '全部量表' }}
            </option>
            <option
              v-for="scale in ordinaryScales"
              :key="scale.code"
              :value="scale.code"
            >
              {{ scale.label }}
            </option>
          </select>
        </label>
        <label
          >量表状态
          <select v-model="selected.status" :required="mode === 'status'">
            <option value="">
              {{ mode === 'status' ? '请选择状态' : '全部状态' }}
            </option>
            <option
              v-for="status in recordStatuses"
              :key="status"
              :value="status"
            >
              {{ recordStatus(status) }}
            </option>
          </select>
        </label>
      </div>
      <div class="actions">
        <button type="button" class="button" @click="reset">重置</button>
        <button
          class="button primary"
          :disabled="mode === 'scale' ? !selected.scaleCode : !selected.status"
        >
          查询
        </button>
      </div>
    </form>
    <div class="section-heading report-result-heading">
      <h2 id="cross-result-heading">查询结果</h2>
      <span v-if="result" role="status">共 {{ result.total }} 条</span>
    </div>
    <p v-if="busy" role="status">正在读取量表记录…</p>
    <p v-else-if="error" class="error" role="alert">
      {{ error }} <button class="text-button" @click="refresh++">重试</button>
    </p>
    <p v-else-if="!ready">
      {{ mode === 'scale' ? '选择量表类型后查询。' : '选择量表状态后查询。' }}
    </p>
    <p v-else-if="!result?.items.length">没有符合条件的记录。</p>
    <RecordResultsTable
      v-else
      :rows="result.items"
      :return-query="resultQuery"
    />
    <div
      v-if="
        result && (result.page > 1 || result.page * result.size < result.total)
      "
      class="actions pagination"
    >
      <button
        class="button"
        :disabled="result.page <= 1"
        @click="move(result.page - 1)"
      >
        上一页
      </button>
      <span>第 {{ result.page }} 页</span>
      <button
        class="button"
        :disabled="result.page * result.size >= result.total"
        @click="move(result.page + 1)"
      >
        下一页
      </button>
    </div>
  </section>
</template>
