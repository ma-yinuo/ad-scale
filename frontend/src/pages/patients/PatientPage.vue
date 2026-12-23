<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { apiGet, apiWrite, errorMessage } from '../../api/client'
import { getVisits, visitStateLabel, type ClinicVisit } from '../../api/clinic'
import PatientProfileForm from '../../components/PatientProfileForm.vue'
import {
  patientPath,
  recordStatus,
  ordinaryScale,
  ordinaryScales,
  type Assessment,
  type Page,
  type Patient,
} from '../../api/assessment'
import { writableHospitals } from '../../api/session'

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
const selectedScales = ref([ordinaryScales[0]!.code])
const reuseBirthDate = ref(false)
const editing = ref(false)
const notice = ref('')
const canManage = computed(() =>
  writableHospitals.value.some(
    ({ hospitalId }) => hospitalId === patient.value?.hospitalId,
  ),
)
const localDate = new Date()
localDate.setMinutes(localDate.getMinutes() - localDate.getTimezoneOffset())
const assessedAt = ref(localDate.toISOString().slice(0, 16))

async function load(page = history.value?.page ?? 1) {
  if (loading.value) return
  loading.value = true
  loadError.value = ''
  try {
    const [profile, assessments] = await Promise.all([
      apiGet<Patient>(path),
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

function editSaved(updated: Patient) {
  patient.value = updated
  editing.value = false
  notice.value = '档案已更新。'
}

function openEdit() {
  editing.value = true
  notice.value = ''
}

function openAssessment() {
  createError.value = ''
  notice.value = ''
  reuseBirthDate.value = false
  creating.value = true
}

async function createAssessment() {
  if (saving.value) return
  const time = new Date(assessedAt.value)
  saving.value = true
  createError.value = ''
  try {
    if (Number.isNaN(time.getTime())) throw new Error('请选择有效的评估时间。')
    const selected = ordinaryScales.filter((scale) =>
      selectedScales.value.includes(scale.code),
    )
    if (!selected.length) throw new Error('请选择至少一张量表。')
    const assessment = await apiWrite<Assessment>(
      path + '/assessments',
      'POST',
      {
        assessedAt: time.toISOString(),
        ...(typeof route.query.visit === 'string'
          ? { visitId: route.query.visit }
          : {}),
        confirmedProfileFields:
          reuseBirthDate.value && patient.value?.birthDate ? ['birthDate'] : [],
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
    await router.push({
      name: 'scale',
      params: { patientId, recordId: record.recordId },
      query: { visit: route.query.visit, thread: route.query.thread },
    })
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
  if (canManage.value && route.query.createAssessment === '1') openAssessment()
  if (canManage.value) {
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
  <p v-if="loading" role="status" class="muted">正在加载档案…</p>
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
      <div>
        <h1>{{ patient.name }}</h1>
        <p class="muted">
          患者编号 {{ patient.localNo
          }}<template v-if="patient.birthDate">
            · 出生日期 {{ patient.birthDate }}</template
          >
        </p>
      </div>
      <div v-if="canManage && !creating && !editing" class="actions">
        <button class="button" @click="openEdit">编辑档案</button>
        <button class="button primary" @click="openAssessment">新建评估</button>
      </div>
    </header>

    <p v-if="notice" role="status" class="muted">{{ notice }}</p>

    <section
      v-if="editing"
      class="panel"
      aria-labelledby="edit-patient-heading"
    >
      <h2 id="edit-patient-heading">编辑档案</h2>
      <PatientProfileForm
        :patient="patient"
        @saved="editSaved"
        @cancel="editing = false"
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
              v-for="scale in ordinaryScales"
              :key="scale.code"
              class="option"
            >
              <input
                v-model="selectedScales"
                type="checkbox"
                :value="scale.code"
              />
              {{ scale.label }}
              <span class="muted">版本 {{ scale.version }}</span>
            </label>
          </div>
        </fieldset>
        <label v-if="patient.birthDate" class="inline-choice">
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
      <p v-if="!clinicVisits.length" class="muted">暂无就诊记录。</p>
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
        <span class="muted">共 {{ history.total }} 次</span>
      </div>
      <p v-if="!history.items.length" class="muted">还没有历史评估。</p>
      <div v-else class="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">评估编号</th>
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
                <td class="assessment-id">{{ assessment.assessmentId }}</td>
                <td>{{ formatTime(assessment.assessedAt) }}</td>
                <td>
                  {{
                    ordinaryScale(record.scaleCode)?.label ?? record.scaleCode
                  }}
                  · {{ record.scaleVersion }}
                </td>
                <td>
                  <span class="status">{{ recordStatus(record.status) }}</span>
                </td>
                <td>
                  <RouterLink
                    v-if="ordinaryScale(record.scaleCode)"
                    :to="{
                      name: 'scale',
                      params: { patientId, recordId: record.recordId },
                      query: {
                        visit: route.query.visit,
                        thread: route.query.thread,
                      },
                    }"
                  >
                    打开记录
                  </RouterLink>
                </td>
              </tr>
              <tr v-if="!assessment.records?.length">
                <td class="assessment-id">{{ assessment.assessmentId }}</td>
                <td>{{ formatTime(assessment.assessedAt) }}</td>
                <td colspan="3" class="muted">暂无可查看的量表记录</td>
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
