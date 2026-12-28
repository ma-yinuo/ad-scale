<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { ApiError, apiGet, errorMessage } from '../../api/client'
import { clinicDemo } from '../../api/clinic'
import { identity } from '../../api/session'
import {
  assessmentDay,
  readHistory,
  recordStatuses,
  recordsPageSize,
} from '../../api/recordDirectory'
import RecordResultsTable from '../../components/RecordResultsTable.vue'
import CrossPatientRecords from './CrossPatientRecords.vue'
import PatientsPage from '../patients/PatientsPage.vue'
import {
  assessmentScale,
  assessmentScales,
  patientPath,
  normalizePatient,
  type PatientResponse,
  recordStatus,
  type Assessment,
  type Patient,
} from '../../api/assessment'

const route = useRoute()
const router = useRouter()
const modes = [
  { code: 'patient', label: '按患者' },
  { code: 'scale', label: '按量表类型' },
  { code: 'status', label: '按量表状态' },
] as const
type SearchMode = (typeof modes)[number]['code']
const mode = computed<SearchMode>(() =>
  route.query.by === 'scale' || route.query.by === 'status'
    ? route.query.by
    : 'patient',
)
function selectMode(value: SearchMode) {
  if (value !== mode.value)
    void router.push({
      name: 'scales',
      query: { by: value === 'patient' ? undefined : value },
    })
}
const patientId = computed(() =>
  mode.value === 'patient' && typeof route.query.patientId === 'string'
    ? route.query.patientId
    : '',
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
const readFilters = () => ({
  keyword:
    typeof route.query.keyword === 'string'
      ? route.query.keyword.trim().toLowerCase()
      : '',
  from: typeof route.query.start === 'string' ? route.query.start : '',
  to: typeof route.query.end === 'string' ? route.query.end : '',
  scaleCode: typeof route.query.scale === 'string' ? route.query.scale : '',
  status: typeof route.query.status === 'string' ? route.query.status : '',
})
const filters = ref(readFilters())
const applied = ref({ ...filters.value })
const returnFilters = computed(() => ({
  scope: tab.value === 'all' ? 'all' : undefined,
  keyword: applied.value.keyword || undefined,
  start: applied.value.from || undefined,
  end: applied.value.to || undefined,
  scale: applied.value.scaleCode || undefined,
  status: applied.value.status || undefined,
  page: page.value > 1 ? String(page.value) : undefined,
}))
function retainFilters(nextPage: number) {
  void router.replace({
    name: 'scales',
    query: {
      patientId: patientId.value,
      ...returnFilters.value,
      page: nextPage > 1 ? String(nextPage) : undefined,
    },
  })
}
const filterError = ref('')
const pageSize = recordsPageSize
const statuses: readonly string[] = recordStatuses
const workStatuses = statuses.slice(0, 3)
const visible = computed(() => {
  const { keyword, from, to, scaleCode, status } = applied.value
  return history.value
    .flatMap((item) =>
      item.records.map((record) => ({
        ...record,
        patientId: patientId.value,
        patientName: patient.value?.name,
        localNo: patient.value?.localNo,
        hospitalId: patient.value?.hospitalId,
        assessedAt: item.assessedAt,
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
const page = computed(() => {
  const requested =
    typeof route.query.page === 'string' ? Number(route.query.page) : 1
  return Number.isSafeInteger(requested) && requested > 1
    ? Math.min(requested, Math.max(1, Math.ceil(matching.value / pageSize)))
    : 1
})
const rows = computed(() =>
  visible.value.slice((page.value - 1) * pageSize, page.value * pageSize),
)

watch(
  patientId,
  (id, _, onCleanup) => {
    filters.value = readFilters()
    applied.value = { ...filters.value }
    tab.value = route.query.scope === 'all' ? 'all' : 'work'
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    patient.value = undefined
    history.value = []
    loadError.value = ''
    filterError.value = ''
    loading.value = Boolean(id)
    if (!id) return
    Promise.all([
      apiGet<PatientResponse>(patientPath(id), {
        signal: controller.signal,
      }).then(normalizePatient),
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
  retainFilters(1)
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
  retainFilters(1)
}
const preview = ref<HTMLDialogElement>()
const changed = computed(() =>
  Object.entries(filters.value).some(
    ([key, value]) =>
      (key === 'keyword' ? value.trim().toLowerCase() : value) !==
      applied.value[key as keyof ReturnType<typeof emptyFilters>],
  ),
)
const canExport = computed(
  () =>
    clinicDemo && tab.value === 'all' && !changed.value && matching.value > 0,
)
const exportHeaders = [
  '来源医院',
  '本院患者编号',
  '评估日期',
  '量表',
  '量表版本',
  '状态',
]
const exportRows = ref<string[][]>([])

function reviewQueue() {
  tab.value = 'work'
  filters.value = { ...emptyFilters(), status: 'PENDING_REVIEW' }
  apply()
}

function openExport() {
  const profile = patient.value
  if (!canExport.value || !profile) return
  const hospital =
    identity.value?.hospitalRoles?.find(
      (role) => role.hospitalId === profile.hospitalId,
    )?.hospitalName ?? profile.hospitalId
  exportRows.value = visible.value.map((row) => [
    hospital,
    profile.localNo,
    row.day,
    assessmentScale(row.scaleCode)?.label ?? row.scaleCode,
    row.scaleVersion,
    recordStatus(row.status),
  ])
  preview.value?.showModal()
}

function csvCell(value: string) {
  const safe =
    /^[\s]*[=+@\x2d]/.test(value) || /^[\t\r\n]/.test(value)
      ? "'" + value
      : value
  return '"' + safe.replaceAll('"', '""') + '"'
}

function downloadExport() {
  if (!canExport.value || !exportRows.value.length) return
  const csv = [exportHeaders, ...exportRows.value]
    .map((row) => row.map(csvCell).join(','))
    .join('\r\n')
  const url = URL.createObjectURL(
    new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = '量表记录-演示.csv'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}
</script>

<template>
  <header class="page-heading">
    <div>
      <h1>量表记录</h1>
      <p v-if="patient">{{ patient.name }} · {{ patient.localNo }}</p>
    </div>
    <div v-if="patientId" class="actions">
      <button v-if="patient" class="button" @click="reviewQueue">
        查看待复核
      </button>
      <RouterLink class="button" :to="{ name: 'scales' }">切换患者</RouterLink>
    </div>
  </header>

  <div
    class="actions records-search-modes"
    role="group"
    aria-label="量表记录查找方式"
  >
    <button
      v-for="entry in modes"
      :key="entry.code"
      type="button"
      class="button"
      :aria-pressed="entry.code === mode"
      @click="selectMode(entry.code)"
    >
      {{ entry.label }}
    </button>
  </div>

  <CrossPatientRecords v-if="mode !== 'patient'" :key="mode" :mode="mode" />
  <p v-else-if="loading" role="status">正在读取评估记录…</p>
  <p v-else-if="loadError" role="alert" class="error">{{ loadError }}</p>

  <PatientsPage v-else-if="!patientId" picker />

  <section
    v-else-if="patient"
    class="panel record-report"
    aria-labelledby="report-results"
  >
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
                v-for="scale in assessmentScales"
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
      <div class="actions">
        <span role="status">共 {{ matching }} 条</span>
        <button
          v-if="clinicDemo && tab === 'all'"
          type="button"
          class="button"
          :disabled="!canExport"
          @click="openExport"
        >
          预览导出
        </button>
      </div>
    </div>
    <p v-if="clinicDemo && tab === 'all' && changed" role="status">
      请先查询以应用筛选，再预览导出。
    </p>
    <p v-if="!rows.length">没有符合条件的记录。</p>
    <RecordResultsTable v-else :rows="rows" :return-query="returnFilters" />
    <div v-if="matching > pageSize" class="actions pagination">
      <button
        class="button"
        :disabled="page === 1"
        @click="retainFilters(page - 1)"
      >
        上一页
      </button>
      <span>第 {{ page }} 页</span>
      <button
        class="button"
        :disabled="page * pageSize >= matching"
        @click="retainFilters(page + 1)"
      >
        下一页
      </button>
    </div>
    <dialog
      ref="preview"
      class="clinic-dialog records-export"
      aria-labelledby="export-preview-heading"
    >
      <div class="stack">
        <h2 id="export-preview-heading">演示导出预览</h2>
        <p>
          共 {{ exportRows.length }} 条，以下预览前
          {{ Math.min(3, exportRows.length) }} 条。
        </p>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th v-for="header in exportHeaders" :key="header" scope="col">
                  {{ header }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, index) in exportRows.slice(0, 3)" :key="index">
                <td v-for="(value, column) in row" :key="column">
                  {{ value }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="actions">
          <form method="dialog"><button class="button">取消</button></form>
          <button class="button primary" type="button" @click="downloadExport">
            下载 CSV
          </button>
        </div>
      </div>
    </dialog>
  </section>
</template>
