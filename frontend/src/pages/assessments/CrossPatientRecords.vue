<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { assessmentScales, recordStatus, type Page } from '../../api/assessment'
import { clinicDemo } from '../../api/clinic'
import { canExportRecords, reportGrants } from '../../api/session'
import { ApiError, errorMessage } from '../../api/client'
import {
  findCrossPatientRecords,
  recordStatuses,
  readReportStats,
  type CrossRecordFilters,
  type ReportStats,
  type RecordRow,
} from '../../api/recordDirectory'
import RecordResultsTable from '../../components/RecordResultsTable.vue'

const { mode } = defineProps<{ mode: 'scale' | 'status' }>()
const route = useRoute()
const router = useRouter()
const draft = ref({
  scaleCode: '',
  status: '',
  hospitalId: '',
  patientId: '',
  from: '',
  to: '',
})
const stats = ref<ReportStats>()
const statsBusy = ref(false)
const statsError = ref('')
const hospitals = computed(() => [
  ...new Map(
    reportGrants.value.map((grant) => [
      grant.hospitalId,
      grant.hospitalName || '医院 ' + grant.hospitalId,
    ]),
  ),
])
const percent = new Intl.NumberFormat('zh-CN', {
  style: 'percent',
  maximumFractionDigits: 1,
})
const result = ref<Page<RecordRow>>()
const busy = ref(false)
const error = ref('')
const refresh = ref(0)
const scaleCodes = new Set(assessmentScales.map(({ code }) => code))
const statuses = new Set<string>(recordStatuses)
function queryValue(key: string) {
  const value = route.query[key]
  return typeof value === 'string' ? value : ''
}

const applied = computed<CrossRecordFilters>((previous) => {
  const scale = queryValue('scale')
  const status = queryValue('status')
  const filters = {
    scaleCode: scaleCodes.has(scale) ? scale : '',
    status: statuses.has(status) ? status : '',
    hospitalId: queryValue('hospitalId'),
    patientId: queryValue('patientId'),
    from: queryValue('fromDate'),
    to: queryValue('toDate'),
  }
  return previous && JSON.stringify(previous) === JSON.stringify(filters)
    ? previous
    : filters
})
const ready = computed(
  () =>
    route.query.search === '1' || Object.values(applied.value).some(Boolean),
)
const dateError = computed(() =>
  Boolean(
    draft.value.from && draft.value.to && draft.value.from > draft.value.to,
  ),
)
const page = computed(() => {
  const value = Number(route.query.page)
  return Number.isSafeInteger(value) && value > 0 ? value : 1
})
const resultQuery = computed(() => ({
  by: mode,
  search: ready.value ? '1' : undefined,
  hospitalId: applied.value.hospitalId || undefined,
  patientId: applied.value.patientId || undefined,
  fromDate: applied.value.from || undefined,
  toDate: applied.value.to || undefined,
  scale: applied.value.scaleCode || undefined,
  status: applied.value.status || undefined,
  page: page.value === 1 ? undefined : String(page.value),
}))

watch(
  [applied, ready, page, refresh],
  ([filters, , currentPage], _, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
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
            ? '筛选对象不存在或不在当前授权范围内。'
            : errorMessage(cause)
      })
      .finally(() => {
        if (!controller.signal.aborted) busy.value = false
      })
  },
  { immediate: true },
)

watch(
  applied,
  (filters) => {
    draft.value = { ...filters }
  },
  { immediate: true },
)

watch(
  [applied, ready, refresh],
  ([filters], _, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    stats.value = undefined
    statsError.value = ''
    statsBusy.value = ready.value && !clinicDemo
    if (!statsBusy.value) return

    readReportStats(filters, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) stats.value = value
      })
      .catch((cause) => {
        if (controller.signal.aborted) return
        statsError.value =
          cause instanceof ApiError && cause.status === 404
            ? '筛选对象不存在或不在当前授权范围内。'
            : errorMessage(cause)
      })
      .finally(() => {
        if (!controller.signal.aborted) statsBusy.value = false
      })
  },
  { immediate: true },
)

function query() {
  if (dateError.value) return
  const next = {
    by: mode,
    search: '1',
    hospitalId: draft.value.hospitalId || undefined,
    patientId: draft.value.patientId.trim() || undefined,
    fromDate: draft.value.from || undefined,
    toDate: draft.value.to || undefined,
    scale: draft.value.scaleCode || undefined,
    status: draft.value.status || undefined,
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
  draft.value = {
    scaleCode: '',
    status: '',
    hospitalId: '',
    patientId: '',
    from: '',
    to: '',
  }
  void router.replace({ name: 'scales', query: { by: mode } })
}
</script>

<template>
  <section class="panel record-report" aria-labelledby="cross-result-heading">
    <form class="stack" aria-label="筛选量表记录" @submit.prevent="query()">
      <div class="fields">
        <label
          >量表类型
          <select v-model="draft.scaleCode">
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
        <label
          >量表状态
          <select v-model="draft.status">
            <option value="">全部状态</option>
            <option
              v-for="status in recordStatuses"
              :key="status"
              :value="status"
            >
              {{ recordStatus(status) }}
            </option>
          </select>
        </label>
        <label
          >医院
          <select v-model="draft.hospitalId">
            <option value="">全部授权医院</option>
            <option
              v-if="
                draft.hospitalId &&
                !hospitals.some(([id]) => id === draft.hospitalId)
              "
              :value="draft.hospitalId"
            >
              医院 {{ draft.hospitalId }}
            </option>
            <option v-for="[id, name] in hospitals" :key="id" :value="id">
              {{ name }}
            </option>
          </select>
        </label>
        <label
          >患者 ID
          <input
            v-model.trim="draft.patientId"
            inputmode="numeric"
            pattern="[1-9][0-9]*"
          />
        </label>
        <label>评估起日 <input v-model="draft.from" type="date" /></label>
        <label>评估止日 <input v-model="draft.to" type="date" /></label>
      </div>
      <p v-if="dateError" class="error" role="alert">评估止日不能早于起日。</p>
      <div class="actions">
        <button type="button" class="button" @click="reset">重置</button>
        <button class="button primary" :disabled="dateError">查询</button>
      </div>
      <RouterLink
        v-if="canExportRecords && ready && !clinicDemo"
        :to="{ name: 'exchange', query: { ...resultQuery, page: undefined } }"
        class="text-button"
        >导出当前筛选</RouterLink
      >
    </form>
    <div class="section-heading report-result-heading">
      <h2 id="cross-result-heading">查询结果</h2>
      <span v-if="result" role="status">共 {{ result.total }} 条</span>
    </div>
    <p v-if="busy" role="status">正在读取量表记录…</p>
    <p v-else-if="error" class="error" role="alert">
      {{ error }} <button class="text-button" @click="refresh++">重试</button>
    </p>
    <p v-else-if="!ready">选择筛选条件，或直接查询全部授权范围。</p>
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
    <section v-if="ready && !clinicDemo" aria-labelledby="record-stats-heading">
      <div class="section-heading report-result-heading">
        <h2 id="record-stats-heading">基础统计</h2>
      </div>
      <p v-if="statsBusy" role="status">正在读取统计…</p>
      <p v-else-if="statsError" class="error" role="alert">
        {{ statsError }}
        <button class="text-button" @click="refresh++">重试</button>
      </p>
      <template v-else-if="stats">
        <p>
          记录数 {{ stats.recordCount }} · 已提交率
          {{
            stats.submittedRate === null
              ? '无分母'
              : percent.format(stats.submittedRate)
          }}（{{ stats.submittedCount }} / {{ stats.recordCount }}）
        </p>
        <p>
          统计范围为符合筛选条件且获统计授权的全部记录。待复核和已通过计为已提交。
        </p>
        <h3>适用字段作答情况</h3>
        <p>按字段实例计数，不适用的实例不计入。</p>
        <p v-if="!stats.missingGroups.length">没有适用字段可统计。</p>
        <div v-else class="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">字段 ID</th>
                <th scope="col">适用</th>
                <th scope="col">未作答</th>
                <th scope="col">未检查</th>
                <th scope="col">无法完成</th>
                <th scope="col">已作答</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="group in stats.missingGroups" :key="group.fieldId">
                <th scope="row">{{ group.fieldId }}</th>
                <td>{{ group.applicableCount }}</td>
                <td>{{ group.unanswered }}</td>
                <td>{{ group.notChecked }}</td>
                <td>{{ group.unableToComplete }}</td>
                <td>{{ group.answered }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </section>
  </section>
</template>
