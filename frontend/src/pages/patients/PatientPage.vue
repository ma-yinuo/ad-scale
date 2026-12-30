<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { apiGet, apiWrite, errorMessage } from '../../api/client'
import {
  clinicDemo,
  clinicServicesAvailable,
  getVisits,
  visitStateLabel,
  type ClinicVisit,
} from '../../api/clinic'
import { scaleRecordRoute } from '../../router/scaleRecordRoute'
import { mmsePrototypeUrl } from '../../router/mmsePrototype'
import PatientProfileForm from '../../components/PatientProfileForm.vue'
import {
  patientPath,
  normalizePatient,
  type PatientResponse,
  recordStatus,
  assessmentScale,
  assessmentScales,
  complexScaleForm,
  mmseScale,
  type Assessment,
  type Page,
  type Patient,
} from '../../api/assessment'
import {
  canCreateScale,
  canReadPatientProfile,
  writableHospitals,
} from '../../api/session'

const { patientId } = defineProps<{ patientId: string }>()
const router = useRouter()
const route = useRoute()
const path = patientPath(patientId)
const patient = ref<Patient>()
const history = ref<Page<Assessment>>()
const clinicVisits = ref<ClinicVisit[]>()
const latestAssessment = ref('暂无评估')
const loading = ref(false)
const loadError = ref('')
const creating = ref(false)
const saving = ref(false)
const createError = ref('')
const maxScalesPerAssessment = 5
const clinicDemoScaleCodes = new Set([
  'MMSE',
  'SCD-Q9',
  'DEMOGRAPHICS',
  'MEDICAL-HISTORY',
  'FAQ',
])
const ordinaryEnabled =
  clinicDemo || import.meta.env.VITE_ENABLE_ORDINARY_SCALES === 'true'
const complexDraftsEnabled =
  !clinicDemo && import.meta.env.VITE_ENABLE_COMPLEX_DRAFTS === 'true'
const availableScales = computed(() => {
  const hospitalId = patient.value?.hospitalId
  if (!hospitalId) return []
  return assessmentScales.filter(({ code }) => {
    if (!canCreateScale(hospitalId, patientId, code)) return false
    if (clinicDemo) return clinicDemoScaleCodes.has(code)
    if (code === mmseScale.code) return true
    return complexScaleForm(code) ? complexDraftsEnabled : ordinaryEnabled
  })
})
const selectedScales = ref<string[]>([])
const selectingMmse = computed(() =>
  selectedScales.value.includes(mmseScale.code),
)

function selectScale(code: string, checked: boolean) {
  const otherScales = selectedScales.value.filter(
    (selected) => selected !== code && selected !== mmseScale.code,
  )
  selectedScales.value = checked
    ? code === mmseScale.code
      ? [code]
      : [...otherScales, code]
    : selectedScales.value.filter((selected) => selected !== code)
}
const reuseBirthDate = ref(false)
const editing = ref(false)
const notice = ref('')
const canManage = computed(() =>
  writableHospitals.value.some(
    ({ hospitalId }) => hospitalId === patient.value?.hospitalId,
  ),
)
const canReuseBirthDate = computed(() =>
  Boolean(
    patient.value?.birthDate &&
    canReadPatientProfile(patient.value.hospitalId) &&
    !selectingMmse.value,
  ),
)
const assessedAt = ref('')

async function load(page = history.value?.page ?? 1) {
  if (loading.value) return
  loading.value = true
  loadError.value = ''
  try {
    const [profile, assessments] = await Promise.all([
      apiGet<PatientResponse>(path).then(normalizePatient),
      apiGet<Page<Assessment>>(path + '/assessments?page=' + page + '&size=20'),
    ])
    patient.value = profile
    history.value = assessments
    if (assessments.page === 1)
      latestAssessment.value = assessments.items[0]
        ? formatTime(assessments.items[0].assessedAt)
        : '暂无评估'
  } catch (error) {
    loadError.value = errorMessage(error)
  } finally {
    loading.value = false
  }
}

async function editSaved(updated: Patient) {
  editing.value = false
  editProfile.value = undefined
  if (clinicDemo) patient.value = updated
  else await load()
  notice.value = '档案已更新。'
}

const editProfile = ref<Patient>()
const editError = ref('')
const openingEdit = ref(false)

function cancelEdit() {
  editing.value = false
  editProfile.value = undefined
}

async function openEdit() {
  openingEdit.value = true
  editError.value = ''
  notice.value = ''
  try {
    editProfile.value = clinicDemo
      ? patient.value
      : await apiGet<PatientResponse>(path + '?reveal=true').then(
          normalizePatient,
        )
    editing.value = Boolean(editProfile.value)
  } catch (error) {
    editError.value = errorMessage(error)
  } finally {
    openingEdit.value = false
  }
}

function openAssessment() {
  createError.value = ''
  notice.value = ''
  reuseBirthDate.value = false
  const localDate = new Date()
  localDate.setMinutes(localDate.getMinutes() - localDate.getTimezoneOffset())
  assessedAt.value = localDate.toISOString().slice(0, 16)
  const preferred = clinicDemo ? 'SCD-Q9' : mmseScale.code
  const initial =
    availableScales.value.find(({ code }) => code === preferred) ??
    availableScales.value[0]
  selectedScales.value = initial ? [initial.code] : []
  creating.value = true
}

async function createAssessment() {
  if (saving.value) return
  const time = new Date(assessedAt.value)
  saving.value = true
  createError.value = ''
  try {
    if (Number.isNaN(time.getTime())) throw new Error('请选择有效的评估时间。')
    const selected = availableScales.value.filter((scale) =>
      selectedScales.value.includes(scale.code),
    )
    if (!selected.length) throw new Error('请选择至少一张量表。')
    if (selected.length > maxScalesPerAssessment)
      throw new Error(`每次评估最多选择 ${maxScalesPerAssessment} 张量表。`)
    const assessment = await apiWrite<Assessment>(
      path + '/assessments',
      'POST',
      {
        assessedAt: time.toISOString(),
        ...((clinicDemo || !selectingMmse.value) &&
        typeof route.query.visit === 'string'
          ? { visitId: route.query.visit }
          : {}),
        confirmedProfileFields:
          canReuseBirthDate.value && reuseBirthDate.value ? ['birthDate'] : [],
        scales: selected.map(({ code, version }) => ({
          scaleCode: code,
          scaleVersion: version,
        })),
      },
    )
    creating.value = false
    const created =
      assessment.records?.filter((record) =>
        selected.some((scale) => scale.code === record.scaleCode),
      ) ?? []
    if (created.length !== selected.length) {
      await load(1)
      throw new Error(
        '评估已创建，但响应缺少部分所选量表记录。请从历史评估核对。',
      )
    }
    const record = created[0]
    if (created.length > 1 || !record) {
      notice.value = '评估已创建，可从历史评估打开各张量表。'
      await load(1)
      return
    }
    await router.push(
      scaleRecordRoute(patientId, record.recordId, {
        visit: route.query.visit,
        thread: route.query.thread,
      }),
    )
  } catch (error) {
    createError.value = errorMessage(error)
  } finally {
    saving.value = false
  }
}

function formatTime(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '时间未登记'
    : date.toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
}

onMounted(async () => {
  await load()
  if (availableScales.value.length && route.query.createAssessment === '1')
    openAssessment()
  if (canManage.value && clinicServicesAvailable) {
    try {
      clinicVisits.value = await getVisits(new URLSearchParams({ patientId }))
    } catch {
      /* Clinic history is independent of patient assessments. */
    }
  }
})
</script>

<template>
  <RouterLink
    class="back-link"
    :to="{ name: route.query.view === 'records' ? 'scales' : 'patients' }"
    >返回患者列表</RouterLink
  >
  <p v-if="loading" role="status">正在加载档案…</p>
  <div v-if="loadError" class="stack">
    <p class="error" role="alert">{{ loadError }}</p>
    <button class="button" @click="load()">重试</button>
  </div>

  <template v-if="patient">
    <div v-if="route.query.thread || route.query.visit" class="actions">
      <RouterLink
        v-if="typeof route.query.thread === 'string'"
        :to="{ name: 'inbox', query: { thread: route.query.thread } }"
        >返回消息</RouterLink
      >
      <RouterLink
        v-if="typeof route.query.visit === 'string'"
        :to="{ name: 'encounter', params: { visitId: route.query.visit } }"
        >返回本次接诊</RouterLink
      >
    </div>
    <header class="page-heading">
      <h1>{{ patient.name }}</h1>
      <div
        v-if="(canManage || availableScales.length) && !creating && !editing"
        class="actions"
      >
        <button
          v-if="canManage"
          class="button"
          :disabled="openingEdit"
          @click="openEdit"
        >
          编辑档案
        </button>
        <button
          v-if="availableScales.length"
          class="button primary"
          @click="openAssessment"
        >
          新建评估
        </button>
      </div>
    </header>

    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="editError" class="error" role="alert">{{ editError }}</p>

    <section
      v-if="editing"
      class="panel"
      aria-labelledby="edit-patient-heading"
    >
      <h2 id="edit-patient-heading">编辑档案</h2>
      <PatientProfileForm
        :patient="editProfile"
        @saved="editSaved"
        @cancel="cancelEdit"
      />
    </section>
    <section v-if="creating" class="panel" aria-labelledby="assessment-heading">
      <h2 id="assessment-heading">新建评估</h2>
      <form class="stack" @submit.prevent="createAssessment">
        <fieldset class="fields" :disabled="saving">
          <label
            >评估时间<input v-model="assessedAt" type="datetime-local" required
          /></label>
        </fieldset>
        <fieldset class="selection" :disabled="saving">
          <legend>量表</legend>
          <div class="options">
            <label
              v-for="scale in availableScales"
              :key="scale.code"
              class="option"
            >
              <input
                type="checkbox"
                :value="scale.code"
                :checked="selectedScales.includes(scale.code)"
                :disabled="
                  scale.code !== mmseScale.code &&
                  !selectedScales.includes(scale.code) &&
                  selectedScales.length >= maxScalesPerAssessment
                "
                @change="
                  selectScale(
                    scale.code,
                    ($event.target as HTMLInputElement).checked,
                  )
                "
              />
              {{ scale.label }}
              <span>
                版本 {{ scale.version
                }}{{ complexScaleForm(scale.code) ? ' · 公共字段' : '' }}
              </span>
            </label>
          </div>
          <p
            v-if="selectedScales.length >= maxScalesPerAssessment"
            class="muted"
          >
            已选择 {{ maxScalesPerAssessment }} 张量表，达到单次评估上限。
          </p>
        </fieldset>
        <label v-if="canReuseBirthDate" class="inline-choice">
          <input v-model="reuseBirthDate" type="checkbox" :disabled="saving" />
          确认将档案出生日期 {{ patient.birthDate }} 用于本次评估
        </label>
        <div class="actions">
          <button
            class="button primary"
            :disabled="saving || !selectedScales.length"
          >
            {{
              saving
                ? '正在创建…'
                : selectedScales.length > 1
                  ? '创建评估'
                  : '创建并开始录入'
            }}
          </button>
          <button
            class="button"
            type="button"
            :disabled="saving"
            @click="creating = false"
          >
            取消
          </button>
        </div>
      </form>
    </section>
    <p v-if="createError" class="error" role="alert">{{ createError }}</p>

    <section
      v-if="history"
      class="panel profile-overview"
      aria-label="患者评估概览"
    >
      <dl class="profile-meta">
        <div>
          <dt>本院编号</dt>
          <dd>{{ patient.localNo }}</dd>
        </div>
        <div>
          <dt>评估次数</dt>
          <dd>{{ history.total }} 次</dd>
        </div>
        <div>
          <dt>最近评估</dt>
          <dd>{{ latestAssessment }}</dd>
        </div>
      </dl>
    </section>

    <section class="panel" aria-labelledby="profile-details-heading">
      <h2 id="profile-details-heading">患者资料</h2>
      <dl class="profile-meta">
        <div>
          <dt>性别</dt>
          <dd>
            {{
              patient.gender === '1'
                ? '男'
                : patient.gender === '2'
                  ? '女'
                  : '未填写'
            }}
          </dd>
        </div>
        <div>
          <dt>出生日期</dt>
          <dd>{{ patient.birthDate || '未填写' }}</dd>
        </div>
        <div>
          <dt>病例来源</dt>
          <dd>
            {{
              patient.caseSource === '1'
                ? '社区'
                : patient.caseSource === '2'
                  ? '医院'
                  : '未填写'
            }}
          </dd>
        </div>
      </dl>
    </section>
    <section
      v-if="clinicVisits"
      class="panel"
      aria-labelledby="clinic-history-heading"
    >
      <h2 id="clinic-history-heading">历次就诊</h2>
      <p v-if="!clinicVisits.length">暂无就诊记录。</p>
      <ul v-else class="clinic-list">
        <li v-for="visit in clinicVisits" :key="visit.id">
          <span
            >{{ visit.date }} {{ visit.time }} ·
            {{ visitStateLabel[visit.state] }}</span
          >
          <RouterLink :to="{ name: 'encounter', params: { visitId: visit.id } }"
            >查看接诊</RouterLink
          >
        </li>
      </ul>
    </section>
    <section v-if="history" class="panel" aria-labelledby="history-heading">
      <div class="section-heading">
        <h2 id="history-heading">历史评估</h2>
        <RouterLink :to="{ name: 'scales', query: { patientId } }"
          >查看量表记录</RouterLink
        >
        <span>共 {{ history.total }} 次</span>
      </div>
      <p v-if="!history.items.length">还没有历史评估。</p>
      <div v-else class="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">评估时间</th>
              <th scope="col">量表与版本</th>
              <th scope="col">状态</th>
              <th scope="col">操作</th>
            </tr>
          </thead>
          <tbody>
            <template
              v-for="assessment in history.items"
              :key="assessment.assessmentId"
            >
              <tr v-for="record in assessment.records" :key="record.recordId">
                <td>{{ formatTime(assessment.assessedAt) }}</td>
                <td>
                  {{
                    assessmentScale(record.scaleCode)?.label ?? record.scaleCode
                  }}
                  · {{ record.scaleVersion }}
                </td>
                <td>
                  <span class="status">{{ recordStatus(record.status) }}</span>
                </td>
                <td>
                  <a
                    v-if="
                      record.scaleCode === 'MMSE' &&
                      assessmentScale(record.scaleCode)
                    "
                    :href="
                      mmsePrototypeUrl(
                        record.status,
                        {
                          recordId: record.recordId,
                          submissionId: record.latestSubmissionId,
                          patientId,
                          assessedAt: assessment.assessedAt,
                        },
                        {
                          hospitalId: patient?.hospitalId,
                          patientId,
                          scaleCode: record.scaleCode,
                        },
                      )
                    "
                    target="_blank"
                    rel="noopener"
                  >
                    打开记录
                  </a>
                  <RouterLink
                    v-else-if="assessmentScale(record.scaleCode)"
                    :to="
                      scaleRecordRoute(patientId, record.recordId, {
                        visit: route.query.visit,
                        thread: route.query.thread,
                      })
                    "
                  >
                    打开记录
                  </RouterLink>
                </td>
              </tr>
              <tr v-if="!assessment.records?.length">
                <td>{{ formatTime(assessment.assessedAt) }}</td>
                <td colspan="3">暂无可查看的量表记录</td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
      <div
        v-if="history.page > 1 || history.page * history.size < history.total"
        class="actions pagination"
      >
        <button
          class="button"
          :disabled="history.page <= 1 || loading"
          @click="load(history.page - 1)"
        >
          上一页
        </button>
        <span>第 {{ history.page }} 页</span>
        <button
          class="button"
          :disabled="history.page * history.size >= history.total || loading"
          @click="load(history.page + 1)"
        >
          下一页
        </button>
      </div>
    </section>
  </template>
</template>
