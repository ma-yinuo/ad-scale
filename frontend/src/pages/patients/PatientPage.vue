<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { apiGet, apiWrite, errorMessage } from '../../api/client'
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
const path = patientPath(patientId)
const patient = ref<Patient>()
const history = ref<Page<Assessment>>()
const loading = ref(false)
const loadError = ref('')
const creating = ref(false)
const saving = ref(false)
const createError = ref('')
const selectedScale = ref(ordinaryScales[0]!.code)
const canCreate = computed(() =>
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
  } catch (error) {
    loadError.value = errorMessage(error)
  } finally {
    loading.value = false
  }
}

async function createAssessment() {
  if (saving.value) return
  const time = new Date(assessedAt.value)
  saving.value = true
  createError.value = ''
  try {
    if (Number.isNaN(time.getTime())) throw new Error('请选择有效的评估时间。')
    const selected = ordinaryScale(selectedScale.value)
    if (!selected) throw new Error('请选择量表。')
    const assessment = await apiWrite<Assessment>(
      path + '/assessments',
      'POST',
      {
        assessedAt: time.toISOString(),
        confirmedProfileFields: [],
        scales: [{ scaleCode: selected.code, scaleVersion: selected.version }],
      },
    )
    creating.value = false
    const record = assessment.records?.find(
      ({ scaleCode }) => scaleCode === selected.code,
    )
    if (!record) {
      await load(1)
      throw new Error('评估已创建，但响应缺少所选量表记录。请从历史评估打开。')
    }
    await router.push({
      name: 'scale',
      params: { patientId, recordId: record.recordId },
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

onMounted(() => load())
</script>

<template>
  <RouterLink class="back-link" :to="{ name: 'patients' }"
    >返回患者列表</RouterLink
  >
  <p v-if="loading" role="status" class="muted">正在加载档案…</p>
  <div v-if="loadError" class="stack">
    <p class="error" role="alert">{{ loadError }}</p>
    <button class="button" @click="load()">重试</button>
  </div>

  <template v-if="patient">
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
      <button
        v-if="canCreate && !creating"
        class="button primary"
        @click="creating = true"
      >
        新建评估
      </button>
    </header>

    <section v-if="creating" class="panel" aria-labelledby="assessment-heading">
      <h2 id="assessment-heading">新建评估</h2>
      <form class="stack" @submit.prevent="createAssessment">
        <fieldset class="fields" :disabled="saving">
          <label
            >评估时间<input v-model="assessedAt" type="datetime-local" required
          /></label>
          <label
            >量表
            <select v-model="selectedScale">
              <option
                v-for="scale in ordinaryScales"
                :key="scale.code"
                :value="scale.code"
              >
                {{ scale.label
                }}{{ scale.description ? ' · ' + scale.description : '' }}
              </option>
            </select>
          </label>
        </fieldset>
        <div class="actions">
          <button class="button primary" :disabled="saving">
            {{ saving ? '正在创建…' : '创建并开始录入' }}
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

    <section v-if="history" class="panel" aria-labelledby="history-heading">
      <div class="section-heading">
        <h2 id="history-heading">历史评估</h2>
        <span class="muted">共 {{ history.total }} 次</span>
      </div>
      <p v-if="!history.items.length" class="muted">还没有历史评估。</p>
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
                    }"
                  >
                    打开记录
                  </RouterLink>
                </td>
              </tr>
              <tr v-if="!assessment.records?.length">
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
