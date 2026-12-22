<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { ApiError, apiGet, errorMessage } from '../../api/client'
import {
  ordinaryScale,
  ordinaryScales,
  patientPath,
  recordStatus,
  type Assessment,
  type Page,
  type Patient,
} from '../../api/assessment'

const route = useRoute()
const router = useRouter()
const patientId = computed(() =>
  typeof route.query.patientId === 'string' ? route.query.patientId : '',
)
const patient = ref<Patient>()
const history = ref<Assessment[]>([])
const loading = ref(false)
const loadError = ref('')
const tab = ref<'work' | 'all'>(route.query.scope === 'all' ? 'all' : 'work')
const emptyFilters = () => ({
  keyword: '',
  from: '',
  to: '',
  scaleCode: '',
  status: '',
})
const filters = ref({
  keyword: typeof route.query.keyword === 'string' ? route.query.keyword : '',
  from: typeof route.query.start === 'string' ? route.query.start : '',
  to: typeof route.query.end === 'string' ? route.query.end : '',
  scaleCode: typeof route.query.scale === 'string' ? route.query.scale : '',
  status: typeof route.query.status === 'string' ? route.query.status : '',
})
const applied = ref({ ...filters.value })
const returnFilters = computed(() => ({
  scope: tab.value === 'all' ? 'all' : undefined,
  keyword: applied.value.keyword || undefined,
  start: applied.value.from || undefined,
  end: applied.value.to || undefined,
  scale: applied.value.scaleCode || undefined,
  status: applied.value.status || undefined,
}))
function retainFilters() {
  void router.replace({
    name: 'scales',
    query: { patientId: patientId.value, ...returnFilters.value },
  })
}
const filterError = ref('')
const page = ref(1)
const pageSize = 20
const statuses = ['DRAFT', 'RETURNED', 'PENDING_REVIEW', 'APPROVED']
const workStatuses = statuses.slice(0, 3)
const date = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

function assessmentDay(value: string) {
  const instant = new Date(value)
  if (Number.isNaN(instant.getTime())) return ''
  return date.format(instant).replaceAll('/', '-')
}

const visible = computed(() => {
  const { keyword, from, to, scaleCode, status } = applied.value
  return history.value
    .flatMap((item) =>
      item.records.map((record) => ({
        ...record,
        assessmentId: item.assessmentId,
        day: assessmentDay(item.assessedAt),
      })),
    )
    .filter(
      (record) =>
        (tab.value === 'all' || workStatuses.includes(record.status)) &&
        (!keyword ||
          [record.assessmentId, record.recordId].some((id) =>
            id.toLowerCase().includes(keyword),
          )) &&
        (!from || record.day >= from) &&
        (!to || (record.day && record.day <= to)) &&
        (!scaleCode || record.scaleCode === scaleCode) &&
        (!status || record.status === status),
    )
})
const matching = computed(() => visible.value.length)
const rows = computed(() =>
  visible.value.slice((page.value - 1) * pageSize, page.value * pageSize),
)

async function readHistory(id: string, signal: AbortSignal) {
  const assessments = new Map<string, Assessment>()
  let page = 1
  let result: Page<Assessment>
  do {
    const query = new URLSearchParams({ page: String(page), size: '100' })
    result = await apiGet<Page<Assessment>>(
      patientPath(id) + '/assessments?' + query,
      { signal },
    )
    for (const item of result.items) assessments.set(item.assessmentId, item)
    page++
  } while (result.items.length && result.page * result.size < result.total)
  return [...assessments.values()]
}

watch(
  patientId,
  (id, _, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    patient.value = undefined
    history.value = []
    loadError.value = ''
    filterError.value = ''
    page.value = 1
    loading.value = Boolean(id)
    if (!id) return
    Promise.all([
      apiGet<Patient>(patientPath(id), { signal: controller.signal }),
      readHistory(id, controller.signal),
    ])
      .then(([profile, items]) => {
        if (controller.signal.aborted) return
        patient.value = profile
        history.value = items
      })
      .catch((cause) => {
        if (controller.signal.aborted) return
        loadError.value =
          cause instanceof ApiError && cause.status === 404
            ? '未找到可查看的患者档案。'
            : errorMessage(cause)
      })
      .finally(() => {
        if (!controller.signal.aborted) loading.value = false
      })
  },
  { immediate: true },
)

function apply() {
  if (
    filters.value.from &&
    filters.value.to &&
    filters.value.from > filters.value.to
  ) {
    filterError.value = '开始日期不能晚于结束日期。'
    return
  }
  filterError.value = ''
  applied.value = {
    ...filters.value,
    keyword: filters.value.keyword.trim().toLowerCase(),
  }
  page.value = 1
  retainFilters()
}

function reset() {
  filters.value = emptyFilters()
  apply()
}

function chooseTab(value: 'work' | 'all') {
  tab.value = value
  if (value === 'work' && filters.value.status === 'APPROVED')
    filters.value.status = ''
  if (value === 'work' && applied.value.status === 'APPROVED')
    applied.value.status = ''
  page.value = 1
  retainFilters()
}
</script>

<template>
  <header class="page-heading">
    <div>
      <h1>量表记录</h1>
      <p v-if="patient" class="muted">
        {{ patient.name }} · {{ patient.localNo }}
      </p>
    </div>
    <RouterLink
      class="button"
      :to="{ name: 'patients', query: { view: 'records' } }"
    >
      {{ patientId ? '切换患者' : '选择患者' }}
    </RouterLink>
  </header>

  <p v-if="loading" role="status" class="muted">正在读取评估记录…</p>
  <p v-else-if="loadError" role="alert" class="error">{{ loadError }}</p>
  <p v-else-if="!patient" class="muted">
    选择患者后可查看历史量表及待处理记录。
  </p>

  <section v-else class="panel record-report" aria-labelledby="report-results">
    <div class="actions report-tabs" aria-label="量表记录范围">
      <button
        type="button"
        class="button"
        :aria-pressed="tab === 'work'"
        @click="chooseTab('work')"
      >
        待处理
      </button>
      <button
        type="button"
        class="button"
        :aria-pressed="tab === 'all'"
        @click="chooseTab('all')"
      >
        全部记录
      </button>
    </div>

    <form class="stack" aria-label="筛选评估记录" @submit.prevent="apply">
      <div class="report-fields">
        <label
          >评估编号或量表记录编号
          <input v-model="filters.keyword" placeholder="输入编号" />
        </label>
        <label
          >开始日期<input
            v-model="filters.from"
            type="date"
            :aria-invalid="Boolean(filterError)"
        /></label>
        <label
          >结束日期<input
            v-model="filters.to"
            type="date"
            :aria-invalid="Boolean(filterError)"
        /></label>
        <label
          >状态
          <select v-model="filters.status">
            <option value="">全部状态</option>
            <option
              v-for="status in tab === 'work' ? workStatuses : statuses"
              :key="status"
              :value="status"
            >
              {{ recordStatus(status) }}
            </option>
          </select>
        </label>
      </div>
      <p v-if="filterError" class="field-error" role="alert">
        {{ filterError }}
      </p>
      <div class="report-actions">
        <details :open="Boolean(applied.scaleCode)">
          <summary>更多筛选</summary>
          <label
            >量表
            <select v-model="filters.scaleCode">
              <option value="">全部量表</option>
              <option
                v-for="scale in ordinaryScales"
                :key="scale.code"
                :value="scale.code"
              >
                {{ scale.label }}
              </option>
            </select>
          </label>
        </details>
        <div class="actions">
          <button type="button" class="button" @click="reset">重置</button>
          <button class="button primary">查询</button>
        </div>
      </div>
    </form>

    <div class="section-heading report-result-heading">
      <h2 id="report-results">评估记录</h2>
      <span role="status" class="muted">共 {{ matching }} 条</span>
    </div>
    <p v-if="!rows.length" class="muted">没有符合条件的记录。</p>
    <div v-else class="table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">患者 / 本院编号</th>
            <th scope="col">评估日期</th>
            <th scope="col">量表</th>
            <th scope="col">状态</th>
            <th scope="col">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.recordId">
            <td>
              {{ patient.name }}
              <span class="report-secondary muted">{{ patient.localNo }}</span>
            </td>
            <td>
              {{ row.day || '未登记' }}
              <span class="report-secondary muted">{{ row.assessmentId }}</span>
            </td>
            <td>
              {{ ordinaryScale(row.scaleCode)?.label ?? row.scaleCode }}
              <span class="muted">· {{ row.scaleVersion }}</span>
            </td>
            <td>
              <span class="status">{{ recordStatus(row.status) }}</span>
            </td>
            <td>
              <RouterLink
                v-if="ordinaryScale(row.scaleCode)"
                :to="{
                  name: 'scale',
                  params: { patientId, recordId: row.recordId },
                  query: { from: 'records', ...returnFilters },
                }"
                >{{
                  row.status === 'DRAFT'
                    ? '继续填写'
                    : row.status === 'RETURNED'
                      ? '继续修订'
                      : '查看记录'
                }}</RouterLink
              >
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-if="matching > pageSize" class="actions pagination">
      <button class="button" :disabled="page === 1" @click="page--">
        上一页
      </button>
      <span>第 {{ page }} 页</span>
      <button
        class="button"
        :disabled="page * pageSize >= matching"
        @click="page++"
      >
        下一页
      </button>
    </div>
  </section>
</template>
